import { useState, type FormEvent } from 'react'
import { api, useApi } from '../lib/api'
import { track } from '../lib/analytics'
import { PLATFORM_NAMES, type Question } from '../lib/types'
import { ErrorNote, Field, Modal, btn, input } from './ui'

export default function QuestionForm({ question, onClose, onSaved }: { question?: Question; onClose: () => void; onSaved: () => void }) {
  const known = useApi<string[]>('/questions/topics')
  const [f, setF] = useState({
    title: question?.title ?? '', platform: question?.platform ?? 'leetcode', problemUrl: question?.problemUrl ?? '',
    difficulty: question?.difficulty ?? 'Easy', status: question?.status ?? 'Solved', solvedOn: question?.solvedOn ?? '',
    notes: question?.notes ?? '', timeTaken: question?.timeTaken?.toString() ?? '',
  })
  const [topics, setTopics] = useState<string[]>(question?.topics ?? [])
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const bind = (k: keyof typeof f) => ({ className: input, value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const toggle = (t: string) => setTopics(topics.includes(t) ? topics.filter((x) => x !== t) : [...topics, t])
  const addCustom = () => { const t = custom.trim(); if (t && !topics.some((x) => x.toLowerCase() === t.toLowerCase())) setTopics([...topics, t]); setCustom('') }
  const solved = f.status === 'Solved' || f.status === 'Needs Revision'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api(question ? `/questions/${question.id}` : '/questions', question ? 'PUT' : 'POST', { ...f, topics, solvedOn: solved ? f.solvedOn : '', timeTaken: f.timeTaken ? Number(f.timeTaken) : null })
      if (!question) track('question_added')
      if (f.status === 'Solved' && question?.status !== 'Solved') track('question_solved')
      onSaved()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }
  return (
    <Modal title={question ? 'Edit question' : 'Add question'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Title"><input {...bind('title')} required maxLength={200} /></Field>
        <Field label="Problem URL (optional)"><input {...bind('problemUrl')} type="url" /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Platform"><select {...bind('platform')}>{Object.entries(PLATFORM_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Difficulty"><select {...bind('difficulty')}>{['Easy', 'Medium', 'Hard'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Status"><select {...bind('status')}>{['Not Started', 'Attempted', 'Solved', 'Needs Revision'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          {solved && <Field label="Date solved"><input {...bind('solvedOn')} type="date" /></Field>}
          <Field label="Minutes taken"><input {...bind('timeTaken')} type="number" min={1} max={10000} /></Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm text-muted">Topics</legend>
          <div className="flex flex-wrap gap-1.5">{[...new Set([...(known.data ?? []), ...topics])].map((t) => <button type="button" key={t} aria-pressed={topics.includes(t)} onClick={() => toggle(t)} className={`rounded-full border px-2.5 py-1 text-xs ${topics.includes(t) ? 'border-accent bg-accent/25' : 'border-border text-muted'}`}>{t}</button>)}</div>
          <input className={`${input} mt-2`} placeholder="Add your own topic and press Enter" maxLength={40} value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom() } }} />
        </fieldset>
        <Field label="Notes"><textarea {...bind('notes')} rows={3} maxLength={5000} /></Field>
        <ErrorNote message={error} />
        <button className={`${btn} w-full`} disabled={busy}>{busy ? 'Saving…' : 'Save question'}</button>
      </form>
    </Modal>
  )
}
