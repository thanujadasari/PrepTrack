export type Experience = 'absolute_beginner' | 'beginner' | 'intermediate' | 'advanced'
export type Profile = { name: string; email: string; createdAt: string; timeZone: string; weeklyTarget: number; theme: 'dark' | 'light'; onboarded: boolean; revisionReminders: boolean; experience: Experience; language: string; goal: string; dailyTarget: number; revisionIntervals: number[]; emailUpcoming: boolean; emailOverdue: boolean; emailDailyGoal: boolean; emailInactivity: boolean; emailWeekly: boolean; reminderHour: number }
export type SyncRun = { trigger: 'manual' | 'scheduled' | 'companion'; imported?: number; status: 'running' | 'ok' | 'failed'; error: string | null; verified: number; startedAt: string }
export type Feature = 'server' | 'companion' | 'manual' | 'none'
export type Support = { profile: Feature; difficulty: Feature; calendar: Feature; streaks: Feature; contest: Feature; recent: Feature; history: Feature; detection: Feature }
export const SUPPORT_LABELS: [keyof Support, string][] = [['profile', 'Profile totals'], ['difficulty', 'Easy / Medium / Hard'], ['calendar', 'Activity calendar'],
  ['streaks', 'Streaks'], ['contest', 'Contest rating and rank'], ['recent', 'Recent accepted solves'], ['history', 'Past solves import'], ['detection', 'New solves marked automatically']]
export type Platform = { platform: string; name: string; id: string | null; username: string; status: 'not_connected' | 'pending' | 'connected' | 'sync_failed' | 'syncing'; profileUrl: string | null
  access: { sync: boolean; verification: boolean; reason: string; source: string | null; companion?: boolean; support: Support }
  lastSync: string | null; lastAttempt: string | null; nextSync: string | null; error: string | null; statsAt: string | null
  total: number | null; easy: number | null; medium: number | null; hard: number | null; rating: number | null; maxRating: number | null; rank: string | null
  currentStreak: number | null; longestStreak: number | null; calendar: Record<string, number> | null; profile: Record<string, string> | null
  recommended: boolean; reason: string; runs: SyncRun[]; recent: { title: string; url: string; acceptedAt: string }[]; history: { date: string; total: number | null }[]
  syncSource: 'companion' | null; historyImportedAt: string | null; historyCount: number | null }
export type Question = { id: string; title: string; platform: string; problemUrl: string | null; difficulty: 'Easy' | 'Medium' | 'Hard'; status: string; topics: string[]; solvedOn: string | null; notes: string; timeTaken: number | null; nextRevision: string | null; attempts: number; verifiedBy: string | null; verifiedAt: string | null; verifiedVia: 'api' | 'companion' | 'history' | null }
export type Revision = { id: string; questionId: string; title: string; problemUrl: string | null; difficulty: string; dueDate: string; status: 'pending' | 'completed'; notes: string; completedOn: string | null }
export type Day = { date: string; solved: number; revised: number }
export type Overview = { today: string; total: number; difficulty: { name: string; value: number }[]; streak: { current: number; longest: number }; week: { date: string; solved: number }[]; weekTotal: number; lastWeekToDate: number; weeklyTarget: number; revisions: { today: number; overdue: number; upcoming: number; completed: number }; activity: Day[]; dailyTarget: number; todaySolved: number; gapDays: number | null; activeDays30: number }
export type Topic = { topic: string; total: number; solved: number; struggling: number; revise: number }

export const PLATFORM_NAMES: Record<string, string> = { leetcode: 'LeetCode', hackerrank: 'HackerRank', geeksforgeeks: 'GeeksforGeeks', codechef: 'CodeChef', codeforces: 'Codeforces', other: 'Other' }
export const STATUS_TEXT = { not_connected: 'Not connected', pending: 'Pending', connected: 'Connected', sync_failed: 'Sync failed', syncing: 'Syncing' }

