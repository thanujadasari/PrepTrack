import type { Pool, PoolClient } from 'pg'
import { ALL_PROBLEMS, PROBLEM_BY_KEY, TOPIC_BY_ID, type Problem } from '../content/topics'
import { todayIn } from '../utils/dates'
import type { getProfile } from '../utils/profile'
import { scheduleRevisions } from '../utils/revisions'
import { urlKey } from '../utils/url'
import { build, recommend, weakness, type Assessment, type Mine, type Progress } from './roadmap'

// Database side of the roadmap. Roadmap problems are solved when the learner's copy in My Questions is solved,
// so My Questions, the roadmap, revisions and analytics always agree.

export type Me = Awaited<ReturnType<typeof getProfile>>
// Every address of every roadmap problem, including its versions on other platforms.
const KEY_BY_URL = new Map(ALL_PROBLEMS.flatMap((p) => [p.url, ...p.versions.map((v) => v.url)].map((u) => [urlKey(u)!, p.key] as const)))
export const PROBLEM_BY_URL_KEY = new Map([...KEY_BY_URL].map(([k, key]) => [k, PROBLEM_BY_KEY.get(key)!]))
const URL_KEYS = [...KEY_BY_URL.keys()]

export async function loadRoadmap(db: Pool, userId: string, me: Me) {
  const today = todayIn(me.timeZone)
  const rows = await db.query(
    `select problem_key as key, status, attempts, found_hard as "foundHard", updated_at as "updatedAt" from roadmap_progress where user_id = $1`, [userId])
  const own = await db.query(
    `select q.id, q.url_key as "urlKey", q.solved_on is not null as solved, q.notes, q.verified_platform as "verifiedBy", q.verified_at as "verifiedAt", q.verified_via as "verifiedVia",
            exists (select 1 from question_revisions r where r.question_id = q.id and r.status = 'pending' and r.due_date <= $3) as due
     from coding_questions q where q.user_id = $1 and q.url_key = any($2)`, [userId, URL_KEYS, today])
  const scores = await db.query(
    `select distinct on (topic_id) topic_id as "topicId", correct, total from topic_assessments where user_id = $1 order by topic_id, taken_at desc`, [userId])
  const progress = new Map<string, Progress>(rows.rows.map((r) => [r.key, { ...r, updatedAt: new Date(r.updatedAt).toISOString() }]))
  const mine = new Map<string, Mine>(), due = new Set<string>()
  for (const r of own.rows) {
    const key = KEY_BY_URL.get(r.urlKey)
    if (!key) continue
    // A problem can be tracked under more than one platform's version; any solved copy counts.
    const before = mine.get(key)
    mine.set(key, { questionId: before?.questionId ?? r.id, solved: !!before?.solved || r.solved, notes: before?.notes || r.notes,
      verifiedBy: before?.verifiedBy ?? r.verifiedBy, verifiedAt: before?.verifiedAt ?? r.verifiedAt, verifiedVia: before?.verifiedVia ?? r.verifiedVia })
    if (r.due) due.add(key)
  }
  const used = await db.query(`select platform from connected_platforms where user_id = $1 and username <> ''`, [userId])
  const assessments = new Map<string, Assessment>(scores.rows.map((r) => [r.topicId, { correct: r.correct, total: r.total }]))
  const built = build(progress, mine, due, me.experience, assessments)
  const weak = weakness(built.topics, progress, today, me.revisionIntervals)
  return { today, progress, ...built, weak, recommended: recommend(built, weak, used.rows.map((r) => r.platform)) }
}
export type Road = Awaited<ReturnType<typeof loadRoadmap>>

