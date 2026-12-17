import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import NewsTickerInstance from '../src/main.js'
import { startMock } from './mock-newsticker.js'

const cleanup = []
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn()
})

async function until(check, what) {
	const deadline = Date.now() + 5000
	while (!check()) {
		if (Date.now() > deadline) assert.fail(`Timed out waiting for ${what}`)
		await new Promise((r) => setTimeout(r, 10))
	}
}

/** Runs the real module class against the mock, with a stand-in for Companion itself */
async function setup({ mockOptions, config, password = 'pass', waitFor = 'ok' } = {}) {
	const mock = await startMock(mockOptions)
	cleanup.push(mock.close)
	const seen = { status: null, message: null, actions: {}, feedbacks: {}, variables: {}, values: {}, presets: {} }
	const instance = new NewsTickerInstance({
		_isInstanceContext: true,
		id: 'test',
		label: 'ticker',
		upgradeScripts: [],
		updateStatus: (status, message) => Object.assign(seen, { status, message }),
		setActionDefinitions: (v) => (seen.actions = v),
		setFeedbackDefinitions: (v) => (seen.feedbacks = v),
		setVariableDefinitions: (v) => (seen.variables = v),
		setVariableValues: (v) => Object.assign(seen.values, v),
		setPresetDefinitions: (structure, presets) => Object.assign(seen, { structure, presets }),
		checkAllFeedbacks: () => {},
	})
	cleanup.push(() => instance.destroy())
	await instance.init({ host: mock.host, username: 'user', cgs: '1=Main, 2=Sub', pollInterval: 1, ...config }, true, {
		password,
	})
	if (waitFor) await until(() => seen.status === waitFor, `status ${waitFor}`)
	const run = (id, options = {}) => seen.actions[id].callback({ options }, {})
	const feedback = (id, options) => seen.feedbacks[id].callback({ options }, {})
	return { mock, seen, instance, run, feedback }
}

test('connects and lists runlevels without sending any command', async () => {
	const { mock, seen } = await setup()
	assert.deepEqual(
		seen.actions.play.options[0].choices.map((c) => c.label),
		['Choose a runlevel', 'Test Bug (12)', 'News & Weather (5)'],
	)
	assert.equal(seen.values.cg_1_state, 'idle')
	assert.deepEqual(mock.commands, [])
})

test('plays, pauses, resumes and stops, and reports each state', async () => {
	const { mock, seen, run, feedback } = await setup()
	await run('play', { runlevel: '12', cg: '1' })
	assert.equal(seen.values.cg_1_state, 'playing')
	assert.equal(seen.values.cg_1_runlevel, 'Test Bug')
	assert.equal(feedback('runlevel_active', { runlevel: '12', cg: '1' }), true)
	assert.equal(feedback('runlevel_active', { runlevel: '5', cg: '1' }), false)
	assert.equal(feedback('runlevel_active', { runlevel: '12', cg: '2' }), false)

	await run('pause', { cg: '1' })
	assert.equal(feedback('cg_state', { cg: '1', state: 'paused' }), true)
	await run('resume', { cg: '1' })
	assert.equal(seen.values.cg_1_state, 'playing')
	await run('toggle_pause', { cg: '1' })
	assert.equal(seen.values.cg_1_state, 'paused')
	await run('toggle_pause', { cg: '1' })
	await run('stop', { cg: '1' })
	assert.equal(seen.values.cg_1_state, 'idle')
	assert.equal(seen.values.cg_1_runlevel, '')
	assert.equal(seen.values.cg_2_state, 'idle')
	assert.deepEqual(mock.commands, ['play 12 on 1', 'Pause 1', 'Continue 1', 'Pause 1', 'Continue 1', 'Stop 1'])
})

test('refuses unknown runlevels and CGs without contacting the server', async () => {
	const { mock, run } = await setup()
	await assert.rejects(run('play', { runlevel: '', cg: '1' }))
	await assert.rejects(run('play', { runlevel: '999', cg: '1' }))
	await assert.rejects(run('play', { runlevel: '12', cg: '7' }))
	await assert.rejects(run('stop', { cg: '7' }))
	assert.deepEqual(mock.commands, [])
})

test('toggle does nothing on an idle CG', async () => {
	const { mock, run } = await setup()
	await run('toggle_pause', { cg: '1' })
	assert.deepEqual(mock.commands, [])
})

test('reports a play that did not open the on-air screen, and does not repeat it', async () => {
	const { mock, seen, run } = await setup()
	mock.brokenPlay = true
	await assert.rejects(run('play', { runlevel: '12', cg: '1' }), /did not open/)
	assert.equal(mock.commands.length, 1)
	assert.equal(seen.values.cg_1_state, 'idle')
})

test('an old status answer does not overwrite a newer command', async () => {
	const { mock, seen, run } = await setup()
	mock.statusDelay = 400
	const before = mock.statusRequests
	await until(() => mock.statusRequests > before, 'a slow poll to start')
	mock.statusDelay = 0
	await run('play', { runlevel: '12', cg: '1' })
	await new Promise((r) => setTimeout(r, 500))
	assert.equal(seen.values.cg_1_state, 'playing')
	assert.equal(seen.values.cg_1_runlevel, 'Test Bug')
})

test('notices changes made elsewhere', async () => {
	const { mock, seen } = await setup()
	mock.cgs.set('2', 'playing')
	await until(() => seen.values.cg_2_state === 'playing', 'the outside change')
	assert.equal(seen.values.cg_2_runlevel, '')
})

test('quick presses on one CG arrive in order', async () => {
	const { mock, run } = await setup({ mockOptions: { delay: 20 } })
	await Promise.all([
		run('play', { runlevel: '12', cg: '1' }),
		run('pause', { cg: '1' }),
		run('resume', { cg: '1' }),
		run('stop', { cg: '1' }),
	])
	assert.deepEqual(mock.commands, ['play 12 on 1', 'Pause 1', 'Continue 1', 'Stop 1'])
})

test('a wrong password is reported and not hammered', async () => {
	const { mock } = await setup({ password: 'wrong', waitFor: 'authentication_failure' })
	await new Promise((r) => setTimeout(r, 1500))
	assert.equal(mock.unauthorized, 1)
})

test('losing the server turns the state unknown', async () => {
	const { mock, seen } = await setup()
	await mock.close()
	await until(() => seen.status === 'connection_failure', 'connection failure')
	assert.equal(seen.values.cg_1_state, 'unknown')
})

test('incomplete settings are reported', async () => {
	const { seen } = await setup({ config: { cgs: 'Main' }, waitFor: 'bad_config' })
	assert.match(seen.message, /number=name/)
})

test('every preset refers to things that exist', async () => {
	const { seen } = await setup()
	const listed = seen.structure.flatMap((s) => s.definitions.flatMap((g) => g.presets))
	assert.deepEqual(listed.sort(), Object.keys(seen.presets).sort())
	assert.equal(listed.length, 2 * (3 + 2))
	for (const preset of Object.values(seen.presets)) {
		for (const { actionId } of preset.steps[0].down) assert.ok(seen.actions[actionId], actionId)
		for (const { feedbackId } of preset.feedbacks) assert.ok(seen.feedbacks[feedbackId], feedbackId)
	}
})
