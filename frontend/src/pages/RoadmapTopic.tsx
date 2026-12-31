import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { HelpCircle, NotebookPen } from 'lucide-react'
import { SolveLink, StateTag } from '../components/RoadmapBits'
import { Card, ErrorNote, Modal, PageHeader, PageSkeleton, PlatformLogo, Skeleton, Tag, btn, btnGhost, input } from '../components/ui'
import { api, useApi } from '../lib/api'
import { track } from '../lib/analytics'
import { PLATFORM_NAMES, formatDate, verifiedText, type Help, type Quiz, type QuizResult, type RoadmapProblem, type TopicDetail, type WeakTopic } from '../lib/types'

const tabs = { learn: 'Learn', practice: 'Practice', interview: 'Interview prep', check: 'Topic check' } as const
type Tab = keyof typeof tabs
const code = 'overflow-x-auto rounded-lg border border-border bg-bg p-4 text-xs leading-relaxed'
const small = '!px-3 !py-1.5 !text-xs'

function HelpDialog({ problem, onClose }: { problem: RoadmapProblem; onClose: () => void }) {
  const { data, error } = useApi<Help>(`/roadmap/problems/${problem.key}/help`)
  const [shown, setShown] = useState(0)
  const [solution, setSolution] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const reveal = async () => {
    setLoading(true)
    try { setSolution((await api<Help>(`/roadmap/problems/${problem.key}/help?reveal=solution`)).solution) } finally { setLoading(false) }
  }
  return (
    <Modal title={`Help: ${problem.title}`} onClose={onClose}>
      <ErrorNote message={error} />
      {!data ? <Skeleton className="h-40" /> : <div className="space-y-4 text-sm">
        <p className="text-muted">Try the problem first. Open one step at a time, only as far as you need.{!data.specific && ' This problem has no guide of its own yet, so these steps cover its topic and pattern.'}</p>
        {data.steps.slice(0, shown).map((s) => <div key={s.n} className="rounded-lg bg-raised p-3"><p className="text-xs font-semibold text-accent-2">Step {s.n}: {s.title}</p><p className="mt-1 whitespace-pre-wrap">{s.text}</p></div>)}
        {shown < data.steps.length && <button className={btnGhost} onClick={() => setShown(shown + 1)}>Show step {shown + 1}: {data.steps[shown].title}</button>}
        {shown === data.steps.length && <div className="rounded-lg border border-border p-3">
          <p className="font-semibold">Step {data.steps.length + 1}: Full solution</p>
          <p className="mt-1 text-muted">{data.solutionNote}</p>
          {data.hasSolution && !solution && <button className={`${btn} mt-3`} disabled={loading} onClick={reveal}>{loading ? 'Loading…' : 'Show the full Java solution'}</button>}
          {solution && <pre className={`${code} mt-3`}><code>{solution}</code></pre>}
          {!data.hasSolution && <SolveLink url={problem.url} className={`${btnGhost} mt-3`} label="Open the problem and its editorial" />}
        </div>}
        <div><p className="font-semibold">Related concept</p><Link className="text-accent-2 underline" to={`/roadmap/${data.concept.topicId}?tab=learn`} onClick={onClose}>{data.concept.name}</Link></div>
        {data.similar.length > 0 && <div><p className="font-semibold">Similar practice</p><ul className="mt-1 space-y-1">{data.similar.map((s) => <li key={s.key}><a className="text-accent-2 underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span className="text-xs text-muted">({s.difficulty})</span></li>)}</ul></div>}
      </div>}
    </Modal>
  )
}

function Notes({ problem, onDone }: { problem: RoadmapProblem; onDone: () => void }) {
  const [text, setText] = useState(problem.notes)
  const [error, setError] = useState('')
  const save = async () => { try { await api(`/roadmap/problems/${problem.key}/notes`, 'PUT', { notes: text }); onDone() } catch (e) { setError((e as Error).message) } }
  return (
    <div className="ml-9 mt-3 space-y-2">
      <textarea aria-label={`Notes for ${problem.title}`} className={input} rows={3} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Your approach, mistakes to avoid, things to revise" />
      <ErrorNote message={error} />
      <div className="flex gap-2"><button className={`${btn} ${small}`} onClick={save}>Save notes</button><button className={`${btnGhost} ${small}`} onClick={onDone}>Cancel</button></div>
      <p className="text-xs text-muted">Notes are also kept on this problem in My Questions.</p>
    </div>
  )
}

function Recovery({ weak, topicId }: { weak: WeakTopic; topicId: string }) {
  const [message, setMessage] = useState('')
  const [, setParams] = useSearchParams()
  const plan = async () => {
    try { const r = await api<{ added: number; solved: number }>(`/roadmap/topics/${topicId}/revise`, 'POST'); setMessage(r.added ? `Added ${r.added} revision${r.added > 1 ? 's' : ''} from tomorrow.` : r.solved ? 'Your solved problems here already have revisions planned.' : 'Solve a problem here first, then plan its revision.') } catch (e) { setMessage((e as Error).message) }
  }
  return (
    <Card title="Recovery plan" className="mb-4 glow">
      <p className="text-sm">Why this topic needs attention: {weak.reasons.join('. ')}.</p>
      {weak.prerequisite && <p className="mt-1 text-xs text-muted">If the basics feel shaky, revise <Link className="text-accent-2 underline" to={`/roadmap/${weak.prerequisite.id}?tab=learn`}>{weak.prerequisite.name}</Link> first.</p>}
      <ol className="mt-4 space-y-3 text-sm">
        {weak.recovery.map((s, i) => <li key={s.title} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/20 text-xs font-semibold">{i + 1}</span><div>
          <p className="font-medium">{s.tab ? <button className="text-left underline" onClick={() => setParams({ tab: s.tab! }, { replace: true })}>{s.title}</button> : s.title}</p>
          <p className="text-xs text-muted">{s.detail}</p>
          {s.problems && <ul className="mt-1 space-y-1">{s.problems.map((p) => <li key={p.key} className="text-xs"><a className="text-accent-2 underline" href={p.url} target="_blank" rel="noreferrer" onClick={() => track('problem_opened')}>{p.title}</a> <span className="text-muted">({p.difficulty}, {PLATFORM_NAMES[p.platform]}{p.state === 'solved' ? ', solved: revise it' : ''})</span></li>)}</ul>}
        </div></li>)}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3"><button className={`${btnGhost} ${small}`} onClick={plan}>Plan revision for this topic</button><span className="text-xs text-muted">{message || weak.revisionPlan}</span></div>
    </Card>
  )
}

function Practice({ topic }: { topic: TopicDetail }) {
  const [error, setError] = useState('')
  const [help, setHelp] = useState<RoadmapProblem>()
  const [notes, setNotes] = useState<string>()
  const [hard, setHard] = useState<Record<string, boolean>>({})
  const set = async (p: RoadmapProblem, status: 'in_progress' | 'attempted' | 'solved') => {
    setError('')
    try {
      await api(`/roadmap/problems/${p.key}`, 'PUT', { status, foundHard: hard[p.key] ?? p.foundHard })
      if (status === 'solved') track('problem_completed')
    } catch (e) { setError((e as Error).message) }
  }
  const due = topic.problems.filter((p) => p.revisionDue)
  return (
    <>
      <ErrorNote message={error} />
      {topic.weak && <Recovery weak={topic.weak} topicId={topic.id} />}
      {!topic.open && <p className="mb-4 rounded-lg border border-border bg-raised p-3 text-sm">This topic opens when {topic.previous ?? 'the topic before it'} is 60% done. You can still read the lessons.</p>}
      {due.length > 0 && <Card title="Revision due" className="mb-4"><ul className="text-sm">{due.map((p) => <li key={p.key}><a className="text-accent-2 underline" href={p.url} target="_blank" rel="noreferrer">{p.title}</a></li>)}</ul><Link className="mt-2 inline-block text-xs text-accent-2 underline" to="/revisions">Open Revision Planner</Link></Card>}
      <Card className="!p-0"><ul className="divide-y divide-border">
        {topic.problems.map((p, i) => (
          <li key={p.key} className={`p-4 ${p.state === 'locked' ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-6 text-xs text-muted tabular-nums">{i + 1}</span>
              <PlatformLogo id={p.platform} size={22} />
              <span className="min-w-0 flex-1 font-medium">{p.title}</span>
              <Tag v={p.difficulty} /><StateTag state={p.state} due={p.revisionDue} />
            </div>
            <p className="ml-9 mt-1 text-xs text-muted">{PLATFORM_NAMES[p.platform]}. Pattern: {p.pattern}. {p.importance} interview importance.{p.attempts > 0 && p.state !== 'solved' ? ` ${p.attempts} unsuccessful attempt${p.attempts > 1 ? 's' : ''}.` : ''}</p>
            {p.state === 'solved' && <p className="ml-9 mt-1 text-xs">{p.verifiedBy ? <span className="text-good">{verifiedText(p.verifiedBy, p.verifiedVia)}{p.verifiedAt ? ` on ${formatDate(p.verifiedAt)}` : ''}</span> : <span className="text-muted">Self-reported</span>}</p>}
            {p.versions.length > 0 && p.state !== 'locked' && <p className="ml-9 mt-1 text-xs text-muted">Same task elsewhere: {p.versions.map((v, n) => <span key={v.url}>{n > 0 && ', '}<a className="text-accent-2 underline" href={v.url} target="_blank" rel="noreferrer" onClick={() => track('problem_opened')}>{v.title}</a> ({PLATFORM_NAMES[v.platform]})</span>)}. Solving either counts.</p>}
            {p.state === 'locked' && p.prerequisite && <p className="ml-9 mt-1 text-xs text-muted">Unlocks after: {p.prerequisite.title}</p>}
            {p.notes && notes !== p.key && <p className="ml-9 mt-2 whitespace-pre-wrap rounded-lg bg-raised p-2 text-xs">{p.notes}</p>}
            {(p.state !== 'locked' || p.notes) && <div className="ml-9 mt-3 flex flex-wrap items-center gap-2">
              {p.state !== 'locked' && <SolveLink url={p.url} className={`${btn} ${small}`} />}
              {p.state !== 'locked' && <button className={`${btnGhost} ${small}`} onClick={() => setHelp(p)}><HelpCircle size={13} />Need help</button>}
              {(p.state !== 'locked' || p.notes) && <button className={`${btnGhost} ${small}`} onClick={() => setNotes(notes === p.key ? undefined : p.key)}><NotebookPen size={13} />{p.notes ? 'Edit notes' : 'Add notes'}</button>}
              {(p.state === 'next' || p.state === 'in_progress' || p.state === 'attempted') && <>
                {p.state === 'next' && <button className={`${btnGhost} ${small}`} onClick={() => set(p, 'in_progress')}>Started</button>}
                <button className={`${btnGhost} ${small}`} onClick={() => set(p, 'attempted')}>Tried, not solved</button>
                <button className={`${btnGhost} ${small}`} title="Saved as self-reported. Nothing confirms it with the platform." onClick={() => set(p, 'solved')}>Mark as solved (self-reported)</button>
                <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" className="accent-[#7c5cff]" checked={hard[p.key] ?? p.foundHard} onChange={(e) => setHard({ ...hard, [p.key]: e.target.checked })} />I found this hard</label>
              </>}
            </div>}
            {notes === p.key && <Notes problem={p} onDone={() => setNotes(undefined)} />}
          </li>
        ))}
      </ul></Card>
      <p className="mt-3 text-xs text-muted">Codeforces solves are checked automatically after a sync. LeetCode solves are detected by the PrepTrack Companion extension (Settings). HackerRank, GeeksforGeeks and CodeChef cannot be checked, so "Mark as solved" there is your own report.</p>
      {help && <HelpDialog problem={help} onClose={() => setHelp(undefined)} />}
    </>
  )
}

function Check({ topic }: { topic: TopicDetail }) {
  const { data: quiz, error: loadError } = useApi<Quiz>(`/roadmap/topics/${topic.id}/quiz`)
  const [i, setI] = useState(0), [shown, setShown] = useState(false), [knew, setKnew] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<QuizResult>(), [error, setError] = useState('')
  if (!quiz) return loadError ? <ErrorNote message={loadError} /> : <Skeleton className="h-52" />
  const conceptualDone = i >= quiz.conceptual.length
  const mark = (yes: boolean) => { setKnew(knew + (yes ? 1 : 0)); setShown(false); setI(i + 1) }
  const submit = async () => {
    setError('')
    try { setResult(await api<QuizResult>(`/roadmap/topics/${topic.id}/assessment`, 'POST', { knew, answers })) } catch (e) { setError((e as Error).message) }
  }
  const restart = () => { setI(0); setKnew(0); setAnswers({}); setResult(undefined) }
  const last = topic.assessmentHistory[0]
  return (
    <Card title="Topic check">
      <ErrorNote message={error} />
      <p className="mb-4 text-sm text-muted">Part 1: answer each question in your head, reveal the answer and mark yourself honestly. Part 2 is multiple choice and is marked for you. {last && `Last score: ${last.correct} of ${last.total}.`} Pass mark: 60%.</p>
      {result ? <div className="text-sm">
        <p className="text-lg font-semibold">{result.correct} of {result.total} ({Math.round((result.correct / result.total) * 100)}%)</p>
        <ul className="mt-3 space-y-1">{result.results.map((r) => { const m = quiz.mcq.find((x) => x.id === r.id)!; return <li key={r.id} className={r.correct ? 'text-good' : 'text-bad'}>{r.correct ? 'Right' : 'Wrong'}: {m.prompt} {!r.correct && <span className="text-muted">Answer: {r.answer}</span>}</li> })}</ul>
        <p className="mt-3 text-muted">{result.correct / result.total < 0.6 ? 'Reread the Learn tab, try two easy problems, then check again.' : 'Passed. Keep going with the practice list.'}</p>
        <button className={`${btnGhost} mt-4`} onClick={restart}>Take it again</button>
      </div> : !conceptualDone ? <div>
        <p className="text-xs text-muted">Part 1, question {i + 1} of {quiz.conceptual.length}</p><p className="mt-1 font-medium">{quiz.conceptual[i].q}</p>
        {!shown ? <button className={`${btn} mt-4`} onClick={() => setShown(true)}>Show answer</button> : <>
          <p className="mt-3 rounded-lg bg-raised p-3 text-sm">{quiz.conceptual[i].a}</p>
          <div className="mt-4 flex gap-2"><button className={btn} onClick={() => mark(true)}>I knew it</button><button className={btnGhost} onClick={() => mark(false)}>I missed it</button></div></>}
      </div> : <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-5">
        {quiz.mcq.map((m, n) => <fieldset key={m.id}><legend className="font-medium">Part 2, question {n + 1}: {m.prompt}</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">{m.options.map((o) => <label key={o} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm ${answers[m.id] === o ? 'border-accent bg-accent/10' : 'border-border'}`}><input type="radio" name={m.id} className="accent-[#7c5cff]" checked={answers[m.id] === o} onChange={() => setAnswers({ ...answers, [m.id]: o })} />{o}</label>)}</div>
        </fieldset>)}
        <button className={btn} disabled={Object.keys(answers).length < quiz.mcq.length}>Submit answers</button>
      </form>}
    </Card>
  )
}

export default function RoadmapTopic() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { data, error, reload } = useApi<TopicDetail>(`/roadmap/topics/${id}`)
  useEffect(() => { track('roadmap_topic_opened') }, [id])
  // The open tab lives in the address bar, so it survives going back and forth.
  const tab: Tab = (params.get('tab') as Tab) in tabs ? (params.get('tab') as Tab) : 'learn'
  if (!data) return error ? <ErrorNote message={error} retry={reload} /> : <PageSkeleton />
  const core = (['Easy', 'Medium', 'Hard'] as const).map((level) => [level, data.problems.filter((p) => p.importance === 'High' && p.difficulty === level)] as const)
  return (
    <>
      <p className="mb-2 text-sm"><Link className="text-accent-2 underline" to="/roadmap">All topics</Link></p>
      <PageHeader title={data.name} sub={`${data.summary} ${data.solved} of ${data.total} problems solved (${Math.round((data.solved / data.total) * 100)}%).${data.complete ? ' Topic complete.' : ''}${data.passedCheck ? ' Topic check passed.' : ''}`} />
      <div role="tablist" className="mb-4 flex flex-wrap gap-2">{(Object.keys(tabs) as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setParams({ tab: t }, { replace: true })} className={`rounded-lg px-3 py-1.5 text-sm ${tab === t ? 'bg-accent/20 font-semibold' : 'text-muted hover:bg-raised'}`}>{tabs[t]}{t === 'practice' && data.weak ? ' (needs attention)' : ''}</button>)}</div>
      {tab === 'learn' && <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Concept">{data.explain.map((p) => <p key={p} className="mb-3 text-sm leading-relaxed">{p}</p>)}
          <p className="text-xs text-muted">Time: {data.time}. Space: {data.space}.</p></Card>
        <Card title="Java example"><pre className={code}><code>{data.java}</code></pre></Card>
        <Card title="Where it is used"><ul className="list-disc pl-5 text-sm">{data.uses.map((u) => <li key={u}>{u}</li>)}</ul></Card>
        <Card title="Patterns to learn"><dl className="space-y-3 text-sm">{data.patterns.map((p) => <div key={p.name}><dt className="font-semibold">{p.name}</dt><dd className="text-muted">{p.idea}</dd></div>)}</dl></Card>
        <Card title="Common mistakes" className="lg:col-span-2"><ul className="list-disc pl-5 text-sm">{data.mistakes.map((m) => <li key={m}>{m}</li>)}</ul></Card>
      </div>}
      {tab === 'practice' && <Practice topic={data} />}
      {tab === 'interview' && <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Conceptual questions and answers"><dl className="space-y-4 text-sm">{data.interview.map((x) => <div key={x.q}><dt className="font-semibold">{x.q}</dt><dd className="mt-1 text-muted">{x.a}</dd></div>)}</dl></Card>
        <Card title="Core interview problems, by difficulty">
          <p className="mb-3 text-xs text-muted">PrepTrack's picks of the problems that best test this topic's patterns. Not a claim about any company's interviews.</p>
          {core.map(([level, list]) => list.length > 0 && <div key={level} className="mb-3"><p className="text-xs font-semibold">{level}</p><ul className="mt-1 space-y-1 text-sm">{list.map((p) => <li key={p.key}><a className="text-accent-2 underline" href={p.url} target="_blank" rel="noreferrer" onClick={() => track('problem_opened')}>{p.title}</a> <span className="text-xs text-muted">{p.pattern}</span></li>)}</ul></div>)}
        </Card>
      </div>}
      {tab === 'check' && <Check topic={data} />}
    </>
  )
}
