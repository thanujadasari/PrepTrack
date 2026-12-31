import { Hono, type Context } from 'hono'
import { z } from 'zod'
import type { Pool } from 'pg'
import { recommendPlatforms } from '../content/topics'
import { createPool } from '../db/connection'
import type { AppContext } from '../env'
import { body, paramId, platformId } from '../middleware/validation'
import { serviceFor, services } from '../services'
import type { Me } from '../services/progress'
import { MANUAL_GAP_SECONDS, claim, runSync } from '../services/sync'
import { fail } from '../utils/errors'
import { getProfile } from '../utils/profile'

// A username or a public profile link. Each platform's service checks it.
const input = z.string().trim().max(200)

export async function listPlatforms(db: Pool, userId: string, me: Me) {
  const advice = recommendPlatforms(me.experience, me.goal)
  const { rows } = await db.query(
    `select c.id, c.platform, c.username, c.status, c.last_success_at as "lastSync", c.last_attempt_at as "lastAttempt",
            c.next_sync_at as "nextSync", c.last_error as error, c.sync_source as "syncSource", c.history_imported_at as "historyImportedAt", c.history_count as "historyCount", s.total, s.easy, s.medium, s.hard, s.rating, s.max_rating as "maxRating",
            s.rank, s.current_streak as "currentStreak", s.longest_streak as "longestStreak", s.calendar, s.profile, s.fetched_at as "statsAt"
     from connected_platforms c left join platform_stats s on s.connected_platform_id = c.id where c.user_id = $1`, [userId])
  const ids = rows.filter((r) => r.username).map((r) => r.id)
  // Sync history, recent solves and the daily totals for the chart, in one round trip to the database.
  type Extra = { runs: Record<string, any>[]; recent: Record<string, any>[]; history: Record<string, any>[] }
  const { runs, recent, history }: Extra = ids.length ? (await db.query(
    `select
       (select coalesce(json_agg(r order by r."startedAt" desc), '[]') from (
          select connected_platform_id as id, trigger, status, error, verified, imported, started_at as "startedAt",
                 row_number() over (partition by connected_platform_id order by started_at desc) as n
          from platform_sync_runs where connected_platform_id = any($1)) r where r.n <= 3) as runs,
       (select coalesce(json_agg(s order by s."acceptedAt" desc), '[]') from (
          select connected_platform_id as id, title, problem_url as url, accepted_at as "acceptedAt",
                 row_number() over (partition by connected_platform_id order by accepted_at desc) as n
          from platform_submissions where connected_platform_id = any($1) and kind = 'accepted') s where s.n <= 5) as recent,
       (select coalesce(json_agg(h order by h.date), '[]') from (
          select connected_platform_id as id, snapshot_date as date, total from progress_snapshots
          where connected_platform_id = any($1) and snapshot_date > current_date - 90) h) as history`, [ids])).rows[0]
    : { runs: [], recent: [], history: [] }
  const empty = { id: null, username: '', status: 'not_connected', lastSync: null, lastAttempt: null, nextSync: null, error: null, total: null, easy: null, medium: null,
    hard: null, rating: null, maxRating: null, rank: null, currentStreak: null, longestStreak: null, calendar: null, profile: null, statsAt: null, syncSource: null, historyImportedAt: null, historyCount: null }
  // Every platform, saved or not, best fit for this learner first.
  return [...services].sort((a, b) => advice.findIndex((x) => x.id === a.id) - advice.findIndex((x) => x.id === b.id)).map((service) => {
    const row = rows.find((r) => r.platform === service.id)
    const tip = advice.find((a) => a.id === service.id)!
    return {
      platform: service.id, name: service.name, access: service.access, ...empty, ...row,
      profileUrl: row?.username ? service.profileUrl(row.username) : null, recommended: tip.best, reason: tip.reason,
      runs: runs.filter((r) => r.id === row?.id).map(({ id: _id, n: _n, ...r }) => r),
      recent: recent.filter((r) => r.id === row?.id).map(({ id: _id, n: _n, ...r }) => r),
      history: history.filter((h) => h.id === row?.id).map(({ id: _id, ...h }) => h),
    }
  })
}

