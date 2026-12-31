import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { Trend } from './charts'
import Heatmap from './Heatmap'
import { btn } from './ui'
import { askCompanion } from '../lib/companion'
import { formatMoment, formatDate, SUPPORT_LABELS, todayString, type Feature, type Platform } from '../lib/types'

const when = (iso: string) => formatMoment(iso)

/** Numbers a platform reported, or a clear "not available" — never a guessed zero. */
export function PlatformNumbers({ p, compact = false }: { p: Platform; compact?: boolean }) {
  const cells: [string, number | string | null][] = [['Solved', p.total], ['Easy', p.easy], ['Medium', p.medium], ['Hard', p.hard]]
  if (!compact) cells.push(['Rating', p.rating], ['Max rating', p.maxRating], ['Streak', p.currentStreak], ['Longest', p.longestStreak])
  if (p.total === null && p.rating === null) return <p className="mt-3 text-xs text-muted">{p.access.sync || p.access.companion ? 'No statistics yet. They appear after the first sync.' : 'Platform statistics: not available. Nothing is guessed.'}</p>
  return (
    <>
      <dl className={`mt-3 grid gap-y-3 text-center ${compact ? 'grid-cols-4' : 'grid-cols-4'}`}>
        {cells.map(([label, value]) => <div key={label}><dd className="text-lg font-semibold tabular-nums">{value ?? '–'}</dd><dt className="text-xs text-muted">{label}</dt></div>)}
      </dl>
      {!compact && p.profile && <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">{Object.entries(p.profile).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>}
      <p className="mt-2 text-xs text-muted">Reported by {p.name}{p.syncSource === 'companion' ? ' through the PrepTrack Companion' : ''}{p.rank ? `, rank ${p.rank}` : ''}{p.statsAt ? `, ${formatMoment(p.statsAt)}` : ''}. {p.platform === 'codeforces' ? 'Easy, Medium and Hard are PrepTrack\'s grouping of Codeforces problem ratings (under 1400, 1400–1999, 2000 and up).' : ''}
        {p.historyImportedAt ? ` Past solves imported: ${p.historyCount ?? 0}.` : ''}</p>
    </>
  )
}

/** Sync state in plain words, with the action when sync is possible. */
export function SyncLine({ p, busy, onSync }: { p: Platform; busy: boolean; onSync: () => void }) {
  const source = p.access.source && <> <a className="underline" href={p.access.source} target="_blank" rel="noreferrer">Source</a></>
  if (p.access.companion) return <CompanionSyncLine p={p} onDone={onSync} source={source} />
  if (!p.access.sync) return <p className="mt-3 text-xs text-muted">Automatic sync: not available. {p.access.reason}{source}</p>
  const syncing = p.status === 'syncing' || busy
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
      <span>{syncing ? 'Syncing… you can keep using the app.' : p.lastSync ? `Last successful sync ${when(p.lastSync)}.` : 'Not synced yet.'}
        {!syncing && p.nextSync && ` Next automatic sync ${when(p.nextSync)}.`}</span>
      {p.id && p.username && <button className={`${btn} !px-3 !py-1.5 !text-xs ml-auto`} disabled={syncing} onClick={onSync}>
        <RefreshCw size={13} className={syncing ? 'animate-spin motion-reduce:animate-none' : ''} />{p.status === 'sync_failed' ? 'Retry sync' : 'Sync now'}</button>}
    </div>
  )
}

/** Account sync through the PrepTrack Companion: runs in the learner's browser, so the button asks the extension. */
function CompanionSyncLine({ p, onDone, source }: { p: Platform; onDone: () => void; source: ReactNode }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState('')
  const sync = async () => {
    setBusy(true); setNote('')
    const answer = await askCompanion({ type: 'syncNow', platform: p.platform })
    setBusy(false)
    setNote(answer ? (answer.message || (answer.ok ? `${p.name} synced.` : 'The sync did not finish.')) : 'The PrepTrack Companion did not answer. Install or connect it in Settings, then try again.')
    onDone()
  }
  return (
    <div className="mt-3 text-xs text-muted">
      <p>Account sync runs in your browser through the PrepTrack Companion. {p.access.reason}{source}</p>
      {p.username && <div className="mt-2 flex flex-wrap items-center gap-3">
        <span>{p.lastSync ? `Last successful sync ${when(p.lastSync)}.` : 'Not synced yet.'} Syncs when you visit {p.name}, every few hours while it is open, and on request.</span>
        <button className={`${btn} !px-3 !py-1.5 !text-xs ml-auto`} disabled={busy} onClick={sync}>
          <RefreshCw size={13} className={busy ? 'animate-spin motion-reduce:animate-none' : ''} />{busy ? 'Syncing…' : 'Sync now'}</button>
      </div>}
      {note && <p role="status" className="mt-1">{note}</p>}
      {p.username && !p.lastSync && <p className="mt-1"><Link className="text-accent-2 underline" to="/settings#companion">Set up the Companion</Link> to start.</p>}
    </div>
  )
}

const FEATURE_TEXT: Record<Feature, string> = { server: 'Automatic', companion: 'Automatic, in your browser', manual: 'You mark it', none: 'Not offered by the platform' }
const FEATURE_TONE: Record<Feature, string> = { server: 'text-good', companion: 'text-good', manual: 'text-warn', none: 'text-muted' }

/** Exactly which data arrives automatically, and how. */
export function SupportList({ p }: { p: Platform }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer text-muted">What is automatic for {p.name}</summary>
      <dl className="mt-2 grid gap-1">{SUPPORT_LABELS.map(([key, label]) => (
        <div key={key} className="flex justify-between gap-3"><dt>{label}</dt><dd className={`text-right ${FEATURE_TONE[p.access.support[key]]}`}>{FEATURE_TEXT[p.access.support[key]]}</dd></div>))}
      </dl>
    </details>
  )
}

/** The platform's own activity calendar, when it reports one. */
export function PlatformCalendar({ p }: { p: Platform }) {
  const entries = Object.entries(p.calendar ?? {})
  if (!entries.length) return null
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer text-muted">Activity calendar from {p.name}: {entries.length} active day{entries.length === 1 ? '' : 's'} in the last year</summary>
      <div className="mt-2 overflow-x-auto"><Heatmap days={entries.map(([date, solved]) => ({ date, solved, revised: 0 }))} today={todayString()} /></div>
    </details>
  )
}

/** Platform-reported total over time, one point a day. */
export function PlatformHistory({ p }: { p: Platform }) {
  const points = p.history.filter((h) => h.total !== null).map((h) => ({ date: formatDate(h.date, { day: 'numeric', month: 'short' }), total: h.total! }))
  if (points.length < 2) return p.history.length === 1 ? <p className="mt-3 text-xs text-muted">Progress over time appears after a second day of syncing.</p> : null
  return <div className="mt-3"><p className="text-xs font-semibold">Solved over time, reported by {p.name}</p><Trend data={points} /></div>
}

export const RecentAccepted = ({ p, limit = 5 }: { p: Platform; limit?: number }) => p.recent.length ? (
  <div className="mt-3">
    <p className="text-xs font-semibold">Recent accepted submissions</p>
    <ul className="mt-1 space-y-1 text-xs">{p.recent.slice(0, limit).map((r) => <li key={r.url} className="flex justify-between gap-2"><a className="truncate text-accent-2 underline" href={r.url} target="_blank" rel="noreferrer">{r.title}</a><span className="whitespace-nowrap text-muted">{formatDate(r.acceptedAt, { day: 'numeric', month: 'short' })}</span></li>)}</ul>
  </div>
) : null
