import { cgOption, runlevelOption } from './choices.js'

export function getActions(self) {
	const cg = cgOption(self)

	const controller = () => {
		if (!self.controller) throw new Error('The connection is not set up yet')
		return self.controller
	}

	return {
		play: {
			name: 'Play runlevel',
			description: 'Puts a runlevel on air on a CG. A virtual runlevel may also start on other CGs.',
			options: [runlevelOption(self), cg],
			callback: async ({ options }) => controller().play(options.runlevel, options.cg),
		},
		stop: {
			name: 'Stop CG',
			description: 'Takes whatever is running on the CG off air, without asking for confirmation.',
			options: [cg],
			callback: async ({ options }) => controller().transport('Stop', options.cg),
		},
		pause: {
			name: 'Pause CG',
			options: [cg],
			callback: async ({ options }) => controller().transport('Pause', options.cg),
		},
		resume: {
			name: 'Resume CG',
			options: [cg],
			callback: async ({ options }) => controller().transport('Continue', options.cg),
		},
		toggle_pause: {
			name: 'Pause or resume CG',
			options: [cg],
			callback: async ({ options }) => controller().togglePause(options.cg),
		},
		refresh_runlevels: {
			name: 'Reload runlevel list',
			description: 'Also happens by itself every 5 minutes.',
			options: [],
			callback: async () => controller().refreshRunlevels(),
		},
	}
}
