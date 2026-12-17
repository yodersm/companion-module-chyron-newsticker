import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPlayAccepted, parseBaseUrl, parseCgList, parseCgState, parseRunlevels } from '../src/protocol.js'

const submit = (...values) => values.map((v) => `<input type=submit name="action" value="${v}">`).join('')

test('reads the runlevel list from tidy and untidy HTML', () => {
	const html = `<select name="other"><option value="1">No</select>
		<SELECT NAME=runlevel SIZE=1><OPTION VALUE="22" SELECTED>23-BUG
		<option value='15'>A &amp; B &#62; C</option><option value="">blank</option></SELECT>`
	assert.deepEqual(parseRunlevels(html), [
		{ id: '22', name: '23-BUG' },
		{ id: '15', name: 'A & B > C' },
	])
	assert.equal(parseRunlevels('<html>Main Menu</html>'), null)
})

test('reads the CG state from its buttons', () => {
	assert.equal(parseCgState(submit('Pause', 'Stop', 'Exit')), 'playing')
	assert.equal(parseCgState(submit('Continue', 'Stop', 'Exit')), 'paused')
	assert.equal(parseCgState(submit('Stop', 'Exit')), 'stopping')
	assert.equal(parseCgState(submit('Exit')), 'idle')
	assert.equal(parseCgState('<html>Main Menu</html>'), 'unknown')
})

test('recognises the on-air screen of the right CG only', () => {
	const page = (cg) => `<iframe src="/cgi-bin/Ticker.pl?screen=displayBroadcast&amp;action=Buttons&amp;cgnum=${cg}">`
	assert.equal(isPlayAccepted(page(1), 1), true)
	assert.equal(isPlayAccepted(page(12), 1), false)
	assert.equal(isPlayAccepted('<html></html>', 1), false)
})

test('parses the CG list strictly', () => {
	assert.deepEqual(parseCgList('1=Main, 2: Sub = two\n5').cgs, [
		{ number: 1, name: 'Main' },
		{ number: 2, name: 'Sub = two' },
		{ number: 5, name: 'CG 5' },
	])
	for (const bad of ['', 'Main', '0=Zero', '1=A,1=B', '1 Main']) assert.ok(parseCgList(bad).error, bad)
})

test('parses the address', () => {
	assert.equal(parseBaseUrl(' 10.0.0.5 '), 'http://10.0.0.5')
	assert.equal(parseBaseUrl('https://ticker.local:8443/cgi-bin/x'), 'https://ticker.local:8443')
	assert.equal(parseBaseUrl(''), null)
	assert.equal(parseBaseUrl('http://'), null)
})
