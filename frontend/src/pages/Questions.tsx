import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BadgeCheck, CalendarPlus, History, Pencil, Plus, Trash2 } from 'lucide-react'
import QuestionForm from '../components/QuestionForm'
import ScheduleForm from '../components/ScheduleForm'
import { Card, Empty, ErrorNote, Field, Modal, PageHeader, Skeleton, Tag, btn, btnGhost, input } from '../components/ui'
import { track } from '../lib/analytics'
import { api, useApi } from '../lib/api'
import { useDebounced } from '../lib/useDebounced'
import { PLATFORM_NAMES, formatDate, verifiedText, type Attempt, type Question } from '../lib/types'

type Dialog = { type: 'add' } | { type: 'view' | 'edit' | 'delete' | 'schedule' | 'attempt'; q: Question } | null

function AttemptForm({ q, onClose }: { q: Question; onClose: () => void }) {
  const [f, setF] = useState({ solved: false, minutes: '', note: '' })
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await api(`/questions/${q.id}/attempts`, 'POST', { solved: f.solved, minutes: f.minutes ? Number(f.minutes) : null, note: f.note })
      if (f.solved) track('problem_completed')
      onClose()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <Modal title={`Log an attempt: ${q.title}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#7c5cff]" checked={f.solved} onChange={(e) => setF({ ...f, solved: e.target.checked })} />I solved it this time</label>
        <Field label="Minutes spent (optional)"><input className={input} type="number" min={1} max={10000} value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
        <Field label="What happened (optional)"><textarea className={input} rows={3} maxLength={2000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Where you got stuck, what worked" /></Field>
        <p className="text-xs text-muted">Solving marks the question solved today and schedules revisions if it has none.</p>
        <ErrorNote message={error} />
        <button className={`${btn} w-full`} disabled={busy}>{busy ? 'Saving…' : 'Save attempt'}</button>
      </form>
    </Modal>
  )
}

function Attempts({ id }: { id: string }) {
  const { data, error } = useApi<Attempt[]>(`/questions/${id}/attempts`)
  if (error) return <ErrorNote message={error} />
  if (!data) return <Skeleton className="mt-4 h-16" />
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold">Previous attempts</p>
      {data.length ? <ul className="mt-2 space-y-2 text-sm">{data.map((a) => <li key={a.id} className="rounded-lg bg-raised p-2"><span className={a.solved ? 'text-good' : 'text-warn'}>{a.solved ? 'Solved' : 'Not solved'}</span> <span className="text-muted">on {formatDate(a.attemptedOn)}{a.minutes ? `, ${a.minutes} min` : ''}{a.source === 'roadmap' ? ', from the roadmap' : ''}</span>{a.note && <p className="mt-1 whitespace-pre-wrap">{a.note}</p>}</li>)}</ul> : <p className="mt-1 text-sm text-muted">No attempts logged yet.</p>}
    </div>
  )
}

export default function Questions() {
  // Filters live in the address bar, so they survive reloads and the top search can set them.
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [error, setError] = useState('')
  const search = useDebounced(params.get('search') ?? '', 250)
  const query = new URLSearchParams(params); query.delete('add')
  if (search) query.set('search', search); else query.delete('search')
  const list = useApi<{ items: Question[]; total: number; page: number; pageSize: number }>(`/questions?${query}`)
  const topics = useApi<string[]>('/questions/topics')
  const set = (key: string, value: string) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); if (key !== 'page') p.delete('page'); return p }, { replace: true })
  const active: Dialog = dialog ?? (params.has('add') ? { type: 'add' } : null)
  const close = () => { setDialog(null); if (params.has('add')) set('add', '') }
  const saved = () => { close(); list.reload(); topics.reload() }
  const remove = async (q: Question) => {
    try { await api(`/questions/${q.id}`, 'DELETE'); saved() } catch (e) { setError((e as Error).message); close() }
  }
  const select = (key: string, all: string, options: [string, string][]) => (
    <select aria-label={all} className={input} value={params.get(key) ?? ''} onChange={(e) => set(key, e.target.value)}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  )
  const same = (values: string[]) => values.map((v) => [v, v] as [string, string])
  const data = list.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const icon = 'rounded-lg p-2 text-muted hover:bg-raised'
  return (
    <>
      <PageHeader title="My Questions" sub="Track every problem in one place." action={<button className={btn} onClick={() => setDialog({ type: 'add' })}><Plus size={16} />Add question</button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <input aria-label="Search questions" className={input} placeholder="Search by title" value={params.get('search') ?? ''} onChange={(e) => set('search', e.target.value)} />
        {select('platform', 'All platforms', Object.entries(PLATFORM_NAMES))}
        {select('difficulty', 'All difficulties', same(['Easy', 'Medium', 'Hard']))}
        {select('topic', 'All topics', same(topics.data ?? []))}
        {select('status', 'All statuses', same(['Not Started', 'Attempted', 'Solved', 'Needs Revision']))}
        <select aria-label="Sort" className={input} value={params.get('sort') ?? 'newest'} onChange={(e) => set('sort', e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="solved">Date solved</option><option value="difficulty">Difficulty</option></select>
      </div>
      <ErrorNote message={list.error || error} retry={list.reload} />
      <Card className="!p-0">
        {!data ? (list.error ? null : <Skeleton className="m-4 h-64" />) : !data.items.length ? <Empty>{data.total === 0 && !query.toString() ? 'No questions yet. Add the first problem you solved.' : 'No questions match these filters.'}</Empty> : (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted"><tr>{['Title', 'Platform', 'Level', 'Topics', 'Status', 'Attempts', 'Solved', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{data.items.map((q) => (
              <tr key={q.id} className="border-b border-border last:border-0 hover:bg-raised/50">
                <td className="min-w-52 px-4 py-2"><button className="text-left font-medium hover:underline" onClick={() => setDialog({ type: 'view', q })}>{q.title}</button></td>
                <td className="px-4 text-muted">{PLATFORM_NAMES[q.platform]}</td><td className="px-4"><Tag v={q.difficulty} /></td>
                <td className="px-4 text-muted">{q.topics.join(', ') || '-'}</td><td className="px-4"><Tag v={q.status} />{q.verifiedBy && <span className="ml-2 inline-flex items-center gap-1 text-xs text-good" title={verifiedText(q.verifiedBy, q.verifiedVia)}><BadgeCheck size={13} />{q.verifiedVia === 'companion' ? 'Detected' : 'Verified'}</span>}</td><td className="px-4 tabular-nums text-muted">{q.attempts}</td>
                <td className="whitespace-nowrap px-4 text-muted">{q.solvedOn ? formatDate(q.solvedOn) : '-'}</td>
                <td className="whitespace-nowrap px-2 text-right">
                  <button className={icon} aria-label={`Log an attempt for ${q.title}`} onClick={() => setDialog({ type: 'attempt', q })}><History size={16} /></button>
                  <button className={icon} aria-label={`Schedule revision for ${q.title}`} onClick={() => setDialog({ type: 'schedule', q })}><CalendarPlus size={16} /></button>
                  <button className={icon} aria-label={`Edit ${q.title}`} onClick={() => setDialog({ type: 'edit', q })}><Pencil size={16} /></button>
                  <button className={icon} aria-label={`Delete ${q.title}`} onClick={() => setDialog({ type: 'delete', q })}><Trash2 size={16} /></button>
                </td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>
      {data && data.total > 0 && <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>{data.total} question{data.total > 1 ? 's' : ''}, page {data.page} of {pages}</span>
        <span className="flex gap-2"><button className={btnGhost} disabled={data.page <= 1} onClick={() => set('page', String(data.page - 1))}>Previous</button><button className={btnGhost} disabled={data.page >= pages} onClick={() => set('page', String(data.page + 1))}>Next</button></span>
      </div>}
      {active?.type === 'add' && <QuestionForm onClose={close} onSaved={saved} />}
      {active?.type === 'edit' && <QuestionForm question={active.q} onClose={close} onSaved={saved} />}
      {active?.type === 'attempt' && <AttemptForm q={active.q} onClose={close} />}
      {active?.type === 'schedule' && <ScheduleForm title={active.q.title} questionId={active.q.id} onClose={close} onSaved={saved} />}
      {active?.type === 'delete' && <Modal title="Delete question" onClose={close}><p className="text-sm">Delete "{active.q.title}"? Its revisions and activity are removed too.</p><div className="mt-4 flex justify-end gap-2"><button className={btnGhost} onClick={close}>Cancel</button><button className={`${btn} !bg-rose-600`} onClick={() => remove(active.q)}>Delete</button></div></Modal>}
      {active?.type === 'view' && <Modal title={active.q.title} onClose={close}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {Object.entries({ Platform: PLATFORM_NAMES[active.q.platform], Difficulty: active.q.difficulty, Status: active.q.status, Topics: active.q.topics.join(', ') || '-', 'Date solved': active.q.solvedOn ? formatDate(active.q.solvedOn) : '-', 'Time taken': active.q.timeTaken ? `${active.q.timeTaken} minutes` : '-', 'Next revision': active.q.nextRevision ? formatDate(active.q.nextRevision) : '-', Attempts: String(active.q.attempts), Completion: active.q.verifiedBy ? verifiedText(active.q.verifiedBy, active.q.verifiedVia) : active.q.solvedOn ? 'Self-reported' : '-' }).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {active.q.notes && <p className="mt-4 whitespace-pre-wrap rounded-lg bg-raised p-3 text-sm">{active.q.notes}</p>}
        <Attempts id={active.q.id} />
        <div className="mt-4 flex flex-wrap gap-2">{active.q.problemUrl && <a className={btnGhost} href={active.q.problemUrl} target="_blank" rel="noreferrer">Open problem</a>}<button className={btnGhost} onClick={() => setDialog({ type: 'attempt', q: active.q })}>Log an attempt</button></div>
      </Modal>}
    </>
  )
}
