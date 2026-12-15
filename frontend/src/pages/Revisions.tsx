import { Card, PageHeader, SampleBadge } from '../components/ui'
import { revisions } from '../data/mock'
export default function Revisions() {
  return (
    <>
      <PageHeader title="Revision Planner" sub="Revisit problems before you forget them." action={<SampleBadge />} />
      <div className="grid gap-4 md:grid-cols-2">
        {['Due', 'Overdue', 'Upcoming', 'Completed'].map(s => (
          <Card key={s} title={s === 'Due' ? "Today's revisions" : `${s} revisions`}>
            {revisions.filter(r => r.state === s).map(r => <div key={r.id} className="flex justify-between py-1.5 text-sm"><span>{r.title}</span><span className="text-slate-400">{r.date}</span></div>)}
            {!revisions.some(r => r.state === s) && <p className="text-sm text-slate-500">Nothing here.</p>}
          </Card>
        ))}
      </div>
    </>
  )
}
