import type { Pool } from 'pg'
import { todayIn } from './dates'

const read = async (db: Pool, userId: string) => {
  const { rows } = await db.query(
    `select u.name, u.email, u."createdAt" as "createdAt", p.time_zone as "timeZone", p.weekly_target as "weeklyTarget",
            p.theme, p.onboarded_at is not null as onboarded, p.experience, p.language, p.goal,
            p.daily_target as "dailyTarget", p.revision_intervals as "revisionIntervals", n.revision_reminders as "revisionReminders",
            n.email_upcoming as "emailUpcoming", n.email_overdue as "emailOverdue", n.email_daily_goal as "emailDailyGoal",
            n.email_inactivity as "emailInactivity", n.email_weekly as "emailWeekly", n.reminder_hour as "reminderHour"
     from "user" u join user_profiles p on p.user_id = u.id join notification_preferences n on n.user_id = u.id
     where u.id = $1`, [userId])
  return rows[0]
}

export async function getProfile(db: Pool, userId: string) {
  const found = await read(db, userId)
  if (found) return found
  // First visit: create the default rows, then read them.
  await db.query('insert into user_profiles (user_id) values ($1) on conflict do nothing', [userId])
  await db.query('insert into notification_preferences (user_id) values ($1) on conflict do nothing', [userId])
  return read(db, userId)
}
export const userToday = async (db: Pool, userId: string) => todayIn((await getProfile(db, userId)).timeZone)
