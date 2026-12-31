import { Hono } from 'hono'
import type { AppContext } from '../env'
import { getProfile } from '../utils/profile'
import { overview } from './analytics'

// In-app notifications for the bell: revisions, a gentle restart after missed days, today's goal and the week so far.
export const notifications = new Hono<AppContext>()
  .get('/', async (c) => {
    const db = c.get('db'), userId = c.get('userId'), me = await getProfile(db, userId)
    const o = await overview(db, userId, me)
    const items: { kind: string; text: string; to: string }[] = []
    const due = o.revisions.today + o.revisions.overdue
    if (me.revisionReminders && due) items.push({ kind: 'revision', text: `${due} revision${due > 1 ? 's' : ''} due today or overdue.`, to: '/revisions' })
    if (o.gapDays !== null && o.gapDays >= 2) items.push({ kind: 'restart', text: `You last practised ${o.gapDays} days ago. Let's restart with one easy problem today.`, to: '/roadmap' })
    if (o.todaySolved >= me.dailyTarget) items.push({ kind: 'goal', text: `Today's goal reached: ${o.todaySolved} solved.`, to: '/' })
    else items.push({ kind: 'goal', text: `Today's goal: ${o.todaySolved} of ${me.dailyTarget}. One problem is enough to keep going.`, to: '/roadmap' })
    const revised = o.activity.filter((d) => d.date >= o.week[0].date).reduce((n, d) => n + d.revised, 0)
    items.push({ kind: 'week', text: `This week so far: ${o.weekTotal} solved and ${revised} revised. Weekly target ${o.weeklyTarget}.`, to: '/analytics' })
    return c.json({ alert: items.some((i) => i.kind === 'revision' || i.kind === 'restart'), items })
  })
  // The learner's own reminder emails and what happened to each.
  .get('/history', async (c) => {
    const { rows } = await c.get('db').query(
      `select id, kind, period, status, detail, attempts, updated_at as "updatedAt" from notification_deliveries where user_id = $1 order by created_at desc limit 15`,
      [c.get('userId')])
    return c.json(rows)
  })
