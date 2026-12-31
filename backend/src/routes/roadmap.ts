import { Hono } from 'hono'
import { z } from 'zod'
import { PROBLEM_BY_KEY, TOPICS, TOPIC_BY_ID, recommendPlatforms } from '../content/topics'
import { transaction } from '../db/connection'
import type { AppContext } from '../env'
import { body } from '../middleware/validation'
import { ensureQuestion, loadRoadmap, markAttempted, markSolved, recordAttempt, type Road } from '../services/progress'
import { help, quiz } from '../services/roadmap'
import { addDays } from '../utils/dates'
import { fail } from '../utils/errors'
import { getProfile } from '../utils/profile'

const summary = ({ problems: _problems, ...topic }: Road['topics'][number]) => topic
const topicOr404 = (id: string) => TOPIC_BY_ID.get(id) ?? fail(404, 'Topic not found.')
const problemOr404 = (key: string) => PROBLEM_BY_KEY.get(key) ?? fail(404, 'Problem not found.')

export const roadmap = new Hono<AppContext>()
  // Everything the roadmap page needs in one request. Problem lists load per topic.
  .get('/', async (c) => {
    const me = await getProfile(c.get('db'), c.get('userId')), road = await loadRoadmap(c.get('db'), c.get('userId'), me)
    return c.json({
      experience: me.experience, solved: road.solved, total: road.total, current: road.current && summary(road.current),
      topics: road.topics.map(summary), weak: road.weak, recommended: road.recommended, platforms: recommendPlatforms(me.experience, me.goal),
    })
  })
  .get('/topics/:id', async (c) => {
    const topic = topicOr404(c.req.param('id')), db = c.get('db'), userId = c.get('userId')
    const road = await loadRoadmap(db, userId, await getProfile(db, userId))
    const view = road.topics.find((t) => t.id === topic.id)!
    const history = await db.query(
      `select correct, total, taken_at as "takenAt" from topic_assessments where user_id = $1 and topic_id = $2 order by taken_at desc limit 5`, [userId, topic.id])
    const { problems: _p, concepts: _c, ...content } = topic
    return c.json({ ...content, ...view, previous: TOPICS[topic.order - 1]?.name ?? null, weak: road.weak.find((w) => w.id === topic.id) ?? null, assessmentHistory: history.rows })
  })
  .get('/topics/:id/quiz', async (c) => {
    const topic = topicOr404(c.req.param('id')), road = await loadRoadmap(c.get('db'), c.get('userId'), await getProfile(c.get('db'), c.get('userId')))
    const q = quiz(topic, c.get('userId') + road.today)
    // Answers stay on the server; the multiple-choice part is marked there.
    return c.json({ conceptual: q.conceptual, mcq: q.mcq.map(({ answer: _a, ...rest }) => rest) })
  })
  .post('/topics/:id/assessment', async (c) => {
    const topic = topicOr404(c.req.param('id')), db = c.get('db'), userId = c.get('userId')
    const data = await body(c, z.object({ knew: z.number().int().min(0), answers: z.record(z.string(), z.string().max(80)).default({}) }))
    const road = await loadRoadmap(db, userId, await getProfile(db, userId))
    const q = quiz(topic, userId + road.today)
    if (data.knew > q.conceptual.length) fail(400, 'Score does not match this topic check.')
    const results = q.mcq.map((m) => ({ id: m.id, answer: m.answer, correct: data.answers[m.id] === m.answer }))
    const correct = data.knew + results.filter((r) => r.correct).length, total = q.conceptual.length + q.mcq.length
    await db.query('insert into topic_assessments (user_id, topic_id, correct, total) values ($1,$2,$3,$4)', [userId, topic.id, correct, total])
    return c.json({ correct, total, results }, 201)
  })
  // Recovery: put the problems already solved in this topic back into the revision planner, two a day from tomorrow.
  .post('/topics/:id/revise', async (c) => {
    const topic = topicOr404(c.req.param('id')), db = c.get('db'), userId = c.get('userId')
    const road = await loadRoadmap(db, userId, await getProfile(db, userId))
    const ids = road.topics.find((t) => t.id === topic.id)!.problems.filter((p) => p.state === 'solved' && p.questionId).map((p) => p.questionId!)
    let added = 0
    await transaction(db, async (client) => {
      for (const [i, id] of ids.entries()) {
        const due = addDays(road.today, 1 + Math.floor(i / 2))
        const pending = await client.query(`select 1 from question_revisions where question_id = $1 and status = 'pending'`, [id])
        if (pending.rowCount) continue
        const r = await client.query(`insert into question_revisions (user_id, question_id, due_date, notes) values ($1,$2,$3,$4) returning id`,
          [userId, id, due, `Recovery revision for ${topic.name}`])
        await client.query(`insert into revision_history (revision_id, action, new_due_date) values ($1,'scheduled',$2)`, [r.rows[0].id, due])
        added++
      }
    })
    return c.json({ added, solved: ids.length })
  })
  .get('/problems/:key/help', (c) => c.json(help(problemOr404(c.req.param('key')), c.req.query('reveal') === 'solution')))
  .put('/problems/:key', async (c) => {
    const problem = problemOr404(c.req.param('key')), db = c.get('db'), userId = c.get('userId')
    const data = await body(c, z.object({ status: z.enum(['in_progress', 'attempted', 'solved']), foundHard: z.boolean().optional() }))
    const me = await getProfile(db, userId), road = await loadRoadmap(db, userId, me)
    const view = road.topics.find((t) => t.id === problem.topicId)!.problems.find((p) => p.key === problem.key)!
    if (view.state === 'locked') fail(409, 'Solve the problem before this one first.')
    if (view.state === 'solved') fail(409, 'This problem is already solved. To undo it, change its status in My Questions.')
    await transaction(db, async (client) => {
      await client.query(
        `insert into roadmap_progress (user_id, problem_key, status, attempts, found_hard, solved_at)
         values ($1,$2,$3, case when $3 = 'attempted' then 1 else 0 end, coalesce($4,false), case when $3 = 'solved' then now() end)
         on conflict (user_id, problem_key) do update set status = excluded.status,
           attempts = roadmap_progress.attempts + (case when excluded.status = 'attempted' then 1 else 0 end),
           found_hard = coalesce($4, roadmap_progress.found_hard), solved_at = excluded.solved_at, updated_at = now()`,
        [userId, problem.key, data.status, data.foundHard ?? null])
      if (data.status === 'in_progress') return
      const id = await ensureQuestion(client, userId, problem)
      await recordAttempt(client, userId, id, road.today, data.status === 'solved', 'roadmap')
      if (data.status === 'solved') await markSolved(client, userId, id, road.today, me.revisionIntervals)
      else await markAttempted(client, id)
    })
    return c.json({ ok: true })
  })
  // Notes live on the problem's entry in My Questions, so they show in both places.
  .put('/problems/:key/notes', async (c) => {
    const problem = problemOr404(c.req.param('key')), db = c.get('db'), userId = c.get('userId')
    const data = await body(c, z.object({ notes: z.string().max(5000) }))
    await transaction(db, async (client) => {
      const id = await ensureQuestion(client, userId, problem)
      await client.query('update coding_questions set notes = $2, updated_at = now() where id = $1', [id, data.notes])
    })
    return c.json({ ok: true })
  })
