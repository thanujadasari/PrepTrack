import type { Pool, PoolClient } from 'pg'
import { PROBLEM_BY_URL_KEY, ensureQuestion, recordAttempt, type Me } from './progress'
import { serviceFor } from './index'
import { SyncError, type Accepted } from './PlatformService'
import { transaction } from '../db/connection'
import type { Env } from '../env'
import { todayIn } from '../utils/dates'
import { getProfile } from '../utils/profile'
import { scheduleRevisions } from '../utils/revisions'
import { urlKey } from '../utils/url'

type Connection = { id: string; userId: string; platform: string; username: string; failureCount: number }
export const SYNC_EVERY_HOURS = 6
/** Manual syncs are allowed once a minute per platform, to stay well inside platform limits. */
export const MANUAL_GAP_SECONDS = 60

const dayIn = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

/**
 * Syncs one connected platform. New numbers replace old ones only after a fully successful sync,
 * so a failure never wipes good data. Accepted submissions that match a tracked problem are verified once.
 */
export async function runSync(db: Pool, env: Env, c: Connection, trigger: 'manual' | 'scheduled') {
  const service = serviceFor(c.platform)
  const run = await db.query(`insert into platform_sync_runs (connected_platform_id, trigger) values ($1,$2) returning id`, [c.id, trigger])
  const runId = run.rows[0].id
  const me = await getProfile(db, c.userId)
  try {
    const result = await service.sync(c.username, {
      fetch: (input, init) => fetch(input, init), baseUrl: c.platform === 'codeforces' ? env.CODEFORCES_API_URL || undefined : undefined,
      timeZone: me.timeZone, wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    })
    const s = result.stats, today = todayIn(me.timeZone)
    let verified = 0
    await transaction(db, async (client) => {
      await client.query(
        `insert into platform_stats (connected_platform_id, total, easy, medium, hard, rating, max_rating, rank, current_streak, longest_streak, calendar, profile, fetched_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
         on conflict (connected_platform_id) do update set total = excluded.total, easy = excluded.easy, medium = excluded.medium, hard = excluded.hard,
           rating = excluded.rating, max_rating = excluded.max_rating, rank = excluded.rank, current_streak = excluded.current_streak,
           longest_streak = excluded.longest_streak, calendar = excluded.calendar, profile = excluded.profile, fetched_at = now()`,
        [c.id, s.total, s.easy, s.medium, s.hard, s.rating, s.maxRating, s.rank, s.currentStreak, s.longestStreak,
          s.calendar && JSON.stringify(s.calendar), s.profile && JSON.stringify(s.profile)])
      await client.query(
        `insert into progress_snapshots values ($1,$2,$3,$4,$5,$6)
         on conflict (connected_platform_id, snapshot_date) do update set total = excluded.total, easy = excluded.easy, medium = excluded.medium, hard = excluded.hard`,
        [c.id, today, s.total, s.easy, s.medium, s.hard])
      for (const a of result.accepted) if (await recordAccepted(client, { ...c, name: service.name }, me, today, a, 'api')) verified++
      await client.query(
        `update connected_platforms set status = 'connected', last_success_at = now(), last_error = null, failure_count = 0,
           next_sync_at = now() + interval '${SYNC_EVERY_HOURS} hours' where id = $1`, [c.id])
      await client.query(`update platform_sync_runs set status = 'ok', verified = $2, finished_at = now() where id = $1`, [runId, verified])
    })
    return { ok: true as const, verified }
  } catch (error) {
    const e = error instanceof SyncError ? error : new SyncError('unavailable', 'The sync stopped unexpectedly. Your earlier numbers are kept.')
    if (!(error instanceof SyncError)) console.error(error)
    // Wait longer after each failure (15 min, 30 min, ... up to a day). A wrong username waits for the learner to fix it.
    const minutes = e.kind === 'rate_limited' ? 10 : Math.min(24 * 60, 15 * 2 ** c.failureCount)
    await db.query(
      `update connected_platforms set status = 'sync_failed', last_error = $2, failure_count = failure_count + 1,
         next_sync_at = case when $3 then null else now() + make_interval(mins => $4) end where id = $1`,
      [c.id, e.message, e.kind === 'not_found' || e.kind === 'not_permitted', minutes])
    await db.query(`update platform_sync_runs set status = 'failed', error = $2, finished_at = now() where id = $1`, [runId, e.message])
    return { ok: false as const, error: e.message, kind: e.kind }
  }
}

