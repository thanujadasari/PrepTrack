import { useEffect, useState } from 'react'
import { BarChart3, CalendarClock, Check, ListChecks } from 'lucide-react'
import { ErrorNote, Field, PlatformLogo, Tag, btn, btnGhost, input } from '../components/ui'
import { api } from '../lib/api'
import { track } from '../lib/analytics'
import { useProfile } from '../lib/session'
import LearningPrefs, { type Prefs } from '../components/LearningPrefs'
import { PLATFORM_NAMES, STATUS_TEXT, type Platform } from '../lib/types'

const points = [
  [ListChecks, 'Keep every problem in one list, whichever site you solved it on.'],
  [BarChart3, 'See your streak, difficulty mix and weak topics before placements.'],
  [CalendarClock, 'Plan revisions so solved problems stay fresh.'],
] as const

export default function Onboarding() {
  const { profile, reload } = useProfile()
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<Platform[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(profile.name)
  const [prefs, setPrefs] = useState<Prefs>({ experience: profile.experience, language: profile.language, goal: profile.goal, dailyTarget: profile.dailyTarget })

  // Bring back earlier choices if the page was reloaded midway.
  useEffect(() => {
    api<Platform[]>('/platforms').then((list) => {
      const mine = list.filter((p) => p.id)
      setSelected(mine.map((p) => p.platform))
      setNames(Object.fromEntries(mine.map((p) => [p.platform, p.username])))
      setSaved(list)
    }).catch((e) => setError(e.message))
  }, [])

  async function run(work: () => Promise<void>) {
    setBusy(true); setError('')
    try { await work() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  // Saved now, so platform advice and the roadmap start point match these answers.
  const savePrefs = () => run(async () => {
    if (!name.trim()) throw new Error('Enter the name you want us to use.')
    await api('/profile', 'PUT', { ...prefs, name: name.trim() })
    setSaved(await api<Platform[]>('/platforms'))
    setStep(2)
  })
  const save = (platform: string) => api<Platform[]>('/platforms', 'POST', { platform, username: (names[platform] ?? '').trim() }).then(setSaved)
  const toReview = () => run(async () => {
    for (const p of saved) if (p.id && !selected.includes(p.platform)) await api(`/platforms/${p.id}`, 'DELETE')
    for (const id of selected) await save(id)
    selected.filter((id) => (names[id] ?? '').trim()).forEach(() => track('platform_connected'))
    setStep(4)
  })
  const finish = () => run(async () => {
    await api('/profile', 'PUT', { ...prefs, onboarded: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
    track('onboarding_completed')
    reload()
  })

  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-2xl">
        <div className="mb-6 flex gap-2" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step + 1}>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded ${i <= step ? 'bg-accent' : 'bg-border'}`} />)}
        </div>
        <ErrorNote message={error} />
        {step === 0 && (
          <section className="text-center">
            <h1 className="text-3xl font-semibold tracking-tight">Welcome, {profile.name.split(' ')[0]}</h1>
            <p className="mt-2 text-muted">PrepTrack brings your coding practice into one dashboard.</p>
            <ul className="mx-auto my-8 max-w-md space-y-3 text-left">
              {points.map(([Icon, text]) => <li key={text} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm"><Icon className="shrink-0 text-accent" size={20} />{text}</li>)}
            </ul>
            <p className="mb-6 text-sm text-muted">Adding your platform usernames keeps your profiles one click away.</p>
            <button className={btn} onClick={() => setStep(1)}>Get Started</button>
          </section>
        )}
        {step === 1 && (
          <section>
            <h1 className="text-center text-3xl font-semibold tracking-tight">Tell us about you</h1>
            <p className="mt-2 text-center text-muted">This sets where your learning roadmap starts. You can change it any time in Profile.</p>
            <div className="my-8 space-y-3 rounded-xl border border-border bg-surface p-5"><Field label="What should we call you?"><input className={input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field><LearningPrefs value={prefs} onChange={setPrefs} /></div>
            <div className="flex justify-between"><button className={btnGhost} onClick={() => setStep(0)}>Back</button><button className={btn} disabled={busy} onClick={savePrefs}>Continue</button></div>
          </section>
        )}
        {step === 2 && (
          <section className="text-center">
            <h1 className="text-3xl font-semibold tracking-tight">Where do you practise?</h1>
            <p className="mt-2 text-muted">Pick the ones you use, as many as you like. You can change this later.</p>
            <div className="my-8 grid gap-3 sm:grid-cols-2">
              {saved.map(({ platform: id, recommended, reason }) => {
                const on = selected.includes(id)
                return (
                  <label key={id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-left ${on ? 'glow bg-accent/10' : 'border-border bg-surface hover:bg-raised'}`}>
                    <PlatformLogo id={id} />
                    <span className="flex-1"><span className="block font-semibold">{PLATFORM_NAMES[id]}{recommended && <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-xs font-medium">Best fit for you</span>}</span><span className="text-xs text-muted">{reason}</span></span>
                    <input type="checkbox" className="h-4 w-4 accent-[#7c5cff]" checked={on} onChange={() => setSelected(on ? selected.filter((s) => s !== id) : [...selected, id])} />
                  </label>
                )
              })}
            </div>
            <button className={`${btn} w-full`} disabled={!selected.length} onClick={() => setStep(3)}>Continue</button>
            <button className="mt-3 text-sm text-muted underline" onClick={() => { setSelected([]); setStep(4) }}>I'll set this up later</button>
          </section>
        )}
        {step === 3 && (
          <section>
            <h1 className="text-center text-3xl font-semibold tracking-tight">Add your usernames</h1>
            <p className="mt-2 text-center text-muted">Only your public username. Never your password.</p>
            <div className="my-8 space-y-3">
              {selected.map((id) => {
                const row = saved.find((p) => p.platform === id)
                const current = row?.id && row.username === (names[id] ?? '').trim()
                return (
                  <div key={id} className="glow rounded-xl border bg-surface p-4">
                    <div className="mb-3 flex items-center gap-3"><PlatformLogo id={id} size={36} /><span className="flex-1 font-semibold">{PLATFORM_NAMES[id]}</span><Tag v={STATUS_TEXT[current ? row.status : 'not_connected']} /></div>
                    <div className="flex gap-2">
                      <input aria-label={`${PLATFORM_NAMES[id]} username`} className={input} placeholder="Username or profile link" maxLength={200} value={names[id] ?? ''} onChange={(e) => setNames({ ...names, [id]: e.target.value })} />
                      <button className={btnGhost} disabled={busy} onClick={() => run(() => save(id))}>{current ? <><Check size={14} />Saved</> : 'Save'}</button>
                    </div>
                    <p className="mt-2 text-xs text-muted">{current && row.profileUrl ? <a className="text-accent-2 underline" href={row.profileUrl} target="_blank" rel="noreferrer">Open profile to check the spelling</a> : 'You can paste your profile link.'} {row?.access.sync ? 'Syncs automatically and confirms your solves.' : row?.access.companion ? `Syncs through the PrepTrack Companion browser extension while you are signed in to ${row.name}.` : 'No permitted automatic sync: you mark solves yourself.'}</p>
                  </div>
                )
              })}
            </div>
            <div className="flex justify-between"><button className={btnGhost} onClick={() => setStep(2)}>Back</button><button className={btn} disabled={busy} onClick={toReview}>Review</button></div>
          </section>
        )}
        {step === 4 && (
          <section>
            <h1 className="text-center text-3xl font-semibold tracking-tight">Review your setup</h1>
            <ul className="my-8 divide-y divide-border rounded-xl border border-border bg-surface">
              {saved.filter((p) => selected.includes(p.platform)).map((p) => (
                <li key={p.platform} className="flex items-center gap-3 p-4"><PlatformLogo id={p.platform} size={36} /><span className="flex-1 text-sm"><span className="block font-semibold">{p.name}</span><span className="text-muted">{p.username || 'No username yet'}</span></span><Tag v={STATUS_TEXT[p.status]} /></li>
              ))}
              {!selected.length && <li className="p-4 text-center text-sm text-muted">No platforms selected. You can add them from Connected Platforms.</li>}
            </ul>
            <div className="flex justify-between"><button className={btnGhost} onClick={() => setStep(selected.length ? 3 : 2)}>Edit</button><button className={btn} disabled={busy} onClick={finish}>Finish Setup</button></div>
          </section>
        )}
      </div>
    </main>
  )
}
