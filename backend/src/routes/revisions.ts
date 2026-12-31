import { Hono } from 'hono'
import { z } from 'zod'
import type { Pool } from 'pg'
import { transaction } from '../db/connection'
import type { AppContext } from '../env'
import { body, isoDate, paramId } from '../middleware/validation'
import { fail } from '../utils/errors'
import { userToday } from '../utils/profile'

const notes = z.string().max(2000)
const own = async (db: Pool, userId: string, id: string) => {
  const { rows } = await db.query('select * from question_revisions where id = $1 and user_id = $2', [id, userId])
  return rows[0] ?? fail(404, 'Revision not found.')
}
const duplicate = (error: unknown): never => {
  if ((error as { code?: string }).code === '23505') fail(409, 'This question is already scheduled for that date.')
  throw error
}
const future = async (db: Pool, userId: string, date: string) => {
  if (date < (await userToday(db, userId))) fail(400, 'Choose today or a later date.')
}

export const revisions = new Hono<AppContext>()
  .get('/', async (c) => {
    const db = c.get('db'), userId = c.get('userId')
    const { rows } = await db.query(
      `select r.id, r.question_id as "questionId", q.title, q.problem_url as "problemUrl", q.difficulty,
              r.due_date as "dueDate", r.status, r.notes, r.completed_on as "completedOn"
       from question_revisions r join coding_questions q on q.id = r.question_id
       where r.user_id = $1 order by r.due_date, q.title`, [userId])
    return c.json({ today: await userToday(db, userId), items: rows })
  })
  .get('/:id/history', async (c) => {
    const id = paramId(c)
    await own(c.get('db'), c.get('userId'), id)
    const { rows } = await c.get('db').query(
      `select action, old_due_date as "oldDate", new_due_date as "newDate", created_at as "at"
       from revision_history where revision_id = $1 order by id`, [id])
    return c.json(rows)
  })
  .post('/', async (c) => {
    const data = await body(c, z.object({ questionId: z.uuid(), dueDate: isoDate, notes: notes.default('') }))
    const db = c.get('db'), userId = c.get('userId')
    const q = await db.query('select 1 from coding_questions where id = $1 and user_id = $2', [data.questionId, userId])
    if (!q.rowCount) fail(404, 'Question not found.')
    await future(db, userId, data.dueDate)
    const id = await transaction(db, async (client) => {
      const { rows } = await client.query(
        'insert into question_revisions (user_id, question_id, due_date, notes) values ($1,$2,$3,$4) returning id',
        [userId, data.questionId, data.dueDate, data.notes])
      await client.query(`insert into revision_history (revision_id, action, new_due_date) values ($1, 'scheduled', $2)`, [rows[0].id, data.dueDate])
      return rows[0].id
    }).catch(duplicate)
    return c.json({ id }, 201)
  })
  .put('/:id', async (c) => {
    const id = paramId(c), data = await body(c, z.object({ dueDate: isoDate, notes: notes.optional() }))
    const db = c.get('db'), revision = await own(db, c.get('userId'), id)
    if (revision.status === 'completed') fail(409, 'A completed revision cannot be changed. Schedule a new one.')
    const moved = revision.due_date !== data.dueDate
    if (moved) await future(db, c.get('userId'), data.dueDate)
    await transaction(db, async (client) => {
      await client.query('update question_revisions set due_date = $2, notes = coalesce($3, notes) where id = $1', [id, data.dueDate, data.notes ?? null])
      if (moved) await client.query(`insert into revision_history (revision_id, action, old_due_date, new_due_date) values ($1,'rescheduled',$2,$3)`, [id, revision.due_date, data.dueDate])
    }).catch(duplicate)
    return c.json({ id })
  })
  .post('/:id/complete', async (c) => {
    const id = paramId(c), db = c.get('db'), userId = c.get('userId')
    const revision = await own(db, userId, id), today = await userToday(db, userId)
    await transaction(db, async (client) => {
      const done = await client.query(`update question_revisions set status='completed', completed_on=$2 where id=$1 and status='pending'`, [id, today])
      if (!done.rowCount) return
      await client.query(`insert into revision_history (revision_id, action, old_due_date) values ($1,'completed',$2)`, [id, revision.due_date])
      await client.query(`insert into daily_activity values ($1,$2,$3,'revised') on conflict do nothing`, [userId, revision.question_id, today])
    })
    return c.json({ id })
  })
  .delete('/:id', async (c) => {
    const result = await c.get('db').query('delete from question_revisions where id = $1 and user_id = $2', [paramId(c), c.get('userId')])
    if (!result.rowCount) fail(404, 'Revision not found.')
    return c.body(null, 204)
  })
