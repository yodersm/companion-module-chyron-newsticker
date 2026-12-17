import { AuthError } from './client.js'
import { CgState } from './protocol.js'

const RUNLEVEL_REFRESH_MS = 5 * 60 * 1000
const RETRY_MS = 10 * 1000
const AUTH_RETRY_MS = 60 * 1000
const START_GRACE_MS = 3000

/**
 * Tracks the state of each CG and sends commands to them.
 *
 * Polling is one request at a time, because the server takes most of a second for each.
 * Commands never wait for polling, only for an earlier command to the same CG.
 */
export class Controller {
	#client
	#pollMs
	#events
	#timer
	#closed = false
	#queues = new Map()
	#revisions = new Map()
	#startingUntil = new Map()
	#runlevelsLoadedAt = -Infinity

	/**
	 * @param events.onConnection (ok: boolean, error?: Error)
	 * @param events.onRunlevels ()
	 * @param events.onState (cg: number)
	 * @param events.log (level, message)
	 */
	constructor({ client, cgs, pollMs, events }) {
		this.#client = client
		this.#pollMs = pollMs
		this.#events = events
		this.cgs = cgs
		this.runlevels = []
		/** @type {Map<number, { state: string, runlevel: string | null }>} */
		this.status = new Map(cgs.map((cg) => [cg.number, { state: CgState.Unknown, runlevel: null }]))
	}

	start() {
		void this.#loop()
	}

	close() {
		this.#closed = true
		clearTimeout(this.#timer)
		this.#client.close()
	}

	runlevelName(id) {
		return this.runlevels.find((r) => r.id === String(id))?.name
	}

	async #loop() {
		let delay = this.#pollMs
		try {
			if (Date.now() - this.#runlevelsLoadedAt > RUNLEVEL_REFRESH_MS) await this.refreshRunlevels()
			for (const cg of this.cgs) {
				if (this.#closed) return
				await this.#poll(cg.number)
			}
			if (!this.#closed) this.#events.onConnection(true)
		} catch (e) {
			if (this.#closed) return
			for (const cg of this.cgs) this.#setStatus(cg.number, { state: CgState.Unknown })
			this.#events.onConnection(false, e)
			// A wrong password is slow to retry, so it doesn't flood the server's log
			delay = e instanceof AuthError ? AUTH_RETRY_MS : RETRY_MS
		}
		if (!this.#closed) this.#timer = setTimeout(() => void this.#loop(), delay)
	}

	async refreshRunlevels() {
		const runlevels = await this.#client.getRunlevels()
		if (this.#closed) return
		this.#runlevelsLoadedAt = Date.now()
		if (JSON.stringify(runlevels) === JSON.stringify(this.runlevels)) return
		this.runlevels = runlevels
		this.#events.onRunlevels()
	}

	async #poll(cg) {
		const revision = this.#revisions.get(cg)
		const state = await this.#client.getCgState(cg)
		// A command sent meanwhile makes this answer out of date
		if (this.#closed || revision !== this.#revisions.get(cg)) return
		// Right after a play, the server may not report the runlevel as running yet
		if (state === CgState.Idle && Date.now() < (this.#startingUntil.get(cg) ?? 0)) return
		this.#setStatus(cg, { state })
	}

	#setStatus(cg, change) {
		const before = this.status.get(cg)
		const after = { ...before, ...change }
		if (after.state === CgState.Idle) after.runlevel = null
		if (before.state === after.state && before.runlevel === after.runlevel) return
		this.status.set(cg, after)
		this.#events.onState(cg)
	}

	/** Run a command after any earlier one for the same CG, then read back the state */
	#command(cg, label, send) {
		const run = async () => {
			if (this.#closed) return
			this.#revisions.set(cg, (this.#revisions.get(cg) ?? 0) + 1)
			try {
				await send()
			} catch (e) {
				if (!this.#closed) this.#events.log('error', `${label} failed: ${e.message}`)
				throw e
			} finally {
				this.#revisions.set(cg, (this.#revisions.get(cg) ?? 0) + 1)
			}
			// The command itself worked, so trouble here is left for the regular poll to report
			await this.#poll(cg).catch(() => {})
		}
		const result = (this.#queues.get(cg) ?? Promise.resolve()).then(run)
		this.#queues.set(
			cg,
			result.catch(() => {}),
		)
		return result
	}

	#checkCg(value) {
		const cg = Number(value)
		// The server accepts any number, even of a CG that doesn't exist, so check it here
		if (!this.status.has(cg)) throw new Error(`CG ${value} is not in the connection's CG list`)
		return cg
	}

	async play(runlevelId, cgNumber) {
		const cg = this.#checkCg(cgNumber)
		const runlevel = String(runlevelId)
		const name = this.runlevelName(runlevel)
		if (!name) throw new Error(`Runlevel "${runlevel}" is not on the NewsTicker, or the list hasn't loaded yet`)

		const label = `Play ${name} on CG ${cg}`
		await this.#command(cg, label, async () => {
			this.#events.log('info', label)
			const accepted = await this.#client.play(runlevel, cg)
			if (!accepted) throw new Error('NewsTicker did not open the on-air screen. Check the CG before trying again')
			this.#startingUntil.set(cg, Date.now() + START_GRACE_MS)
			this.#setStatus(cg, { state: CgState.Playing, runlevel })
		})
	}

	async transport(action, cgNumber) {
		const cg = this.#checkCg(cgNumber)
		const label = `${action} CG ${cg}`
		await this.#command(cg, label, async () => {
			this.#events.log('info', label)
			await this.#client.transport(action, cg)
			this.#startingUntil.delete(cg)
		})
	}

	/** Pause or continue, going by the state read from the server at this moment */
	async togglePause(cgNumber) {
		const cg = this.#checkCg(cgNumber)
		const label = `Pause/resume CG ${cg}`
		await this.#command(cg, label, async () => {
			const state = await this.#client.getCgState(cg)
			const action = { [CgState.Playing]: 'Pause', [CgState.Paused]: 'Continue' }[state]
			this.#events.log('info', action ? `${action} CG ${cg}` : `${label}: nothing to do, CG is ${state}`)
			if (action) await this.#client.transport(action, cg)
		})
	}
}
