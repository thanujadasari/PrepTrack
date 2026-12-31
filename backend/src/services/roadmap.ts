import { ALL_PROBLEMS, PLATFORM_STRENGTHS, START_TOPIC, TOPICS, TOPIC_BY_ID, type Problem, type Topic } from '../content/topics'
import GUIDES from '../content/guides.json'
import SOLUTIONS from '../content/solutions.json'

// Pure roadmap rules. Nothing here reads the database.

export type Progress = { status: 'in_progress' | 'attempted' | 'solved'; attempts: number; foundHard: boolean; updatedAt: string }
/** The learner's own copy of a roadmap problem in My Questions. Solved here means solved in the roadmap. */
export type Mine = { questionId: string; solved: boolean; notes: string; verifiedBy: string | null; verifiedAt: string | null; verifiedVia: string | null }
export type State = 'solved' | 'in_progress' | 'attempted' | 'next' | 'locked'
export type Assessment = { correct: number; total: number }

const solutions = SOLUTIONS as Record<string, string>
type Guide = { understand: string; prerequisites: string; hint1: string; hint2: string; pattern: string; brute: string; approach: string; dryRun: string; time: string; space: string; mistakes: string[]; edges: string[]; followUps: string[] }
/** Help written for one specific problem. Problems without one get help for their topic and pattern. */
const guides = GUIDES as Record<string, Guide>
/** A topic opens when the one before it is 60% solved, or when it is at or before the learner's starting point. */
export const OPEN_AT = 0.6
export const PASS_MARK = 0.6

export function build(progress: Map<string, Progress>, mine: Map<string, Mine>, dueKeys: Set<string>,
  experience: keyof typeof START_TOPIC, assessments: Map<string, Assessment>) {
  const start = START_TOPIC[experience]
  const counts = TOPICS.map((t) => t.problems.filter((p) => mine.get(p.key)?.solved).length)
  const topics = TOPICS.map((topic, index) => {
    const solved = counts[index]
    const open = index <= start || solved > 0 || counts[index - 1] / TOPICS[index - 1].problems.length >= OPEN_AT
    let foundNext = false
    const problems = topic.problems.map((p) => {
      const row = progress.get(p.key), own = mine.get(p.key)
      let state: State
      if (own?.solved) state = 'solved'
      else if (!open || foundNext) state = 'locked'
      // A problem marked solved and later changed back in My Questions counts as attempted.
      else { foundNext = true; state = row ? (row.status === 'solved' ? 'attempted' : row.status) : 'next' }
      return {
        ...p, state, revisionDue: state === 'solved' && dueKeys.has(p.key), attempts: row?.attempts ?? 0, foundHard: row?.foundHard ?? false,
        notes: own?.notes ?? '', questionId: own?.questionId ?? null, hasSolution: p.key in solutions,
        // Solved counts as self-reported unless a platform confirmed an accepted submission.
        verifiedBy: own?.solved ? own.verifiedBy : null, verifiedAt: own?.solved ? own.verifiedAt : null, verifiedVia: own?.solved ? own.verifiedVia : null, selfReported: !!own?.solved && !own.verifiedBy,
      }
    })
    const assessment = assessments.get(topic.id) ?? null
    return {
      id: topic.id, name: topic.name, order: topic.order, summary: topic.summary, total: problems.length, solved, open,
      complete: solved === problems.length, passedCheck: !!assessment && assessment.correct / assessment.total >= PASS_MARK, assessment, problems,
    }
  })
  const opened = topics.filter((t) => t.open)
  const current = opened.find((t) => t.order >= start && t.solved < t.total) ?? opened.find((t) => t.solved < t.total) ?? null
  const next = current?.problems.find((p) => p.state !== 'solved' && p.state !== 'locked') ?? null
  return { start, topics, next, current, solved: counts.reduce((a, b) => a + b, 0), total: ALL_PROBLEMS.length }
}

type Built = ReturnType<typeof build>
type TopicView = Built['topics'][number]
type ProblemView = TopicView['problems'][number]
const brief = (p: ProblemView) => ({ key: p.key, title: p.title, difficulty: p.difficulty, url: p.url, platform: p.platform, state: p.state })

