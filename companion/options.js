const $ = (id) => document.getElementById(id)
const show = (text) => { $('status').textContent = text }
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const NAMES = { leetcode: 'LeetCode', hackerrank: 'HackerRank', codechef: 'CodeChef' }
const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve))
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }

async function render() {
  const pending = await ask({ type: 'pendingConnect' })
  $('confirm').hidden = !pending
  if (pending) { $('confirmOrigin').textContent = pending.origin; $('confirmName').textContent = pending.name }
  const s = await ask({ type: 'status' })
  const info = s.configured ? await ask({ type: 'ping' }) : null
  $('connection').textContent = !s.configured ? 'Not connected yet. In PrepTrack, open Settings → PrepTrack Companion → Connect the Companion.'
    : info && info.ok ? `Connected to ${s.appUrl} as ${info.name}.` : `Saved address ${s.appUrl}, but PrepTrack did not answer: ${info ? info.message : ''}`
  $('appUrl').value = s.appUrl || 'http://localhost:5173'
  const rows = Object.entries(NAMES).map(([id, name]) => {
    const mine = info && info.ok && info.platforms && info.platforms[id]
    const last = s.lastSync[id]
    const state = !mine ? 'No username saved in PrepTrack.' : s.disabled[id] ? 'Turned off.'
      : last ? `${last.ok ? 'Synced' : 'Last try failed'} ${ago(last.at)}${last.ok ? '' : `: ${last.message}`}` : 'Not synced yet. Open the site, or click Sync now.'
    return `<tr><td><strong>${name}</strong>${mine ? `<br><span class="muted">${esc(mine.username)}</span>` : ''}</td><td class="muted">${esc(state)}</td>
      <td style="white-space:nowrap">${mine && !s.disabled[id] ? `<button data-sync="${id}">Sync now</button>` : ''}
      <label style="display:inline;margin:0"><input type="checkbox" data-toggle="${id}" ${s.disabled[id] ? '' : 'checked'} /> On</label></td></tr>`
  })
  $('platforms').innerHTML = rows.join('')
  $('queue').textContent = s.queued ? `${s.queued} update${s.queued === 1 ? '' : 's'} waiting to reach PrepTrack; retried automatically.` : ''
}

document.addEventListener('click', async (e) => {
  const id = e.target.dataset && e.target.dataset.sync
  if (!id) return
  show(`Syncing ${NAMES[id]}…`)
  const answer = await ask({ type: 'syncNow', platform: id })
  show(answer ? (answer.message || (answer.ok ? `${NAMES[id]} synced.` : 'The sync did not finish.')) : 'No answer.')
  render()
})
document.addEventListener('change', async (e) => {
  const id = e.target.dataset && e.target.dataset.toggle
  if (!id) return
  const { disabled = {} } = await chrome.storage.local.get('disabled')
  disabled[id] = !e.target.checked
  await chrome.storage.local.set({ disabled })
  render()
})
$('save').addEventListener('click', async () => {
  const appUrl = $('appUrl').value.trim().replace(/\/$/, ''), token = $('token').value.trim()
  if (!/^https?:\/\/[^\s]+$/.test(appUrl)) return show('Enter the full PrepTrack address, starting with http:// or https://')
  if (!/^ptc_[A-Za-z0-9_-]{40,60}$/.test(token)) return show('That does not look like a Companion token. Create one in PrepTrack under Settings.')
  await chrome.storage.local.set({ appUrl, token, ping: null })
  show('Saved.')
  render()
})
for (const [id, accept] of [['accept', true], ['decline', false]]) $(id).addEventListener('click', async () => {
  const answer = await ask({ type: 'answerConnect', accept })
  show(answer && answer.message ? answer.message : 'No answer.')
  render()
})
$('test').addEventListener('click', async () => {
  show('Checking…')
  const answer = await ask({ type: 'ping' })
  show(answer && answer.ok ? `Connected as ${answer.name}.` : (answer && answer.message) || 'No answer.')
})
render()
