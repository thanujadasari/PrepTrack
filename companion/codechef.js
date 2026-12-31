// CodeChef, in your browser. Reads your own profile page, as CodeChef shows it to you.
(() => {
  async function profilePage(plan) {
    const res = await fetch(`/users/${encodeURIComponent(plan.username)}`, { credentials: 'same-origin' })
    if (res.status === 404) throw new Error('CodeChef has no profile with the username saved in PrepTrack. Check it on the Connected Platforms page.')
    if (!res.ok) throw new Error(`CodeChef answered with HTTP ${res.status}. The Companion will try again later.`)
    return res.text()
  }
  const toItem = (code) => ({ url: `https://www.codechef.com/problems/${code}`, title: code, at: null })
  async function sync(plan) {
    const { report, solvedCodes } = codechefReport(plan.username, await profilePage(plan))
    const key = `codechef-known:${plan.username.toLowerCase()}`
    const known = new Set((await chrome.storage.local.get(key))[key] || [])
    // CodeChef lists solved problems without times. Problems not seen at the last sync are new solves.
    if (!plan.needsHistory) report.accepted = solvedCodes.filter((c) => !known.has(c)).slice(0, 100).map((c) => ({ id: `cc:${c}`, ...toItem(c), at: new Date().toISOString() }))
    const answer = await PT.send({ type: 'sync', platform: 'codechef', report })
    if (!answer || !answer.ok) return answer
    let imported = 0, verified = answer.verified
    if (answer.needsHistory) {
      for (let i = 0; i < solvedCodes.length || i === 0; i += 300) {
        const complete = i + 300 >= solvedCodes.length
        const h = await PT.send({ type: 'history', platform: 'codechef', username: plan.username, items: solvedCodes.slice(i, i + 300).map(toItem), complete, total: solvedCodes.length })
        if (!h || !h.ok) throw new Error(h && h.message || 'PrepTrack could not save your solved list.')
        verified += h.verified
        if (complete) break
      }
      imported = solvedCodes.length
    }
    await chrome.storage.local.set({ [key]: solvedCodes })
    return { ok: true, message: imported ? `CodeChef synced. Imported ${imported} solved problems; ${verified} roadmap problems marked solved.` : verified ? `CodeChef synced; ${verified} problems marked solved.` : '' }
  }
  // After CodeChef shows "Correct Answer", the profile is read again; the page text alone never counts.
  function watch(plan, run) {
    let done = false
    setInterval(() => {
      if (done || !/\/problems\/[A-Z0-9_]+|\/submit\//.test(location.pathname)) return
      if (/Correct Answer/.test(document.body ? document.body.innerText : '')) { done = true; setTimeout(() => run(true, false), 5000) }
    }, 1500)
  }
  PT.start('codechef', { sync, watch })
})()
