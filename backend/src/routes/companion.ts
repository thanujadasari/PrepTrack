import { Hono } from 'hono'
import { z } from 'zod'
import { transaction } from '../db/connection'
import type { AppContext } from '../env'
import { body } from '../middleware/validation'
import { COMPANION_PLATFORMS, NAMES, importHistory, saveAccountSync, saveSyncFailure, type CompanionPlatform, type Connection } from '../services/companionSync'
import { PROBLEM_BY_URL_KEY, loadRoadmap } from '../services/progress'
import { recordAccepted } from '../services/sync'
import { todayIn } from '../utils/dates'
import { fail } from '../utils/errors'
import { getProfile } from '../utils/profile'
import { hashToken } from '../middleware/companion'
import { urlKey } from '../utils/url'

type Db = AppContext['Variables']['db']

/** Reports from one learner are capped, so a broken or misused extension cannot flood the database. */
const MAX_REPORTS_PER_10_MIN = 30
const MAX_SYNCS_PER_10_MIN = 12

/** Problem addresses each platform may report. Anything else is refused. */
const PROBLEM_URL: Record<CompanionPlatform, RegExp> = {
  leetcode: /^https:\/\/leetcode\.com\/problems\/[a-z0-9-]{1,120}\/$/,
  hackerrank: /^https:\/\/www\.hackerrank\.com\/challenges\/[a-z0-9-]{1,120}\/problem$/,
  codechef: /^https:\/\/www\.codechef\.com\/problems\/[A-Z0-9_]{1,40}$/,
}

const platformParam = { parse: (p: string) => (COMPANION_PLATFORMS as readonly string[]).includes(p) ? p as CompanionPlatform : fail(404, 'The Companion does not sync that platform.') }
const count = z.number().int().min(0).max(1_000_000).nullable()

async function connection(db: Db, userId: string, platform: CompanionPlatform) {
  const row = (await db.query(
    `select id, username, last_success_at as "lastSync", history_imported_at as "historyImportedAt", history_count as "historyCount"
     from connected_platforms where user_id = $1 and platform = $2 and username <> ''`, [userId, platform])).rows[0]
  return row as { id: string; username: string; lastSync: string | null; historyImportedAt: string | null; historyCount: number | null } | undefined
}

/** The Companion may only report for the account saved in PrepTrack. */
async function connectionFor(db: Db, userId: string, platform: CompanionPlatform, reportedUser?: string) {
  const row = await connection(db, userId, platform)
  if (!row) fail(409, `Add your ${NAMES[platform]} username on the Connected Platforms page in PrepTrack first.`)
  if (reportedUser !== undefined && reportedUser.toLowerCase() !== row!.username.toLowerCase())
    fail(409, `This browser is signed in to ${NAMES[platform]} as ${reportedUser}, but PrepTrack has ${row!.username}. Change one of them so they match.`)
  return { c: { id: row!.id, userId, platform, username: row!.username } satisfies Connection, row: row! }
}

const urlFor = (platform: CompanionPlatform) => z.string().max(300).refine((u) => PROBLEM_URL[platform].test(u), `Not a ${NAMES[platform]} problem address.`)

