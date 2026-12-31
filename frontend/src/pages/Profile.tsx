import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import LearningPrefs, { type Prefs } from '../components/LearningPrefs'
import { Card, Field, PageHeader, Tag, btn, input } from '../components/ui'
import { api, useApi } from '../lib/api'
import { useProfile } from '../lib/session'
import { STATUS_TEXT, formatDate, type Platform } from '../lib/types'

export default function Profile() {
  const { profile, reload } = useProfile()
  const platforms = useApi<Platform[]>('/platforms')
  const [name, setName] = useState(profile.name)
  const [message, setMessage] = useState('')
  const [prefs, setPrefs] = useState<Prefs>({ experience: profile.experience, language: profile.language, goal: profile.goal, dailyTarget: profile.dailyTarget })
  const [intervals, setIntervals] = useState(profile.revisionIntervals.join(', '))
  const [prefMessage, setPrefMessage] = useState('')
  async function savePrefs(e: FormEvent) {
    e.preventDefault()
    const list = intervals.split(',').map((x) => Number(x.trim())).filter((x) => x > 0)
    if (!list.length || list.some((x) => !Number.isInteger(x) || x > 365)) return setPrefMessage('Enter day numbers between 1 and 365, like 1, 3, 7, 21.')
    try { await api('/profile', 'PUT', { ...prefs, revisionIntervals: [...new Set(list)] }); reload(); setPrefMessage('Saved.') } catch (err) { setPrefMessage((err as Error).message) }
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    try { await api('/profile', 'PUT', { name }); reload(); setMessage('Saved.') } catch (err) { setMessage((err as Error).message) }
  }
  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-5 flex items-center gap-4"><span className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-accent to-accent-2 text-2xl font-semibold text-white">{profile.name[0]?.toUpperCase()}</span>
            <div className="min-w-0"><p className="font-semibold">{profile.name}</p><p className="truncate text-sm text-muted">{profile.email}</p><p className="text-xs text-muted">Member since {formatDate(profile.createdAt)}</p></div></div>
          <form onSubmit={save} className="space-y-3">
            <Field label="Full name"><input className={input} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></Field>
            <button className={btn}>Save name</button>{message && <span role="status" className="ml-3 text-sm text-muted">{message}</span>}
          </form>
        </Card>
        <Card title="Learning preferences" className="lg:col-span-2">
          <form onSubmit={savePrefs} className="grid gap-6 lg:grid-cols-2">
            <LearningPrefs value={prefs} onChange={setPrefs} />
            <div className="space-y-3">
              <Field label="Revision schedule (days after solving)"><input className={input} value={intervals} onChange={(e) => setIntervals(e.target.value)} /></Field>
              <p className="text-xs text-muted">Each time you solve a roadmap problem, a revision is added after each of these many days.</p>
              <button className={btn}>Save preferences</button>{prefMessage && <span role="status" className="ml-3 text-sm text-muted">{prefMessage}</span>}
            </div>
          </form>
        </Card>
        <Card title="Connected platforms" action={<Link className="text-xs text-accent-2 underline" to="/platforms">Manage</Link>}>
          {platforms.data?.map((p) => <div key={p.platform} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{p.name}<span className="ml-2 text-muted">{p.username}</span></span><Tag v={STATUS_TEXT[p.status]} /></div>)}
        </Card>
      </div>
    </>
  )
}
