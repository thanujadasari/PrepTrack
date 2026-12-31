// The only part of the Companion that talks to PrepTrack. Content scripts on each platform hand it what they read.
// Failed deliveries wait in a queue and are retried with growing gaps; PrepTrack ignores repeats, so retrying is safe.

const PLATFORMS = { leetcode: 'https://leetcode.com/problemset/', hackerrank: 'https://www.hackerrank.com/dashboard', codechef: 'https://www.codechef.com/' }
const SYNC_EVERY_MIN = 30          // visiting a platform syncs it at most this often
const REFRESH_EVERY_MIN = 360      // open platform tabs are refreshed this often
const FAILURE_REPORT_EVERY_MIN = 60
const QUEUE_KEEP_DAYS = 7

const local = chrome.storage.local, session = chrome.storage.session || chrome.storage.local
const get = async (key, fallback) => ((await local.get(key))[key] ?? fallback)
const set = (key, value) => local.set({ [key]: value })

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('retry', { periodInMinutes: 1 })
  chrome.alarms.create('refresh', { periodInMinutes: REFRESH_EVERY_MIN })
})
// Alarms survive restarts, but make sure both exist (for example after the extension was reloaded).
for (const [name, periodInMinutes] of [['retry', 1], ['refresh', REFRESH_EVERY_MIN]]) chrome.alarms.get(name, (a) => { if (!a) chrome.alarms.create(name, { periodInMinutes }) })

async function config() {
  const { appUrl, token, disabled } = await local.get(['appUrl', 'token', 'disabled'])
  return { appUrl: appUrl ? appUrl.replace(/\/$/, '') : '', token: token || '', disabled: disabled || {} }
}

