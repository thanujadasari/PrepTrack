import { Card, PageHeader, SampleBadge, btn } from '../components/ui'
import { platforms } from '../data/mock'
export default function Platforms() {
  return (
    <>
      <PageHeader title="Connected Platforms" sub="Connect with your public username only. Never your password." action={<SampleBadge />} />
      <div className="grid gap-4 md:grid-cols-2">
        {platforms.map(p => (
          <Card key={p.name}>
            <div className="flex items-center justify-between"><h2 className="font-medium">{p.name}</h2>
              <span className={`text-xs ${p.connected ? 'text-emerald-400' : 'text-slate-400'}`}>{p.connected ? 'Connected' : 'Not connected'}</span></div>
            <p className="mt-1 text-sm text-slate-400">{p.username || 'No username added'}</p>
            <div className="mt-4 grid grid-cols-4 text-center text-sm">{[['Total', p.total], ['Easy', p.easy], ['Medium', p.medium], ['Hard', p.hard]].map(([l, v]) => <div key={l}><p className="text-lg font-semibold">{v}</p><p className="text-xs text-slate-400">{l}</p></div>)}</div>
            <div className="mt-4 flex items-center justify-between"><span className="text-xs text-slate-500">Last synced: {p.synced}</span><button className={btn} disabled title="Connected in Phase 7">Sync Now</button></div>
          </Card>
        ))}
      </div>
    </>
  )
}
