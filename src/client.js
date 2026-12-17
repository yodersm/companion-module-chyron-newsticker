import {
	TICKER_PATH,
	isPlayAccepted,
	parseCgState,
	parseRunlevels,
	playBody,
	runlevelListQuery,
	statusQuery,
	transportBody,
} from './protocol.js'

export class AuthError extends Error {
	constructor() {
		super('NewsTicker rejected the username or password')
	}
}

export class NewsTickerClient {
	#origin
	#authorization
	#timeoutMs
	#closed = new AbortController()

	constructor({ origin, username, password, timeoutMs = 10000 }) {
		this.#origin = origin
		this.#authorization = 'Basic ' + Buffer.from(`${username ?? ''}:${password ?? ''}`).toString('base64')
		this.#timeoutMs = timeoutMs
	}

	/** Abandon every request in progress */
	close() {
		this.#closed.abort()
	}

	// Nothing here retries: repeating a play or stop that did arrive could disturb what is on air.
	async #request(method, params) {
		const url = new URL(TICKER_PATH, this.#origin)
		if (method === 'GET') url.search = params.toString()

		let response
		let body
		try {
			response = await fetch(url, {
				method,
				headers: { Authorization: this.#authorization },
				body: method === 'POST' ? params : undefined,
				redirect: 'manual', // never carry the password to another address
				signal: AbortSignal.any([this.#closed.signal, AbortSignal.timeout(this.#timeoutMs)]),
			})
			body = await response.arrayBuffer()
		} catch (e) {
			if (e?.name === 'TimeoutError') throw new Error(`No answer within ${this.#timeoutMs / 1000} seconds`)
			throw new Error(e?.cause?.code ?? e?.cause?.message ?? e?.message ?? String(e))
		}

		if (response.status === 401) throw new AuthError()
		if (response.status !== 200) throw new Error(`NewsTicker answered with HTTP ${response.status}`)
		return new TextDecoder('windows-1252').decode(body)
	}

	async getRunlevels() {
		const runlevels = parseRunlevels(await this.#request('GET', runlevelListQuery()))
		if (!runlevels) throw new Error('No runlevel list found. Does this user have access to the Broadcast page?')
		return runlevels
	}

	async getCgState(cg) {
		return parseCgState(await this.#request('GET', statusQuery(cg)))
	}

	/** @returns {Promise<boolean>} whether the server answered with the on-air screen of this CG */
	async play(runlevel, cg) {
		return isPlayAccepted(await this.#request('POST', playBody(runlevel, cg)), cg)
	}

	async transport(action, cg) {
		await this.#request('POST', transportBody(action, cg))
	}
}
