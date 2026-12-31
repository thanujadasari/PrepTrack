// Checks the Companion's pure reading rules without a browser: node test-detect.cjs
const assert = require('node:assert')
const d = require('./detect.js')
let passed = 0
const check = (name, fn) => { fn(); passed++; console.log('ok', name) }
const doc = (label, title) => ({ title, querySelector: () => (label === null ? null : { textContent: label }) })
const loc = (pathname) => ({ pathname })

check('Accepted on a submission page is a candidate', () => assert.deepStrictEqual(d.findAccepted(loc('/problems/two-sum/submissions/1234567/'), doc(' Accepted ', 'Two Sum - LeetCode')), { slug: 'two-sum', submissionId: '1234567', title: 'Two Sum' }))
check('Wrong Answer is not', () => assert.strictEqual(d.findAccepted(loc('/problems/two-sum/submissions/1/'), doc('Wrong Answer', 'x')), null))
check('no result label is not', () => assert.strictEqual(d.findAccepted(loc('/problems/two-sum/submissions/1/'), doc(null, 'x')), null))
check('a problem page is not', () => assert.strictEqual(d.findAccepted(loc('/problems/two-sum/'), doc('Accepted', 'x')), null))
const now = 1_800_000_000
const det = (over) => ({ timestamp: String(now - 30), statusCode: 10, question: { titleSlug: 'two-sum', title: 'Two Sum', difficulty: 'Easy' }, ...over })
check('LeetCode record confirms a fresh Accepted', () => assert.deepStrictEqual(d.confirmSubmission(det(), 'two-sum', now), { ok: true, timestamp: now - 30, title: 'Two Sum', difficulty: 'Easy' }))
check('no record (not your submission) is refused', () => assert.strictEqual(d.confirmSubmission(null, 'two-sum', now).ok, false))
check('another status is refused', () => assert.strictEqual(d.confirmSubmission(det({ statusCode: 11 }), 'two-sum', now).ok, false))
check('another problem is refused', () => assert.strictEqual(d.confirmSubmission(det({ question: { titleSlug: 'x' } }), 'two-sum', now).ok, false))
check('an old submission page only opened is refused', () => { const v = d.confirmSubmission(det({ timestamp: String(now - 7200) }), 'two-sum', now); assert.strictEqual(v.ok, false); assert.strictEqual(v.old, true) })
check('calendar: UTC days added up, zeros dropped', () => assert.deepStrictEqual(d.calendarFrom('{"1704067200": 3, "1704153600": 0}', '{"1704067200": 1}', 'not json'), { '2024-01-01': 4 }))
const lc = { matchedUser: { username: 'asha_r', profile: { ranking: 1234 }, submitStatsGlobal: { acSubmissionNum: [{ difficulty: 'All', count: 9 }, { difficulty: 'Easy', count: 5 }, { difficulty: 'Medium', count: 3 }, { difficulty: 'Hard', count: 1 }] },
  thisYear: { streak: 4, totalActiveDays: 7, submissionCalendar: '{"1704067200": 2}' }, lastYear: { streak: 9, submissionCalendar: '{}' } },
  userContestRanking: { attendedContestsCount: 2, rating: 1500.6, globalRanking: 10, totalParticipants: 100, topPercentage: 5 },
  recentAcSubmissionList: [{ title: 'Two Sum', titleSlug: 'two-sum', timestamp: '1704067200' }, { title: 'Bad', titleSlug: '../x', timestamp: '1' }] }
check('LeetCode account data shaped for PrepTrack', () => {
  const r = d.leetcodeReport(lc, 'asha_r')
  assert.deepStrictEqual(r.stats, { total: 9, easy: 5, medium: 3, hard: 1, rating: 1501, maxRating: null, rank: null })
  assert.strictEqual(r.longestStreak, 9); assert.deepStrictEqual(r.calendar, { '2024-01-01': 2 })
  assert.deepStrictEqual(r.accepted, [{ id: 'ac:two-sum:1704067200', url: 'https://leetcode.com/problems/two-sum/', title: 'Two Sum', at: '2024-01-01T00:00:00.000Z' }])
  assert.strictEqual(r.profile['Contests'], '2')
})
check('no contests: no rating, nothing invented', () => assert.strictEqual(d.leetcodeReport({ ...lc, userContestRanking: null }, 'x').stats.rating, null))
check('an unrecognised LeetCode answer stops the sync', () => assert.throws(() => d.leetcodeReport({ matchedUser: null }, 'x')))
check('solved list: only "ac" rows are accepted', () => {
  assert.deepStrictEqual(d.leetcodeSolvedPage({ questionList: { totalNum: 1, data: [{ titleSlug: 'two-sum', title: 'Two Sum', status: 'ac' }] } }).items, [{ url: 'https://leetcode.com/problems/two-sum/', title: 'Two Sum', at: null }])
  assert.throws(() => d.leetcodeSolvedPage({ questionList: { totalNum: 1, data: [{ titleSlug: 'a', status: 'notac' }] } }))
})
check('HackerRank profile data shaped for PrepTrack', () => {
  const r = d.hackerrankReport('asha', { '2026-12-01': '3', bad: '1' }, { models: [{ badge_name: 'Problem Solving', stars: 3, solved: 40 }, { badge_name: 'Java', stars: 1, solved: 2 }] },
    { models: [{ ch_slug: 'staircase', name: 'Staircase', created_at: '2026-12-01T10:00:00Z' }] })
  assert.deepStrictEqual([r.stats.total, r.stats.easy, r.calendar, r.accepted[0].url], [42, null, { '2026-12-01': 3 }, 'https://www.hackerrank.com/challenges/staircase/problem'])
})
check('CodeChef profile page shaped for PrepTrack', () => {
  const html = '<div class="rating-number">1724</div><span class="rating">3★</span><small>(Highest Rating 1801)</small><a href="/ratings/all"><strong>9876</strong></a> Global Rank'
    + '<section class="problems-solved"><h3>Total Problems Solved: 2</h3><a href="/problems/FLOW001">x</a><a href="/START1/problems/AB_C">y</a></section>'
    + '<script>var userDailySubmissionsStats = [{"date":"2026-1-5","value":2}]; var all_rating = [{"code":"S"}];</script>'
  const { report, solvedCodes } = d.codechefReport('asha', html)
  assert.deepStrictEqual([report.stats.total, report.stats.rating, report.stats.maxRating, report.calendar, report.profile['Global rank'], solvedCodes], [2, 1724, 1801, { '2026-01-05': 2 }, '9,876', ['FLOW001', 'AB_C']])
})
check('a page that is not a CodeChef profile stops the sync', () => assert.throws(() => d.codechefReport('x', '<html>login</html>')))
console.log(`${passed} detection and parsing checks passed`)
