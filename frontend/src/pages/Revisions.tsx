import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ScheduleForm from '../components/ScheduleForm'
import { Card, Empty, ErrorNote, Modal, PageHeader, PageSkeleton, Spinner, Tag, btn, btnGhost, input } from '../components/ui'
import { api, useApi } from '../lib/api'
import { track } from '../lib/analytics'
import { formatDate, type Revision } from '../lib/types'

type History = { action: string; oldDate: string | null; newDate: string | null; at: string }
function HistoryList({ id }: { id: string }) {
  const { data, error } = useApi<History[]>(`/revisions/${id}/history`)
  if (!data) return error ? <ErrorNote message={error} /> : <Spinner />
  return <ul className="space-y-2 text-sm">{data.map((h, i) => <li key={i}><span className="capitalize">{h.action}</span> on {formatDate(h.at)}{h.newDate && `, for ${formatDate(h.newDate)}`}{h.action === 'rescheduled' && h.oldDate && ` (was ${formatDate(h.oldDate)})`}</li>)}</ul>
}
export default function Revisions() {
  const { data, error, reload } = useApi<{ today: string; items: Revision[] }>('/revisions')
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? '', filter = params.get('status') ?? ''
  const set = (key: string, value: string) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p }, { replace: true })
  const [editing, setEditing] = useState<Revision>()
  const [history, setHistory] = useState<Revision>()
  const [failure, setFailure] = useState('')
  const run = async (work: () => Promise<unknown>) => { setFailure(''); try { await work(); reload() } catch (e) { setFailure((e as Error).message) } }
  if (!data) return error ? <ErrorNote message={error} retry={reload} /> : <PageSkeleton />
  const rows = data.items.filter((r) => r.title.toLowerCase().includes(search.toLowerCase()))
  const sections = [
    { key: 'today', title: "Today's revisions", items: rows.filter((r) => r.status === 'pending' && r.dueDate === data.today) },
    { key: 'upcoming', title: 'Upcoming revisions', items: rows.filter((r) => r.status === 'pending' && r.dueDate > data.today) },
    { key: 'overdue', title: 'Overdue revisions', items: rows.filter((r) => r.status === 'pending' && r.dueDate < data.today) },
    { key: 'completed', title: 'Completed revisions', items: rows.filter((r) => r.status === 'completed').reverse() },
  ].filter((s) => !filter || s.key === filter)
  return (
    <>
      <PageHeader title="Revision Planner" sub="To schedule one, use the calendar button next to a question in My Questions." />
      <div className="mb-4 flex flex-wrap gap-3">
        <input aria-label="Search revisions" className={`${input} !w-64`} placeholder="Search revisions" value={search} onChange={(e) => set('search', e.target.value)} />
        <select aria-label="Status" className={`${input} !w-44`} value={filter} onChange={(e) => set('status', e.target.value)}><option value="">All statuses</option><option value="today">Due today</option><option value="upcoming">Upcoming</option><option value="overdue">Overdue</option><option value="completed">Completed</option></select>
      </div>
      <ErrorNote message={failure || error} />
      <div className="grid gap-4 lg:grid-cols-2">
        {sections.map((s) => (
          <Card key={s.key} title={`${s.title} (${s.items.length})`}>
            {!s.items.length && <Empty>Nothing here.</Empty>}
            <ul className="divide-y divide-border">{s.items.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex justify-between gap-3 text-sm"><span className="font-medium">{r.problemUrl ? <a className="hover:underline" href={r.problemUrl} target="_blank" rel="noreferrer">{r.title}</a> : r.title}</span><Tag v={r.difficulty} /></div>
                <p className={`text-xs ${s.key === 'overdue' ? 'text-bad' : 'text-muted'}`}>{r.completedOn ? `Completed ${formatDate(r.completedOn)}` : `Due ${formatDate(r.dueDate)}`}</p>
                {r.notes && <p className="mt-1 text-xs text-muted">{r.notes}</p>}
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {r.status === 'pending' && <><button className={`${btn} !px-3 !py-1.5 !text-xs`} onClick={() => run(async () => { await api(`/revisions/${r.id}/complete`, 'POST'); track('revision_completed') })}>Mark as completed</button><button className={`${btnGhost} !py-1.5 !text-xs`} onClick={() => setEditing(r)}>Reschedule</button></>}
                  <button className={`${btnGhost} !py-1.5 !text-xs`} onClick={() => setHistory(r)}>History</button>
                  <button className={`${btnGhost} !py-1.5 !text-xs`} onClick={() => window.confirm('Delete this revision and its history?') && run(() => api(`/revisions/${r.id}`, 'DELETE'))}>Delete</button>
                </div>
              </li>))}</ul>
          </Card>
        ))}
      </div>
      {editing && <ScheduleForm title={editing.title} questionId={editing.questionId} revisionId={editing.id} current={editing.dueDate} currentNotes={editing.notes} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); reload() }} />}
      {history && <Modal title={`History: ${history.title}`} onClose={() => setHistory(undefined)}><HistoryList id={history.id} /></Modal>}
    </>
  )
}