export const companion = new Hono<AppContext>()
  // Signed in to PrepTrack: see, create and revoke the token.
  .get('/', async (c) => {
    const db = c.get('db'), userId = c.get('userId')
    const token = (await db.query('select created_at as "createdAt", last_used_at as "lastUsedAt" from companion_tokens where user_id = $1', [userId])).rows[0]
    const rows = (await db.query(
      `select cp.platform, cp.username, cp.status, cp.last_success_at as "lastSync", cp.last_error as error, cp.history_imported_at as "historyImportedAt", cp.history_count as "historyCount",
              (select coalesce(json_agg(s order by s."acceptedAt" desc), '[]') from (
                 select title, problem_url as url, accepted_at as "acceptedAt", kind from platform_submissions
                 where connected_platform_id = cp.id and kind = 'accepted' order by accepted_at desc limit 5) s) as recent
       from connected_platforms cp where cp.user_id = $1 and cp.platform = any($2) and cp.username <> ''`, [userId, COMPANION_PLATFORMS])).rows
    const lc = rows.find((r) => r.platform === 'leetcode')
    return c.json({
      active: !!token, createdAt: token?.createdAt ?? null, lastUsedAt: token?.lastUsedAt ?? null,
      leetcodeUsername: lc?.username ?? null, recent: lc?.recent ?? [],
      platforms: rows.map(({ recent: _r, ...r }) => ({ ...r, name: NAMES[r.platform as CompanionPlatform] })),
    })
  })
  .post('/token', async (c) => {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const token = `ptc_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
    await c.get('db').query(
      `insert into companion_tokens (user_id, token_hash) values ($1,$2)
       on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now(), last_used_at = null`, [c.get('userId'), await hashToken(token)])
    // Shown once (or handed straight to the extension). Only its hash is stored.
    return c.json({ token }, 201)
  })
  .delete('/token', async (c) => {
    await c.get('db').query('delete from companion_tokens where user_id = $1', [c.get('userId')])
    return c.body(null, 204)
  })

  // From the extension, with the token.
  .get('/ext/ping', async (c) => {
    const db = c.get('db'), userId = c.get('userId')
    const me = await getProfile(db, userId)
    const platforms: Record<string, unknown> = {}
    for (const p of COMPANION_PLATFORMS) {
      const row = await connection(db, userId, p)
      platforms[p] = row ? { username: row.username, lastSync: row.lastSync, historyImportedAt: row.historyImportedAt } : null
    }
    return c.json({ name: me.name, leetcodeUsername: (platforms.leetcode as { username: string } | null)?.username ?? null, platforms })
  })

  // A full account sync: totals, calendar, streaks, contest figures and recent accepted solves.
  .post('/ext/sync/:platform', async (c) => {
    const platform = platformParam.parse(c.req.param('platform'))
    const data = await body(c, z.object({
      username: z.string().trim().min(1).max(60),
      stats: z.object({ total: count, easy: count, medium: count, hard: count, rating: z.number().int().min(0).max(10000).nullable(),
        maxRating: z.number().int().min(0).max(10000).nullable(), rank: z.string().max(60).nullable() }),
      calendar: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.number().int().min(0).max(10000)).nullable()
        .refine((v) => !v || Object.keys(v).length <= 800, 'Too many calendar days.'),
      longestStreak: z.number().int().min(0).max(10000).nullable(),
      profile: z.record(z.string().max(40), z.string().max(80)).nullable().refine((v) => !v || Object.keys(v).length <= 20, 'Too many profile fields.'),
      accepted: z.array(z.object({ id: z.string().regex(/^[\w:.-]{1,80}$/), url: urlFor(platform), title: z.string().trim().min(1).max(200), at: z.string().datetime() })).max(100),
    }))
    const db = c.get('db'), userId = c.get('userId')
    const { c: conn, row } = await connectionFor(db, userId, platform, data.username)
    const recent = await db.query(`select count(*)::int as n from platform_sync_runs where connected_platform_id = $1 and trigger = 'companion' and started_at > now() - interval '10 minutes'`, [conn.id])
    if (recent.rows[0].n >= MAX_SYNCS_PER_10_MIN) fail(429, 'Synced many times in a short while. The next sync will run in a few minutes.')
    const me = await getProfile(db, userId)
    const result = await saveAccountSync(db, conn, me, todayIn(me.timeZone), data)
    return c.json({ ok: true, ...result, needsHistory: !row.historyImportedAt })
  })

  // One page of past solves. The last page says complete: true.
  .post('/ext/history/:platform', async (c) => {
    const platform = platformParam.parse(c.req.param('platform'))
    const data = await body(c, z.object({
      username: z.string().trim().min(1).max(60), complete: z.boolean(), total: z.number().int().min(0).max(100_000).nullable(),
      items: z.array(z.object({ url: urlFor(platform), title: z.string().trim().min(1).max(200), at: z.string().datetime().nullable() })).max(500),
    }))
    const db = c.get('db'), userId = c.get('userId')
    const { c: conn } = await connectionFor(db, userId, platform, data.username)
    const me = await getProfile(db, userId)
    return c.json({ ok: true, ...(await importHistory(db, conn, me, todayIn(me.timeZone), data.items, data.complete, data.total)) })
  })

  // A sync the extension could not finish, with the reason. Earlier numbers are kept.
  .post('/ext/failed/:platform', async (c) => {
    const platform = platformParam.parse(c.req.param('platform'))
    const data = await body(c, z.object({ message: z.string().trim().min(1).max(300) }))
    const { c: conn } = await connectionFor(c.get('db'), c.get('userId'), platform)
    await saveSyncFailure(c.get('db'), conn, data.message)
    return c.json({ ok: true })
  })

  // One accepted submission, right after it happened. LeetCode only: the extension confirms it with LeetCode's own submission record first.
  .post('/ext/accepted', async (c) => {
    const data = await body(c, z.object({
      platform: z.literal('leetcode'), slug: z.string().regex(/^[a-z0-9-]{1,120}$/, 'Not a LeetCode problem address.'),
      submissionId: z.string().regex(/^\d{1,20}$/, 'Not a LeetCode submission number.'), title: z.string().trim().max(200).optional(),
      username: z.string().trim().max(60).optional(), difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
      timestamp: z.number().int().min(1_000_000_000).max(10_000_000_000).optional(),
    }))
    const db = c.get('db'), userId = c.get('userId')
    const { c: lc } = await connectionFor(db, userId, 'leetcode', data.username)
    const recentReports = await db.query(
      `select count(*)::int as n from platform_submissions where connected_platform_id = $1 and kind = 'accepted' and accepted_at > now() - interval '10 minutes'`, [lc.id])
    if (recentReports.rows[0].n >= MAX_REPORTS_PER_10_MIN) fail(429, 'Too many reports in a short time. Try again in a few minutes.')
    const me = await getProfile(db, userId), today = todayIn(me.timeZone)
    const url = `https://leetcode.com/problems/${data.slug}/`
    const problem = PROBLEM_BY_URL_KEY.get(urlKey(url)!)
    const at = data.timestamp ? new Date(data.timestamp * 1000) : new Date()
    if (at.getTime() > Date.now() + 5 * 60_000) fail(400, 'That submission time is in the future.')
    const accepted = { externalId: data.submissionId, title: problem?.title ?? data.title ?? data.slug, url, acceptedAt: at.toISOString() }
    let verified = false
    await transaction(db, async (client) => {
      // The same submission reported twice is stored once (its LeetCode submission number is the key).
      verified = await recordAccepted(client, { ...lc, name: 'LeetCode' }, me, today, accepted, 'companion')
      await client.query(`update connected_platforms set status = 'connected', last_error = null where id = $1`, [lc.id])
    })
    // The problem this solve unlocked in the same topic; otherwise the roadmap's overall suggestion.
    const road = problem && verified ? await loadRoadmap(db, userId, me) : null
    const topic = road?.topics.find((t) => t.problems.some((p) => p.key === problem!.key))
    const next = road ? (topic?.problems.find((p) => p.state !== 'solved' && p.state !== 'locked') ?? road.recommended) : null
    return c.json({
      verified, inRoadmap: !!problem, title: accepted.title,
      message: verified ? `Marked "${accepted.title}" solved in PrepTrack.${next ? ` Next: ${next.title}.` : ''}`
        : problem ? `"${accepted.title}" was already solved in PrepTrack.` : `Saved. "${accepted.title}" is not in your roadmap or My Questions, so nothing else changed.`,
    })
  })
