// Email reminder tests through the real hourly job ("npm test" runs this after the API tests, see scripts/run-tests.mjs).
// The backend here is a real Worker with a real database; only the email provider is a local stand-in for Resend
// (scripts/mock-resend.mjs), so these tests prove what PrepTrack sends and records, not that Resend delivers it.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

import pg from 'pg'

const API = process.env.API ?? 'http://localhost:8791'
const RESEND = process.env.RESEND_MOCK ?? 'http://127.0.0.1:8792'
const ORIGIN = 'http://localhost:5173'
let passed = 0

function client() {
  const jar = new Map()
  return async function call(method, path, body) {
    for (;;) {
      const res = await fetch(API + path, {
        method, headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
        body: body ? JSON.stringify(body) : undefined,
      })
      if (res.status === 429 && path.startsWith('/api/auth/')) { await new Promise((r) => setTimeout(r, 11000)); continue }
      for (const c of res.headers.getSetCookie()) { const [pair] = c.split(';'); const i = pair.indexOf('='); jar.set(pair.slice(0, i), pair.slice(i + 1)) }
      const text = await res.text()
      return { status: res.status, data: text ? JSON.parse(text) : null }
    }
  }
}
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passed++; console.log('  ok', name) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const localDate = (tz, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(at)

/** The moment when the clock in `tz` shows `date` at hh:mm. */
function at(tz, date, hh, mm) {
  const want = Date.parse(`${date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`)
  let guess = want
  for (let i = 0; i < 3; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess)).map((x) => [x.type, x.value]))
    guess += want - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)
  }
  return guess
}

if (existsSync('.env')) process.loadEnvFile('.env')
const db = new pg.Client({ connectionString: process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE.replace('sslmode=require', 'sslmode=require&uselibpqcompat=true') })
await db.connect()
const stamp = Date.now(), password = 'Test-password-123'
const emailOf = (name) => `mail-${name}-${stamp}@example.com`
const received = async (name) => (await fetch(`${RESEND}/received?to=${encodeURIComponent(emailOf(name))}`)).json()
const plan = (name, mode, count) => fetch(`${RESEND}/control?to=${encodeURIComponent(emailOf(name))}&mode=${mode}&count=${count}`)
// Runs the hourly job as if it were this moment, and waits for it to finish.
async function tick(ms) {
  const res = await fetch(`${API}/cdn-cgi/local/scheduled?cron=7+*+*+*+*&time=${ms}`)
  assert.equal(res.status, 200, 'scheduled job ran')
  for (let i = 0; i < 40; i++) {
    const { rows } = await db.query(`select count(*)::int n from notification_deliveries where status = 'sending'`)
    if (!rows[0].n) break
    await sleep(250)
  }
  await sleep(700)
}

// A Monday at least a week ahead in India, so every reminder kind applies.
let d = addDays(localDate('Asia/Kolkata'), 8)
while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1)

const users = {}
async function makeUser(name, timeZone, prefs) {
  const call = client()
  assert.equal((await call('POST', '/api/auth/sign-up/email', { name: `Mail ${name}`, email: emailOf(name), password })).status, 200, `register ${name}`)
  await call('PUT', '/api/profile', { onboarded: true, timeZone, ...prefs })
  const q = (await call('POST', '/api/questions', { title: `Question for ${name}`, platform: 'other', difficulty: 'Easy', status: 'Not Started' })).data
  users[name] = { call, q }
  return call
}
const off = { emailUpcoming: false, emailOverdue: false, emailDailyGoal: false, emailInactivity: false, emailWeekly: false }

