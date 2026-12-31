// A local stand-in for the Codeforces API, used only by the tests.
// Responses follow the documented shape of https://codeforces.com/apiHelp (user.info and user.status).
import { createServer } from 'node:http'

const now = Math.floor(Date.now() / 1000), day = 86400
const sub = (id, contestId, index, name, rating, verdict, ago) =>
  ({ id, contestId, creationTimeSeconds: now - ago, relativeTimeSeconds: 2147483647, problem: { contestId, index, name, type: 'PROGRAMMING', rating, tags: [] },
    author: { contestId, members: [{ handle: 'pt_cf' }], participantType: 'PRACTICE', ghost: false, startTimeSeconds: now - ago },
    programmingLanguage: 'Java 21', verdict, testset: 'TESTS', passedTestCount: 10, timeConsumedMillis: 46, memoryConsumedBytes: 0 })
const base = [
  sub(1006, 1500, 'B', 'Hard One', 2100, 'OK', 1 * day),
  sub(1005, 1, 'A', 'Theatre Square', 1000, 'OK', 2 * day),
  sub(1004, 455, 'A', 'Boredom', 1500, 'OK', 2 * day),
  sub(1003, 71, 'A', 'Way Too Long Words', 800, 'WRONG_ANSWER', 3 * day),
  sub(1002, 4, 'A', 'Watermelon', 800, 'OK', 3 * day),
  sub(1001, 4, 'A', 'Watermelon', 800, 'OK', 4 * day),
]
let mode = 'ok'
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }

export function startMock(port = 8790) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/control') { mode = url.searchParams.get('mode'); return json(res, 200, { mode }) }
    if (mode === 'down') { res.writeHead(503); return res.end('Service Unavailable') }
    const handle = url.searchParams.get('handles') ?? url.searchParams.get('handle')
    if (handle !== 'pt_cf') return json(res, 400, { status: 'FAILED', comment: `handles: User with handle ${handle} not found` })
    if (url.pathname === '/api/user.info')
      return json(res, 200, { status: 'OK', result: [{ handle: 'pt_cf', rating: 1234, maxRating: 1301, rank: 'pupil', maxRank: 'pupil', organization: 'Test College', contribution: 0 }] })
    if (url.pathname === '/api/user.status') {
      const more = mode === 'more' ? [sub(1007, 231, 'A', 'Team', 800, 'OK', 600)] : []
      return json(res, 200, { status: 'OK', result: [...more, ...base] })
    }
    json(res, 404, { status: 'FAILED', comment: 'Unknown method' })
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}
