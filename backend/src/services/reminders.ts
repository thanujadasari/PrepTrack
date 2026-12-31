import type { Pool } from 'pg'
import { frontendUrl, type Env } from '../env'
import { overview } from '../routes/analytics'
import { addDays } from '../utils/dates'
import { sendEmail } from '../utils/email'
import { getProfile } from '../utils/profile'
import { loadRoadmap } from './progress'

type Item = { kind: string; period: string; text: string }
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The learner's local date, hour and weekday, so reminders follow their time zone. */
export function localTime(now: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(now).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday }
}

/**
 * Email reminders, run every hour. Each learner gets at most one email, at their chosen local hour, with the reminders they turned on.
 * A reminder is claimed in notification_deliveries before sending, so the same one is never sent twice.
 */
export async function runReminders(db: Pool, env: Env, now = new Date()) {
  const { rows: users } = await db.query(
    `select u.id, u.email, u.name, n.email_upcoming as upcoming, n.email_overdue as overdue, n.email_daily_goal as "dailyGoal",
            n.email_inactivity as inactivity, n.email_weekly as weekly, n.reminder_hour as hour, p.time_zone as "timeZone",
            exists (select 1 from notification_deliveries d where d.user_id = u.id and d.status = 'failed' and d.attempts < 3
                    and d.updated_at > now() - interval '1 day') as "hasRetry"
     from "user" u join notification_preferences n on n.user_id = u.id join user_profiles p on p.user_id = u.id
     where n.email_upcoming or n.email_overdue or n.email_daily_goal or n.email_inactivity or n.email_weekly`)
  const summary = { checked: users.length, emails: 0, sent: 0, skipped: 0, failed: 0, retried: 0 }
  for (const u of users) {
    const local = localTime(now, u.timeZone)
    // At the chosen hour, everything due. Later the same day, only a retry of what failed to send (at most three tries).
    const retry = local.hour > u.hour && u.hasRetry
    if (local.hour !== u.hour && !retry) continue
    let failed: Set<string> | null = null
    if (retry) {
      const r = await db.query(`select kind, period from notification_deliveries where user_id = $1 and status = 'failed' and attempts < 3`, [u.id])
      failed = new Set(r.rows.map((d) => `${d.kind}|${d.period}`))
    }
    const me = await getProfile(db, u.id), o = await overview(db, u.id, me, now)
    const items: Item[] = []
    if (u.upcoming && o.revisions.today) items.push({ kind: 'upcoming_revision', period: local.date, text: `${plural(o.revisions.today, 'revision')} due today.` })
    if (u.overdue && o.revisions.overdue) items.push({ kind: 'overdue_revision', period: local.date, text: `${plural(o.revisions.overdue, 'revision')} overdue. Start with the oldest one.` })
    if (u.dailyGoal && o.todaySolved < me.dailyTarget) {
      const next = (await loadRoadmap(db, u.id, me)).recommended
      items.push({ kind: 'daily_goal', period: local.date, text: `Today's goal is ${plural(me.dailyTarget, 'problem')}.${next ? ` Your next problem: ${next.title} (${next.url}).` : ''}` })
    }
    if (u.inactivity && o.gapDays !== null && o.gapDays >= 3)
      items.push({ kind: 'inactivity', period: `since ${addDays(o.today, -o.gapDays)}`, text: `You last practised ${o.gapDays} days ago. Restart with one easy problem today; that is enough.` })
    if (u.weekly && local.weekday === 'Mon') {
      const from = addDays(o.week[0].date, -7), to = addDays(o.week[0].date, -1)
      const week = o.activity.filter((d) => d.date >= from && d.date <= to)
      const solved = week.reduce((n, d) => n + d.solved, 0), revised = week.reduce((n, d) => n + d.revised, 0)
      items.push({ kind: 'weekly_summary', period: `week of ${from}`, text: `Last week: ${plural(solved, 'problem')} solved and ${plural(revised, 'revision')} done, on ${plural(week.length, 'day')}. Weekly target: ${o.weeklyTarget}.` })
    }
    const claimed: (Item & { id: number })[] = []
    for (const item of items) {
      if (failed && !failed.has(`${item.kind}|${item.period}`)) continue
      // Claim first. A failed one may be retried up to three times; a sent or skipped one never again.
      const r = await db.query(
        `insert into notification_deliveries (user_id, kind, period, status) values ($1,$2,$3,'sending')
         on conflict (user_id, kind, period) do update set status = 'sending', attempts = notification_deliveries.attempts + 1, updated_at = now()
           where notification_deliveries.status = 'failed' and notification_deliveries.attempts < 3
         returning id`, [u.id, item.kind, item.period])
      if (r.rows[0]) claimed.push({ ...item, id: r.rows[0].id })
    }
    if (!claimed.length) continue
    const subject = claimed.length === 1 ? `PrepTrack: ${claimed[0].text.split('.')[0]}` : 'Your PrepTrack reminders'
    const text = [`Hi ${u.name.split(' ')[0]},`, '', ...claimed.map((c) => `- ${c.text}`), '', `Open PrepTrack: ${frontendUrl(env)}`,
      `Change or stop these emails: ${frontendUrl(env)}/settings`].join('\n')
    const result = await sendEmail(env, u.email, subject, text)
    await db.query(`update notification_deliveries set status = $2, detail = $3, updated_at = now() where id = any($1)`,
      [claimed.map((c) => c.id), result.status, result.detail])
    summary.emails++
    summary[result.status]++
    if (retry) summary.retried++
  }
  return summary
}