/**
 * Stores one accepted submission and, when it matches a tracked problem, marks that problem solved once.
 * Matching uses the problem's address only, never its title, so different problems with similar names stay apart.
 * Returns true when this call verified a problem.
 */
export async function recordAccepted(client: PoolClient, c: { id: string; userId: string; platform: string; name: string }, me: Me,
  today: string, a: Accepted, via: 'api' | 'companion' | 'history') {
  const key = urlKey(a.url)!
  await client.query(
    `insert into platform_submissions (connected_platform_id, external_id, title, problem_url, url_key, accepted_at, kind) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
    [c.id, a.externalId, a.title, a.url, key, a.acceptedAt, via === 'history' ? 'history' : 'accepted'])
  const problem = PROBLEM_BY_URL_KEY.get(key)
  let questionId: string | undefined
  if (problem) {
    // One task, one entry: if any version of this problem (on any platform) is already in My Questions, that entry is the one verified.
    const keys = [problem.url, ...problem.versions.map((v) => v.url)].map((u) => urlKey(u)!)
    questionId = (await client.query(
      `select id from coding_questions where user_id = $1 and url_key = any($2)
       order by (verified_at is not null) desc, (status in ('Solved','Needs Revision')) desc, created_at limit 1`, [c.userId, keys])).rows[0]?.id
    // Otherwise track the version that was solved, not the original.
    questionId ??= await ensureQuestion(client, c.userId, problem, key === urlKey(problem.url) ? undefined : { platform: c.platform, url: a.url, title: a.title })
  }
  else questionId = (await client.query('select id from coding_questions where user_id = $1 and url_key = $2', [c.userId, key])).rows[0]?.id
  if (!questionId) return false
  const solvedOn = dayIn(a.acceptedAt, me.timeZone)
  const done = await client.query(
    `update coding_questions set verified_platform = $3, verified_at = now(), verified_submission = $4, verified_via = $6,
       status = case when status = 'Needs Revision' then status else 'Solved' end, solved_on = coalesce(solved_on, $5), updated_at = now()
     where id = $1 and user_id = $2 and verified_at is null returning solved_on`, [questionId, c.userId, c.platform, a.externalId, solvedOn, via])
  if (!done.rowCount) return false // already verified earlier
  const how = via === 'api' ? `Accepted on ${c.name} (submission ${a.externalId})`
    : via === 'companion' ? `Accepted on ${c.name}, seen by the PrepTrack Companion (submission ${a.externalId})`
      : `Found in your ${c.name} history by the PrepTrack Companion (solved before PrepTrack tracked it)`
  await recordAttempt(client, c.userId, questionId, solvedOn, true, 'platform', null, how)
  // Old solves found in history do not fill today's activity or the revision planner; new ones do.
  if (via === 'history') return true
  await client.query(`insert into daily_activity values ($1,$2,$3,'solved') on conflict do nothing`, [c.userId, questionId, done.rows[0].solved_on])
  await scheduleRevisions(client, c.userId, questionId, today, me.revisionIntervals)
  return true
}

/** Claims a connection for syncing, so two syncs of the same account never run at once. */
export async function claim(db: Pool, id: string, userId?: string) {
  const { rows } = await db.query(
    `update connected_platforms set status = 'syncing', last_attempt_at = now()
     where id = $1 and ($2::text is null or user_id = $2) and username <> ''
       and (status <> 'syncing' or last_attempt_at < now() - interval '5 minutes')
     returning id, user_id as "userId", platform, username, failure_count as "failureCount"`, [id, userId ?? null])
  return rows[0] as Connection | undefined
}

/** Scheduled syncs: a few accounts that are due, one after another, two seconds apart. */
export async function runDueSyncs(db: Pool, env: Env, syncable: string[], limit = 5) {
  const { rows } = await db.query(
    `select id from connected_platforms where platform = any($1) and username <> '' and next_sync_at <= now()
     order by next_sync_at limit $2`, [syncable, limit])
  const results = []
  for (const [i, r] of rows.entries()) {
    if (i) await new Promise((done) => setTimeout(done, 2100))
    const c = await claim(db, r.id)
    if (c) results.push(await runSync(db, env, c, 'scheduled'))
  }
  return results
}
