import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, ErrorNote, Skeleton, btn, btnGhost } from './ui'
import { api, useApi } from '../lib/api'
import { askCompanion, type CompanionReply } from '../lib/companion'
import { invalidateAfter } from '../lib/query'
import { formatDate, formatMoment, type CompanionStatus } from '../lib/types'

/** Set up the browser extension that syncs LeetCode, HackerRank and CodeChef from the learner's own browser. */
export default function Companion() {
  const { data, error, reload } = useApi<CompanionStatus>('/companion')
  const [ext, setExt] = useState<CompanionReply | null | undefined>(undefined)
  const [token, setToken] = useState(''), [problem, setProblem] = useState(''), [note, setNote] = useState(''), [copied, setCopied] = useState(false), [busy, setBusy] = useState('')
  const check = () => askCompanion({ type: 'hello' }, 1500).then(setExt)
  useEffect(() => { check() }, [])

  const run = async (label: string, work: () => Promise<void>) => {
    setProblem(''); setNote(''); setBusy(label)
    try { await work(); reload(); invalidateAfter('/platforms') } catch (e) { setProblem((e as Error).message) } finally { setBusy('') }
  }
  // Creates a token and hands it to the extension, which asks the learner to confirm in its own tab (any site on these
  // addresses could ask, so the Companion never connects without that). Without the extension, the token is shown to copy.
  const connect = () => run('connect', async () => {
    const created = (await api<{ token: string }>('/companion/token', 'POST')).token
    const answer = await askCompanion({ type: 'configure', token: created }, 15_000)
    if (answer?.ok) { setToken(''); setNote(`Connected. The Companion now syncs as ${answer.name}.`); check(); return }
    if (!answer?.pending) { setToken(created); setCopied(false); setNote(answer?.message ?? 'The Companion is not reachable from this page, so copy the token into its options instead.'); return }
    setNote('Confirm the connection in the PrepTrack Companion tab that just opened. This page updates when you do.')
    for (let i = 0; i < 200; i++) {
      await new Promise((r) => setTimeout(r, 1500))
      const now = await askCompanion({ type: 'hello' }, 1500)
      if (now?.sameApp && now.configured) { setToken(''); setExt(now); setNote(`Connected. The Companion now syncs as ${now.name}.`); return }
      if (now && !now.pending) { setNote('The connection was not confirmed, so nothing changed. Click Connect the Companion to try again.'); return }
    }
    setNote('The connection was not confirmed in time. Click Connect the Companion to try again.')
  })
  const revoke = () => run('revoke', async () => { await api('/companion/token', 'DELETE'); setToken('') })
  const syncNow = (platform: string, name: string) => run(platform, async () => {
    const answer = await askCompanion({ type: 'syncNow', platform })
    setNote(answer ? (answer.message || (answer.ok ? `${name} synced.` : 'The sync did not finish.')) : 'The Companion did not answer.')
  })

  const installed = !!ext?.installed
  return (
    <Card title="PrepTrack Companion: sync LeetCode, HackerRank and CodeChef" className="lg:col-span-2">
      <div id="companion" className="grid gap-6 text-sm lg:grid-cols-2">
        <div className="space-y-2">
          <p>These platforms do not let PrepTrack's server fetch your profile. The Companion is a small Chrome extension that does it from your own browser while you are signed in: totals, Easy/Medium/Hard (LeetCode), the activity calendar, streaks, contest rating, your past solves, and each new accepted solve. It never sees your passwords or cookies. GeeksforGeeks forbids this kind of tool, so it stays manual.</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted">
            <li>Save your usernames on <Link className="text-accent-2 underline" to="/platforms">Connected Platforms</Link>.</li>
            <li>In Chrome, open chrome://extensions, turn on Developer mode, click Load unpacked and choose the project's <code>companion</code> folder.{' '}
              <span className={installed ? 'text-good' : ''}>{ext === undefined ? 'Checking…' : installed ? `Installed (version ${ext.version}).` : 'Not detected in this browser yet.'}</span>
              {!installed && ext !== undefined && <button className="ml-2 text-accent-2 underline" onClick={check}>Check again</button>}</li>
            <li>Click <strong>Connect the Companion</strong>, then confirm in the Companion tab that opens. After that it syncs whenever you visit those sites, every few hours while they are open, and when you click Sync now.</li>
          </ol>
        </div>
        <div>
          <ErrorNote message={error || problem || undefined} />
          {!data ? <Skeleton className="h-24" /> : <>
            <p className="text-muted">{data.active ? `Connected since ${formatDate(data.createdAt!)}. ${data.lastUsedAt ? `Last report ${formatMoment(data.lastUsedAt)}.` : 'No report yet.'}` : 'No token yet.'}</p>
            {note && <p role="status" className="mt-2">{note}</p>}
            {token && <div className="mt-3 rounded-lg border border-accent/50 bg-accent/10 p-3">
              <p className="text-xs">Paste this into the Companion's options (Connect by hand), with this address: {window.location.origin}. It is shown only once.</p>
              <code className="mt-1 block break-all text-xs" aria-label="Companion token">{token}</code>
              <button className={`${btnGhost} mt-2 !py-1 !text-xs`} onClick={() => navigator.clipboard?.writeText(token).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
            </div>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn} disabled={!!busy} onClick={connect}>{busy === 'connect' ? 'Connecting…' : data.active ? 'Reconnect the Companion' : 'Connect the Companion'}</button>
              {data.active && <button className={btnGhost} disabled={!!busy} onClick={revoke}>Turn off the Companion</button>}
            </div>
            {data.platforms.length > 0 && <table className="mt-4 w-full text-xs"><tbody>{data.platforms.map((p) => (
              <tr key={p.platform} className="border-t border-border">
                <td className="py-2 pr-2 font-medium">{p.name}<span className="block font-normal text-muted">{p.username}</span></td>
                <td className="py-2 pr-2 text-muted">{p.status === 'sync_failed' && p.error ? <span className="text-bad">Last sync failed: {p.error}</span>
                  : p.lastSync ? `Synced ${formatMoment(p.lastSync)}${p.historyImportedAt ? `; ${p.historyCount ?? 0} past solves imported` : ''}` : 'Not synced yet'}</td>
                <td className="py-2 text-right">{data.active && ext?.sameApp && <button className={`${btnGhost} !px-2 !py-1 !text-xs`} disabled={!!busy} onClick={() => syncNow(p.platform, p.name)}>{busy === p.platform ? 'Syncing…' : 'Sync now'}</button>}</td>
              </tr>))}</tbody></table>}
            {data.recent.length > 0 && <div className="mt-4"><p className="text-xs font-semibold">Recently detected on LeetCode</p><ul className="mt-1 space-y-1 text-xs">{data.recent.map((r) => <li key={r.url + r.acceptedAt}><a className="text-accent-2 underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a> <span className="text-muted">{formatMoment(r.acceptedAt)}</span></li>)}</ul></div>}
          </>}
        </div>
      </div>
    </Card>
  )
}
