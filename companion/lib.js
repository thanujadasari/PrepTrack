// Shared by the content scripts. Talks to the Companion's background worker, which is the only part that contacts PrepTrack.
const PT = {
  send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (answer) => resolve(chrome.runtime.lastError ? { ok: false, message: 'The PrepTrack Companion was reloaded. Refresh this page.' } : answer))
      } catch { resolve({ ok: false, message: 'The PrepTrack Companion was reloaded. Refresh this page.' }) }
    })
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  toast(text, good) {
    if (!text || !document.body) return
    const box = document.createElement('div')
    box.textContent = `PrepTrack: ${text}`
    box.setAttribute('role', 'status')
    Object.assign(box.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: 2147483647, maxWidth: '380px', padding: '10px 14px',
      borderRadius: '10px', font: '13px/1.4 system-ui, sans-serif', color: '#fff', background: good ? '#5b3fd6' : '#7a2e3a', boxShadow: '0 6px 24px rgba(0,0,0,.35)' })
    document.body.appendChild(box)
    setTimeout(() => box.remove(), 7000)
  },
  /** Runs one platform's sync with a shared shape: plan, do the work, report success or the exact reason it failed. */
  async start(platform, { sync, watch }) {
    const plan = await PT.send({ type: 'plan', platform })
    if (!plan || !plan.enabled) return
    let running = null
    const run = (force, quiet) => {
      if (running) return running
      running = (async () => {
        try { const answer = await sync(plan, force); if (!quiet && answer && answer.message) PT.toast(answer.message, answer.ok); return answer || { ok: true } }
        catch (e) { const message = String(e && e.message || e).slice(0, 280); await PT.send({ type: 'failed', platform, message }); return { ok: false, message } }
        finally { running = null }
      })()
      return running
    }
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg.type === 'syncNow' && msg.platform === platform) { run(true, true).then(reply); return true }
    })
    if (plan.syncDue) run(false, true)
    if (watch) watch(plan, run)
  },
}