/** Weak topics, each with the real reasons and a recovery plan. Only topics with real activity can be weak. */
export function weakness(topics: TopicView[], progress: Map<string, Progress>, today: string, intervals: number[]) {
  const days = (iso: string) => Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
  const result = []
  for (const t of topics) {
    const rows = t.problems.map((p) => progress.get(p.key)).filter((r): r is Progress => !!r)
    if (!rows.length && !t.assessment) continue
    const reasons: string[] = []
    const stuck = t.problems.filter((p) => p.state !== 'solved' && p.attempts >= 2)
    if (stuck.length) reasons.push(`${stuck.length} problem${stuck.length > 1 ? 's' : ''} attempted more than once and not solved yet`)
    const hard = rows.filter((r) => r.foundHard).length
    if (hard >= 2) reasons.push(`You marked ${hard} problems as hard`)
    if (t.assessment && !t.passedCheck) reasons.push(`Your last topic check score was ${t.assessment.correct} of ${t.assessment.total}`)
    const latest = rows.map((r) => r.updatedAt).sort().at(-1)
    if (latest && !t.complete && days(latest) >= 14) reasons.push(`No practice here for ${days(latest)} days`)
    if (!reasons.length) continue
    const topic = TOPIC_BY_ID.get(t.id)!
    const focus = stuck[0]?.pattern ?? t.problems.find((p) => p.state !== 'solved' && p.state !== 'locked')?.pattern ?? topic.patterns[0].name
    const ofLevel = (level: string) => t.problems.filter((p) => p.difficulty === level)
    const easy = [...ofLevel('Easy').filter((p) => p.state !== 'solved'), ...ofLevel('Easy').filter((p) => p.state === 'solved')].slice(0, 2)
    const medium = ofLevel('Medium').find((p) => p.state !== 'solved') ?? ofLevel('Medium')[0]
    const recovery = [
      { title: `Revise the basics: ${topic.concepts[0].title}`, detail: topic.concepts[0].body, tab: 'learn' },
      { title: `Understand the ${focus} pattern`, detail: topic.patterns.find((x) => x.name === focus)?.idea ?? topic.approach, tab: 'learn' },
      ...(easy.length ? [{ title: `Solve ${easy.length === 2 ? 'two easy problems' : 'one easy problem'}`, detail: 'Already solved ones count as revision.', problems: easy.map(brief) }] : []),
      ...(medium ? [{ title: 'Attempt one medium problem', detail: 'Use the help steps one at a time if you get stuck.', problems: [brief(medium)] }] : []),
      { title: 'Take the topic check', detail: `Score ${PASS_MARK * 100}% or more to clear the low-score reason.`, tab: 'check' },
    ]
    const prerequisite = t.order > 0 ? TOPICS[t.order - 1] : null
    result.push({
      id: t.id, name: t.name, reasons, solved: t.solved, total: t.total, recovery,
      revisionPlan: `Revise the problems you solved here after ${intervals.slice(0, 3).join(', ')} days.`,
      prerequisite: prerequisite && { id: prerequisite.id, name: prerequisite.name },
      easier: t.problems.find((p) => p.state !== 'solved' && p.state !== 'locked') ?? null,
    })
  }
  return result
}

/** The problem to recommend today, with a plain reason. A weak topic comes first, so learners are not pushed on blindly. */
export function recommend(built: Built, weak: ReturnType<typeof weakness>, used: string[] = []) {
  const rebuild = weak.find((w) => w.easier)
  const p = rebuild?.easier ?? built.next
  if (!p) return null
  // Learners are never pushed to switch: if they use a platform that has the same task, show that version.
  const version = !used.includes(p.platform) ? p.versions.find((v) => used.includes(v.platform)) : undefined
  return {
    ...p, ...(version && { url: version.url, platform: version.platform, title: version.title, versionOf: p.title }),
    why: rebuild ? `${rebuild.name} needs attention: ${rebuild.reasons[0].toLowerCase()}. This is the next open problem there.`
      : `Next in ${p.topicName}. It teaches "${p.pattern}", which is ${p.importance === 'High' ? 'a core idea for interviews' : 'useful extra practice'}.`,
    platformNote: version ? `You use ${version.platform === 'hackerrank' ? 'HackerRank' : version.platform === 'codeforces' ? 'Codeforces' : 'CodeChef'}, so this is its version of "${p.title}". ${PLATFORM_STRENGTHS[version.platform]}` : PLATFORM_STRENGTHS[p.platform],
  }
}