console.log(`Reminder tests for the week of ${d} (a Monday)`)
// E: India, 9am, every reminder on, with practice a week before.
const e = await makeUser('e', 'Asia/Kolkata', { emailUpcoming: true, emailOverdue: true, emailDailyGoal: true, emailInactivity: true, emailWeekly: true, reminderHour: 9 })
check('a solved question gives E some practice history', (await e('POST', '/api/questions', { title: 'Solved one', platform: 'other', difficulty: 'Easy', status: 'Solved' })).status, 201)
check('revision due on the Monday', (await e('POST', '/api/revisions', { questionId: users.e.q.id, dueDate: d })).status, 201)
check('revision due the day before', (await e('POST', '/api/revisions', { questionId: users.e.q.id, dueDate: addDays(d, -1) })).status, 201)
// F: New York, 9am, only "due today" on, though it also has an overdue revision.
const f = await makeUser('f', 'America/New_York', { ...off, emailUpcoming: true, reminderHour: 9 })
await f('POST', '/api/revisions', { questionId: users.f.q.id, dueDate: d })
await f('POST', '/api/revisions', { questionId: users.f.q.id, dueDate: addDays(d, -1) })
// G: every email off, with a revision due.
const g = await makeUser('g', 'Asia/Kolkata', { ...off, reminderHour: 9 })
await g('POST', '/api/revisions', { questionId: users.g.q.id, dueDate: d })
// R, S, Q: UTC, 6am, "due today" on; their emails will fail in different ways.
for (const name of ['r', 's', 'q']) {
  const call = await makeUser(name, 'UTC', { ...off, emailUpcoming: true, reminderHour: 6 })
  await call('POST', '/api/revisions', { questionId: users[name].q.id, dueDate: d })
}
await plan('r', 'error500', 1)
await plan('s', 'drop', 9)
await plan('q', 'refuse422', 1)
const history = async (name) => (await users[name].call('GET', '/api/notifications/history')).data

const tE = at('Asia/Kolkata', d, 9, 7)
await tick(tE - 3600_000)
check('not before the chosen hour (8:07 in India)', [(await received('e')).length, (await history('e')).length], [0, 0])

