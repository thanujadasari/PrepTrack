import { Hono } from 'hono'
import { z } from 'zod'
import type { Pool, PoolClient } from 'pg'
import { transaction } from '../db/connection'
import type { AppContext } from '../env'
import { body, isoDate, paramId, query } from '../middleware/validation'
import { fail } from '../utils/errors'
import { todayIn } from '../utils/dates'
import { getProfile } from '../utils/profile'
import { scheduleRevisions } from '../utils/revisions'
import { urlKey } from '../utils/url'
import { markAttempted, markSolved, recordAttempt } from '../services/progress'

export { urlKey }

const platform = z.enum(['leetcode', 'hackerrank', 'geeksforgeeks', 'codechef', 'codeforces', 'other'])
const difficulty = z.enum(['Easy', 'Medium', 'Hard'])
const status = z.enum(['Not Started', 'Attempted', 'Solved', 'Needs Revision'])
const input = z.object({
  title: z.string().trim().min(1).max(200),
  platform, difficulty, status,
  problemUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(500)]).default(''),
  topics: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  solvedOn: z.union([z.literal(''), isoDate]).default(''),
  notes: z.string().max(5000).default(''),
  timeTaken: z.number().int().min(1).max(10000).nullable().default(null),
})
type Input = z.infer<typeof input>

export const columns = `q.id, q.title, q.platform, q.problem_url as "problemUrl", q.difficulty, q.status, q.solved_on as "solvedOn",
  q.notes, q.time_taken_minutes as "timeTaken", q.created_at as "createdAt",
  array(select t.name from question_topics qt join topics t on t.id = qt.topic_id where qt.question_id = q.id order by t.name) as topics,
  (select min(r.due_date) from question_revisions r where r.question_id = q.id and r.status = 'pending') as "nextRevision",
  (select count(*) from question_attempts a where a.question_id = q.id)::int as attempts,
  q.verified_platform as "verifiedBy", q.verified_at as "verifiedAt", q.verified_via as "verifiedVia"`

type Me = Awaited<ReturnType<typeof getProfile>>
function values(today: string, data: Input) {
  let solvedOn: string | null = data.solvedOn || null
  if (data.status === 'Solved') solvedOn ??= today
  if (data.status === 'Not Started' || data.status === 'Attempted') solvedOn = null
  if (solvedOn && solvedOn > today) fail(400, 'Date solved cannot be in the future.')
  return [data.title, data.platform, data.problemUrl || null, urlKey(data.problemUrl), data.difficulty, data.status, solvedOn, data.notes, data.timeTaken]
}

async function saveLinks(client: PoolClient, userId: string, questionId: string, data: Input, solvedOn: unknown, me: Me) {
  await client.query('delete from question_topics where question_id = $1', [questionId])
  for (const name of new Set(data.topics)) {
    const find = () => client.query('select id from topics where lower(name) = lower($1) and (user_id is null or user_id = $2)', [name, userId])
    let topic = (await find()).rows[0]
    if (!topic) {
      await client.query('insert into topics (user_id, name) values ($1, $2) on conflict do nothing', [userId, name])
      topic = (await find()).rows[0]
    }
    await client.query('insert into question_topics values ($1, $2) on conflict do nothing', [questionId, topic.id])
  }
  await client.query(`delete from daily_activity where question_id = $1 and kind = 'solved'`, [questionId])
  if (!solvedOn) return
  await client.query(`insert into daily_activity values ($1, $2, $3, 'solved')`, [userId, questionId, solvedOn])
  await scheduleRevisions(client, userId, questionId, todayIn(me.timeZone), me.revisionIntervals)
}

const duplicate = (error: unknown): never => {
  if ((error as { code?: string }).code === '23505') fail(409, 'You have already added a question with this problem URL.')
  throw error
}

const getOne = async (db: Pool, userId: string, id: string) => {
  const { rows } = await db.query(`select ${columns} from coding_questions q where q.id = $1 and q.user_id = $2`, [id, userId])
  return rows[0] ?? fail(404, 'Question not found.')
}

