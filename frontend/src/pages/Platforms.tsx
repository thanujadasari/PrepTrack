import { useState } from 'react'
import { PlatformCalendar, PlatformHistory, PlatformNumbers, RecentAccepted, SupportList, SyncLine } from '../components/PlatformStats'
import { Card, ErrorNote, PageHeader, PlatformLogo, Skeleton, Tag, btn, btnGhost, input } from '../components/ui'
import { api, useApi } from '../lib/api'
import { invalidateAfter } from '../lib/query'
import { track } from '../lib/analytics'
import { formatMoment, STATUS_TEXT, type Platform } from '../lib/types'

function PlatformCard({ p, onChange }: { p: Platform; onChange: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(p.username)
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<unknown>) => {
    setError(''); setBusy(true)
    try { await work(); setEditing(false); onChange() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const save = () => run(async () => {
    await api(p.id ? `/platforms/${p.id}` : '/platforms', p.id ? 'PUT' : 'POST', { platform: p.platform, username: name.trim() })
    if (name.trim()) track('platform_connected')
  })
  return (
    <Card className={p.id && p.username ? 'glow' : ''}>
      <div className="flex items-center gap-3"><PlatformLogo id={p.platform} /><h2 className="flex-1 font-semibold">{p.name}{p.recommended && <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-xs font-medium">Best fit for you</span>}</h2><Tag v={STATUS_TEXT[p.status]} /></div>
      <p className="mt-2 text-xs text-muted">{p.reason}</p>
      <p className="mt-3 text-sm">{p.username ? <a className="text-accent-2 underline" href={p.profileUrl!} target="_blank" rel="noreferrer">{p.username}</a> : <span className="text-muted">No username added</span>}</p>
      {p.username && (p.access.sync || p.access.companion) && <PlatformNumbers p={p} />}
      {p.username && <PlatformHistory p={p} />}
      {p.username && <PlatformCalendar p={p} />}
      <SyncLine p={p} busy={busy} onSync={p.access.companion ? () => invalidateAfter('/platforms') : () => run(() => api(`/platforms/${p.id}/sync`, 'POST'))} />
      {p.error && p.status === 'sync_failed' && <p role="alert" className="mt-2 rounded-lg border border-bad/40 bg-bad/10 p-2 text-xs">Last sync failed: {p.error}</p>}
      <ErrorNote message={error || undefined} />
      <RecentAccepted p={p} />
      <SupportList p={p} />
      {p.runs.length > 0 && <details className="mt-3 text-xs"><summary className="cursor-pointer text-muted">Sync history</summary>
        <ul className="mt-1 space-y-1">{p.runs.map((r) => <li key={r.startedAt}><span className={r.status === 'ok' ? 'text-good' : r.status === 'failed' ? 'text-bad' : 'text-muted'}>{r.status === 'ok' ? 'Succeeded' : r.status === 'failed' ? 'Failed' : 'Running'}</span> {formatMoment(r.startedAt)}, {r.trigger}{r.status === 'ok' ? `, ${r.verified} solve${r.verified === 1 ? '' : 's'} verified` : ''}{r.error ? `: ${r.error}` : ''}</li>)}</ul></details>}
      {editing ? (
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); save() }}>
          <input autoFocus aria-label={`${p.name} username or profile link`} placeholder="Username or profile link" className={input} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          <button className={btn} disabled={busy}>Save</button><button type="button" className={btnGhost} onClick={() => { setEditing(false); setName(p.username) }}>Cancel</button>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btnGhost} onClick={() => setEditing(true)}>{p.username ? 'Edit username' : 'Add username'}</button>
          {p.id && p.username && <button className={btnGhost} onClick={() => window.confirm(`Disconnect ${p.name}? Your saved questions and verified solves stay.`) && run(() => api(`/platforms/${p.id}`, 'DELETE').then(() => setName('')))}>Disconnect</button>}
        </div>
      )}
    </Card>
  )
}
export default function Platforms() {
  // While a sync runs in the background, check every two seconds; otherwise use the cache.
  const { data, error, reload } = useApi<Platform[]>('/platforms', { refetchInterval: (d) => d?.some((p) => p.status === 'syncing') ? 2000 : false })
  return (
    <>
      <PageHeader title="Connected Platforms" sub="Add only the platforms you use, with your public username or profile link. Never your password." />
      <div className="mb-4 rounded-xl border border-border bg-surface p-4 text-sm">
        <p>PrepTrack only collects data the way each platform allows. Codeforces publishes an official API, so PrepTrack's server syncs it every few hours. LeetCode, HackerRank and CodeChef are synced by the PrepTrack Companion in your own browser while you use them: totals, calendars, streaks, ratings, past solves and each new accepted solve. GeeksforGeeks forbids scripts and data-extraction tools, so you mark those solves yourself, labelled self-reported. Each card lists exactly what is automatic.</p>
        <p className="mt-2 text-xs text-muted">Platform numbers are shown here and never added to your PrepTrack totals.</p>
      </div>
      <ErrorNote message={error} retry={reload} />
      {!data && !error ? <Skeleton className="h-64" /> : <div className="grid gap-4 md:grid-cols-2">{data?.map((p) => <PlatformCard key={`${p.platform}-${p.username}`} p={p} onChange={reload} />)}</div>}
    </>
  )
}
