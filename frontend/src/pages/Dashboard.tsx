import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, CheckCircle2, Circle, CircleDot, Flame, Plus, Triangle } from 'lucide-react'
import Heatmap from '../components/Heatmap'
import { Bars, Donut } from '../components/charts'
import { PlatformNumbers, RecentAccepted, SyncLine } from '../components/PlatformStats'
import { NextProblem } from '../components/RoadmapBits'
import { Card, Empty, ErrorNote, PageHeader, PageSkeleton, PlatformLogo, Tag, btn } from '../components/ui'
import { api, useApi } from '../lib/api'
import { invalidateAfter } from '../lib/query'
import { useProfile } from '../lib/session'
import { PLATFORM_NAMES, STATUS_TEXT, formatDate, type DashboardData } from '../lib/types'

const lines = ['One problem today is better than five someday.', 'Revise what you solved; that is where it sticks.', 'Small daily practice adds up before placements.']
const more = (to: string, text: string) => <Link className="text-xs text-accent-2 underline" to={to}>{text}</Link>
const bar = (percent: number) => <div className="mt-2 h-1.5 overflow-hidden rounded bg-raised"><div className="h-full bg-accent" style={{ width: `${Math.min(100, percent)}%` }} /></div>

export default function Dashboard() {
  const { profile } = useProfile()
  // One request for the whole page. Returning here shows the cached copy at once.
  const { data, error, reload } = useApi<DashboardData>('/dashboard', { refetchInterval: (d) => d?.platforms.some((p) => p.status === 'syncing') ? 2000 : false })
  const [showJava, setShowJava] = useState(false)
  const [syncError, setSyncError] = useState('')
  const sync = async (id: string | null) => { setSyncError(''); try { await api(`/platforms/${id}/sync`, 'POST') } catch (e) { setSyncError((e as Error).message) } }
  if (!data) return error ? <ErrorNote message={error} retry={reload} /> : <PageSkeleton />
  const { overview: o, roadmap: road, concept } = data
  const [easy, medium, hard] = o.difficulty.map((d) => d.value)
  const change = o.weekTotal - o.lastWeekToDate
  const stats = [
    { label: 'Total solved', value: o.total, icon: CheckCircle2, tone: 'text-accent', note: o.lastWeekToDate || o.weekTotal ? `${change >= 0 ? '+' : ''}${change} this week vs last` : 'In PrepTrack' },
    { label: 'Easy', value: easy, icon: Circle, tone: 'text-good' },
    { label: 'Medium', value: medium, icon: CircleDot, tone: 'text-warn' },
    { label: 'Hard', value: hard, icon: Triangle, tone: 'text-bad' },
    { label: 'Current streak', value: `${o.streak.current} day${o.streak.current === 1 ? '' : 's'}`, icon: Flame, tone: 'text-warn', note: `Longest ${o.streak.longest}` },
    { label: 'Revisions due', value: o.revisions.today + o.revisions.overdue, icon: CalendarClock, tone: 'text-accent-2', note: o.revisions.overdue ? `${o.revisions.overdue} overdue` : '' },
  ]
  const weekly = Math.min(100, Math.round((o.weekTotal / o.weeklyTarget) * 100))
  const restart = o.gapDays !== null && o.gapDays >= 2 ? `You last practised ${o.gapDays} days ago. Let's restart with one easy problem today.`
    : o.gapDays === null ? 'Start with your first roadmap problem today. One is enough.' : ''
  return (
    <>
      <PageHeader title={`Welcome back, ${profile.name.split(' ')[0]}`} sub={`${formatDate(o.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. ${lines[Number(o.today.slice(8)) % lines.length]}`}
        action={<Link className={btn} to="/questions?add=1"><Plus size={16} />Add question</Link>} />
      {restart && <p role="status" className="mb-4 rounded-xl border border-border bg-surface p-4 text-sm">{restart}</p>}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Today's recommended problem" action={more('/roadmap', 'Roadmap')}><NextProblem problem={road.recommended} /></Card>
        <Card title="Daily DSA concept" action={more(`/roadmap/${concept.topicId}?tab=learn`, 'Learn more')}>
          <div className="text-sm">
            <p className="text-xs text-muted">{concept.topicName}</p>
            <p className="mt-1 text-lg font-semibold">{concept.title}</p>
            <p className="mt-2">{concept.body}</p>
            <p className="mt-2 text-muted">Example: <code className="rounded bg-raised px-1.5 py-0.5 text-xs">{concept.example}</code></p>
            <p className="mt-2"><span className="font-semibold">Why it matters:</span> {concept.why}</p>
            <p className="mt-2"><span className="font-semibold">Used for:</span> {concept.use}</p>
            <p className="mt-2"><span className="font-semibold">Interview question:</span> {concept.question}</p>
            <button className="mt-3 text-xs text-accent-2 underline" aria-expanded={showJava} onClick={() => setShowJava(!showJava)}>{showJava ? 'Hide' : 'Show'} the Java example</button>
            {showJava && <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-border bg-bg p-3 text-xs"><code>{concept.java}</code></pre>}
          </div>
        </Card>
      </div>
      <Card className="mb-4 !p-4">
        <div className="grid gap-4 text-sm md:grid-cols-3">
          <div><p>Today's goal: <strong>{Math.min(o.todaySolved, o.dailyTarget)} of {o.dailyTarget}</strong></p>{bar((o.todaySolved / o.dailyTarget) * 100)}<p className="mt-1 text-xs text-muted">{o.todaySolved >= o.dailyTarget ? 'Goal reached. Well done.' : 'Any progress counts.'}</p></div>
          <div><p>Current topic: {road.current ? <Link className="font-semibold text-accent-2 underline" to={`/roadmap/${road.current.id}`}>{road.current.name}</Link> : <strong>All done</strong>}</p>{road.current && <>{bar((road.current.solved / road.current.total) * 100)}<p className="mt-1 text-xs text-muted">{road.current.solved} of {road.current.total} problems</p></>}</div>
          <div><p>Overall roadmap: <strong>{road.solved} of {road.total}</strong></p>{bar((road.solved / road.total) * 100)}<p className="mt-1 text-xs text-muted">{Math.round((road.solved / road.total) * 100)}% complete, self-reported</p></div>
        </div>
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(({ label, value, icon: I, tone, note }) => (
          <Card key={label} className="!p-4"><div className="flex items-center justify-between gap-2"><p className="text-xs text-muted">{label}</p><I size={16} className={tone} /></div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 min-h-4 text-xs text-muted">{note}</p></Card>
        ))}
      </div>
      <Card title="Coding activity, last 12 months" className="mt-4"><Heatmap days={o.activity} today={o.today} /></Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="This week" className="lg:col-span-2" action={<span className="text-xs text-muted">{o.weekTotal} of {o.weeklyTarget} done ({weekly}%)</span>}>
          <div className="mb-4 h-2 overflow-hidden rounded bg-raised"><div className="h-full bg-gradient-to-r from-accent to-accent-2" style={{ width: `${weekly}%` }} /></div>
          <Bars data={o.week.map((d) => ({ ...d, day: formatDate(d.date, { weekday: 'short' }) }))} x="day" bars={[{ key: 'solved', name: 'Solved', colour: '#7c5cff' }]} height={180} />
        </Card>
        <Card title="Difficulty breakdown">{o.total ? <Donut data={o.difficulty} /> : <Empty>Solve a problem to see your mix.</Empty>}</Card>
      </div>
      {data.platforms.length > 0 ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {syncError && <div className="sm:col-span-2 xl:col-span-3"><ErrorNote message={syncError} /></div>}
          {data.platforms.map((p) => (
            <Card key={p.platform} className="!p-4">
              <div className="flex items-center gap-3"><PlatformLogo id={p.platform} size={32} /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{p.name}</p><p className="truncate text-xs text-muted">{p.username}</p></div><Tag v={STATUS_TEXT[p.status]} /></div>
              {(p.access.sync || p.access.companion) && <PlatformNumbers p={p} compact />}
              <SyncLine p={p} busy={false} onSync={p.access.companion ? () => invalidateAfter('/platforms') : () => sync(p.id)} />
              {p.status === 'sync_failed' && p.error && <p className="mt-2 text-xs text-bad">Last sync failed: {p.error}</p>}
              <RecentAccepted p={p} limit={3} />
            </Card>
          ))}
        </div>
      ) : <p className="mt-4 text-sm text-muted">No coding platforms added. <Link className="text-accent-2 underline" to="/platforms">Add the ones you use</Link>.</p>}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Recent activity" className="lg:col-span-2" action={more('/questions', 'My Questions')}>
          {data.recent.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="text-xs text-muted"><tr>{['Title', 'Platform', 'Level', 'Status', 'Updated by you', 'Next revision'].map((h) => <th key={h} className="pb-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{data.recent.map((q) => <tr key={q.id} className="border-t border-border"><td className="py-2 pr-4">{q.title}</td><td className="pr-4 text-muted">{PLATFORM_NAMES[q.platform]}</td><td className="pr-4"><Tag v={q.difficulty} /></td><td className="pr-4"><Tag v={q.status} /></td><td className="whitespace-nowrap pr-4 text-muted">{q.solvedOn ? `Solved ${formatDate(q.solvedOn, { day: 'numeric', month: 'short' })}` : `${q.attempts} attempt${q.attempts === 1 ? '' : 's'}`}</td><td className="whitespace-nowrap text-muted">{q.nextRevision ? formatDate(q.nextRevision, { day: 'numeric', month: 'short' }) : '-'}</td></tr>)}</tbody>
          </table></div> : <Empty action={<Link className={btn} to="/roadmap">Open the roadmap</Link>}>Nothing yet. Solve or attempt a problem to see it here.</Empty>}
        </Card>
        <div className="space-y-4">
          <Card title="Weak topics" action={more('/analytics', 'Analytics')}>
            {road.weak.length ? <ul className="space-y-3 text-sm">{road.weak.slice(0, 3).map((w) => <li key={w.id}>
              <Link className="font-medium text-accent-2 underline" to={`/roadmap/${w.id}?tab=practice`}>{w.name}</Link>
              <p className="text-xs text-muted">{w.reasons.join('. ')}.</p>
              <p className="mt-1 text-xs">First step: {w.recovery[0].title}</p></li>)}</ul>
              : <Empty>No weak topics. They appear only when your attempts, topic checks or practice gaps show a problem.</Empty>}
          </Card>
          <Card title="Upcoming revisions" action={more('/revisions', 'Open planner')}>
            {data.upcoming.length ? <ul className="space-y-2 text-sm">{data.upcoming.map((r) => <li key={r.id} className="flex justify-between gap-2"><span className="truncate">{r.title}</span><span className={`whitespace-nowrap text-xs ${r.dueDate < o.today ? 'text-bad' : 'text-muted'}`}>{r.dueDate < o.today ? 'Overdue' : r.dueDate === o.today ? 'Today' : formatDate(r.dueDate, { day: 'numeric', month: 'short' })}</span></li>)}</ul>
              : <Empty>No revisions planned. Solving a problem schedules them for you.</Empty>}
            <p className="mt-3 text-xs text-muted">{o.revisions.completed} completed so far.</p>
          </Card>
        </div>
      </div>
    </>
  )
}