const filters = z.object({
  search: z.string().max(100).optional(),
  platform: platform.optional(),
  difficulty: difficulty.optional(),
  status: status.optional(),
  topic: z.string().max(40).optional(),
  sort: z.enum(['newest', 'oldest', 'solved', 'difficulty']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
})
const orders = {
  newest: 'q.created_at desc', oldest: 'q.created_at asc', solved: 'q.solved_on desc nulls last, q.created_at desc',
  difficulty: `case q.difficulty when 'Easy' then 1 when 'Medium' then 2 else 3 end, q.created_at desc`,
}

export const questions = new Hono<AppContext>()
  .get('/', async (c) => {
    const f = query(c, filters), params: unknown[] = [c.get('userId')], where = ['q.user_id = $1']
    const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)) }
    if (f.search) add(`q.title ilike ?`, `%${f.search.replace(/[\\%_]/g, '\\$&')}%`)
    if (f.platform) add('q.platform = ?', f.platform)
    if (f.difficulty) add('q.difficulty = ?', f.difficulty)
    if (f.status) add('q.status = ?', f.status)
    if (f.topic) add('exists (select 1 from question_topics qt join topics t on t.id = qt.topic_id where qt.question_id = q.id and t.name = ?)', f.topic)
    const from = `from coding_questions q where ${where.join(' and ')}`
    const count = await c.get('db').query(`select count(*)::int as total ${from}`, params)
    const { rows } = await c.get('db').query(
      `select ${columns} ${from} order by ${orders[f.sort]}, q.id limit ${f.pageSize} offset ${(f.page - 1) * f.pageSize}`, params)
    return c.json({ items: rows, total: count.rows[0].total, page: f.page, pageSize: f.pageSize })
  })
  .get('/topics', async (c) => {
    const { rows } = await c.get('db').query('select name from topics where user_id is null or user_id = $1 order by name', [c.get('userId')])
    return c.json(rows.map((r) => r.name))
  })
  .post('/', async (c) => {
    const data = await body(c, input), db = c.get('db'), userId = c.get('userId')
    const me = await getProfile(db, userId), v = values(todayIn(me.timeZone), data)
    const id = await transaction(db, async (client) => {
      const { rows } = await client.query(
        `insert into coding_questions (user_id, title, platform, problem_url, url_key, difficulty, status, solved_on, notes, time_taken_minutes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [userId, ...v])
      await saveLinks(client, userId, rows[0].id, data, v[6], me)
      return rows[0].id as string
    }).catch(duplicate)
    return c.json(await getOne(db, userId, id), 201)
  })
  .get('/:id', async (c) => c.json(await getOne(c.get('db'), c.get('userId'), paramId(c))))
  .put('/:id', async (c) => {
    const id = paramId(c), data = await body(c, input), db = c.get('db'), userId = c.get('userId')
    await getOne(db, userId, id)
    const me = await getProfile(db, userId), v = values(todayIn(me.timeZone), data)
    await transaction(db, async (client) => {
      await client.query(
        `update coding_questions set title=$3, platform=$4, problem_url=$5, url_key=$6, difficulty=$7, status=$8,
           solved_on=$9, notes=$10, time_taken_minutes=$11, updated_at=now() where id=$1 and user_id=$2`, [id, userId, ...v])
      await saveLinks(client, userId, id, data, v[6], me)
    }).catch(duplicate)
    return c.json(await getOne(db, userId, id))
  })
  .get('/:id/attempts', async (c) => {
    const id = paramId(c)
    await getOne(c.get('db'), c.get('userId'), id)
    const { rows } = await c.get('db').query(
      `select id, attempted_on as "attemptedOn", solved, minutes, note, source from question_attempts where question_id = $1 and user_id = $2 order by created_at desc`,
      [id, c.get('userId')])
    return c.json(rows)
  })
  .post('/:id/attempts', async (c) => {
    const id = paramId(c), db = c.get('db'), userId = c.get('userId')
    const data = await body(c, z.object({ solved: z.boolean(), minutes: z.number().int().min(1).max(10000).nullable().default(null), note: z.string().max(2000).default('') }))
    await getOne(db, userId, id)
    const me = await getProfile(db, userId), today = todayIn(me.timeZone)
    await transaction(db, async (client) => {
      await recordAttempt(client, userId, id, today, data.solved, 'manual', data.minutes, data.note)
      if (data.solved) await markSolved(client, userId, id, today, me.revisionIntervals)
      else await markAttempted(client, id)
    })
    return c.json(await getOne(db, userId, id), 201)
  })
  .delete('/:id', async (c) => {
    const result = await c.get('db').query('delete from coding_questions where id = $1 and user_id = $2', [paramId(c), c.get('userId')])
    if (!result.rowCount) fail(404, 'Question not found.')
    return c.body(null, 204)
  })
