import { addDays, streaks, todayIn } from '../utils/dates'

/** Numbers a platform reports. null always means "not available", never zero. */
export type PlatformStats = {
  total: number | null; easy: number | null; medium: number | null; hard: number | null
  rating: number | null; maxRating: number | null; rank: string | null
  currentStreak: number | null; longestStreak: number | null
  /** Accepted submissions per local date. */
  calendar: Record<string, number> | null
  profile: Record<string, string> | null
}
/** One accepted submission, with the platform's own id for it. */
export type Accepted = { externalId: string; title: string; url: string; acceptedAt: string }
export type SyncResult = { stats: PlatformStats; accepted: Accepted[] }
export type SyncContext = { fetch: typeof fetch; baseUrl?: string; timeZone: string; wait: (ms: number) => Promise<void> }
/** Why a platform can or cannot be synced. Shown to the learner as is. */
export type Access = { sync: boolean; verification: boolean; reason: string; source: string | null; companion?: boolean; support: Support }
/**
 * How each kind of data reaches PrepTrack:
 * server = PrepTrack's server fetches it on a schedule; companion = the PrepTrack Companion reads it from your signed-in browser;
 * manual = you enter it; none = the platform does not have it.
 */
export type Feature = 'server' | 'companion' | 'manual' | 'none'
export type Support = { profile: Feature; difficulty: Feature; calendar: Feature; streaks: Feature; contest: Feature; recent: Feature; history: Feature; detection: Feature }
const all = (f: Feature, over: Partial<Support> = {}): Support =>
  ({ profile: f, difficulty: f, calendar: f, streaks: f, contest: f, recent: f, history: f, detection: f, ...over })
export const SUPPORT = { all }

export class SyncError extends Error {
  constructor(readonly kind: 'not_found' | 'rate_limited' | 'unavailable' | 'bad_response' | 'not_permitted', message: string) { super(message) }
}

/** The same interface for every platform: validate, link, sync. */
export abstract class PlatformService {
  abstract readonly id: string
  abstract readonly name: string
  abstract readonly access: Access
  protected abstract readonly usernamePattern: RegExp
  protected abstract readonly hosts: string[]
  /** Profile link paths; the first group is the username. */
  protected abstract readonly profilePaths: RegExp[]
  abstract profileUrl(username: string): string

  /** Accepts a username or a public profile link. Checks the format only, not that the profile exists. */
  parseUsername(input: string): { username: string } | { error: string } {
    const raw = input.trim()
    if (!raw) return { username: '' }
    const check = (name: string) => this.usernamePattern.test(name) ? { username: name }
      : { error: `That does not look like a ${this.name} username. Use letters, numbers, dot, dash or underscore.` }
    if (!raw.includes('/') && !raw.includes('.com') && !raw.includes('.org')) return check(raw)
    let url: URL
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) } catch { return { error: 'That is not a valid link.' } }
    if (!this.hosts.includes(url.hostname.toLowerCase().replace(/^www\./, ''))) return { error: `That link is not a ${this.name} profile.` }
    for (const pattern of this.profilePaths) {
      const match = url.pathname.match(pattern)
      if (match) return check(decodeURIComponent(match[1]))
    }
    return { error: `Paste your ${this.name} profile link, for example ${this.profileUrl('your_name')}` }
  }

  async sync(_username: string, _ctx: SyncContext): Promise<SyncResult> {
    throw new SyncError('not_permitted', this.access.reason)
  }
}

/** Calendar and streaks from accepted submission times, in the learner's time zone. */
export function activityFrom(times: string[], timeZone: string) {
  const calendar: Record<string, number> = {}
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  for (const t of times) { const d = day.format(new Date(t)); calendar[d] = (calendar[d] ?? 0) + 1 }
  const today = todayIn(timeZone)
  const { current, longest } = streaks(Object.keys(calendar), today)
  // Keep a year, which is what the heatmap shows.
  for (const d of Object.keys(calendar)) if (d <= addDays(today, -371)) delete calendar[d]
  return { calendar, currentStreak: current, longestStreak: longest }
}
