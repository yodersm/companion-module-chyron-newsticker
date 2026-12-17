import { createServer } from 'node:http'

/** Imitates the NewsTicker pages this module relies on, including its old-style HTML */
export async function startMock({ username = 'user', password = 'pass', runlevels, delay = 0 } = {}) {
	const mock = {
		runlevels: runlevels ?? [
			['12', 'Test Bug'],
			['5', 'News &amp; Weather'],
		],
		cgs: new Map(),
		commands: [],
		statusRequests: 0,
		unauthorized: 0,
		statusDelay: 0,
		brokenPlay: false,
	}
	const submit = (value) => `<INPUT TYPE="SUBMIT" NAME="action" VALUE="${value}">`
	const loginPage = () =>
		`<html><title>NewsTicker: Broadcast</title><form method=post action="/cgi-bin/Ticker.pl"><select name="runlevel">` +
		mock.runlevels.map(([id, name]) => `<option value="${id}">${name}`).join('\n') +
		`</select>${submit('Broadcast')}${submit('Cancel')}</form></html>`
	const buttonsPage = (cg) => {
		const state = mock.cgs.get(cg) ?? 'idle'
		const buttons = { playing: ['Pause', 'Stop'], paused: ['Continue', 'Stop'], stopping: ['Stop'], idle: [] }[state]
		return `<html><form>${[...buttons, 'Exit'].map(submit).join('')}<INPUT TYPE="BUTTON" NAME="action" VALUE="Help"></form></html>`
	}

	const server = createServer(async (req, res) => {
		let body = ''
		for await (const chunk of req) body += chunk
		const send = (status, html) => res.writeHead(status, { 'Content-Type': 'text/html' }).end(html)

		if (req.headers.authorization !== 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64')) {
			mock.unauthorized++
			return send(401, 'Authorization Required')
		}
		const url = new URL(req.url, 'http://mock')
		if (url.pathname !== '/cgi-bin/Ticker.pl') return send(404, 'Not Found')
		if (delay) await new Promise((r) => setTimeout(r, delay))

		const q = req.method === 'POST' ? new URLSearchParams(body) : url.searchParams
		if (req.method === 'GET' && q.get('doLogin') === 'Ticker::Broadcast') return send(200, loginPage())
		if (q.get('module') !== 'Ticker::Broadcast') return send(200, '<html>Main Menu</html>')

		if (req.method === 'GET' && q.get('screen') === 'displayBroadcast') {
			mock.statusRequests++
			const page = buttonsPage(q.get('cgnum'))
			if (mock.statusDelay) await new Promise((r) => setTimeout(r, mock.statusDelay))
			return send(200, page)
		}
		if (req.method === 'POST' && q.get('screen') === 'broadcast' && q.get('action') === 'Broadcast') {
			const cg = q.get('cgname').replace('cgname', '')
			mock.commands.push(`play ${q.get('runlevel')} on ${cg}`)
			if (mock.brokenPlay) return send(200, loginPage())
			mock.cgs.set(cg, 'playing')
			const src = `/cgi-bin/Ticker.pl?module=Ticker::Broadcast&screen=displayBroadcast&action=Buttons&cgnum=${cg}`
			return send(200, `<html><iframe id="DEBUG"></iframe><iframe src="${src}"></iframe></html>`)
		}
		if (req.method === 'POST' && q.get('screen') === 'broadcastButtons') {
			const cg = q.get('cgnum')
			const action = q.get('action')
			mock.commands.push(`${action} ${cg}`)
			mock.cgs.set(cg, { Pause: 'paused', Continue: 'playing', Stop: 'idle' }[action])
			return send(200, action === 'Stop' ? loginPage() : buttonsPage(cg))
		}
		return send(200, '<html>Main Menu</html>')
	})
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	mock.host = `127.0.0.1:${server.address().port}`
	mock.close = () => {
		server.closeAllConnections()
		return new Promise((resolve) => server.close(resolve))
	}
	return mock
}
