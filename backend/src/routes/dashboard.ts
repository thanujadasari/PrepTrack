import { Hono } from 'hono'
import type { AppContext } from '../env'
import { dailyConcept, loadRoadmap } from '../services/progress'
import { getProfile } from '../utils/profile'
import { overview } from './analytics'
import { listPlatforms } from './platforms'
import { columns } from './questions'

// The whole dashboard in one request, instead of one request per card.
export const dashboard = new Hono<AppContext>()
  .get('/', async (c) => {
    const db = c.get('db'), userId = c.get('userId'), me = await getProfile(db, userId)
    // Independent reads run side by side (the pool allows 3 connections).
    const [o, road, all, recent, upcoming] = await Promise.all([
      overview(db, userId, me),
      loadRoadmap(db, userId, me),
      listPlatforms(db, userId, me),
      db.query(`select ${columns} from coding_questions q where q.user_id = $1 and q.status <> 'Not Started' order by q.updated_at desc limit 6`, [userId]),
      db.query(
        `select r.id, q.title, q.problem_url as "problemUrl", r.due_date as "dueDate" from question_revisions r join coding_questions q on q.id = r.question_id
         where r.user_id = $1 and r.status = 'pending' order by r.due_date, q.title limit 5`, [userId]),
    ])
    const concept = await dailyConcept(db, userId, road)
    // Only platforms the learner actually added.
    const platforms = all.filter((p) => p.status !== 'not_connected')
    const current = road.current
    return c.json({
      overview: o, concept, platforms, recent: recent.rows, upcoming: upcoming.rows,
      roadmap: {
        solved: road.solved, total: road.total, recommended: road.recommended, weak: road.weak,
        current: current && { id: current.id, name: current.name, solved: current.solved, total: current.total, order: current.order },
      },
    })
  })
