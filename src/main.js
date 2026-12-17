import { InstanceBase, InstanceStatus } from '@companion-module/base'
import { UpgradeScripts } from './upgrades.js'
import { getActions } from './actions.js'
import { getFeedbacks } from './feedbacks.js'
import { getPresets } from './presets.js'
import { getVariableDefinitions, getVariableValues } from './variables.js'
import { AuthError, NewsTickerClient } from './client.js'
import { Controller } from './controller.js'
import { parseBaseUrl, parseCgList } from './protocol.js'

export { UpgradeScripts }

export default class NewsTickerInstance extends InstanceBase {
	controller = null
	#lastError = null

	async init(config, _isFirstInit, secrets) {
		this.#connect(config, secrets)
	}

	async configUpdated(config, secrets) {
		this.#connect(config, secrets)
	}

	async destroy() {
		this.controller?.close()
		this.controller = null
	}

	getConfigFields() {
		return [
			{
				type: 'textinput',
				id: 'host',
				label: 'NewsTicker address',
				description: 'IP address, hostname or URL of the NewsTicker server',
				width: 12,
				default: '',
			},
			{ type: 'textinput', id: 'username', label: 'Username', width: 6, default: '' },
			{ type: 'secret-text', id: 'password', label: 'Password', width: 6, default: '' },
			{
				type: 'textinput',
				id: 'cgs',
				label: 'CGs',
				description:
					'The CGs to control, as number=name separated by commas, in the order of the CG dropdown on the NewsTicker. For example: 1=Main, 2=Subchannel',
				width: 12,
				default: '1=CG 1',
			},
			{
				type: 'number',
				id: 'pollInterval',
				label: 'Status interval (seconds)',
				description: 'Pause between status checks. Each listed CG adds about a second to a check',
				width: 6,
				default: 3,
				min: 1,
				max: 300,
			},
		]
	}

	#connect(config, secrets) {
		this.controller?.close()
		this.controller = null
		this.#lastError = null

		const origin = parseBaseUrl(config.host)
		const { cgs, error } = parseCgList(config.cgs)
		const problem = !origin ? 'Enter the NewsTicker address' : !config.username ? 'Enter a username' : error
		if (problem) {
			this.updateStatus(InstanceStatus.BadConfig, problem)
			this.#publishDefinitions()
			return
		}

		this.updateStatus(InstanceStatus.Connecting)
		this.controller = new Controller({
			client: new NewsTickerClient({ origin, username: config.username, password: secrets?.password }),
			cgs,
			pollMs: Math.max(1, Number(config.pollInterval) || 3) * 1000,
			events: {
				onConnection: (ok, e) => this.#onConnection(ok, e),
				onRunlevels: () => this.#publishDefinitions(),
				onState: () => this.#publishState(),
				log: (level, message) => this.log(level, message),
			},
		})
		this.#publishDefinitions()
		this.controller.start()
	}

	#onConnection(ok, error) {
		if (ok) {
			this.#lastError = null
			this.updateStatus(InstanceStatus.Ok)
			return
		}
		const status = error instanceof AuthError ? InstanceStatus.AuthenticationFailure : InstanceStatus.ConnectionFailure
		this.updateStatus(status, error.message)
		if (this.#lastError !== error.message) this.log('error', error.message)
		this.#lastError = error.message
	}

	#publishDefinitions() {
		this.setActionDefinitions(getActions(this))
		this.setFeedbackDefinitions(getFeedbacks(this))
		this.setVariableDefinitions(getVariableDefinitions(this))
		const { structure, presets } = getPresets(this)
		this.setPresetDefinitions(structure, presets)
		this.#publishState()
	}

	#publishState() {
		this.setVariableValues(getVariableValues(this))
		this.checkAllFeedbacks()
	}
}
