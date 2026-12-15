import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, PageHeader, SampleBadge } from '../components/ui'
import { platforms, topics } from '../data/mock'
const tip = { background: '#11141d', border: '1px solid #232838' }
export default function Analytics() {
  return (
    <>
      <PageHeader title="Analytics" sub="Understand where to focus next." action={<SampleBadge />} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Topic-wise solved"><div className="h-60"><ResponsiveContainer><BarChart data={topics}><CartesianGrid stroke="#232838" vertical={false} /><XAxis dataKey="topic" stroke="#64748b" fontSize={11} /><YAxis stroke="#64748b" fontSize={12} /><Tooltip contentStyle={tip} /><Bar dataKey="solved" fill="#4f8cff" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
        <Card title="Platform comparison"><div className="h-60"><ResponsiveContainer><BarChart data={platforms}><CartesianGrid stroke="#232838" vertical={false} /><XAxis dataKey="name" stroke="#64748b" fontSize={11} /><YAxis stroke="#64748b" fontSize={12} /><Tooltip contentStyle={tip} /><Bar dataKey="total" fill="#7c5cff" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      </div>
      <Card title="Weak topics" className="mt-4">{[...topics].sort((a, b) => a.accuracy - b.accuracy).map(t => (
        <div key={t.topic} className="py-2"><div className="mb-1 flex justify-between text-sm"><span>{t.topic}</span><span className="text-slate-400">{t.accuracy}%</span></div><div className="h-1.5 rounded bg-white/5"><div className="h-full rounded bg-accent" style={{ width: `${t.accuracy}%` }} /></div></div>))}</Card>
    </>
  )
}
