import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, PageHeader, SampleBadge, Tag } from '../components/ui'
import { difficulty, platforms, questions, topics, weekly } from '../data/mock'
const colors = ['#34d399', '#fbbf24', '#fb7185']
const stats = [['Total Solved', '82'], ['Easy', '42'], ['Medium', '31'], ['Hard', '9'], ['Streak', '6 days'], ['Revisions Due', '2']]
const cells = Array.from({ length: 140 }, (_, i) => (i * 7 + (i % 5) * 3) % 5)
const heat = ['bg-white/5', 'bg-accent/25', 'bg-accent/45', 'bg-accent/70', 'bg-accent']
export default function Dashboard() {
  return (
    <>
      <PageHeader title="Dashboard" sub={new Date().toLocaleDateString(undefined, { dateStyle: 'full' })} action={<SampleBadge />} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        {stats.map(([l, v]) => <Card key={l}><p className="text-xs text-slate-400">{l}</p><p className="mt-1 text-2xl font-semibold">{v}</p></Card>)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Weekly progress" className="lg:col-span-2">
          <div className="h-56"><ResponsiveContainer><BarChart data={weekly}>
            <CartesianGrid stroke="#232838" vertical={false} /><XAxis dataKey="day" stroke="#64748b" fontSize={12} /><YAxis stroke="#64748b" fontSize={12} />
            <Tooltip contentStyle={{ background: '#11141d', border: '1px solid #232838' }} /><Bar dataKey="solved" fill="#7c5cff" radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Difficulty distribution">
          <div className="h-56"><ResponsiveContainer><PieChart>
            <Pie data={difficulty} dataKey="value" innerRadius={50} outerRadius={80} stroke="none">{difficulty.map((_, i) => <Cell key={i} fill={colors[i]} />)}</Pie>
            <Tooltip contentStyle={{ background: '#11141d', border: '1px solid #232838' }} />
          </PieChart></ResponsiveContainer></div>
        </Card>
      </div>
      <Card title="Coding activity" className="mt-4">
        <div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto">
          {cells.map((c, i) => <div key={i} className={`h-3 w-3 rounded-sm ${heat[c]}`} />)}
        </div>
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Platforms">{platforms.map(p => <div key={p.name} className="flex justify-between py-1.5 text-sm"><span>{p.name}</span><span className="text-slate-400">{p.total}</span></div>)}</Card>
        <Card title="Recent questions">{questions.slice(0, 4).map(q => <div key={q.id} className="flex justify-between gap-2 py-1.5 text-sm"><span className="truncate">{q.title}</span><Tag v={q.difficulty} /></div>)}</Card>
        <Card title="Weak topics">{[...topics].sort((a, b) => a.accuracy - b.accuracy).slice(0, 3).map(t => <div key={t.topic} className="flex justify-between py-1.5 text-sm"><span>{t.topic}</span><span className="text-rose-400">{t.accuracy}%</span></div>)}</Card>
      </div>
    </>
  )
}