/** Saves a username. A new username clears the old account's numbers and, where sync works, queues a sync. */
async function save(db: Pool, userId: string, platform: string, raw: string) {
  const service = serviceFor(platform), parsed = service.parseUsername(raw)
  if ('error' in parsed) fail(400, parsed.error)
  const name = (parsed as { username: string }).username
  const old = `select id from connected_platforms where user_id = $1 and platform = $2 and username <> $3`
  await db.query(`delete from platform_stats where connected_platform_id in (${old})`, [userId, platform, name])
  await db.query(`delete from platform_submissions where connected_platform_id in (${old})`, [userId, platform, name])
  await db.query(`delete from progress_snapshots where connected_platform_id in (${old})`, [userId, platform, name])
  await db.query(
    `insert into connected_platforms (user_id, platform, username, status, next_sync_at)
     values ($1, $2, $3, case when $3 = '' then 'not_connected' else 'pending' end, case when $4 and $3 <> '' then now() end)
     on conflict (user_id, platform) do update set username = excluded.username,
       status = case when connected_platforms.username = excluded.username then connected_platforms.status else excluded.status end,
       next_sync_at = case when connected_platforms.username = excluded.username then connected_platforms.next_sync_at else excluded.next_sync_at end,
       failure_count = case when connected_platforms.username = excluded.username then connected_platforms.failure_count else 0 end,
       last_error = case when connected_platforms.username = excluded.username then connected_platforms.last_error else null end,
       last_success_at = case when connected_platforms.username = excluded.username then connected_platforms.last_success_at else null end,
       history_imported_at = case when connected_platforms.username = excluded.username then connected_platforms.history_imported_at else null end,
       history_count = case when connected_platforms.username = excluded.username then connected_platforms.history_count else null end,
       sync_source = case when connected_platforms.username = excluded.username then connected_platforms.sync_source else null end`,
    [userId, platform, name, service.access.sync])
}

const list = async (c: Context<AppContext>) => listPlatforms(c.get('db'), c.get('userId'), await getProfile(c.get('db'), c.get('userId')))
const owned = async (c: Context<AppContext>) => {
  const { rows } = await c.get('db').query(
    'select id, platform, username, last_attempt_at as "lastAttempt", status from connected_platforms where id = $1 and user_id = $2', [paramId(c), c.get('userId')])
  return rows[0] ?? fail(404, 'Platform not found.')
}

export const platforms = new Hono<AppContext>()
  .get('/', async (c) => c.json(await list(c)))
  .post('/', async (c) => {
    const data = await body(c, z.object({ platform: platformId, username: input.default('') }))
    await save(c.get('db'), c.get('userId'), data.platform, data.username)
    return c.json(await list(c), 201)
  })
  .put('/:id', async (c) => {
    const row = await owned(c), data = await body(c, z.object({ username: input }))
    await save(c.get('db'), c.get('userId'), row.platform, data.username)
    return c.json(await list(c))
  })
  .delete('/:id', async (c) => {
    await owned(c)
    await c.get('db').query('delete from connected_platforms where id = $1 and user_id = $2', [paramId(c), c.get('userId')])
    return c.json(await list(c))
  })
  // Starts a sync in the background and answers at once, so the app stays usable while it runs.
  .post('/:id/sync', async (c) => {
    const row = await owned(c), service = serviceFor(row.platform)
    if (!service.access.sync) fail(409, service.access.reason)
    if (!row.username) fail(400, 'Add your username first.')
    const waited = row.lastAttempt ? (Date.now() - new Date(row.lastAttempt).getTime()) / 1000 : Infinity
    if (row.status !== 'syncing' && waited < MANUAL_GAP_SECONDS)
      fail(429, `Please wait ${Math.ceil(MANUAL_GAP_SECONDS - waited)} seconds before syncing ${service.name} again.`)
    const conn = await claim(c.get('db'), row.id, c.get('userId'))
    if (!conn) fail(409, 'A sync is already running for this platform.')
    c.executionCtx.waitUntil((async () => {
      // Its own connection, because the request's connection closes when the answer is sent.
      const db = createPool(c.env.HYPERDRIVE.connectionString)
      try { await runSync(db, c.env, conn!, 'manual') } finally { await db.end() }
    })())
    return c.json(await list(c), 202)
  })
