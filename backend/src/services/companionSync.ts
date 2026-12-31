import type { Pool, PoolClient } from 'pg'
import { transaction } from '../db/connection'
import { addDays, streaks } from '../utils/dates'
import { urlKey } from '../utils/url'
import { PROBLEM_BY_URL_KEY, type Me } from './progress'
import { recordAccepted } from './sync'

/** Platforms whose account data reaches PrepTrack through the PrepTrack Companion in the learner's own browser. */
export const COMPANION_PLATFORMS = ['leetcode', 'hackerrank', 'codechef'] as const
export type CompanionPlatform = (typeof COMPANION_PLATFORMS)[number]
export const NAMES: Record<CompanionPlatform, string> = { leetcode: 'LeetCode', hackerrank: 'HackerRank', codechef: 'CodeChef' }

export type Connection = { id: string; userId: string; platform: CompanionPlatform; username: string }

/** What the Companion read from the platform. null means the platform did not provide it. */
export type AccountReport = {
  username: string
  stats: { total: number | null; easy: number | null; medium: number | null; hard: number | null; rating: number | null; maxRating: number | null; rank: string | null }
  /** Active days, by the platform's own date. */
  calendar: Record<string, number> | null
  /** The platform's own longest streak, when it reports one. */
  longestStreak: number | null
  /** Extra figures shown on the card, as label -> value. */
  profile: Record<string, string> | null
  /** Recent accepted solves, newest first. */
  accepted: { id: string; url: string; title: string; at: string }[]
}

/** Stores a full account sync. Earlier numbers are only replaced by a sync that succeeded. */
export async function saveAccountSync(db: Pool, c: Connection, me: Me, today: string, r: AccountReport) {
  const days = Object.keys(r.calendar ?? {}).filter((d) => (r.calendar![d] ?? 0) > 0)
  const counted = days.length ? streaks(days, today) : null
  const longest = counted || r.longestStreak !== null ? Math.max(counted?.longest ?? 0, r.longestStreak ?? 0) : null
  const calendar = r.calendar ? Object.fromEntries(Object.entries(r.calendar).filter(([d, n]) => n > 0 && d > addDays(today, -371))) : null
  let verified = 0, added = 0
  await transaction(db, async (client) => {
    const run = await client.query(`insert into platform_sync_runs (connected_platform_id, trigger) values ($1,'companion') returning id`, [c.id])
    await client.query(
      `insert into platform_stats (connected_platform_id, total, easy, medium, hard, rating, max_rating, rank, current_streak, longest_streak, calendar, profile, fetched_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
       on conflict (connected_platform_id) do update set total = excluded.total, easy = excluded.easy, medium = excluded.medium, hard = excluded.hard,
         rating = excluded.rating, max_rating = excluded.max_rating, rank = excluded.rank, current_streak = excluded.current_streak,
         longest_streak = excluded.longest_streak, calendar = excluded.calendar, profile = excluded.profile, fetched_at = now()`,
      [c.id, r.stats.total, r.stats.easy, r.stats.medium, r.stats.hard, r.stats.rating, r.stats.maxRating, r.stats.rank,
        counted?.current ?? null, longest, calendar && JSON.stringify(calendar), r.profile && JSON.stringify(r.profile)])
    await client.query(
      `insert into progress_snapshots values ($1,$2,$3,$4,$5,$6)
       on conflict (connected_platform_id, snapshot_date) do update set total = excluded.total, easy = excluded.easy, medium = excluded.medium, hard = excluded.hard`,
      [c.id, today, r.stats.total, r.stats.easy, r.stats.medium, r.stats.hard])
    for (const a of r.accepted) {
      // The same solve can arrive twice: once when it happened, and again in the recent list. Within five minutes it is one solve.
      const seen = await client.query(
        `select 1 from platform_submissions where connected_platform_id = $1 and url_key = $2 and abs(extract(epoch from accepted_at - $3::timestamptz)) < 300`,
        [c.id, urlKey(a.url), a.at])
      if (seen.rowCount) continue
      added++
      // A solve older than two days is history (it may predate PrepTrack): no revision reminders, no change to today's activity.
      const via = Date.now() - Date.parse(a.at) > 48 * 3600_000 ? 'history' : 'companion'
      if (await recordAccepted(client, { ...c, name: NAMES[c.platform] }, me, today, { externalId: a.id, title: a.title, url: a.url, acceptedAt: a.at }, via)) verified++
    }
    await client.query(
      `update connected_platforms set status = 'connected', last_success_at = now(), last_attempt_at = now(), last_error = null, failure_count = 0, sync_source = 'companion'
       where id = $1`, [c.id])
    await client.query(`update platform_sync_runs set status = 'ok', verified = $2, finished_at = now() where id = $1`, [run.rows[0].id, verified])
  })
  return { verified, added }
}

/**
 * Imports one page of past solves. Problems in the roadmap or in My Questions are marked solved (labelled as history);
 * the rest are kept as records only, so My Questions is not flooded.
 */
export async function importHistory(db: Pool, c: Connection, me: Me, today: string, items: { url: string; title: string; at: string | null }[],
  complete: boolean, total: number | null) {
  let verified = 0
  await transaction(db, async (client) => {
    const keys = items.map((i) => urlKey(i.url)!)
    const now = new Date().toISOString()
    await client.query(
      `insert into platform_submissions (connected_platform_id, external_id, title, problem_url, url_key, accepted_at, kind)
       select $1, 'solved:' || k, t, u, k, coalesce(a, $5::timestamptz), 'history' from unnest($2::text[], $3::text[], $4::text[], $6::timestamptz[]) as x(k, t, u, a)
       on conflict do nothing`,
      [c.id, keys, items.map((i) => i.title), items.map((i) => i.url), now, items.map((i) => i.at)])
    const mine = new Set((await client.query(`select url_key from coding_questions where user_id = $1 and url_key = any($2)`, [c.userId, keys])).rows.map((r) => r.url_key))
    for (const [n, item] of items.entries()) {
      if (!PROBLEM_BY_URL_KEY.has(keys[n]) && !mine.has(keys[n])) continue
      const a = { externalId: `solved:${keys[n]}`, title: item.title, url: item.url, acceptedAt: item.at ?? now }
      if (await recordAccepted(client, { ...c, name: NAMES[c.platform] }, me, today, a, 'history')) verified++
    }
    if (complete) await client.query(`update connected_platforms set history_imported_at = now(), history_count = $2 where id = $1`, [c.id, total ?? items.length])
    await client.query(
      `update platform_sync_runs set imported = imported + $2, verified = verified + $3
       where id = (select id from platform_sync_runs where connected_platform_id = $1 and trigger = 'companion' order by started_at desc limit 1)`,
      [c.id, items.length, verified])
  })
  return { verified }
}

/** A sync the Companion could not finish. Earlier numbers stay as they were. */
export async function saveSyncFailure(client: Pool | PoolClient, c: Connection, message: string) {
  await client.query(`insert into platform_sync_runs (connected_platform_id, trigger, status, error, finished_at) values ($1,'companion','failed',$2,now())`, [c.id, message])
  await client.query(`update connected_platforms set status = 'sync_failed', last_error = $2, last_attempt_at = now(), failure_count = failure_count + 1 where id = $1`, [c.id, message])
}
