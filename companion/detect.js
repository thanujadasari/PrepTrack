// Pure functions: they read what a platform returned and shape it for PrepTrack. No requests, no storage.
// Loaded as a content script and also by the Node tests (module.exports at the bottom).

// ---------- LeetCode ----------

// The queries, as used by maintained open-source LeetCode tools (leetcode-query, alfa-leetcode-api, LeetHub 2.0).
const LC_QUERIES = {
  me: 'query preptrackMe { userStatus { isSignedIn username } }',
  account: `query preptrackAccount($username: String!, $year: Int!, $lastYear: Int!) {
  matchedUser(username: $username) {
    username
    profile { ranking }
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    thisYear: userCalendar(year: $year) { streak totalActiveDays submissionCalendar }
    lastYear: userCalendar(year: $lastYear) { streak totalActiveDays submissionCalendar }
  }
  userContestRanking(username: $username) { attendedContestsCount rating globalRanking totalParticipants topPercentage }
  recentAcSubmissionList(username: $username, limit: 20) { title titleSlug timestamp }
}`,
  solved: `query preptrackSolved($skip: Int!, $limit: Int!) {
  questionList(categorySlug: "", limit: $limit, skip: $skip, filters: { status: AC }) { totalNum data { titleSlug title difficulty status } }
}`,
  submission: `query preptrackSubmission($id: Int!) {
  submissionDetails(submissionId: $id) { timestamp statusCode question { titleSlug title difficulty } }
}`,
}
const LC_ACCEPTED = 10 // LeetCode's status code for Accepted

/** The submission page after Submit: /problems/<slug>/submissions/<number>/ with the result label reading exactly "Accepted". */
function findAccepted(loc, doc) {
  const match = loc.pathname.match(/^\/problems\/([a-z0-9-]+)\/submissions\/(\d+)\/?$/)
  if (!match) return null
  const label = doc.querySelector('[data-e2e-locator="submission-result"]')
  if (!label || label.textContent.trim() !== 'Accepted') return null
  const title = (doc.title || '').split(' - ')[0].trim()
  return { slug: match[1], submissionId: match[2], title: title || undefined }
}

/**
 * LeetCode's own record of a submission decides. It must be Accepted, for the problem on the page, and recent:
 * opening an old submission page never counts as solving it now (old solves come in through the history import).
 */
function confirmSubmission(details, slug, nowSeconds, maxAgeSeconds = 1800) {
  if (!details || !details.question) return { ok: false, reason: 'LeetCode did not return this submission for the signed-in account.' }
  if (details.statusCode !== LC_ACCEPTED) return { ok: false, reason: 'LeetCode does not list this submission as Accepted.' }
  if (details.question.titleSlug !== slug) return { ok: false, reason: 'The submission belongs to a different problem.' }
  const at = Number(details.timestamp)
  if (!Number.isFinite(at) || nowSeconds - at > maxAgeSeconds) return { ok: false, reason: 'This is an older submission. Older solves are added by the account sync.', old: true }
  const difficulty = ['Easy', 'Medium', 'Hard'].includes(details.question.difficulty) ? details.question.difficulty : undefined
  return { ok: true, timestamp: at, title: details.question.title, difficulty }
}

/** LeetCode's calendar is a JSON string of {unix seconds at UTC midnight: submissions}. */
function utcDay(seconds) { return new Date(seconds * 1000).toISOString().slice(0, 10) }
function calendarFrom(...jsonStrings) {
  const out = {}
  for (const raw of jsonStrings) {
    if (!raw) continue
    let parsed
    try { parsed = JSON.parse(raw) } catch { continue }
    for (const [ts, n] of Object.entries(parsed)) {
      const count = Number(n), sec = Number(ts)
      if (Number.isFinite(sec) && count > 0) out[utcDay(sec)] = (out[utcDay(sec)] || 0) + count
    }
  }
  return out
}