/** "2026-12-16" to "16 Dec 2026", without time zone shifts. */
export const formatDate = (d: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' })
/** Today's date on this device, as YYYY-MM-DD. */
export const todayString = () => new Date().toLocaleDateString('en-CA')
/** A moment in time (sync, detection, email), shown in the viewer's own time zone. */
export const formatMoment = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export type ProblemState = 'solved' | 'in_progress' | 'attempted' | 'next' | 'locked'
export type Brief = { key: string; title: string; difficulty: string; url: string; platform: string; state: ProblemState }
export type RoadmapProblem = { key: string; title: string; topicId: string; topicName: string; difficulty: 'Easy' | 'Medium' | 'Hard'; platform: 'leetcode' | 'hackerrank'; url: string; pattern: string; importance: string; objective: string; order: number; prerequisite: { key: string; title: string } | null; versions: { platform: string; url: string; title: string }[]; verifiedBy: string | null; verifiedAt: string | null; verifiedVia: 'api' | 'companion' | 'history' | null; selfReported: boolean; state: ProblemState; revisionDue: boolean; attempts: number; foundHard: boolean; notes: string; questionId: string | null; hasSolution: boolean }
export type TopicSummary = { id: string; name: string; order: number; summary: string; total: number; solved: number; open: boolean; complete: boolean; passedCheck: boolean; assessment: { correct: number; total: number } | null }
export type RecoveryStep = { title: string; detail: string; tab?: string; problems?: Brief[] }
export type WeakTopic = { id: string; name: string; reasons: string[]; prerequisite: { id: string; name: string } | null; recovery: RecoveryStep[]; revisionPlan: string; easier: RoadmapProblem | null; solved: number; total: number }
export type Recommended = RoadmapProblem & { why: string; platformNote: string; versionOf?: string }
export type PlatformAdvice = { id: string; reason: string; best: boolean }
export type Roadmap = { experience: Experience; solved: number; total: number; current: TopicSummary | null; topics: TopicSummary[]; weak: WeakTopic[]; recommended: Recommended | null; platforms: PlatformAdvice[] }
export type TopicDetail = TopicSummary & { uses: string[]; explain: string[]; java: string; time: string; space: string; mistakes: string[]; patterns: { name: string; idea: string }[]; interview: { q: string; a: string }[]; problems: RoadmapProblem[]; previous: string | null; weak: WeakTopic | null; assessmentHistory: { correct: number; total: number; takenAt: string }[] }
export type Help = { specific: boolean; steps: { n: number; title: string; text: string }[]; hasSolution: boolean; solution: string | null; solutionNote: string; concept: { topicId: string; name: string }; similar: { key: string; title: string; difficulty: string; url: string }[] }
export type Quiz = { conceptual: { q: string; a: string }[]; mcq: { id: string; prompt: string; options: string[] }[] }
export type QuizResult = { correct: number; total: number; results: { id: string; answer: string; correct: boolean }[] }
export type DailyConcept = { date: string; topicId: string; topicName: string; title: string; body: string; example: string; question: string; why: string; use: string; java: string }
export type Attempt = { id: number; attemptedOn: string; solved: boolean; minutes: number | null; note: string; source: 'manual' | 'roadmap' }
export type DashboardData = { overview: Overview; concept: DailyConcept; platforms: Platform[]; recent: Question[]; upcoming: { id: string; title: string; problemUrl: string | null; dueDate: string }[]; roadmap: { solved: number; total: number; recommended: Recommended | null; weak: WeakTopic[]; current: { id: string; name: string; solved: number; total: number; order: number } | null } }
export type AnalyticsData = { overview: Overview; topics: Topic[]; platforms: { platform: string; tracked: number; reported: number | null }[]; revisions: { onTime: number; late: number; overdue: number; rescheduled: number }; roadmap: { solved: number; total: number; topics: TopicSummary[]; weak: WeakTopic[] } }
export const EXPERIENCE_TEXT: Record<Experience, string> = { absolute_beginner: 'Absolute beginner', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }
export const START_TEXT: Record<Experience, string> = { absolute_beginner: 'Programming Fundamentals', beginner: 'Arrays', intermediate: 'Sorting', advanced: 'Binary Search' }
export const GOAL_TEXT: Record<string, string> = { fundamentals: 'Learn programming fundamentals', interviews: 'Prepare for technical interviews', product_companies: 'Prepare for product-based companies', competitive: 'Improve competitive programming' }
export const STATE_TEXT: Record<ProblemState, string> = { solved: 'Solved', in_progress: 'In progress', attempted: 'Attempted', next: 'Next problem', locked: 'Locked' }
export type CompanionStatus = { active: boolean; createdAt: string | null; lastUsedAt: string | null; leetcodeUsername: string | null; recent: { title: string; url: string; acceptedAt: string }[]
  platforms: { platform: string; name: string; username: string; status: string; lastSync: string | null; error: string | null; historyImportedAt: string | null; historyCount: number | null }[] }
export const verifiedText = (by: string | null, via: string | null) => !by ? 'Self-reported' : via === 'companion' ? `Detected on ${PLATFORM_NAMES[by]}` : via === 'history' ? `Found in your ${PLATFORM_NAMES[by]} history` : `Verified by ${PLATFORM_NAMES[by]}`
export type Delivery = { id: number; kind: string; period: string; status: 'sending' | 'sent' | 'failed' | 'skipped'; detail: string | null; attempts: number; updatedAt: string }
