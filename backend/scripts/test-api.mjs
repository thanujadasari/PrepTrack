// End-to-end API tests. "npm test" starts a test backend and runs these (scripts/run-tests.mjs).
// Creates two throwaway accounts and deletes them again at the end.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

import pg from 'pg'

const API = process.env.API ?? 'http://localhost:8787'
const ORIGIN = 'http://localhost:5173'
let passed = 0

function client() {
  const jar = new Map()
  return async function call(method, path, body, origin = ORIGIN) {
    for (;;) {
      const res = await fetch(API + path, {
        method,
        headers: { origin, 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
        body: body ? JSON.stringify(body) : undefined,
      })
      // The login rate limit is real; wait and try again.
      if (res.status === 429 && path.startsWith('/api/auth/')) { await new Promise((r) => setTimeout(r, 11000)); continue }
      for (const c of res.headers.getSetCookie()) { const [pair] = c.split(';'); const i = pair.indexOf('='); jar.set(pair.slice(0, i), pair.slice(i + 1)) }
      const text = await res.text()
      return { status: res.status, data: text ? JSON.parse(text) : null }
    }
  }
}
const check = (name, actual, expected) => { assert.deepEqual(actual, expected, name); passed++; console.log('  ok', name) }

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const stamp = Date.now(), password = 'Test-password-123'
const a = client(), b = client(), anon = client()
const emailA = `a${stamp}@example.com`, emailB = `b${stamp}@example.com`

// Every API needs a signed-in user, except sign-in itself, the health check and the extension (which needs its token).
for (const path of ['/api/profile', '/api/questions', '/api/questions/topics', '/api/platforms', '/api/analytics', '/api/revisions', '/api/roadmap', '/api/dashboard', '/api/notifications', '/api/notifications/history', '/api/companion', '/api/companion/ext/ping'])
  check(`needs sign-in: ${path}`, (await anon('GET', path)).status, 401)
check('no session before sign-in', [(await anon('GET', '/api/auth/get-session')).status, (await anon('GET', '/api/auth/get-session')).data], [200, null])
{
  // Only the frontend and the backend itself may send requests with the sign-in cookie.
  const from = async (origin) => { const r = await fetch(`${API}/api/profile`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'PUT' } }); return [r.headers.get('access-control-allow-origin'), r.headers.get('access-control-allow-credentials')] }
  check('CORS allows the frontend', await from(ORIGIN), [ORIGIN, 'true'])
  check('CORS allows the backend address', (await from(API))[0], API)
  check('CORS refuses other websites', [(await from('https://evil.example'))[0], (await from('http://localhost:5174'))[0], (await from('http://localhost:5173.evil.example'))[0]], [null, null, null])
  const signUp = (origin) => fetch(`${API}/api/auth/sign-up/email`, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify({ name: 'X', email: 'x@example.com', password: 'Test-password-123' }) }).then((r) => r.status)
  check('sign-up from another website, or without an origin, is refused', [await signUp('https://evil.example'), await signUp('null'), await signUp()], [403, 403, 403])
}
check('register A', (await a('POST', '/api/auth/sign-up/email', { name: 'Test A', email: emailA, password })).status, 200)
check('register B', (await b('POST', '/api/auth/sign-up/email', { name: 'Test B', email: emailB, password })).status, 200)
await b('PUT', '/api/profile', { experience: 'absolute_beginner' })
{
  const session = (await a('GET', '/api/auth/get-session')).data
  check('session belongs to the signed-in user and shows no password', [session.user.email, JSON.stringify(session).includes('password')], [emailA, false])
  check('same email cannot register twice', (await anon('POST', '/api/auth/sign-up/email', { name: 'Again', email: emailA, password })).status, 422)
  check('short password refused', (await anon('POST', '/api/auth/sign-up/email', { name: 'Short', email: `short${stamp}@example.com`, password: 'short' })).status, 400)
  const cookie = (await fetch(`${API}/api/auth/sign-in/email`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ email: emailA, password }) })).headers.getSetCookie().find((c) => c.includes('session_token'))
  check('session cookie cannot be read by scripts or sent from other sites', [/HttpOnly/i.test(cookie), /SameSite=Lax/i.test(cookie), /Path=\//i.test(cookie)], [true, true, true])
  // The real, signed cookie: it works, and stops working on the server the moment the user signs out.
  const signedIn = cookie.split(';')[0], as = async (method, path) => { const r = await fetch(API + path, { method, headers: { origin: ORIGIN, cookie: signedIn, 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined }); return [r.status, r.ok ? await r.json() : null] }
  check('signed in: session and profile load', [(await as('GET', '/api/auth/get-session'))[1].user.email, (await as('GET', '/api/profile'))[1].email], [emailA, emailA])
  check('a changed cookie is refused', (await fetch(`${API}/api/profile`, { headers: { cookie: signedIn.replace(/=(.{6})/, '=AAAAAA') } })).status, 401)
  check('sign out', (await as('POST', '/api/auth/sign-out'))[0], 200)
  check('after sign-out the old cookie is worthless', [(await as('GET', '/api/profile'))[0], (await as('GET', '/api/auth/get-session'))[1]], [401, null])
  check('A is still signed in on the other device', (await a('GET', '/api/profile')).status, 200)
}
check('wrong password rejected', (await anon('POST', '/api/auth/sign-in/email', { email: emailA, password: 'wrong-password' })).status, 401)
check('new user is not onboarded', (await a('GET', '/api/profile')).data.onboarded, false)
check('other origin blocked', (await a('PUT', '/api/profile', { onboarded: true }, 'https://evil.example')).status, 403)
check('bad input rejected', (await a('PUT', '/api/profile', { weeklyTarget: 0 })).status, 400)
check('finish onboarding', (await a('PUT', '/api/profile', { onboarded: true })).data.onboarded, true)

const q = { title: 'Two Sum', platform: 'leetcode', difficulty: 'Easy', status: 'Solved', topics: ['Arrays', 'My Topic'], problemUrl: 'https://leetcode.com/problems/two-sum/' }
const made = await a('POST', '/api/questions', q)
check('add question', made.status, 201)
const id = made.data.id
check('topics saved', made.data.topics, ['Arrays', 'My Topic'])
check('duplicate URL rejected', (await a('POST', '/api/questions', { ...q, problemUrl: 'https://www.leetcode.com/problems/two-sum/description/?x=1' })).status, 409)
check('script URL rejected', (await a('POST', '/api/questions', { ...q, problemUrl: 'javascript:alert(1)' })).status, 400)
check('edit question', (await a('PUT', `/api/questions/${id}`, { ...q, difficulty: 'Medium' })).data.difficulty, 'Medium')
check('search and filter', (await a('GET', '/api/questions?search=two&topic=Arrays&difficulty=Medium&platform=leetcode')).data.total, 1)
check('wildcard is literal', (await a('GET', '/api/questions?search=%25')).data.total, 0)
check('B cannot read A', (await b('GET', `/api/questions/${id}`)).status, 404)
check('B cannot edit A', (await b('PUT', `/api/questions/${id}`, q)).status, 404)
check('B cannot delete A', (await b('DELETE', `/api/questions/${id}`)).status, 404)
check('B sees nothing', (await b('GET', '/api/questions')).data.total, 0)
check('B does not see A custom topic', (await b('GET', '/api/questions/topics')).data.includes('My Topic'), false)

let list = (await a('POST', '/api/platforms', { platform: 'leetcode', username: 'someone' })).data
const lc = list.find((p) => p.platform === 'leetcode')
check('saved username is only pending', lc.status, 'pending')
const refused = await a('POST', `/api/platforms/${lc.id}/sync`)
check('LeetCode sync is refused with the reason', [refused.status, refused.data.error.includes('terms forbid scraping')], [409, true])
check('no invented statistics', (await a('GET', '/api/platforms')).data[0].total, null)
check('B cannot change A platform', (await b('PUT', `/api/platforms/${lc.id}`, { username: 'x' })).status, 404)
check('B cannot remove A platform', (await b('DELETE', `/api/platforms/${lc.id}`)).status, 404)

const today = (await a('GET', '/api/revisions')).data.today
const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
check('B cannot schedule A question', (await b('POST', '/api/revisions', { questionId: id, dueDate: tomorrow })).status, 404)
check('past date rejected', (await a('POST', '/api/revisions', { questionId: id, dueDate: '2020-01-01' })).status, 400)
const rev = (await a('POST', '/api/revisions', { questionId: id, dueDate: today })).data.id
check('moving onto a taken day is refused', (await a('PUT', `/api/revisions/${rev}`, { dueDate: tomorrow })).status, 409)
check('reschedule', (await a('PUT', `/api/revisions/${rev}`, { dueDate: addDays(today, 2) })).status, 200)
check('B cannot complete A revision', (await b('POST', `/api/revisions/${rev}/complete`)).status, 404)
check('complete', (await a('POST', `/api/revisions/${rev}/complete`)).status, 200)
check('history', (await a('GET', `/api/revisions/${rev}/history`)).data.map((h) => h.action), ['scheduled', 'rescheduled', 'completed'])

const autoRevs = (await a('GET', '/api/revisions')).data.items.filter((r) => r.title === 'Two Sum' && r.id !== rev)
check('solving schedules the default revisions', autoRevs.map((r) => r.dueDate), [1, 3, 7, 14, 30].map((n) => addDays(today, n)))
const tried = await a('POST', `/api/questions/${id}/attempts`, { solved: false, minutes: 20, note: 'Tried brute force' })
check('log an attempt', [tried.status, tried.data.attempts, tried.data.status], [201, 1, 'Solved'])
check('attempt history', (await a('GET', `/api/questions/${id}/attempts`)).data.map((x) => [x.note, x.minutes, x.solved]), [['Tried brute force', 20, false]])
check('B cannot read A attempts', (await b('GET', `/api/questions/${id}/attempts`)).status, 404)
check('B cannot add A attempts', (await b('POST', `/api/questions/${id}/attempts`, { solved: true })).status, 404)

const an = (await a('GET', '/api/analytics')).data, o = an.overview
check('analytics in one request', Object.keys(an).sort(), ['overview', 'platforms', 'revisions', 'roadmap', 'topics'])
check('totals', [o.total, o.weekTotal, o.streak.current, o.revisions.completed, o.todaySolved], [1, 1, 1, 1, 1])
check('activity', o.activity, [{ date: today, solved: 1, revised: 1 }])
check('revision performance', [an.revisions.onTime, an.revisions.late, an.revisions.rescheduled], [1, 0, 1])
check('platform counts kept apart', an.platforms.find((p) => p.platform === 'leetcode'), { platform: 'leetcode', tracked: 1, reported: null })
let d = (await a('GET', '/api/dashboard')).data
check('dashboard in one request', ['overview', 'concept', 'platforms', 'recent', 'upcoming', 'roadmap'].every((k) => k in d), true)
check('dashboard shows only added platforms', d.platforms.map((p) => p.platform), ['leetcode'])
check('recent activity', d.recent[0].title, 'Two Sum')
check('upcoming revisions', d.upcoming[0].dueDate, addDays(today, 1))
const bell = (await a('GET', '/api/notifications')).data
check('notifications', [bell.items.some((i) => i.kind === 'week'), bell.items.find((i) => i.kind === 'goal').text.startsWith("Today's goal")], [true, true])
check('B dashboard is empty', (await b('GET', '/api/dashboard')).data.overview.total, 0)
check('delete question', (await a('DELETE', `/api/questions/${id}`)).status, 204)
check('delete removes activity', (await a('GET', '/api/analytics')).data.overview.total, 0)
const ns = (await a('POST', '/api/questions', { title: 'Later', platform: 'other', difficulty: 'Easy', status: 'Not Started' })).data
const done = (await a('POST', `/api/questions/${ns.id}/attempts`, { solved: true })).data
check('solved attempt marks the question solved', [done.status, done.solvedOn, done.attempts, done.nextRevision], ['Solved', today, 1, addDays(today, 1)])
await a('DELETE', `/api/questions/${ns.id}`)

// Roadmap
check('bad interval rejected', (await a('PUT', '/api/profile', { revisionIntervals: [0] })).status, 400)
check('preferences saved', (await a('PUT', '/api/profile', { experience: 'absolute_beginner', language: 'Java', goal: 'interviews', dailyTarget: 2, revisionIntervals: [5, 2] })).data.revisionIntervals, [2, 5])
const plats = (await a('GET', '/api/platforms')).data
check('platform advice follows the learner', [plats[0].platform, plats[0].recommended, plats.length], ['hackerrank', true, 5])
let road = (await a('GET', '/api/roadmap')).data
check('22 topics', road.topics.length, 22)
check('429 curated problems', road.total, 429)
check('first topic is fundamentals', road.topics[0].id, 'fundamentals')
check('beginner starts at the first problem', road.recommended.key, 'hr-solve-me-first')
check('recommendation names the platform strength', road.recommended.platformNote.startsWith('HackerRank'), true)
const seen = new Set(), perPlatform = {}; let bad = [], core = []
const link = (p) => p.platform === 'hackerrank' ? `https://www.hackerrank.com/challenges/${p.key.slice(3)}/problem`
  : p.platform === 'codeforces' ? `https://codeforces.com/problemset/problem/${p.key.slice(3).replace(/^(\d+)(.+)$/, (_, c, i) => `${c}/${i.toUpperCase()}`)}`
    : p.platform === 'geeksforgeeks' ? `https://www.geeksforgeeks.org/problems/${p.key.slice(4)}/1`
      : p.platform === 'codechef' ? `https://www.codechef.com/problems/${p.key.slice(3).toUpperCase()}`
        : `https://leetcode.com/problems/${p.key}/`
for (const t of road.topics) {
  const topic = (await a('GET', `/api/roadmap/topics/${t.id}`)).data
  for (const q of topic.problems) {
    if (seen.has(q.key) || q.url !== link(q) || !topic.patterns.some((x) => x.name === q.pattern)) bad.push(q.key)
    if (q.order > 0 && !q.prerequisite) bad.push(q.key)
    seen.add(q.key)
    perPlatform[q.platform] = (perPlatform[q.platform] ?? 0) + 1
    if (q.importance === 'High') core.push(q.key)
  }
  if (!topic.explain.length || !topic.java || !topic.interview.length || !topic.patterns.length || !topic.mistakes.length || !topic.uses.length) bad.push(t.id)
}
check('unique keys, correct links, known patterns, full content', [seen.size, bad], [road.total, []])
check('problems on every platform', perPlatform, { leetcode: 377, hackerrank: 17, geeksforgeeks: 13, codechef: 11, codeforces: 11 })
// Every core problem has its own guide: spot-check one from each platform and the last topics.
check('162 core problems', core.length, 162)
for (const key of ['gfg-0-1-knapsack-problem0945', 'gfg-rat-in-a-maze-problem', 'word-search-ii', 'median-of-two-sorted-arrays', 'find-median-from-data-stream'])
  check(`own 11-part guide: ${key}`, ((h) => [h.specific, h.steps.length, h.solution])((await a('GET', `/api/roadmap/problems/${key}/help`)).data), [true, 11, null])
const kadane = (await a('GET', '/api/roadmap/topics/arrays')).data.problems.find((p) => p.key === 'maximum-subarray')
check('same task on GeeksforGeeks', kadane.versions, [{ platform: 'geeksforgeeks', url: 'https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1', title: "Kadane's Algorithm" }])
const first = (await a('GET', '/api/roadmap/topics/fundamentals')).data.problems
check('only the next problem is open', first.map((p) => p.state).slice(0, 3), ['next', 'locked', 'locked'])
check('locked problem cannot be changed', (await a('PUT', `/api/roadmap/problems/${first[1].key}`, { status: 'solved' })).status, 409)
check('opening a link does not solve', (await a('GET', '/api/roadmap')).data.solved, 0)
check('unknown problem', (await a('PUT', '/api/roadmap/problems/not-real', { status: 'solved' })).status, 404)
check('mark attempted', (await a('PUT', `/api/roadmap/problems/${first[0].key}`, { status: 'attempted' })).status, 200)
check('mark solved', (await a('PUT', `/api/roadmap/problems/${first[0].key}`, { status: 'solved' })).status, 200)
check('solved twice is blocked', (await a('PUT', `/api/roadmap/problems/${first[0].key}`, { status: 'solved' })).status, 409)
road = (await a('GET', '/api/roadmap')).data
check('next problem unlocks', [road.solved, road.recommended.key], [1, first[1].key])
const mine = (await a('GET', '/api/questions?search=Solve%20Me')).data
check('solved roadmap problem is in My Questions', [mine.total, mine.items[0].problemUrl, mine.items[0].status, mine.items[0].platform, mine.items[0].attempts], [1, first[0].url, 'Solved', 'hackerrank', 2])
const revs = (await a('GET', '/api/revisions')).data.items.filter((r) => r.title === 'Solve Me First')
check('revisions scheduled from my intervals', revs.map((r) => r.dueDate), [addDays(today, 2), addDays(today, 5)])
check('other user has no progress', (await b('GET', '/api/roadmap')).data.solved, 0)
check('notes saved', (await a('PUT', '/api/roadmap/problems/fizz-buzz/notes', { notes: 'Check 15 first' })).status, 200)
check('notes shown on the roadmap', (await a('GET', '/api/roadmap/topics/fundamentals')).data.problems.find((p) => p.key === 'fizz-buzz').notes, 'Check 15 first')
check('notes create an unsolved entry', (await a('GET', '/api/questions?search=Fizz')).data.items.map((x) => [x.status, x.notes]), [['Not Started', 'Check 15 first']])
for (let i = 0; i < 2; i++) await a('PUT', `/api/roadmap/problems/${first[1].key}`, { status: 'attempted', foundHard: true })
road = (await a('GET', '/api/roadmap')).data
const weak = road.weak[0]
check('weak topic has a real reason', weak.reasons[0].includes('attempted more than once'), true)
check('weak topic has a recovery plan', [weak.recovery.length >= 4, weak.recovery.at(-1).title], [true, 'Take the topic check'])
check('recommendation explains weakness', road.recommended.why.includes('needs attention'), true)
check('recovery revision adds no duplicates', (await a('POST', '/api/roadmap/topics/fundamentals/revise')).data, { added: 0, solved: 1 })
const hint = (await a('GET', '/api/roadmap/problems/fizz-buzz/help')).data
check('problem-specific help has 11 parts and hides the solution', [hint.specific, hint.steps.length, hint.steps[0].title, hint.steps[5].title, hint.steps[10].title, hint.hasSolution, hint.solution], [true, 11, 'Understand the problem', 'Brute force first', 'Interview follow-up questions', true, null])
check('other problems get topic help', (await a('GET', '/api/roadmap/problems/hr-simple-array-sum/help')).data.steps.length, 6)
check('solution only on request', (await a('GET', '/api/roadmap/problems/fizz-buzz/help?reveal=solution')).data.solution.includes('class Solution'), true)
check('no invented solution', (await a('GET', `/api/roadmap/problems/${first[1].key}/help?reveal=solution`)).data.solution, null)
// Solving the same problem in My Questions counts on the roadmap too.
const sas = { title: 'Simple Array Sum', platform: 'hackerrank', difficulty: 'Easy', status: 'Solved', problemUrl: first[1].url }
check('attempts already created the entry', (await a('POST', '/api/questions', sas)).status, 409)
const entry = (await a('GET', '/api/questions?search=Simple%20Array')).data.items[0]
check('roadmap attempts are in the history', [entry.status, entry.attempts], ['Attempted', 2])
await a('PUT', `/api/questions/${entry.id}`, { ...sas, topics: entry.topics })
road = (await a('GET', '/api/roadmap')).data
check('My Questions and roadmap agree', [road.solved, road.recommended.key, road.weak.length], [2, first[2].key, 0])
d = (await a('GET', '/api/dashboard')).data
check('dashboard knows the current topic', [d.roadmap.current.id, d.roadmap.solved], ['fundamentals', 2])
const c2 = (await a('GET', '/api/dashboard')).data.concept
check('daily concept is stable within a day', [d.concept.title, d.concept.topicId], [c2.title, c2.topicId])
check('absolute beginner gets a first-topic concept', (await b('GET', '/api/dashboard')).data.concept.topicId, 'fundamentals')
const fq = (await a('GET', '/api/roadmap/topics/fundamentals/quiz')).data
check('quiz has both parts and no answers', [fq.conceptual.length, fq.mcq.length > 0, fq.mcq.every((m) => !('answer' in m) && m.options.length >= 3)], [3, true, true])
check('impossible self-score rejected', (await a('POST', '/api/roadmap/topics/fundamentals/assessment', { knew: 9 })).status, 400)
const graded = (await a('POST', '/api/roadmap/topics/fundamentals/assessment', { knew: 1, answers: Object.fromEntries(fq.mcq.map((m) => [m.id, m.options[0]])) })).data
check('quiz is marked on the server', [graded.total, graded.correct], [3 + fq.mcq.length, 1 + graded.results.filter((r) => r.correct).length])
check('assessment shown', (await a('GET', '/api/roadmap')).data.topics[0].assessment, { correct: graded.correct, total: graded.total })
const cq = (await a('GET', '/api/roadmap/topics/complexity/quiz')).data
const key = { loops: 'O(n^2)', halving: 'O(log n)', set: 'O(n)', limit: 'O(n log n)' }
const perfect = (await a('POST', '/api/roadmap/topics/complexity/assessment', { knew: cq.conceptual.length, answers: Object.fromEntries(cq.mcq.map((m) => [m.id, key[m.id]])) })).data
check('right answers score full marks', perfect.correct, perfect.total)
check('progress kept after logging in again', [(await a('POST', '/api/auth/sign-out', {})).status, (await a('POST', '/api/auth/sign-in/email', { email: emailA, password })).status, (await a('GET', '/api/roadmap')).data.solved], [200, 200, 2])


// Platform sync, against the stand-in Codeforces API
if (existsSync('.env')) process.loadEnvFile('.env')
const db = new pg.Client({ connectionString: process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE.replace('sslmode=require', 'sslmode=require&uselibpqcompat=true') })
await db.connect()
const mock = (mode) => fetch(`http://127.0.0.1:8790/control?mode=${mode}`)
const cfOf = async (who = a) => (await who('GET', '/api/platforms')).data.find((p) => p.platform === 'codeforces')
// Waits until a sync newer than the last recorded one has finished (the scheduled job starts it in the background).
// Read the latest run before starting a sync (lastRun), so a very fast sync cannot finish before the comparison starts.
const lastRun = async () => JSON.stringify((await cfOf()).runs[0] ?? null)
const settle = async (before) => {
  for (let i = 0; i < 40; i++) { const p = await cfOf(); if (p.status !== 'syncing' && JSON.stringify(p.runs[0] ?? null) !== before) return p; await new Promise((r) => setTimeout(r, 500)) }
  throw new Error('sync did not finish')
}
// Only this test's platform is due, so leftovers from other runs in the same database cannot slow the scheduled job.
const makeDue = async (id) => (await db.query(`update connected_platforms set next_sync_at = now() + interval '1 day' where id <> $1 and next_sync_at <= now()`, [id]), db.query(`update connected_platforms set next_sync_at = now() - interval '1 minute', last_attempt_at = now() - interval '2 minutes', status = case when status = 'syncing' then 'pending' else status end where id = $1`, [id]))
let syncDone
const tick = async () => (await fetch(`${API}/__scheduled?cron=7+*+*+*+*`)).status
check('profile link is read', (await a('POST', '/api/platforms', { platform: 'leetcode', username: 'https://leetcode.com/u/asha_r/' })).data.find((p) => p.platform === 'leetcode').username, 'asha_r')
check('wrong site is refused', (await a('POST', '/api/platforms', { platform: 'leetcode', username: 'https://codeforces.com/profile/x' })).data.error, 'That link is not a LeetCode profile.')
check('bad username is refused', (await a('POST', '/api/platforms', { platform: 'codechef', username: 'a b' })).status, 400)
await a('POST', '/api/questions', { title: 'Theatre Square', platform: 'codeforces', difficulty: 'Easy', status: 'Not Started', problemUrl: 'https://codeforces.com/contest/1/problem/A' })
let cf = (await a('POST', '/api/platforms', { platform: 'codeforces', username: 'https://codeforces.com/profile/pt_cf' })).data.find((p) => p.platform === 'codeforces')
check('codeforces saved from its link', [cf.username, cf.status, cf.access.sync, cf.total], ['pt_cf', 'pending', true, null])
check('B cannot sync A platform', (await b('POST', `/api/platforms/${cf.id}/sync`)).status, 404)
syncDone = settle(await lastRun())
check('sync starts in the background', (await a('POST', `/api/platforms/${cf.id}/sync`)).status, 202)
cf = await syncDone
check('synced statistics', [cf.status, cf.total, cf.easy, cf.medium, cf.hard, cf.rating, cf.maxRating, cf.rank, cf.error], ['connected', 4, 2, 1, 1, 1234, 1301, 'pupil', null])
check('streak and calendar from accepted days', [cf.longestStreak >= 1, Object.values(cf.calendar).reduce((n, v) => n + v, 0)], [true, 5])
check('recent accepted submissions', cf.recent.map((r) => r.title), ['Hard One', 'Theatre Square', 'Boredom', 'Watermelon'])
check('sync history', [cf.runs[0].status, cf.runs[0].trigger, cf.runs[0].verified], ['ok', 'manual', 3])
check('a second manual sync waits', (await a('POST', `/api/platforms/${cf.id}/sync`)).status, 429)
road = (await a('GET', '/api/roadmap/topics/fundamentals')).data.problems.find((p) => p.key === 'cf-4a')
check('accepted submission verifies the roadmap problem', [road.state, road.verifiedBy, road.selfReported], ['solved', 'codeforces', false])
const dp = (await a('GET', '/api/roadmap/topics/dp')).data.problems.find((p) => p.key === 'delete-and-earn')
check('a version on another platform counts', [dp.state, dp.verifiedBy], ['solved', 'codeforces'])
const wm = (await a('GET', '/api/questions?search=Watermelon')).data.items[0]
check('verified entry in My Questions', [wm.status, wm.attempts], ['Solved', 1])
check('attempt records the platform', (await a('GET', `/api/questions/${wm.id}/attempts`)).data.map((x) => [x.source, x.solved]), [['platform', true]])
check('matching uses the address, contest links included', (await a('GET', '/api/questions?search=Theatre')).data.items[0].status, 'Solved')
check('unrelated problems are not added', (await a('GET', '/api/questions?search=Hard%20One')).data.total, 0)
await mock('more'); await makeDue(cf.id); syncDone = settle(await lastRun()); await tick(); cf = await syncDone
check('scheduled sync finds new solves only', [cf.runs[0].trigger, cf.runs[0].verified, cf.total], ['scheduled', 1, 5])
check('no duplicate completion', (await a('GET', `/api/questions/${wm.id}/attempts`)).data.length, 1)
check('platform history, one point a day', cf.history.map((h) => h.total), [5])
await mock('down'); await makeDue(cf.id); syncDone = settle(await lastRun()); await tick(); cf = await syncDone
check('failed sync keeps earlier numbers', [cf.status, cf.total, cf.rating, cf.runs[0].status, cf.error.includes('earlier numbers are kept')], ['sync_failed', 5, 1234, 'failed', true])
check('failure schedules a retry', cf.nextSync !== null, true)
await mock('ok')
cf = (await a('PUT', `/api/platforms/${cf.id}`, { username: 'pt_missing' })).data.find((p) => p.platform === 'codeforces')
check('new username clears old numbers', [cf.total, cf.recent.length, cf.history.length, cf.status], [null, 0, 0, 'pending'])
await db.query(`update connected_platforms set last_attempt_at = now() - interval '2 minutes' where id = $1`, [cf.id])
syncDone = settle(await lastRun()); await a('POST', `/api/platforms/${cf.id}/sync`); cf = await syncDone
check('unknown handle is reported, not retried', [cf.status, cf.error.includes('no user called'), cf.nextSync], ['sync_failed', true, null])

// LeetCode through the PrepTrack Companion (the extension's requests, made directly)
const ext = (token) => async (method, path, data) => {
  const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json', origin: 'chrome-extension://abcdefghijklmnop' }, body: data && JSON.stringify(data) })
  return { status: res.status, data: await res.json().catch(() => null), headers: res.headers }
}
check('a made-up token is refused', (await ext(`ptc_${'x'.repeat(43)}`)('GET', '/api/companion/ext/ping')).status, 401)
check('the extension needs a token', (await fetch(`${API}/api/companion/ext/ping`)).status, 401)
check('a foreign site cannot create a token', (await fetch(`${API}/api/companion/token`, { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403)
const tk = (await a('POST', '/api/companion/token')).data.token
check('token is stored only as a hash', [/^ptc_[A-Za-z0-9_-]{43}$/.test(tk), (await db.query('select 1 from companion_tokens where token_hash = $1', [tk])).rowCount], [true, 0])
const cx = ext(tk)
const pre = await fetch(`${API}/api/companion/ext/accepted`, { method: 'OPTIONS', headers: { origin: 'chrome-extension://abcdefghijklmnop', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } })
check('the extension may call from its own origin', [pre.status < 300, pre.headers.get('access-control-allow-origin')], [true, '*'])
const pong = (await cx('GET', '/api/companion/ext/ping')).data
check('ping names the learner and the accounts to sync', [pong.name, pong.platforms.leetcode.username, pong.platforms.leetcode.historyImportedAt, pong.platforms.codechef], ['Test A', 'asha_r', null, null])
await a('PUT', '/api/profile', { experience: 'intermediate' })
let hashing = (await a('GET', '/api/roadmap/topics/hashing')).data.problems
check('before: Two Sum is next, the one after is locked', [hashing[0].key, hashing[0].state, hashing[1].state], ['two-sum', 'next', 'locked'])
const caught = await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'two-sum', submissionId: '900001', title: 'Two Sum' })
check('accepted result marks the roadmap problem solved', [caught.status, caught.data.verified, caught.data.message.startsWith('Marked "Two Sum" solved')], [200, true, true])
hashing = (await a('GET', '/api/roadmap/topics/hashing')).data.problems
check('after: solved, labelled as detected, next one unlocked', [hashing[0].state, hashing[0].verifiedBy, hashing[0].verifiedVia, hashing[0].selfReported, hashing[1].state], ['solved', 'leetcode', 'companion', false, 'next'])
check('the same submission again changes nothing', (await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'two-sum', submissionId: '900001' })).data.verified, false)
check('a second accepted submission is not counted twice', (await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'two-sum', submissionId: '900002' })).data.verified, false)
const ts = (await a('GET', '/api/questions?search=Two%20Sum')).data.items.find((q) => q.title === 'Two Sum')
check('one completion in My Questions', [ts.status, ts.verifiedVia, (await a('GET', `/api/questions/${ts.id}/attempts`)).data.filter((x) => x.source === 'platform').length], ['Solved', 'companion', 1])
check('unrelated problems are only stored', [(await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'not-in-roadmap-x', submissionId: '900003' })).data.inRoadmap, (await a('GET', '/api/questions?search=not-in-roadmap')).data.total], [false, 0])
check('bad problem address is refused', (await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'Two Sum', submissionId: '1' })).status, 400)
const lcCard = (await a('GET', '/api/platforms')).data.find((p) => p.platform === 'leetcode')
check('LeetCode card shows the detected solves', [lcCard.status, lcCard.access.companion, lcCard.recent.map((r) => r.title)], ['connected', true, ['not-in-roadmap-x', 'Two Sum', 'Two Sum']])
const tkB = (await b('POST', '/api/companion/token')).data.token
check('B needs a LeetCode username first', (await ext(tkB)('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'two-sum', submissionId: '1' })).status, 409)
check('B token cannot touch A, and B is unchanged', (await b('GET', '/api/roadmap/topics/hashing')).data.problems[0].state === 'solved', false)
await db.query(`insert into platform_submissions (connected_platform_id, external_id, title, problem_url, url_key, accepted_at) select $1, 'flood' || g, 'x', 'https://leetcode.com/problems/x/', 'leetcode.com/problems/x', now() from generate_series(1, 30) g`, [lcCard.id])
check('too many reports are slowed down', (await cx('POST', '/api/companion/ext/accepted', { platform: 'leetcode', slug: 'jewels-and-stones', submissionId: '900004' })).status, 429)
await db.query(`delete from platform_submissions where connected_platform_id = $1 and external_id like 'flood%'`, [lcCard.id])
check('companion status', [(await a('GET', '/api/companion')).data.active, (await a('GET', '/api/companion')).data.recent.length], [true, 3])
// LeetCode account sync through the Companion. The requests are the extension's; the data is shaped like LeetCode's (mocked, not live).
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
const lcSync = (over = {}) => ({ username: 'asha_r', stats: { total: 412, easy: 200, medium: 180, hard: 32, rating: 1850, maxRating: null, rank: null },
  calendar: { [day(0)]: 3, [day(1)]: 2, [day(2)]: 1, [day(30)]: 4 }, longestStreak: 40, profile: { 'Contest rating': '1850', 'Site ranking': '12,345' },
  accepted: [{ id: 'ac:valid-anagram:1', url: 'https://leetcode.com/problems/valid-anagram/', title: 'Valid Anagram', at: new Date(Date.now() - 3600e3).toISOString() }], ...over })
const lcOf = async () => (await a('GET', '/api/platforms')).data.find((p) => p.platform === 'leetcode')
check('only the account saved in PrepTrack may sync', (await cx('POST', '/api/companion/ext/sync/leetcode', lcSync({ username: 'someone_else' }))).status, 409)
const s1 = await cx('POST', '/api/companion/ext/sync/leetcode', lcSync())
check('account sync saved', [s1.status, s1.data.verified, s1.data.needsHistory], [200, 1, true])
let lcNow = await lcOf()
check('LeetCode numbers from the account sync', [lcNow.total, lcNow.easy, lcNow.medium, lcNow.hard, lcNow.rating, lcNow.longestStreak, lcNow.syncSource, lcNow.status, lcNow.runs[0].trigger, lcNow.profile['Contest rating']],
  [412, 200, 180, 32, 1850, 40, 'companion', 'connected', 'companion', '1850'])
check('streak and calendar from LeetCode', [lcNow.currentStreak >= 2, Object.keys(lcNow.calendar).length, lcNow.history.length], [true, 4, 1])
const anagram = (await a('GET', '/api/questions?search=Valid%20Anagram')).data.items.find((q) => q.title === 'Valid Anagram')
check('recent solve marked solved, labelled as detected', [anagram.status, anagram.verifiedVia], ['Solved', 'companion'])
const s2 = await cx('POST', '/api/companion/ext/sync/leetcode', lcSync({ accepted: [{ ...lcSync().accepted[0], id: 'ac:valid-anagram:2', at: new Date(Date.now() - 3540e3).toISOString() }] }))
check('the same solve in the next sync is not counted again', [s2.data.added, s2.data.verified,
  (await db.query(`select count(*)::int n from platform_submissions where url_key = 'leetcode.com/problems/valid-anagram' and connected_platform_id = $1`, [lcNow.id])).rows[0].n], [0, 0, 1])
const oldSolve = await cx('POST', '/api/companion/ext/sync/leetcode', lcSync({ accepted: [{ id: 'ac:contains-duplicate:9', url: 'https://leetcode.com/problems/contains-duplicate/', title: 'Contains Duplicate', at: new Date(Date.now() - 10 * 864e5).toISOString() }] }))
const dup = (await a('GET', '/api/questions?search=Contains%20Duplicate')).data.items.find((q) => q.title === 'Contains Duplicate')
check('a solve from 10 days ago counts as history, with no revisions', [oldSolve.data.verified, dup.verifiedVia, dup.solvedOn,
  (await db.query('select count(*)::int n from question_revisions where question_id = $1', [dup.id])).rows[0].n], [1, 'history', day(10), 0])
const h1 = await cx('POST', '/api/companion/ext/history/leetcode', { username: 'asha_r', complete: false, total: 3, items: [
  { url: 'https://leetcode.com/problems/jewels-and-stones/', title: 'Jewels and Stones', at: null }, { url: 'https://leetcode.com/problems/not-a-roadmap-problem-1/', title: 'Elsewhere Problem', at: null }] })
const h2 = await cx('POST', '/api/companion/ext/history/leetcode', { username: 'asha_r', complete: true, total: 3, items: [{ url: 'https://leetcode.com/problems/valid-anagram/', title: 'Valid Anagram', at: null }] })
check('history import marks roadmap problems once', [h1.status, h1.data.verified, h2.data.verified], [200, 1, 0])
lcNow = await lcOf()
check('history import recorded', [!!lcNow.historyImportedAt, lcNow.historyCount], [true, 3])
check('the extension learns the import is done', !!(await cx('GET', '/api/companion/ext/ping')).data.platforms.leetcode.historyImportedAt, true)
check('past solves outside the roadmap stay out of My Questions', (await a('GET', '/api/questions?search=Elsewhere')).data.total, 0)
check('past solve labelled as history', (await a('GET', '/api/questions?search=Jewels')).data.items.find((q) => q.title === 'Jewels and Stones').verifiedVia, 'history')
await cx('POST', '/api/companion/ext/failed/leetcode', { message: 'Sign in to LeetCode in this browser so the Companion can sync your account.' })
lcNow = await lcOf()
check('a failed sync keeps the numbers and says why', [lcNow.status, lcNow.error, lcNow.total], ['sync_failed', 'Sign in to LeetCode in this browser so the Companion can sync your account.', 412])
await cx('POST', '/api/companion/ext/sync/leetcode', lcSync({ accepted: [] }))
lcNow = await lcOf()
check('the next good sync clears the error', [lcNow.status, lcNow.error], ['connected', null])
check('foreign addresses are refused', (await cx('POST', '/api/companion/ext/sync/leetcode', lcSync({ accepted: [{ id: 'x', url: 'https://evil.example/problems/a/', title: 'x', at: new Date().toISOString() }] }))).status, 400)
check('GeeksforGeeks is not synced by the Companion', (await cx('POST', '/api/companion/ext/sync/geeksforgeeks', lcSync())).status, 404)
await db.query(`insert into platform_sync_runs (connected_platform_id, trigger, status) select $1, 'companion', 'ok' from generate_series(1, 12)`, [lcNow.id])
check('too many syncs are slowed down', (await cx('POST', '/api/companion/ext/sync/leetcode', lcSync())).status, 429)
await db.query(`delete from platform_sync_runs where connected_platform_id = $1 and trigger = 'companion' and finished_at is null and status = 'ok'`, [lcNow.id])

// HackerRank and CodeChef through the Companion (mocked data, same shape the extension sends)
const hrReport = (accepted) => ({ username: 'asha_hr', stats: { total: 57, easy: null, medium: null, hard: null, rating: null, maxRating: null, rank: null },
  calendar: { [day(0)]: 2 }, longestStreak: null, profile: { 'Problem Solving': '3 stars, 40 solved' }, accepted })
check('HackerRank needs its username first', (await cx('POST', '/api/companion/ext/sync/hackerrank', hrReport([]))).status, 409)
await a('POST', '/api/platforms', { platform: 'hackerrank', username: 'asha_hr' })
const hrSync = await cx('POST', '/api/companion/ext/sync/hackerrank', hrReport([{ id: 'hr:solve-me-first', url: 'https://www.hackerrank.com/challenges/solve-me-first/problem', title: 'Solve Me First', at: new Date(Date.now() - 600e3).toISOString() }]))
const hrNow = (await a('GET', '/api/platforms')).data.find((p) => p.platform === 'hackerrank')
check('HackerRank sync verifies its roadmap problem', [hrSync.status, hrSync.data.verified, hrNow.total, hrNow.easy, hrNow.syncSource, hrNow.currentStreak], [200, 1, 57, null, 'companion', 1])
await a('POST', '/api/platforms', { platform: 'codechef', username: 'asha_cc' })
const ccHist = await cx('POST', '/api/companion/ext/history/codechef', { username: 'asha_cc', complete: true, total: 1, items: [{ url: 'https://www.codechef.com/problems/FLOW001', title: 'FLOW001', at: null }] })
check('the CodeChef version of an already solved problem is not counted twice', [ccHist.status, ccHist.data.verified], [200, 0])
check('one roadmap completion for that problem', (await a('GET', '/api/roadmap')).data.solved >= 1, true)
check('CodeChef rejects LeetCode addresses', (await cx('POST', '/api/companion/ext/history/codechef', { username: 'asha_cc', complete: true, total: 1, items: [{ url: 'https://leetcode.com/problems/two-sum/', title: 'x', at: null }] })).status, 400)

await a('DELETE', '/api/companion/token')
check('turned off means refused', (await cx('GET', '/api/companion/ext/ping')).status, 401)

// Email reminders, through the hourly job
const tz = (await a('GET', '/api/profile')).data.timeZone
const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
await a('POST', '/api/revisions', { questionId: wm.id, dueDate: today })
check('reminder preferences saved', (await a('PUT', '/api/profile', { emailUpcoming: true, emailOverdue: true, emailDailyGoal: true, reminderHour: hour })).data.emailUpcoming, true)
check('hour is validated', (await a('PUT', '/api/profile', { reminderHour: 24 })).status, 400)
await tick()
let sent = []
for (let i = 0; i < 20 && !sent.length; i++) { await new Promise((r) => setTimeout(r, 500)); sent = (await a('GET', '/api/notifications/history')).data }
check('reminder recorded honestly without a provider', [sent.some((d) => d.kind === 'upcoming_revision'), sent.every((d) => d.status === 'skipped' || d.status === 'failed'), sent.every((d) => d.detail)], [true, true, true])
await tick(); await new Promise((r) => setTimeout(r, 1500))
check('no duplicate reminders', (await a('GET', '/api/notifications/history')).data.length, sent.length)
check('reminders off means none', (await b('GET', '/api/notifications/history')).data.length, 0)
await db.end()

check('reset request', (await anon('POST', '/api/auth/request-password-reset', { email: emailA, redirectTo: `${ORIGIN}/reset-password` })).status, 200)
check('logout', (await b('POST', '/api/auth/sign-out', {})).status, 200)
check('logged out user blocked', (await b('GET', '/api/profile')).status, 401)
check('login again', (await b('POST', '/api/auth/sign-in/email', { email: emailB, password })).status, 200)
for (const user of [a, b]) check('delete account', (await user('POST', '/api/auth/delete-user', { password })).status, 200)
check('deleted session is dead', (await a('GET', '/api/profile')).status, 401)
console.log(`\nAll ${passed} checks passed.`)
