import { useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { addDays, formatDate } from '../lib/types'
import { ErrorNote, Field, Modal, btn, btnGhost, input } from './ui'

const todayLocal = () => new Intl.DateTimeFormat('en-CA').format(new Date())
/** Schedules a new revision, or reschedules one when revisionId is given. */
export default function ScheduleForm({ title, questionId, revisionId, current, currentNotes = '', onClose, onSaved }: { title: string; questionId: string; revisionId?: string; current?: string; currentNotes?: string; onClose: () => void; onSaved: () => void }) {
  const today = todayLocal()
  const [date, setDate] = useState(current && current >= today ? current : addDays(today, 3))
  const [notes, setNotes] = useState(currentNotes)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      if (revisionId) await api(`/revisions/${revisionId}`, 'PUT', { dueDate: date, notes })
      else await api('/revisions', 'POST', { questionId, dueDate: date, notes })
      onSaved()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={revisionId ? 'Reschedule revision' : 'Schedule revision'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm font-semibold">{title}</p>
        <div className="flex flex-wrap gap-2">{[1, 3, 7, 14, 30].map((n) => <button type="button" key={n} onClick={() => setDate(addDays(today, n))} className={`${btnGhost} ${date === addDays(today, n) ? '!border-accent bg-accent/20' : ''}`}>{n} day{n > 1 ? 's' : ''}</button>)}</div>
        <Field label={`Revision date: ${date ? formatDate(date) : ''}`}><input type="date" className={input} min={today} value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Notes"><textarea className={input} rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <ErrorNote message={error} />
        <button className={`${btn} w-full`}>Save revision</button>
      </form>
    </Modal>
  )
}
