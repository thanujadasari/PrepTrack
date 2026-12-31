// HackerRank, in your browser. Reads the same profile data your HackerRank profile page shows.
(() => {
  async function rest(path) {
    const res = await fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' } })
    if (res.status === 404) throw new Error('HackerRank has no profile with the username saved in PrepTrack. Check it on the Connected Platforms page.')
    if (!res.ok) throw new Error(`HackerRank answered with HTTP ${res.status}. The Companion will try again later.`)
    return res.json()
  }
  const base = (plan) => `/rest/hackers/${encodeURIComponent(plan.username)}`
  async function importHistory(plan, first) {
    const items = []
    let page = first
    for (let n = 0; n < 60; n++) {
      items.push(...hackerrankSolved(page).map((s) => ({ url: s.url, title: s.title, at: s.at })))
      if (page.last_page || !page.cursor) break
      await PT.sleep(1200)
      page = await rest(`${base(plan)}/recent_challenges?limit=20&cursor=${encodeURIComponent(page.cursor)}&response_version=v2`)
    }
    let verified = 0
    for (let i = 0; i < items.length || i === 0; i += 300) {
      const chunk = items.slice(i, i + 300), complete = i + 300 >= items.length
      const answer = await PT.send({ type: 'history', platform: 'hackerrank', username: plan.username, items: chunk, complete, total: items.length })
      if (!answer || !answer.ok) throw new Error(answer && answer.message || 'PrepTrack could not save your solved list.')
      verified += answer.verified
      if (complete) break
    }
    return { total: items.length, verified }
  }
  async function sync(plan) {
    const [histories, badges, recent] = await Promise.all([rest(`${base(plan)}/submission_histories`), rest(`${base(plan)}/badges`),
      rest(`${base(plan)}/recent_challenges?limit=20&response_version=v2`)])
    const answer = await PT.send({ type: 'sync', platform: 'hackerrank', report: hackerrankReport(plan.username, histories, badges, recent) })
    if (!answer || !answer.ok) return answer
    if (answer.needsHistory) {
      const h = await importHistory(plan, recent)
      return { ok: true, message: `HackerRank synced. Imported ${h.total} solved challenges; ${answer.verified + h.verified} roadmap problems marked solved.` }
    }
    return { ok: true, message: answer.verified ? `HackerRank synced; ${answer.verified} problems marked solved.` : '' }
  }
  // After a successful submission HackerRank congratulates you; then the solved list is read again. The page text alone never counts.
  function watch(plan, run) {
    let done = false
    setInterval(() => {
      if (done || !/^\/challenges\/[a-z0-9-]+\/problem/.test(location.pathname)) return
      if (/Congratulations|You solved this challenge/i.test(document.body ? document.body.innerText : '')) { done = true; setTimeout(() => run(true, false), 3000) }
    }, 1500)
  }
  PT.start('hackerrank', { sync, watch })
})()
