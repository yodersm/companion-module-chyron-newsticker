import { CgState } from './protocol.js'

const WHITE = 0xffffff
const BLACK = 0x000000
const RED = 0xcc0000
const AMBER = 0xffaa00

function button(name, text, action, feedbacks = [], bgcolor = BLACK) {
	return {
		type: 'simple',
		name,
		style: { text, size: 'auto', color: WHITE, bgcolor },
		steps: [{ down: action ? [action] : [], up: [] }],
		feedbacks,
	}
}

export function getPresets(self) {
	const presets = {}
	const structure = []

	for (const { number, name } of self.controller?.cgs ?? []) {
		const cg = String(number)
		const whenState = (state, bgcolor, color) => ({
			feedbackId: 'cg_state',
			options: { cg, state },
			style: { bgcolor, color },
		})
		const lamps = [whenState(CgState.Playing, RED, WHITE), whenState(CgState.Paused, AMBER, BLACK)]

		const controls = {
			[`cg${cg}_status`]: button(
				`${name}: status`,
				`$(${self.label}:cg_${cg}_name)\\n$(${self.label}:cg_${cg}_state)`,
				null,
				lamps,
			),
			[`cg${cg}_pause`]: button(
				`${name}: pause or resume`,
				`${name}\\nPAUSE`,
				{ actionId: 'toggle_pause', options: { cg } },
				[whenState(CgState.Paused, AMBER, BLACK)],
			),
			[`cg${cg}_stop`]: button(`${name}: stop`, `${name}\\nSTOP`, { actionId: 'stop', options: { cg } }, [
				whenState(CgState.Playing, RED, WHITE),
			]),
		}

		const runlevels = {}
		for (const runlevel of self.controller.runlevels) {
			const options = { runlevel: runlevel.id, cg }
			runlevels[`cg${cg}_play_${runlevel.id}`] = button(
				`Play ${runlevel.name} on ${name}`,
				runlevel.name,
				{ actionId: 'play', options },
				[{ feedbackId: 'runlevel_active', options, style: { bgcolor: RED, color: WHITE } }],
			)
		}

		Object.assign(presets, controls, runlevels)
		structure.push({
			id: `cg${cg}`,
			name,
			definitions: [
				{ id: `cg${cg}_controls`, type: 'simple', name: 'Control and status', presets: Object.keys(controls) },
				{ id: `cg${cg}_runlevels`, type: 'simple', name: 'Play runlevel', presets: Object.keys(runlevels) },
			],
		})
	}

	return { structure, presets }
}
