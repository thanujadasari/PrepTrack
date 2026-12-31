import { Field, input } from './ui'
import { EXPERIENCE_TEXT, GOAL_TEXT, START_TEXT, type Experience, type Profile } from '../lib/types'

export type Prefs = Pick<Profile, 'experience' | 'language' | 'goal' | 'dailyTarget'>
const field = `${input}`

export default function LearningPrefs({ value, onChange }: { value: Prefs; onChange: (next: Prefs) => void }) {
  const set = <K extends keyof Prefs>(key: K, v: Prefs[K]) => onChange({ ...value, [key]: v })
  return (
    <div className="space-y-3">
      <Field label="Programming experience">
        <select className={field} value={value.experience} onChange={(e) => set('experience', e.target.value as Experience)}>
          {Object.entries(EXPERIENCE_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="Main goal">
        <select className={field} value={value.goal} onChange={(e) => set('goal', e.target.value)}>
          {Object.entries(GOAL_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Programming language">
          <select className={field} value={value.language} onChange={(e) => set('language', e.target.value)}>
            {['Java', 'Python', 'C++', 'JavaScript', 'Other'].map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="Problems per day">
          <input type="number" min={1} max={20} className={field} value={value.dailyTarget} onChange={(e) => set('dailyTarget', Math.min(20, Math.max(1, Number(e.target.value) || 1)))} />
        </Field>
      </div>
      <p className="text-xs text-muted">You will start the roadmap at <strong className="text-ink">{START_TEXT[value.experience]}</strong>. Explanations and code samples are written in Java.</p>
    </div>
  )
}