/** Shapes LeetCode's account data for PrepTrack. Throws when the answer is not what LeetCode normally sends. */
function leetcodeReport(data, username) {
  const u = data && data.matchedUser
  if (!u || !u.submitStatsGlobal || !Array.isArray(u.submitStatsGlobal.acSubmissionNum)) throw new Error('LeetCode sent an answer PrepTrack does not recognise. It may have changed; the Companion needs an update.')
  const num = (d) => { const row = u.submitStatsGlobal.acSubmissionNum.find((x) => x.difficulty === d); return row ? Number(row.count) : null }
  const contest = data.userContestRanking
  const profile = {}
  if (u.profile && u.profile.ranking) profile['Site ranking'] = Number(u.profile.ranking).toLocaleString('en-US')
  if (contest && contest.attendedContestsCount) {
    if (contest.globalRanking) profile['Contest global rank'] = `${Number(contest.globalRanking).toLocaleString('en-US')}${contest.totalParticipants ? ` of ${Number(contest.totalParticipants).toLocaleString('en-US')}` : ''}`
    if (contest.topPercentage != null) profile['Top'] = `${Number(contest.topPercentage).toFixed(1)}%`
    profile['Contests'] = String(contest.attendedContestsCount)
  }
  const thisYear = u.thisYear || {}, lastYear = u.lastYear || {}
  const reported = [thisYear.streak, lastYear.streak].filter((s) => Number.isFinite(s))
  if (thisYear.totalActiveDays != null) profile['Active days this year'] = String(thisYear.totalActiveDays)
  return {
    username: u.username || username,
    stats: { total: num('All'), easy: num('Easy'), medium: num('Medium'), hard: num('Hard'),
      rating: contest && contest.attendedContestsCount ? Math.round(contest.rating) : null, maxRating: null, rank: null },
    calendar: calendarFrom(thisYear.submissionCalendar, lastYear.submissionCalendar),
    longestStreak: reported.length ? Math.max(...reported) : null,
    profile: Object.keys(profile).length ? profile : null,
    accepted: (data.recentAcSubmissionList || []).filter((s) => /^[a-z0-9-]+$/.test(s.titleSlug)).map((s) => ({
      id: `ac:${s.titleSlug}:${s.timestamp}`, url: `https://leetcode.com/problems/${s.titleSlug}/`, title: s.title, at: new Date(Number(s.timestamp) * 1000).toISOString(),
    })),
  }
}

/** One page of the solved list. Every row must really be solved ("ac"); otherwise nothing is imported. */
function leetcodeSolvedPage(data) {
  const list = data && data.questionList
  if (!list || !Array.isArray(list.data)) throw new Error('LeetCode did not return your solved list. It may have changed; the Companion needs an update.')
  if (list.data.some((q) => q.status !== 'ac')) throw new Error('LeetCode returned problems that are not marked solved, so nothing was imported.')
  return { total: Number(list.totalNum), items: list.data.filter((q) => /^[a-z0-9-]+$/.test(q.titleSlug)).map((q) => ({ url: `https://leetcode.com/problems/${q.titleSlug}/`, title: q.title, at: null })) }
}

// ---------- HackerRank ----------
// Its profile page reads /rest/hackers/<name>/submission_histories, /badges and /recent_challenges. The Companion reads the same.

