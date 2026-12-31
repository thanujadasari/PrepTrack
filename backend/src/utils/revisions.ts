import type { PoolClient } from 'pg'
import { addDays } from './dates'

/** Adds the learner's revision schedule for a newly solved question. Does nothing if it already has revisions. */
export async function scheduleRevisions(client: PoolClient, userId: string, questionId: string, today: string, intervals: number[]) {
  const existing = await client.query('select 1 from question_revisions where question_id = $1 limit 1', [questionId])
  if (existing.rowCount) return 0
  let added = 0
  for (const days of intervals) {
    const due = addDays(today, days)
    const r = await client.query(
      `insert into question_revisions (user_id, question_id, due_date) values ($1,$2,$3) on conflict do nothing returning id`, [userId, questionId, due])
    if (!r.rows[0]) continue
    await client.query(`insert into revision_history (revision_id, action, new_due_date) values ($1,'scheduled',$2)`, [r.rows[0].id, due])
    added++
  }
  return added
}
