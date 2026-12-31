// A local stand-in for the Resend email API, used only by the tests. Nothing here sends real email.
// It follows the documented shape of https://resend.com/docs/api-reference/emails/send-email:
// POST /emails with { from, to, subject, text } and "Authorization: Bearer <key>", answering { id } or { statusCode, name, message }.
import { createServer } from 'node:http'

export const MOCK_RESEND_KEY = 're_test_local_stand_in'

export function startResendMock(port = 8792) {
  const received = []
  // Failures planned for one recipient: { mode: 'error500' | 'refuse422' | 'drop', left: number }
  const plans = new Map()
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/control') {
      plans.set(url.searchParams.get('to'), { mode: url.searchParams.get('mode'), left: Number(url.searchParams.get('count') ?? 1) })
      return json(res, 200, { ok: true })
    }
    if (url.pathname === '/received') return json(res, 200, received.filter((m) => m.to === url.searchParams.get('to')))
    if (url.pathname !== '/emails' || req.method !== 'POST') return json(res, 404, { statusCode: 404, name: 'not_found', message: 'Not found' })
    let raw = ''
    req.on('data', (d) => { raw += d })
    req.on('end', () => {
      if (req.headers.authorization !== `Bearer ${MOCK_RESEND_KEY}`) return json(res, 401, { statusCode: 401, name: 'validation_error', message: 'API key is invalid' })
      let mail
      try { mail = JSON.parse(raw) } catch { return json(res, 400, { statusCode: 400, name: 'invalid_json', message: 'Invalid JSON' }) }
      if (!mail.from || !mail.to || !mail.subject || !mail.text) return json(res, 422, { statusCode: 422, name: 'validation_error', message: 'Missing a required field' })
      const plan = plans.get(mail.to)
      if (plan && plan.left > 0) {
        plan.left--
        if (plan.mode === 'drop') return req.socket.destroy()
        if (plan.mode === 'refuse422') return json(res, 422, { statusCode: 422, name: 'validation_error', message: 'The to address is not allowed' })
        return json(res, 500, { statusCode: 500, name: 'application_error', message: 'Something went wrong' })
      }
      const id = `mock-${received.length + 1}`
      received.push({ id, ...mail })
      json(res, 200, { id })
    })
  })
  server.listen(port, '127.0.0.1')
  return server
}
