import { Hono } from 'hono'
import type { Pool } from 'pg'
import type { AppContext } from '../env'
import { loadRoadmap, type Me } from '../services/progress'
import { addDays, streaks, todayIn } from '../utils/dates'
import { getProfile } from '../utils/profile'

// "Solved" means the question has a solved date, so "Needs Revision" still counts.
const solved = 'from coding_questions q where q.user_id = $1 and q.solved_on is not null'

const activity = async (db: Pool, userId: string) => {
  const { rows } = await db.query(
    `select activity_date as date, count(*) filter (where kind='solved')::int as solved,
            count(*) filter (where kind='revised')::int as revised
     from daily_activity where user_id = $1 group by 1 order by 1`, [userId])
  return rows as { date: string; solved: number; revised: number }[]
}

/** Counts used by both the dashboard and analytics. All from PrepTrack's own records. */
/** `now` lets the hourly reminder job use its own scheduled time. */
export async function overview(db: Pool, userId: string, me: Me, now = new Date()) {
  const today = todayIn(me.timeZone, now)
  const days = await activity(db, userId)
  const { rows: levels } = await db.query(`select q.difficulty, count(*)::int as n ${solved} group by 1`, [userId])
  const due = await db.query(
    `select count(*) filter (where status = 'pending' and due_date = $2)::int as today,
            count(*) filter (where status = 'pending' and due_date < $2)::int as overdue,
            count(*) filter (where status = 'pending' and due_date > $2)::int as upcoming,
            count(*) filter (where status = 'completed')::int as completed
     from question_revisions where user_id = $1`, [userId, today])
  const difficulty = ['Easy', 'Medium', 'Hard'].map((name) => ({ name, value: levels.find((r) => r.difficulty === name)?.n ?? 0 }))
  const solvedDays = days.filter((d) => d.solved > 0)
  const count = (from: string, to: string) => solvedDays.filter((d) => d.date >= from && d.date <= to).reduce((n, d) => n + d.solved, 0)
  // Weeks run Monday to Sunday.
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  const lastActive = days.at(-1)?.date ?? null
  return {
    today, total: difficulty.reduce((n, l) => n + l.value, 0), difficulty,
    streak: streaks(solvedDays.map((d) => d.date), today),
    week: Array.from({ length: 7 }, (_, i) => { const date = addDays(monday, i); return { date, solved: count(date, date) } }),
    weekTotal: count(monday, addDays(monday, 6)),
    // Compare with the same number of days last week.
    lastWeekToDate: count(addDays(monday, -7), addDays(today, -7)),
    weeklyTarget: me.weeklyTarget, dailyTarget: me.dailyTarget, todaySolved: count(today, today),
    gapDays: lastActive ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastActive}T00:00:00Z`)) / 86_400_000) : null,
    activeDays30: days.filter((d) => d.date > addDays(today, -30)).length,
    revisions: due.rows[0], activity: days,
  }
}

const questionTopics = async (db: Pool, userId: string) => {
  const { rows } = await db.query(
    `select t.name as topic, count(*)::int as total,
            count(*) filter (where q.solved_on is not null)::int as solved,
            count(*) filter (where q.status in ('Attempted','Needs Revision'))::int as struggling,
            count(*) filter (where q.status = 'Needs Revision')::int as revise
     from coding_questions q join question_topics qt on qt.question_id = q.id join topics t on t.id = qt.topic_id
     where q.user_id = $1 group by t.name order by solved desc, t.name`, [userId])
  return rows
}
const platformStats = async (db: Pool, userId: string) => {
  const { rows } = await db.query(
    `select p.platform,
       (select count(*)::int ${solved} and q.platform = p.platform) as tracked,
       (select s.total from connected_platforms c join platform_stats s on s.connected_platform_id = c.id
         where c.user_id = $1 and c.platform = p.platform) as reported
     from unnest(array['leetcode','hackerrank','geeksforgeeks','codechef','other']) as p(platform)`, [userId])
  return rows
}
const revisionPerformance = async (db: Pool, userId: string, today: string) => {
  const { rows } = await db.query(
    `select count(*) filter (where status = 'completed' and completed_on <= due_date)::int as "onTime",
            count(*) filter (where status = 'completed' and completed_on > due_date)::int as late,
            count(*) filter (where status = 'pending' and due_date < $2)::int as overdue,
            (select count(*)::int from revision_history h join question_revisions r on r.id = h.revision_id
              where r.user_id = $1 and h.action = 'rescheduled') as rescheduled
     from question_revisions where user_id = $1`, [userId, today])
  return rows[0]
}

export const analytics = new Hono<AppContext>()
  // Everything the Analytics page shows, in one request.
  .get('/', async (c) => {
    const db = c.get('db'), userId = c.get('userId'), me = await getProfile(db, userId)
    const [o, road, topics, platforms, revisions] = await Promise.all([
      overview(db, userId, me), loadRoadmap(db, userId, me), questionTopics(db, userId), platformStats(db, userId),
      revisionPerformance(db, userId, todayIn(me.timeZone)),
    ])
    return c.json({
      overview: o, topics, platforms, revisions,
      roadmap: { solved: road.solved, total: road.total, topics: road.topics.map(({ problems: _p, ...t }) => t), weak: road.weak },
    })
  })
