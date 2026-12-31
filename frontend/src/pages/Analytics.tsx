import { Link } from 'react-router-dom'
import { Bars, Donut, Trend } from '../components/charts'
import { Card, Empty, ErrorNote, PageHeader, PageSkeleton } from '../components/ui'
import { useApi } from '../lib/api'
import { PLATFORM_NAMES, addDays, formatDate, type AnalyticsData } from '../lib/types'

export default function Analytics() {
  // One request for the whole page.
  const { data, error, reload } = useApi<AnalyticsData>('/analytics')
  if (!data) return error ? <ErrorNote message={error} retry={reload} /> : <PageSkeleton />
  const { overview: o, roadmap: road, revisions: rv } = data
  const sum = (from: string, to: string) => o.activity.filter((d) => d.date >= from && d.date <= to).reduce((n, d) => n + d.solved, 0)
  const weeks = Array.from({ length: 8 }, (_, i) => { const start = addDays(o.week[0].date, (i - 7) * 7); return { label: formatDate(start, { day: 'numeric', month: 'short' }), solved: sum(start, addDays(start, 6)) } })
  const months = Array.from({ length: 6 }, (_, i) => {
    const [y, m] = o.today.split('-').map(Number)
    const key = new Date(Date.UTC(y, m - 6 + i, 1)).toISOString().slice(0, 7)
    return { label: formatDate(`${key}-01`, { month: 'short' }), solved: sum(`${key}-01`, `${key}-31`) }
  })
  const daily = Array.from({ length: 14 }, (_, i) => { const d = addDays(o.today, i - 13); return { label: formatDate(d, { day: 'numeric' }), solved: sum(d, d) } })
  // Running total by solved date. It starts at the first day you recorded.
  const first = o.activity.find((d) => d.solved)?.date
  const trend: { date: string; total: number }[] = []
  for (let day = first; day && day <= o.today; day = addDays(day, 1)) trend.push({ date: formatDate(day, { day: 'numeric', month: 'short' }), total: sum(first!, day) })
  const bars = [{ key: 'solved', name: 'Solved', colour: '#7c5cff' }]
  const need = <Empty>Solve a problem to see this.</Empty>
  const started = road.topics.filter((t) => t.solved > 0 || t.open)
  const revisionTotal = rv.onTime + rv.late
  return (
    <>
      <PageHeader title="Analytics" sub={`${o.total} solved in PrepTrack. Current streak ${o.streak.current}, longest ${o.streak.longest}. Active on ${o.activeDays30} of the last 30 days.`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Progress over time">{trend.length ? <Trend data={trend} /> : need}</Card>
        <Card title="Difficulty breakdown">{o.total ? <Donut data={o.difficulty} /> : need}</Card>
        <Card title="Last 14 days"><Bars data={daily} x="label" bars={bars} /></Card>
        <Card title="Weekly progress, last 8 weeks"><Bars data={weeks} x="label" bars={bars} /></Card>
        <Card title="Monthly progress, last 6 months"><Bars data={months} x="label" bars={bars} /></Card>
        <Card title="Roadmap completion">
          <Bars data={started.slice(0, 8).map((t) => ({ label: t.name.split(' ')[0], done: Math.round((t.solved / t.total) * 100) }))} x="label" bars={[{ key: 'done', name: '% of topic solved', colour: '#7c5cff' }]} />
          <p className="text-xs text-muted">{road.solved} of {road.total} roadmap problems ({Math.round((road.solved / road.total) * 100)}%), self-reported.</p>
        </Card>
        <Card title="Weak topics">
          {road.weak.length ? <ul className="space-y-3 text-sm">{road.weak.map((w) => <li key={w.id}><Link className="font-medium text-accent-2 underline" to={`/roadmap/${w.id}?tab=practice`}>{w.name}</Link> <span className="text-xs text-muted">{w.solved} of {w.total} solved</span><p className="text-xs text-muted">{w.reasons.join('. ')}.</p></li>)}</ul>
            : <Empty>No weak topics. A topic is flagged only for repeated unsolved attempts, problems you marked hard, a topic check under 60% or 14 days without practice.</Empty>}
        </Card>
        <Card title="Revision performance">
          {revisionTotal + rv.overdue ? <><Bars data={[{ label: 'On time', n: rv.onTime }, { label: 'Late', n: rv.late }, { label: 'Overdue now', n: rv.overdue }, { label: 'Moved', n: rv.rescheduled }]} x="label" bars={[{ key: 'n', name: 'Revisions', colour: '#4f8cff' }]} />
            <p className="text-xs text-muted">{revisionTotal ? `${Math.round((rv.onTime / revisionTotal) * 100)}% of completed revisions were done on time.` : 'No revisions completed yet.'}</p></> : <Empty>Complete a revision to see this.</Empty>}
        </Card>
        <Card title="Topics in My Questions">{data.topics.length ? <Bars data={data.topics.slice(0, 6).map((x) => ({ ...x, label: x.topic.replace('Dynamic Programming', 'DP').replace('Programming Fundamentals', 'Basics') }))} x="label" bars={[{ key: 'solved', name: 'Solved', colour: '#7c5cff' }, { key: 'struggling', name: 'Attempted or to revise', colour: '#f5a524' }]} /> : need}</Card>
        <Card title="Platform comparison">
          <Bars data={data.platforms.map((p) => ({ ...p, name: PLATFORM_NAMES[p.platform].replace('GeeksforGeeks', 'GfG') }))} x="name" bars={[{ key: 'tracked', name: 'Tracked in PrepTrack', colour: '#7c5cff' }, { key: 'reported', name: 'Reported by platform', colour: '#4f8cff' }]} />
          <p className="text-xs text-muted">PrepTrack's own counts and platform-reported counts are never added together. Platform counts stay empty until a permitted sync exists.</p>
        </Card>
      </div>
    </>
  )
}
