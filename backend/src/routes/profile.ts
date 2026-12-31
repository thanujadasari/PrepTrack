import { Hono } from 'hono'
import { z } from 'zod'
import type { AppContext } from '../env'
import { body } from '../middleware/validation'
import { isTimeZone } from '../utils/dates'
import { getProfile } from '../utils/profile'

const update = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  timeZone: z.string().max(60).refine(isTimeZone, 'Unknown time zone').optional(),
  weeklyTarget: z.number().int().min(1).max(200).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  revisionReminders: z.boolean().optional(),
  emailUpcoming: z.boolean().optional(), emailOverdue: z.boolean().optional(), emailDailyGoal: z.boolean().optional(),
  emailInactivity: z.boolean().optional(), emailWeekly: z.boolean().optional(), reminderHour: z.number().int().min(0).max(23).optional(),
  onboarded: z.literal(true).optional(),
  experience: z.enum(['absolute_beginner', 'beginner', 'intermediate', 'advanced']).optional(),
  language: z.enum(['Java', 'Python', 'C++', 'JavaScript', 'Other']).optional(),
  goal: z.enum(['fundamentals', 'interviews', 'product_companies', 'competitive']).optional(),
  dailyTarget: z.number().int().min(1).max(20).optional(),
  revisionIntervals: z.array(z.number().int().min(1).max(365)).min(1).max(8)
    .refine((a) => new Set(a).size === a.length, 'Use each interval once').optional(),
})

export const profile = new Hono<AppContext>()
  .get('/', async (c) => c.json(await getProfile(c.get('db'), c.get('userId'))))
  .put('/', async (c) => {
    const data = await body(c, update)
    const db = c.get('db'), id = c.get('userId')
    await getProfile(db, id)
    if (data.name) await db.query('update "user" set name = $2, "updatedAt" = now() where id = $1', [id, data.name])
    await db.query(
      `update user_profiles set time_zone = coalesce($2, time_zone), weekly_target = coalesce($3, weekly_target),
         theme = coalesce($4, theme), onboarded_at = case when $5 then coalesce(onboarded_at, now()) else onboarded_at end
         ,experience = coalesce($6, experience), language = coalesce($7, language), goal = coalesce($8, goal),
         daily_target = coalesce($9, daily_target), revision_intervals = coalesce($10::int[], revision_intervals)
       where user_id = $1`,
      [id, data.timeZone ?? null, data.weeklyTarget ?? null, data.theme ?? null, data.onboarded ?? false,
        data.experience ?? null, data.language ?? null, data.goal ?? null, data.dailyTarget ?? null,
        data.revisionIntervals ? [...data.revisionIntervals].sort((a, b) => a - b) : null])
    if (data.revisionReminders !== undefined)
      await db.query('update notification_preferences set revision_reminders = $2 where user_id = $1', [id, data.revisionReminders])
    await db.query(
      `update notification_preferences set email_upcoming = coalesce($2, email_upcoming), email_overdue = coalesce($3, email_overdue),
         email_daily_goal = coalesce($4, email_daily_goal), email_inactivity = coalesce($5, email_inactivity),
         email_weekly = coalesce($6, email_weekly), reminder_hour = coalesce($7, reminder_hour) where user_id = $1`,
      [id, data.emailUpcoming ?? null, data.emailOverdue ?? null, data.emailDailyGoal ?? null, data.emailInactivity ?? null, data.emailWeekly ?? null, data.reminderHour ?? null])
    return c.json(await getProfile(db, id))
  })