/** One concept a day from topics the learner has opened: weak topics and the current topic first, no repeats for 14 days. */
export async function dailyConcept(db: Pool, userId: string, road: Road) {
  const shown = await db.query(
    `select concept_date::text as d, topic_id as "topicId", concept_index as i from daily_concepts where user_id = $1 order by concept_date desc limit 40`, [userId])
  let pick = shown.rows.find((r) => r.d === road.today) as { topicId: string; i: number } | undefined
  if (!pick) {
    const opened = road.topics.filter((t) => t.open).map((t) => t.id)
    const weak = road.weak.map((w) => w.id), current = road.current?.id
    const order = (Date.parse(road.today) / 86_400_000) % 2 === 0 ? [...weak, current, ...opened] : [current, ...weak, ...opened]
    const candidates = [...new Set(order.filter((x): x is string => !!x && opened.includes(x)))]
    const recent = new Set(shown.rows.slice(0, 14).map((r) => `${r.topicId}#${r.i}`))
    const all = candidates.flatMap((id) => TOPIC_BY_ID.get(id)!.concepts.map((_, i) => ({ topicId: id, i })))
    const age = (k: { topicId: string; i: number }) => { const at = shown.rows.findIndex((r) => r.topicId === k.topicId && r.i === k.i); return at === -1 ? 99 : at }
    pick = all.find((k) => !recent.has(`${k.topicId}#${k.i}`)) ?? [...all].sort((a, b) => age(b) - age(a))[0]
    await db.query('insert into daily_concepts values ($1,$2,$3,$4) on conflict do nothing', [userId, road.today, pick.topicId, pick.i])
  }
  const topic = TOPIC_BY_ID.get(pick.topicId)!
  return { date: road.today, topicId: topic.id, topicName: topic.name, ...topic.concepts[pick.i], use: topic.uses[0], java: topic.java }
}

/** The learner's copy of a roadmap problem in My Questions, created if missing and tagged with its topic. */
export async function ensureQuestion(client: PoolClient, userId: string, p: Problem, as?: { platform: string; url: string; title: string }) {
  const r = await client.query(
    `insert into coding_questions (user_id, title, platform, problem_url, url_key, difficulty, status)
     values ($1,$2,$3,$4,$5,$6,'Not Started')
     on conflict (user_id, url_key) where url_key is not null do update set updated_at = now() returning id`,
    [userId, as?.title ?? p.title, as?.platform ?? p.platform, as?.url ?? p.url, urlKey(as?.url ?? p.url), p.difficulty])
  const id = r.rows[0].id as string
  await client.query(
    `insert into topics (user_id, name) select $1, $2
     where not exists (select 1 from topics where lower(name) = lower($2) and (user_id is null or user_id = $1)) on conflict do nothing`, [userId, p.topicName])
  await client.query(
    `insert into question_topics select $1::uuid, id from topics where lower(name) = lower($2) and (user_id is null or user_id = $3)
     order by user_id nulls first limit 1 on conflict do nothing`, [id, p.topicName, userId])
  return id
}

export const recordAttempt = (client: PoolClient, userId: string, questionId: string, today: string, solved: boolean,
  source: 'manual' | 'roadmap' | 'platform', minutes: number | null = null, note = '') =>
  client.query(`insert into question_attempts (user_id, question_id, attempted_on, solved, minutes, note, source) values ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, questionId, today, solved, minutes, note, source])

export const markAttempted = (client: PoolClient, questionId: string) =>
  client.query(`update coding_questions set status = 'Attempted', updated_at = now() where id = $1 and status = 'Not Started'`, [questionId])

/** Marks a question solved (self-reported), records the day and schedules revisions. */
export async function markSolved(client: PoolClient, userId: string, questionId: string, today: string, intervals: number[]) {
  const r = await client.query(
    `update coding_questions set status = case when status = 'Needs Revision' then status else 'Solved' end,
       solved_on = coalesce(solved_on, $3), updated_at = now() where id = $1 and user_id = $2 returning solved_on`, [questionId, userId, today])
  await client.query(`insert into daily_activity values ($1,$2,$3,'solved') on conflict do nothing`, [userId, questionId, r.rows[0].solved_on])
  await scheduleRevisions(client, userId, questionId, today, intervals)
}
