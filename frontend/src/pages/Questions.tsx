import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Card, PageHeader, SampleBadge, Tag, btn, input } from '../components/ui'
import { questions } from '../data/mock'
export default function Questions() {
  const [q, setQ] = useState(''); const [diff, setDiff] = useState(''); const [status, setStatus] = useState('')
  const rows = questions.filter(r => r.title.toLowerCase().includes(q.toLowerCase()) && (!diff || r.difficulty === diff) && (!status || r.status === status))
  return (
    <>
      <PageHeader title="My Questions" sub="Track every problem in one place." action={<div className="flex items-center gap-2"><SampleBadge /><button className={`${btn} flex items-center gap-1`} disabled title="Connected in Phase 6"><Plus size={16} />Add</button></div>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <input className={input} placeholder="Search questions" value={q} onChange={e => setQ(e.target.value)} />
        <select className={input} value={diff} onChange={e => setDiff(e.target.value)}><option value="">All difficulties</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
        <select className={input} value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Not Started</option><option>In Progress</option><option>Solved</option></select>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-xs text-slate-400"><tr>{['Title', 'Platform', 'Difficulty', 'Topic', 'Status'].map(h => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.map(r => <tr key={r.id} className="border-b border-border last:border-0"><td className="px-4 py-3">{r.title}</td><td className="px-4 py-3 text-slate-400">{r.platform}</td><td className="px-4 py-3"><Tag v={r.difficulty} /></td><td className="px-4 py-3 text-slate-400">{r.topic}</td><td className="px-4 py-3"><Tag v={r.status} /></td></tr>)}</tbody>
        </table>
        {!rows.length && <p className="p-6 text-center text-sm text-slate-400">No questions match your filters.</p>}
      </Card>
    </>
  )
}
