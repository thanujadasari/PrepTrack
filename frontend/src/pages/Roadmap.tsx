import { Link } from 'react-router-dom'
import { CheckCircle2, Lock } from 'lucide-react'
import { NextProblem } from '../components/RoadmapBits'
import { Card, ErrorNote, PageHeader, PageSkeleton, PlatformLogo } from '../components/ui'
import { useApi } from '../lib/api'
import { EXPERIENCE_TEXT, PLATFORM_NAMES, type Roadmap as RoadmapData } from '../lib/types'

export default function Roadmap() {
  const { data, error, reload } = useApi<RoadmapData>('/roadmap')
  if (!data) return error ? <ErrorNote message={error} retry={reload} /> : <PageSkeleton />
  const percent = Math.round((data.solved / data.total) * 100)
  const best = data.platforms.find((p) => p.best)
  return (
    <>
      <PageHeader title="DSA Roadmap" sub={`${data.solved} of ${data.total} problems done (${percent}%). Starting level: ${EXPERIENCE_TEXT[data.experience]}. Completion is self-reported until a platform can confirm it.`} />
      <div className="mb-4 h-2 overflow-hidden rounded bg-raised" role="progressbar" aria-label="Roadmap completion" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-gradient-to-r from-accent to-accent-2" style={{ width: `${percent}%` }} /></div>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card title="Solve next" className="lg:col-span-2"><NextProblem problem={data.recommended} /></Card>
        <Card title="Platforms for you">
          {best && <div className="flex items-start gap-3"><PlatformLogo id={best.id} size={32} /><p className="text-sm"><strong>{PLATFORM_NAMES[best.id]}</strong> is the best fit for your level and goal. {best.reason}</p></div>}
          <ul className="mt-3 space-y-1 text-xs text-muted">{data.platforms.filter((p) => !p.best).map((p) => <li key={p.id}>{p.reason}</li>)}</ul>
          <p className="mt-3 text-xs text-muted">The roadmap links to LeetCode and HackerRank problems. Use any platform you like; you never have to switch.</p>
        </Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.topics.map((t) => (
          <Link key={t.id} to={`/roadmap/${t.id}`} className={`block min-w-0 rounded-xl border bg-surface p-4 shadow-lg shadow-black/10 hover:bg-raised/50 ${data.current?.id === t.id ? 'glow' : 'border-border'}`}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs text-muted">Topic {t.order + 1}{data.current?.id === t.id ? ', current' : ''}</p>
              {t.complete ? <CheckCircle2 size={15} className="text-good" aria-label="Topic complete" /> : !t.open && <Lock size={14} className="text-muted" aria-label="Locked until the topic before it is 60% done" />}
            </div>
            <p className="mt-1 font-semibold">{t.name}</p>
            <p className="mt-1 line-clamp-2 min-h-10 text-xs text-muted">{t.summary}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded bg-raised"><div className="h-full bg-accent" style={{ width: `${(t.solved / t.total) * 100}%` }} /></div>
            <p className="mt-2 flex justify-between gap-2 text-xs text-muted"><span>{t.solved} of {t.total} solved ({Math.round((t.solved / t.total) * 100)}%)</span>{t.assessment && <span className={t.passedCheck ? 'text-good' : 'text-warn'}>Check {t.assessment.correct}/{t.assessment.total}</span>}</p>
          </Link>
        ))}
      </div>
    </>
  )
}
