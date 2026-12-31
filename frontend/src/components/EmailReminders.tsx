import { useState } from 'react'
import { Card, ErrorNote, Field, Skeleton, input } from './ui'
import { useApi } from '../lib/api'
import { formatMoment, type Delivery, type Profile } from '../lib/types'

const KINDS = [
  ['emailUpcoming', 'upcoming_revision', 'Revisions due today'],
  ['emailOverdue', 'overdue_revision', 'Overdue revisions'],
  ['emailDailyGoal', 'daily_goal', "Today's goal, with your next problem"],
  ['emailInactivity', 'inactivity', 'A gentle nudge after 3 days without practice'],
  ['emailWeekly', 'weekly_summary', 'Weekly summary, on Mondays'],
] as const
const STATUS = { sent: 'Sent', skipped: 'Not sent', failed: 'Failed', sending: 'Sending' }

/** Email reminder settings and what actually happened to recent ones. */
export default function EmailReminders({ profile, update }: { profile: Profile; update: (body: object) => void }) {
  const { data, error } = useApi<Delivery[]>('/notifications/history')
  const hours = Array.from({ length: 24 }, (_, h) => h)
  // Shown at once; saved in the background.
  const [prefs, setPrefs] = useState(() => Object.fromEntries([...KINDS.map(([k]) => [k, profile[k]]), ['reminderHour', profile.reminderHour]]) as Record<string, boolean | number>)
  const change = (key: string, value: boolean | number) => { setPrefs({ ...prefs, [key]: value }); update({ [key]: value }) }
  return (
    <Card title="Email reminders" className="lg:col-span-2">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-sm text-muted">Each is off until you turn it on. At most one email a day, at the hour you choose, in your time zone ({profile.timeZone}). In-app reminders work either way.</p>
          {KINDS.map(([key, , label]) => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#7c5cff]" checked={!!prefs[key]} onChange={(e) => change(key, e.target.checked)} />{label}</label>)}
          <Field label="Send at"><select className={input} value={Number(prefs.reminderHour)} onChange={(e) => change('reminderHour', Number(e.target.value))}>{hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></Field>
        </div>
        <div>
          <p className="text-sm font-semibold">Recent reminder emails</p>
          <ErrorNote message={error} />
          {!data ? <Skeleton className="mt-2 h-20" /> : data.length ? <ul className="mt-2 space-y-2 text-xs">{data.map((d) => <li key={d.id} className="rounded-lg bg-raised p-2">
            <span className={d.status === 'sent' ? 'text-good' : d.status === 'failed' ? 'text-bad' : 'text-muted'}>{STATUS[d.status]}</span>: {KINDS.find((k) => k[1] === d.kind)?.[2] ?? d.kind} ({d.period}), {formatMoment(d.updatedAt)}
            {d.detail && <p className="mt-1 text-muted">{d.detail}</p>}</li>)}</ul> : <p className="mt-1 text-xs text-muted">None yet.</p>}
        </div>
      </div>
    </Card>
  )
}
