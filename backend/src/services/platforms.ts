import { PlatformService, SUPPORT, SyncError, activityFrom, type Access, type Accepted, type SyncContext, type SyncResult } from './PlatformService'

// What each platform allows decides where its data comes from. Each one states its reason, with the source.

export class LeetCodeService extends PlatformService {
  readonly id = 'leetcode'
  readonly name = 'LeetCode'
  readonly access: Access = { sync: false, verification: true, companion: true, source: 'https://leetcode.com/terms',
    support: SUPPORT.all('companion'),
    reason: "LeetCode's terms forbid scraping and any process that runs while you are not signed in, so PrepTrack's server never contacts LeetCode. Instead the PrepTrack Companion syncs your account from your own browser while you are signed in: totals, Easy/Medium/Hard, calendar, streaks, contest rating, recent and past solves, and each new Accepted submission." }
  protected readonly usernamePattern = /^[A-Za-z0-9_.-]{1,40}$/
  protected readonly hosts = ['leetcode.com']
  protected readonly profilePaths = [/^\/u\/([^/]+)\/?$/, /^\/(?!problems|contest|discuss|explore|studyplan)([^/]+)\/?$/]
  profileUrl(username: string) { return `https://leetcode.com/u/${encodeURIComponent(username)}/` }
}

export class HackerRankService extends PlatformService {
  readonly id = 'hackerrank'
  readonly name = 'HackerRank'
  readonly access: Access = { sync: false, verification: true, companion: true, source: 'https://www.hackerrank.com/terms-of-service',
    support: SUPPORT.all('companion', { difficulty: 'none', contest: 'none' }),
    reason: "HackerRank has no public API for community profiles, and its robots.txt closes its data addresses (/rest/) to crawlers, so PrepTrack's server does not fetch them. The PrepTrack Companion reads your own profile data from your browser while you use HackerRank: solved challenges, badges and the activity calendar. HackerRank does not group solves by Easy, Medium and Hard." }
  protected readonly usernamePattern = /^[A-Za-z0-9_.-]{1,40}$/
  protected readonly hosts = ['hackerrank.com']
  protected readonly profilePaths = [/^\/profile\/([^/]+)\/?$/, /^\/(?!challenges|domains|contests|interview|skills-verification)([^/]+)\/?$/]
  profileUrl(username: string) { return `https://www.hackerrank.com/profile/${encodeURIComponent(username)}` }
}

export class GeeksforGeeksService extends PlatformService {
  readonly id = 'geeksforgeeks'
  readonly name = 'GeeksforGeeks'
  readonly access: Access = { sync: false, verification: false, source: 'https://www.geeksforgeeks.org/legal/terms-and-conditions/',
    support: SUPPORT.all('manual'),
    reason: "GeeksforGeeks' terms forbid accessing it through a bot, script or other automated means, and forbid data-gathering and extraction tools. So nothing is collected automatically, not even by the Companion. Mark your GeeksforGeeks solves yourself; they are labelled self-reported." }
  protected readonly usernamePattern = /^[A-Za-z0-9_.-]{1,40}$/
  protected readonly hosts = ['geeksforgeeks.org', 'auth.geeksforgeeks.org', 'practice.geeksforgeeks.org']
  protected readonly profilePaths = [/^\/user\/([^/]+)\/?/, /^\/profile\/([^/]+)\/?/]
  profileUrl(username: string) { return `https://www.geeksforgeeks.org/user/${encodeURIComponent(username)}/` }
}

export class CodeChefService extends PlatformService {
  readonly id = 'codechef'
  readonly name = 'CodeChef'
  readonly access: Access = { sync: false, verification: true, companion: true, source: 'https://www.codechef.com/terms',
    support: SUPPORT.all('companion', { difficulty: 'none', recent: 'none' }),
    reason: "CodeChef's official API only works with access granted by CodeChef, and its terms forbid crawling and scraping, so PrepTrack's server does not fetch your profile. The PrepTrack Companion reads your own profile page in your browser while you are signed in: rating, stars, ranks, solved count, solved problems and the activity calendar. CodeChef does not group solves by difficulty or list them with times." }
  protected readonly usernamePattern = /^[A-Za-z0-9_.]{1,40}$/
  protected readonly hosts = ['codechef.com']
  protected readonly profilePaths = [/^\/users\/([^/]+)\/?$/]
  profileUrl(username: string) { return `https://www.codechef.com/users/${encodeURIComponent(username)}` }
}

type CfProblem = { contestId?: number; index?: string; name?: string; rating?: number }
type CfSubmission = { id: number; contestId?: number; creationTimeSeconds: number; verdict?: string; problem?: CfProblem }