/** One request to PrepTrack. Network errors, 429 and 5xx answers are worth retrying; other refusals are final. */
async function call(path, body, target) {
  const { appUrl, token } = target || await config()
  if (!appUrl || !token) return { ok: false, final: true, message: 'Connect the Companion first: open PrepTrack, go to Settings, and click Connect the Companion.' }
  let res
  try {
    res = await fetch(`${appUrl}/api/companion/ext/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    })
  } catch {
    return { ok: false, retry: true, message: `Could not reach PrepTrack at ${appUrl}. The Companion will try again.` }
  }
  const data = await res.json().catch(() => ({}))
  if (res.ok) return { ok: true, ...data }
  return { ok: false, retry: res.status === 429 || res.status >= 500, final: res.status < 500 && res.status !== 429, status: res.status, message: data.error || `PrepTrack answered with HTTP ${res.status}.` }
}

/** Sends now; if that fails for a passing reason, keeps it (one entry per key) and retries later. */
async function deliver(key, path, body) {
  const answer = await call(path, body)
  if (answer.ok || !answer.retry) { if (answer.ok) await dropFromQueue(key); return answer }
  const queue = await get('queue', [])
  const kept = queue.filter((q) => q.key !== key)
  kept.push({ key, path, body, tries: 0, nextAt: Date.now() + 60_000, firstAt: Date.now(), lastError: answer.message })
  await set('queue', kept)
  return { ...answer, queued: true, message: `${answer.message} Saved; it will be sent when PrepTrack is reachable.` }
}
async function dropFromQueue(key) { const queue = await get('queue', []); if (queue.some((q) => q.key === key)) await set('queue', queue.filter((q) => q.key !== key)) }

async function retryQueue() {
  const queue = await get('queue', [])
  if (!queue.length) return
  const now = Date.now(), kept = []
  for (const item of queue) {
    if (now - item.firstAt > QUEUE_KEEP_DAYS * 864e5) continue // too old to matter
    if (item.nextAt > now) { kept.push(item); continue }
    const answer = await call(item.path, item.body)
    if (answer.ok || answer.final) continue
    const tries = item.tries + 1
    kept.push({ ...item, tries, nextAt: now + Math.min(60, 2 ** tries) * 60_000, lastError: answer.message })
  }
  await set('queue', kept)
}

// What PrepTrack knows about the learner (usernames, whether history was imported), cached for ten minutes.
async function ping(force) {
  const cached = await get('ping', null)
  if (!force && cached && Date.now() - cached.at < 10 * 60_000) return cached.data
  const answer = await call('ping')
  if (!answer.ok) return null
  await set('ping', { at: Date.now(), data: answer })
  return answer
}

async function rememberTab(platform, tabId) {
  if (tabId === undefined) return
  const tabs = (await session.get('tabs')).tabs || {}
  tabs[platform] = [...new Set([...(tabs[platform] || []), tabId])].slice(-5)
  await session.set({ tabs })
}
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const tabs = (await session.get('tabs')).tabs || {}
  for (const p of Object.keys(tabs)) tabs[p] = tabs[p].filter((id) => id !== tabId)
  await session.set({ tabs })
})

async function lastSync(platform) { return (await get('lastSync', {}))[platform] || null }
async function noteSync(platform, result) { const all = await get('lastSync', {}); all[platform] = { at: Date.now(), ...result }; await set('lastSync', all) }

async function onMessage(msg, sender) {
  const platform = msg.platform
  switch (msg.type) {
    case 'plan': {
      const { appUrl, token, disabled } = await config()
      if (!appUrl || !token || disabled[platform]) return { enabled: false }
      const info = await ping(false)
      const mine = info && info.platforms && info.platforms[platform]
      if (!mine) return { enabled: false }
      await rememberTab(platform, sender.tab && sender.tab.id)
      const last = await lastSync(platform)
      return { enabled: true, username: mine.username, needsHistory: !mine.historyImportedAt,
        syncDue: !last || !last.ok || Date.now() - last.at > SYNC_EVERY_MIN * 60_000 }
    }
    case 'sync': {
      const answer = await deliver(`sync:${platform}`, `sync/${platform}`, msg.report)
      await noteSync(platform, { ok: answer.ok, message: answer.ok ? 'Synced' : answer.message })
      if (answer.ok && answer.needsHistory) await set('ping', null) // ask PrepTrack again after the import
      return answer
    }
    case 'history': {
      // Pages are sent in order and not queued: if one fails, the whole import runs again at the next sync.
      const answer = await call(`history/${platform}`, { username: msg.username, items: msg.items, complete: msg.complete, total: msg.total })
      if (answer.ok && msg.complete) await set('ping', null)
      return answer
    }
    case 'failed': {
      await noteSync(platform, { ok: false, message: msg.message })
      const sent = await get('failureSent', {})
      if (sent[platform] && Date.now() - sent[platform] < FAILURE_REPORT_EVERY_MIN * 60_000) return { ok: true }
      sent[platform] = Date.now(); await set('failureSent', sent)
      return deliver(`failed:${platform}`, `failed/${platform}`, { message: msg.message })
    }
    case 'accepted': {
      const { type: _t, platform: p, ...rest } = msg
      return deliver(`accepted:${msg.submissionId}`, 'accepted', { platform: p, ...rest })
    }
    case 'ping': return call('ping')
    case 'pendingConnect':
    case 'answerConnect': {
      // Only the Companion's own options page may see or answer a connection request.
      if (!sender.url || !sender.url.startsWith(chrome.runtime.getURL('options.html'))) return { ok: false, message: 'Not allowed.' }
      const pending = await pendingConnect()
      if (msg.type === 'pendingConnect') return pending ? { origin: pending.origin, name: pending.name } : null
      await session.remove('pending')
      if (!pending) return { ok: false, message: 'That request has expired. Click Connect the Companion in PrepTrack again.' }
      if (!msg.accept) return { ok: true, message: 'Cancelled. Nothing was changed.' }
      await local.set({ appUrl: pending.origin, token: pending.token, name: pending.name, ping: null, lastSync: {}, queue: [] })
      return { ok: true, message: `Connected to ${pending.origin} as ${pending.name}. You can close this tab and go back to PrepTrack.` }
    }
    case 'status': return status()
    case 'syncNow': return syncNow(platform)
  }
}

async function status() {
  const { appUrl, token, disabled } = await config()
  return { configured: !!(appUrl && token), appUrl, disabled, lastSync: await get('lastSync', {}), queued: (await get('queue', [])).length, version: chrome.runtime.getManifest().version }
}

/** Syncs a platform now: in an open tab of it, or in a background tab that closes when done. */
async function syncNow(platform) {
  if (!PLATFORMS[platform]) return { ok: false, message: 'The Companion does not sync that platform.' }
  const tabs = ((await session.get('tabs')).tabs || {})[platform] || []
  for (const tabId of tabs) {
    try { const answer = await chrome.tabs.sendMessage(tabId, { type: 'syncNow', platform }); if (answer) return answer } catch { /* tab gone */ }
  }
  const tab = await chrome.tabs.create({ url: PLATFORMS[platform], active: false })
  try {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000))
      try { const answer = await chrome.tabs.sendMessage(tab.id, { type: 'syncNow', platform }); if (answer) return answer } catch { /* still loading */ }
    }
    return { ok: false, message: 'The platform page did not finish loading. Try again.' }
  } finally { chrome.tabs.remove(tab.id).catch(() => {}) }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => { onMessage(msg, sender).then(reply, (e) => reply({ ok: false, message: String(e && e.message || e) })); return true })

// Pages on the addresses listed in manifest.json (localhost and workers.dev) can talk to the Companion. Any site there
// could, not only PrepTrack, so a site can only ASK to connect: the learner confirms it in the Companion's own tab.
// Until then, and for every other site, nothing changes and nothing about the learner is shared.
const PENDING_MIN = 10
async function requestConnect(origin, token) {
  if (!/^ptc_[A-Za-z0-9_-]{40,60}$/.test(token || '')) return { ok: false, message: 'That is not a Companion token.' }
  const check = await call('ping', undefined, { appUrl: origin, token })
  if (!check.ok) return { ok: false, message: check.message }
  const { appUrl } = await config()
  if (appUrl === origin) { await local.set({ token, ping: null, name: check.name }); return { ok: true, name: check.name } } // already trusted: new token only
  await session.set({ pending: { origin, token, name: check.name, at: Date.now() } })
  await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#confirm') })
  return { ok: false, pending: true, message: 'Confirm the connection in the PrepTrack Companion tab that just opened.' }
}
async function pendingConnect() {
  const { pending } = await session.get('pending')
  if (!pending || Date.now() - pending.at > PENDING_MIN * 60_000) return null
  return pending
}

chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  (async () => {
    const sameApp = !!sender.origin && (await config()).appUrl === sender.origin
    if (msg.type === 'hello') {
      const pending = await pendingConnect()
      const basic = { installed: true, version: chrome.runtime.getManifest().version, sameApp, pending: !!pending && pending.origin === sender.origin }
      return sameApp ? { ...basic, ...(await status()), name: await get('name', '') } : basic
    }
    if (msg.type === 'configure') return requestConnect(sender.origin, msg.token)
    if (msg.type === 'syncNow') return sameApp ? syncNow(msg.platform) : { ok: false, message: 'Only the PrepTrack this Companion is connected to can ask for a sync.' }
    return { ok: false, message: 'Unknown request.' }
  })().then(reply, (e) => reply({ ok: false, message: String(e && e.message || e) }))
  return true
})

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'retry') return retryQueue()
  if (alarm.name === 'refresh') {
    // Only tabs that are already open: the Companion never opens a platform on its own schedule.
    const tabs = (await session.get('tabs')).tabs || {}
    for (const [platform, ids] of Object.entries(tabs)) for (const tabId of ids.slice(-1)) chrome.tabs.sendMessage(tabId, { type: 'syncNow', platform }).catch(() => {})
  }
})
