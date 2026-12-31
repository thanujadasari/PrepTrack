import { CONTENT, type TopicContent } from './concepts'
import { PROBLEMS, VERSIONS } from './problems'

export type PlatformId = 'leetcode' | 'hackerrank' | 'codeforces' | 'codechef' | 'geeksforgeeks'
export type Version = { platform: PlatformId; url: string; title: string }
export type Problem = {
  key: string; title: string; topicId: string; topicName: string; difficulty: 'Easy' | 'Medium' | 'Hard'
  platform: PlatformId; url: string; pattern: string; importance: 'High' | 'Medium'; objective: string; order: number
  /** The problem that must be solved first, if any. */
  prerequisite: { key: string; title: string } | null
  /** The same task on other platforms. */
  versions: Version[]
}
export type Topic = TopicContent & { order: number; problems: Problem[] }

const LEVEL = { E: 'Easy', M: 'Medium', H: 'Hard' } as const
const CODE = { HR: 'hackerrank', CF: 'codeforces', CC: 'codechef', GFG: 'geeksforgeeks' } as const
const link = (platform: PlatformId, slug: string) =>
  platform === 'hackerrank' ? `https://www.hackerrank.com/challenges/${slug}/problem`
    : platform === 'codeforces' ? `https://codeforces.com/problemset/problem/${slug}`
      : platform === 'codechef' ? `https://www.codechef.com/problems/${slug}`
        : platform === 'geeksforgeeks' ? `https://www.geeksforgeeks.org/problems/${slug}/1` : `https://leetcode.com/problems/${slug}/`

/** Every topic with its problems, in learning order. */
export const TOPICS: Topic[] = CONTENT.map((content, order) => {
  const problems: Problem[] = []
  for (const [title, slug, level, pattern, importance, where] of PROBLEMS[content.id] ?? []) {
    const platform: PlatformId = where ? CODE[where] : 'leetcode'
    const before = problems.at(-1)
    const key = platform === 'hackerrank' ? `hr-${slug}` : platform === 'codeforces' ? `cf-${slug.replace('/', '').toLowerCase()}`
      : platform === 'geeksforgeeks' ? `gfg-${slug}` : platform === 'codechef' ? `cc-${slug.toLowerCase()}` : slug
    problems.push({
      key, title, topicId: content.id, topicName: content.name,
      difficulty: LEVEL[level], platform, url: link(platform, slug), pattern, importance: importance === 'H' ? 'High' : 'Medium',
      order: problems.length, objective: `Practise the "${pattern}" pattern from ${content.name}.`,
      prerequisite: before ? { key: before.key, title: before.title } : null,
      versions: (VERSIONS[key] ?? []).map(([code, path, name]) => ({ platform: CODE[code], url: link(CODE[code], path), title: name })),
    })
  }
  return { ...content, order, problems }
})
export const ALL_PROBLEMS = TOPICS.flatMap((t) => t.problems)
export const PROBLEM_BY_KEY = new Map(ALL_PROBLEMS.map((p) => [p.key, p]))
export const TOPIC_BY_ID = new Map(TOPICS.map((t) => [t.id, t]))

// Where a new learner starts, by self-reported experience.
export const START_TOPIC = { absolute_beginner: 0, beginner: 2, intermediate: 5, advanced: 9 } as const

// What each platform is best at. Used to explain recommendations; the learner can use any of them.
export const PLATFORM_STRENGTHS = {
  hackerrank: 'HackerRank suits programming basics and first steps, with simple input and output.',
  geeksforgeeks: 'GeeksforGeeks suits reading concept articles and topic-wise placement practice.',
  leetcode: 'LeetCode suits interview-style problems and learning patterns from Easy to Hard.',
  codechef: 'CodeChef suits rated contests and building speed for competitive programming.',
  codeforces: 'Codeforces suits contests and competitive programming. Its public API lets PrepTrack sync it from the server, with no browser extension needed.',
} as const

/** Platforms to suggest, best first, with a short reason, based on onboarding answers. */
export function recommendPlatforms(experience: keyof typeof START_TOPIC, goal: string) {
  const order: (keyof typeof PLATFORM_STRENGTHS)[] =
    goal === 'competitive' ? (experience === 'advanced' || experience === 'intermediate' ? ['codechef', 'codeforces', 'leetcode', 'geeksforgeeks', 'hackerrank'] : ['hackerrank', 'codechef', 'codeforces', 'leetcode', 'geeksforgeeks'])
    : experience === 'absolute_beginner' || goal === 'fundamentals' ? ['hackerrank', 'geeksforgeeks', 'leetcode', 'codechef', 'codeforces']
    : experience === 'beginner' ? ['geeksforgeeks', 'leetcode', 'hackerrank', 'codechef', 'codeforces']
    : ['leetcode', 'geeksforgeeks', 'codechef', 'codeforces', 'hackerrank']
  return order.map((id, i) => ({ id, reason: PLATFORM_STRENGTHS[id], best: i === 0 }))
}