/** Codeforces publishes an official, documented API for public data, so this one really syncs. */
export class CodeforcesService extends PlatformService {
  readonly id = 'codeforces'
  readonly name = 'Codeforces'
  readonly access: Access = { sync: true, verification: true, source: 'https://codeforces.com/apiHelp', support: SUPPORT.all('server'),
    reason: 'Codeforces publishes an official API for public profile data. PrepTrack reads your rating, rank and accepted submissions from it.' }
  protected readonly usernamePattern = /^[A-Za-z0-9_.-]{3,24}$/
  protected readonly hosts = ['codeforces.com', 'mirror.codeforces.com']
  protected readonly profilePaths = [/^\/profile\/([^/]+)\/?$/]
  profileUrl(username: string) { return `https://codeforces.com/profile/${encodeURIComponent(username)}` }
  /** How many recent submissions one sync reads. Older ones are not counted. */
  static readonly LIMIT = 3000
  /** PrepTrack's own grouping of Codeforces problem ratings. Codeforces itself has no Easy/Medium/Hard. */
  static level(rating?: number) { return rating === undefined ? null : rating < 1400 ? 'easy' : rating < 2000 ? 'medium' : 'hard' }
  static problemUrl(contestId: number, index: string) {
    return contestId >= 100000 ? `https://codeforces.com/gym/${contestId}/problem/${index}` : `https://codeforces.com/problemset/problem/${contestId}/${index}`
  }

  async sync(handle: string, ctx: SyncContext): Promise<SyncResult> {
    const base = ctx.baseUrl ?? 'https://codeforces.com/api'
    const call = async (method: string, params: Record<string, string>) => {
      let res: Response
      try { res = await ctx.fetch(`${base}/${method}?${new URLSearchParams(params)}`, { headers: { accept: 'application/json' } }) }
      catch { throw new SyncError('unavailable', 'Could not reach Codeforces. Your earlier numbers are kept.') }
      let body: { status?: string; comment?: string; result?: unknown }
      try { body = await res.json() } catch {
        throw new SyncError(res.status === 429 || res.status === 503 ? 'rate_limited' : 'unavailable', `Codeforces did not answer properly (HTTP ${res.status}). Your earlier numbers are kept.`)
      }
      if (body.status === 'OK') return body.result
      const comment = String(body.comment ?? '')
      if (/not found/i.test(comment)) throw new SyncError('not_found', `Codeforces has no user called "${handle}". Check the handle.`)
      if (/limit exceeded/i.test(comment) || res.status === 429) throw new SyncError('rate_limited', 'Codeforces is busy right now. PrepTrack will try again later.')
      throw new SyncError('unavailable', `Codeforces could not answer: ${comment || `HTTP ${res.status}`}`.slice(0, 200))
    }
    const users = await call('user.info', { handles: handle })
    const info = Array.isArray(users) ? users[0] as Record<string, unknown> : null
    if (!info || typeof info.handle !== 'string') throw new SyncError('bad_response', 'Codeforces sent an unexpected answer. Your earlier numbers are kept.')
    await ctx.wait(2100) // Codeforces allows one call every two seconds.
    const result = await call('user.status', { handle, from: '1', count: String(CodeforcesService.LIMIT) })
    if (!Array.isArray(result)) throw new SyncError('bad_response', 'Codeforces sent an unexpected answer. Your earlier numbers are kept.')
    const ok = (result as CfSubmission[]).filter((s) => s.verdict === 'OK' && s.problem?.index && (s.problem.contestId ?? s.contestId))
    // One entry per problem, keeping the first accepted submission.
    const first = new Map<string, CfSubmission>()
    for (const s of [...ok].sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds)) {
      const key = `${s.problem!.contestId ?? s.contestId}/${s.problem!.index}`
      if (!first.has(key)) first.set(key, s)
    }
    const levels = { easy: 0, medium: 0, hard: 0 }
    for (const s of first.values()) { const l = CodeforcesService.level(s.problem!.rating); if (l) levels[l]++ }
    const when = (s: CfSubmission) => new Date(s.creationTimeSeconds * 1000).toISOString()
    const accepted: Accepted[] = [...first.values()].map((s) => ({
      externalId: String(s.id), title: s.problem!.name ?? `${s.problem!.contestId ?? s.contestId}${s.problem!.index}`,
      url: CodeforcesService.problemUrl(Number(s.problem!.contestId ?? s.contestId), s.problem!.index!), acceptedAt: when(s),
    }))
    const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
    const profile = Object.fromEntries(Object.entries({ handle: text(info.handle), organization: text(info.organization), country: text(info.country) })
      .filter(([, v]) => v)) as Record<string, string>
    return {
      accepted,
      stats: {
        total: first.size, ...levels,
        rating: typeof info.rating === 'number' ? info.rating : null, maxRating: typeof info.maxRating === 'number' ? info.maxRating : null,
        rank: text(info.rank) ?? null, ...activityFrom(ok.map(when), ctx.timeZone), profile,
      },
    }
  }
}