export function help(problem: Problem, reveal: boolean) {
  const topic = TOPIC_BY_ID.get(problem.topicId)!
  const pattern = topic.patterns.find((p) => p.name === problem.pattern)
  const similar = [...ALL_PROBLEMS.filter((p) => p.pattern === problem.pattern && p.topicId === problem.topicId && p.key !== problem.key),
    ...ALL_PROBLEMS.filter((p) => p.pattern === problem.pattern && p.topicId !== problem.topicId)].slice(0, 3)
  const solution = solutions[problem.key] ?? null, g = guides[problem.key]
  const list = (items: string[]) => items.map((m) => `• ${m}`).join('\n')
  // Eleven parts, smallest help first: the full Java solution is only sent when asked for, as the step after these.
  const steps = g ? [
    { n: 1, title: 'Understand the problem', text: g.understand },
    { n: 2, title: 'What to know first', text: g.prerequisites },
    { n: 3, title: 'Hint 1: a small clue', text: g.hint1 },
    { n: 4, title: 'Hint 2: an observation', text: g.hint2 },
    { n: 5, title: 'Hint 3: the pattern', text: g.pattern },
    { n: 6, title: 'Brute force first', text: g.brute },
    { n: 7, title: 'The optimised approach', text: g.approach },
    { n: 8, title: 'Step-by-step dry run', text: g.dryRun },
    { n: 9, title: 'Time and space complexity', text: `Time: ${g.time}. Space: ${g.space}.` },
    { n: 10, title: 'Common mistakes and edge cases', text: `${list(g.mistakes)}\n\nEdge cases to test:\n${list(g.edges)}` },
    { n: 11, title: 'Interview follow-up questions', text: list(g.followUps) },
  ] : [
    { n: 1, title: 'Hint 1: a small clue', text: topic.hint },
    { n: 2, title: 'Hint 2: the pattern', text: `Try the "${problem.pattern}" pattern. ${pattern?.idea ?? ''}`.trim() },
    { n: 3, title: 'Hint 3: the approach', text: `${topic.approach}\n\n${topic.algorithm.map((s, i) => `${i + 1}. ${s}`).join('\n')}` },
    { n: 4, title: 'Dry run of a similar problem', text: `A worked example from ${topic.name}:\n${topic.dryRun}` },
    { n: 5, title: 'Time and space complexity', text: `Typical for ${topic.name}: time ${topic.time}; space ${topic.space}. Work out the exact cost of your own solution and compare.` },
    { n: 6, title: 'Common mistakes', text: list(topic.mistakes) },
  ]
  return {
    specific: !!g,
    steps,
    hasSolution: !!solution,
    // Only sent when the learner explicitly asks for it.
    solution: reveal ? solution : null,
    solutionNote: solution ? 'A Java solution written for PrepTrack and checked against test cases.'
      : 'PrepTrack has no written solution for this problem yet. The platform\'s own Editorial or Solutions tab has one.',
    concept: { topicId: topic.id, name: topic.name },
    similar: similar.map((p) => ({ key: p.key, title: p.title, difficulty: p.difficulty, url: p.url })),
  }
}

// Hand-written questions for the one topic whose problems share a single pattern.
const FIXED: Record<string, { id: string; prompt: string; options: string[]; answer: string }[]> = {
  complexity: [
    { id: 'loops', prompt: 'Two nested loops each run n times. What is the time complexity?', options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(2^n)'], answer: 'O(n^2)' },
    { id: 'halving', prompt: 'A loop halves n each step until it reaches 1. How many steps does it take?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'], answer: 'O(log n)' },
    { id: 'set', prompt: 'You copy every item of an n-item array into a HashSet. How much extra space is that?', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'], answer: 'O(n)' },
    { id: 'limit', prompt: 'n can be 100,000. Which complexity is safe?', options: ['O(n^2)', 'O(n log n)', 'O(2^n)', 'O(n!)'], answer: 'O(n log n)' },
  ],
}
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0 }

/** Today's quiz for a topic: the conceptual questions (self-marked) plus auto-marked multiple choice. Stable for the day. */
export function quiz(topic: Topic, seed: string) {
  let mcq = FIXED[topic.id]
  if (!mcq) {
    const patterns = [...new Set(topic.problems.map((p) => p.pattern))]
    const picked: Problem[] = []
    for (const p of [...topic.problems].sort((a, b) => hash(seed + a.key) - hash(seed + b.key))) {
      if (picked.length < 4 && !picked.some((x) => x.pattern === p.pattern)) picked.push(p)
    }
    mcq = patterns.length < 3 ? [] : picked.map((p) => ({
      id: p.key, prompt: `Which pattern is the best fit for "${p.title}"?`, answer: p.pattern,
      options: [p.pattern, ...patterns.filter((x) => x !== p.pattern).sort((a, b) => hash(seed + p.key + a) - hash(seed + p.key + b)).slice(0, 3)]
        .sort((a, b) => hash(seed + a) - hash(seed + b)),
    }))
  }
  return { conceptual: topic.interview, mcq }
}
