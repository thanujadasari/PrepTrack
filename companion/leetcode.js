// LeetCode, in your signed-in browser. Uses LeetCode's own page requests for your own account; never reads cookies or passwords.
(() => {
  async function gql(query, variables = {}) {
    const res = await fetch('/graphql/', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) })
    if (res.status === 429) throw new Error('LeetCode asked the Companion to slow down. It will try again later.')
    if (!res.ok) throw new Error(`LeetCode answered with HTTP ${res.status}. The Companion will try again later.`)
    const json = await res.json()
    if (!json.data) throw new Error(`LeetCode refused the request${json.errors && json.errors[0] ? `: ${String(json.errors[0].message).slice(0, 120)}` : '.'}`)
    return json.data
  }
  async function signedIn(plan) {
    const me = (await gql(LC_QUERIES.me)).userStatus
    if (!me || !me.isSignedIn) throw new Error('Sign in to LeetCode in this browser so the Companion can sync your account.')
    if (plan.username && me.username.toLowerCase() !== plan.username.toLowerCase())
      throw new Error(`This browser is signed in to LeetCode as ${me.username}, but PrepTrack has ${plan.username}. Change one of them so they match.`)
    return me.username
  }
  async function importHistory(username) {
    let skip = 0
    for (let page = 0; page < 40; page++) {
      const { total, items } = leetcodeSolvedPage(await gql(LC_QUERIES.solved, { skip, limit: 100 }))
      skip += 100
      const complete = skip >= total || items.length === 0
      const answer = await PT.send({ type: 'history', platform: 'leetcode', username, items, complete, total })
      if (!answer || !answer.ok) throw new Error(answer && answer.message || 'PrepTrack could not save your solved list.')
      if (complete) return { total, verified: answer.verified }
      await PT.sleep(1200) // a gentle pace, like a person paging through the list
    }
  }
  async function sync(plan) {
    const username = await signedIn(plan)
    const year = new Date().getUTCFullYear()
    const report = leetcodeReport(await gql(LC_QUERIES.account, { username, year, lastYear: year - 1 }), username)
    const answer = await PT.send({ type: 'sync', platform: 'leetcode', report })
    if (!answer || !answer.ok) return answer
    if (answer.needsHistory) {
      const h = await importHistory(username)
      return { ok: true, message: `LeetCode synced. Imported ${h.total} solved problems from your history; ${answer.verified + h.verified} roadmap problems marked solved.` }
    }
    return { ok: true, message: answer.verified ? `LeetCode synced; ${answer.verified} problems marked solved.` : '' }
  }
  function watch(plan, run) {
    const seen = new Set()
    setInterval(async () => {
      const found = findAccepted(location, document)
      if (!found || seen.has(found.submissionId)) return
      seen.add(found.submissionId)
      try {
        const username = await signedIn(plan)
        const details = (await gql(LC_QUERIES.submission, { id: Number(found.submissionId) })).submissionDetails
        const verdict = confirmSubmission(details, found.slug, Date.now() / 1000)
        if (!verdict.ok) { if (!verdict.old) PT.toast(verdict.reason, false); return }
        const answer = await PT.send({ type: 'accepted', platform: 'leetcode', slug: found.slug, submissionId: found.submissionId,
          title: verdict.title || found.title, difficulty: verdict.difficulty, timestamp: verdict.timestamp, username })
        if (answer) PT.toast(answer.message, answer.ok)
        // Refresh totals and the calendar too, but only once PrepTrack has the report (not while it waits in the queue).
        if (answer && answer.ok && !answer.queued) setTimeout(() => run(true, true), 4000)
      } catch (e) { PT.toast(String(e.message || e), false) }
    }, 1000)
  }
  PT.start('leetcode', { sync, watch })
})()