await tick(tE)
const mailE = await received('e')
check('one email at 9:07 in India, with all five reminders in it', mailE.length, 1)
check('sent to the right person from the configured sender', [mailE[0].to, mailE[0].from], [emailOf('e'), 'PrepTrack Test <reminders@example.com>'])
check('subject for several reminders', mailE[0].subject, 'Your PrepTrack reminders')
const lines = mailE[0].text.split('\n')
check('due today line', lines.some((l) => /^- \d+ revisions? due today\.$/.test(l)), true)
check('overdue line', lines.some((l) => /^- \d+ revisions? overdue\. Start with the oldest one\.$/.test(l)), true)
check('daily goal line with the next problem', lines.some((l) => /^- Today's goal is \d+ problems?\. Your next problem: .+ \(https:\/\/.+\)\.$/.test(l)), true)
check('3-day inactivity line', lines.some((l) => /^- You last practised \d+ days ago\./.test(l)), true)
check('Monday summary line', lines.some((l) => /^- Last week: \d+ problems? solved and \d+ revisions? done, on \d+ days?\. Weekly target: \d+\.$/.test(l)), true)
check('links to the app and to the email settings', [lines.includes('Open PrepTrack: http://localhost:5173'), lines.includes('Change or stop these emails: http://localhost:5173/settings')], [true, true])
const histE = await history('e')
check('history records each reminder as sent', histE.map((h) => h.kind).sort(), ['daily_goal', 'inactivity', 'overdue_revision', 'upcoming_revision', 'weekly_summary'])
check('history shows sent, with no error and one attempt', histE.every((h) => h.status === 'sent' && h.detail === null && h.attempts === 1), true)
check('periods follow the local date in India', histE.find((h) => h.kind === 'upcoming_revision').period, d)
check('nothing yet in New York (it is still Sunday evening there)', (await received('f')).length, 0)
check('emails off means no email', [(await received('g')).length, (await history('g')).length], [0, 0])

await tick(tE)
check('running the job again sends nothing twice', [(await received('e')).length, (await history('e')).length], [1, 5])

const t6 = at('UTC', d, 6, 7)
await tick(t6)
const histR = await history('r')
check('a provider error is recorded as failed, with the reason', [histR.length, histR[0].status, histR[0].attempts, /HTTP 500/.test(histR[0].detail)], [1, 'failed', 1, true])
check('nothing counted as sent when it failed', (await received('r')).length, 0)
const histS = await history('s')
check('an unreachable provider is recorded as failed', [histS[0].status, histS[0].detail], ['failed', 'Could not reach the email provider.'])
const histQ = await history('q')
check('a refusal keeps the provider message', [histQ[0].status, histQ[0].detail], ['failed', 'The email provider refused it (HTTP 422): The to address is not allowed.'])
check('later hours in India send no new email to E', (await received('e')).length, 1)

await tick(t6 + 3600_000)
const histR2 = await history('r')
check('a failed email is retried the next hour and then sent', [histR2[0].status, histR2[0].attempts, histR2[0].detail, (await received('r')).length], ['sent', 2, null, 1])
check('the refused one is retried too', [(await history('q'))[0].status, (await received('q')).length], ['sent', 1])
check('the retry email has the same reminder', (await received('r'))[0].subject, 'PrepTrack: 1 revision due today')

await tick(t6 + 2 * 3600_000)
await tick(t6 + 3 * 3600_000)
const histS2 = await history('s')
check('at most three tries, then it stops', [histS2[0].status, histS2[0].attempts, (await received('s')).length], ['failed', 3, 0])
check('a sent email is not retried', [(await received('r')).length, (await history('r'))[0].attempts], [1, 2])

const tF = at('America/New_York', d, 9, 7)
await tick(tF)
const mailF = await received('f')
check('New York gets its email at 9:07 New York time', mailF.length, 1)
check('only the reminder F turned on (no overdue line, no Monday summary)', [mailF[0].subject, mailF[0].text.includes('overdue'), mailF[0].text.includes('Last week')], ['PrepTrack: 1 revision due today', false, false])
check('F history', (await history('f')).map((h) => [h.kind, h.status, h.period]), [['upcoming_revision', 'sent', d]])
check('still one email for E in total', (await received('e')).length, 1)

// Turning a reminder off stops it from the next run.
await f('PUT', '/api/profile', { emailUpcoming: false })
const next = addDays(d, 1)
await f('POST', '/api/revisions', { questionId: users.f.q.id, dueDate: next })
await tick(at('America/New_York', next, 9, 7))
check('turned off means no email the next day', (await received('f')).length, 1)

// Password reset: the link starts at the backend and lands on the frontend page.
{
  const sent = (await received('g')).length
  check('reset request accepted', (await g('POST', '/api/auth/request-password-reset', { email: emailOf('g'), redirectTo: `${ORIGIN}/reset-password` })).status, 200)
  for (let i = 0; i < 20 && (await received('g')).length === sent; i++) await sleep(250)
  const link = (await received('g')).at(-1).text.match(/https?:\/\/\S+/)[0]
  check('reset link goes to the backend', link.startsWith(`${API}/api/auth/reset-password/`), true)
  const to = (await fetch(link, { redirect: 'manual' })).headers.get('location')
  check('and then opens the frontend page', to.startsWith(`${ORIGIN}/reset-password?token=`), true)
  const token = new URL(to).searchParams.get('token'), fresh = client(), changed = 'Another-password-456'
  check('a reset link to another website is refused', (await g('POST', '/api/auth/request-password-reset', { email: emailOf('g'), redirectTo: 'https://evil.example/x' })).status, 403)
  check('new password saved', (await fresh('POST', '/api/auth/reset-password', { newPassword: changed, token })).status, 200)
  check('the link works only once', (await fresh('POST', '/api/auth/reset-password', { newPassword: 'Third-password-789', token })).status, 400)
  check('old sessions end after a reset', (await g('GET', '/api/profile')).status, 401)
  check('old password refused, new one works', [(await fresh('POST', '/api/auth/sign-in/email', { email: emailOf('g'), password })).status, (await g('POST', '/api/auth/sign-in/email', { email: emailOf('g'), password: changed })).status], [401, 200])
  await g('POST', '/api/auth/delete-user', { password: changed })
  delete users.g
}

for (const name of Object.keys(users)) await users[name].call('POST', '/api/auth/delete-user', { password })
check('test accounts removed', (await db.query(`select count(*)::int n from "user" where email like $1`, [`mail-%-${stamp}@example.com`])).rows[0].n, 0)
await db.end()
console.log(`\nAll ${passed} email checks passed (stand-in email provider; no real email was sent).`)
