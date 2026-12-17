/**
 * The NewsTicker v4 web interface has no API, so this module sends the same form
 * requests as the Broadcast page, and reads state from the HTML that comes back.
 */
export const TICKER_PATH = '/cgi-bin/Ticker.pl'
const MODULE = 'Ticker::Broadcast'

export const CgState = Object.freeze({
	Playing: 'playing',
	Paused: 'paused',
	Stopping: 'stopping',
	Idle: 'idle',
	Unknown: 'unknown',
})

/** Query string of the Broadcast page, which lists every runlevel */
export function runlevelListQuery() {
	return new URLSearchParams({ doLogin: MODULE })
}

/** Query string of the frame holding the Pause/Continue/Stop buttons of one CG. Reading it changes nothing. */
export function statusQuery(cg) {
	return new URLSearchParams({ module: MODULE, screen: 'displayBroadcast', action: 'Buttons', cgnum: String(cg) })
}

export function playBody(runlevel, cg) {
	return new URLSearchParams({
		module: MODULE,
		screen: 'broadcast',
		runlevel: String(runlevel),
		cgname: `cgname${cg}`,
		action: 'Broadcast',
	})
}

/** @param {'Pause' | 'Continue' | 'Stop'} action */
export function transportBody(action, cg) {
	return new URLSearchParams({ module: MODULE, screen: 'broadcastButtons', cgnum: String(cg), action })
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function decodeEntities(text) {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
		if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? match
		const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10)
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
	})
}

function parseAttributes(tag) {
	const attributes = {}
	const body = tag.replace(/^<\s*[a-z0-9]+/i, '').replace(/\/?>$/, '')
	for (const m of body.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
		attributes[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
	}
	return attributes
}

const TAG_TAIL = `(?:"[^"]*"|'[^']*'|[^'">])*>`

/**
 * Read the runlevel dropdown.
 * @returns {{ id: string, name: string }[] | null} null when this isn't the Broadcast page
 */
export function parseRunlevels(html) {
	for (const select of html.matchAll(new RegExp(`(<select\\b${TAG_TAIL})([\\s\\S]*?)</select`, 'gi'))) {
		if (parseAttributes(select[1]).name !== 'runlevel') continue

		const runlevels = []
		for (const option of select[2].matchAll(new RegExp(`(<option\\b${TAG_TAIL})([^<]*)`, 'gi'))) {
			const id = parseAttributes(option[1]).value ?? ''
			const name = decodeEntities(option[2]).replace(/\s+/g, ' ').trim()
			if (/^\d+$/.test(id)) runlevels.push({ id, name: name || `Runlevel ${id}` })
		}
		return runlevels
	}
	return null
}

/**
 * The buttons offered for a CG tell us its state:
 * Pause+Stop = playing, Continue+Stop = paused, only Stop = shutting down, only Exit = nothing running.
 */
export function parseCgState(html) {
	const buttons = new Set()
	for (const input of html.matchAll(new RegExp(`<input\\b${TAG_TAIL}`, 'gi'))) {
		const attributes = parseAttributes(input[0])
		if (attributes.type?.toLowerCase() === 'submit') buttons.add(attributes.value)
	}

	// Every version of this frame has Exit. Without it, this is some other page.
	if (!buttons.has('Exit')) return CgState.Unknown
	if (buttons.has('Pause')) return CgState.Playing
	if (buttons.has('Continue')) return CgState.Paused
	if (buttons.has('Stop')) return CgState.Stopping
	return CgState.Idle
}

/** Whether the response to a play request is the on-air screen of the CG we asked for */
export function isPlayAccepted(html, cg) {
	return new RegExp(`displayBroadcast[^"'>]*cgnum=${Number(cg)}(?!\\d)`, 'i').test(html)
}

/**
 * Parse the CG list of the connection settings, such as "1=Main, 2=Subchannel".
 * Returns an error rather than guessing, since a wrong number would control the wrong output.
 */
export function parseCgList(text) {
	const cgs = []
	for (const entry of String(text ?? '').split(/[,\n]/)) {
		if (!entry.trim()) continue
		const match = entry.trim().match(/^(\d{1,3})\s*(?:[=:]\s*(.*))?$/)
		const number = match ? Number(match[1]) : 0
		if (number < 1) return { cgs: [], error: `Can't read CG "${entry.trim()}". Use number=name` }
		if (cgs.some((cg) => cg.number === number)) return { cgs: [], error: `CG ${number} is listed twice` }
		cgs.push({ number, name: match[2]?.trim() || `CG ${number}` })
	}
	return { cgs, error: cgs.length ? null : 'List at least one CG' }
}

/** Accepts "10.0.0.5", "ticker.local:8080" or a full http(s) URL, and returns its origin */
export function parseBaseUrl(text) {
	const value = String(text ?? '').trim()
	if (!value) return null
	try {
		const url = new URL(/^https?:\/\//i.test(value) ? value : `http://${value}`)
		return /^https?:$/.test(url.protocol) ? url.origin : null
	} catch {
		return null
	}
}