function hackerrankReport(username, histories, badges, recent) {
  if (!histories || typeof histories !== 'object' || Array.isArray(histories)) throw new Error('HackerRank sent an activity calendar PrepTrack does not recognise.')
  const calendar = {}
  for (const [day, n] of Object.entries(histories)) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number(n) > 0) calendar[day] = Number(n)
  const models = (badges && Array.isArray(badges.models)) ? badges.models : []
  const solved = models.reduce((sum, b) => sum + (Number(b.solved) || 0), 0)
  const profile = {}
  for (const b of models.slice(0, 6)) if (b.badge_name) profile[b.badge_name] = `${b.stars || 0} star${b.stars === 1 ? '' : 's'}, ${b.solved || 0} solved`
  return {
    username,
    stats: { total: models.length ? solved : null, easy: null, medium: null, hard: null, rating: null, maxRating: null, rank: null },
    calendar, longestStreak: null, profile: Object.keys(profile).length ? profile : null,
    accepted: hackerrankSolved(recent).slice(0, 20).map((s) => ({ id: `hr:${s.slug}`, url: s.url, title: s.title, at: s.at })),
  }
}
/** Solved challenges from /recent_challenges (newest first). */
function hackerrankSolved(recent) {
  const models = recent && Array.isArray(recent.models) ? recent.models : null
  if (!models) throw new Error('HackerRank sent a solved list PrepTrack does not recognise.')
  return models.filter((m) => /^[a-z0-9-]+$/.test(m.ch_slug || '') && m.created_at).map((m) => ({
    slug: m.ch_slug, title: m.name || m.ch_slug, url: `https://www.hackerrank.com/challenges/${m.ch_slug}/problem`, at: new Date(m.created_at).toISOString(),
  }))
}

// ---------- CodeChef ----------
// Reads the learner's own profile page, as CodeChef shows it. Same fields as the maintained Codechef-API project.

function codechefReport(username, html) {
  const text = (re) => { const m = html.match(re); return m ? m[1].trim() : null }
  const rating = text(/class="rating-number"[^>]*>\s*(\d+)/)
  const solved = text(/Total Problems Solved:\s*(\d+)/)
  if (rating === null && solved === null) throw new Error('This CodeChef profile page does not look like one PrepTrack can read. CodeChef may have changed it.')
  const json = (name) => { const m = html.match(new RegExp(`var ${name}\\s*=\\s*(\\[[\\s\\S]*?\\]);`)); if (!m) return null; try { return JSON.parse(m[1]) } catch { return null } }
  const calendar = {}
  for (const d of json('userDailySubmissionsStats') || []) {
    const m = String(d.date || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
    if (m && Number(d.value) > 0) calendar[`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`] = Number(d.value)
  }
  const contests = json('all_rating')
  const highest = text(/Highest Rating\s*(\d+)/)
  const stars = text(/class="rating"[^>]*>\s*(\d)\s*★/)
  const global = text(/<strong>\s*(\d+)\s*<\/strong>\s*<\/a>\s*Global Rank/), country = text(/<strong>\s*(\d+)\s*<\/strong>\s*<\/a>\s*Country Rank/)
  const profile = {}
  if (stars) profile['Stars'] = `${stars}★`
  if (global) profile['Global rank'] = Number(global).toLocaleString('en-US')
  if (country) profile['Country rank'] = Number(country).toLocaleString('en-US')
  if (contests) profile['Contests'] = String(contests.length)
  return {
    report: {
      username,
      stats: { total: solved !== null ? Number(solved) : null, easy: null, medium: null, hard: null,
        rating: rating !== null ? Number(rating) : null, maxRating: highest !== null ? Number(highest) : null, rank: stars ? `${stars} star` : null },
      calendar, longestStreak: null, profile: Object.keys(profile).length ? profile : null, accepted: [],
    },
    solvedCodes: codechefSolvedCodes(html),
  }
}
/** Problem codes linked from the "problems solved" part of the profile page, if CodeChef shows them. */
function codechefSolvedCodes(html) {
  const start = html.search(/problems-solved/)
  if (start < 0) return []
  const part = html.slice(start, start + 200000)
  const codes = new Set()
  for (const m of part.matchAll(/href="(?:\/[A-Z0-9_]+)?\/problems\/([A-Z0-9_]{2,40})"/g)) codes.add(m[1])
  return [...codes]
}

if (typeof module !== 'undefined') module.exports = { LC_QUERIES, findAccepted, confirmSubmission, calendarFrom, leetcodeReport, leetcodeSolvedPage, hackerrankReport, hackerrankSolved, codechefReport, codechefSolvedCodes }
