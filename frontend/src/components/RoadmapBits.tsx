import { Link } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { PlatformLogo, Tag, btn, btnGhost } from './ui'
import { track } from '../lib/analytics'
import { PLATFORM_NAMES, STATE_TEXT, type Recommended } from '../lib/types'

const stateTone: Record<string, string> = { Solved: 'text-good', 'In progress': 'text-accent-2', Attempted: 'text-warn', 'Next problem': 'text-accent', Locked: 'text-muted', 'Revision due': 'text-bad' }
export const StateTag = ({ state, due }: { state: keyof typeof STATE_TEXT; due?: boolean }) => (
  <span className="flex flex-wrap items-center gap-2"><span className={`whitespace-nowrap text-xs font-medium ${stateTone[STATE_TEXT[state]]}`}>{STATE_TEXT[state]}</span>{due && <span className={`whitespace-nowrap text-xs font-medium ${stateTone['Revision due']}`}>Revision due</span>}</span>
)

/** Opens the problem on its own site. Opening never marks it solved. */
export const SolveLink = ({ url, className = btn, label = 'Solve problem' }: { url: string; className?: string; label?: string }) => (
  <a className={className} href={url} target="_blank" rel="noreferrer" onClick={() => track('problem_opened')}><ExternalLink size={14} />{label}</a>
)

/** The problem to solve next, with the reason and a direct link to it. */
export function NextProblem({ problem: r }: { problem: Recommended | null }) {
  if (!r) return <p className="text-sm text-muted">You have finished every problem in the roadmap. Use Revision Planner to keep them fresh.</p>
  return (
    <div>
      <p className="text-lg font-semibold">{r.title}</p>
      {r.versionOf && <p className="text-xs text-muted">Same task as "{r.versionOf}"</p>}
      <p className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted"><Tag v={r.difficulty} /><span>{r.topicName}</span><span>{r.pattern}</span><span className="flex items-center gap-1.5"><PlatformLogo id={r.platform} size={20} />{PLATFORM_NAMES[r.platform]}</span></p>
      <p className="mt-3 text-sm">{r.why}</p>
      <p className="mt-1 text-xs text-muted">Why this platform: {r.platformNote}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <SolveLink url={r.url} />
        <Link className={btnGhost} to={`/roadmap/${r.topicId}?tab=practice`}>Open topic</Link>
      </div>
      <p className="mt-3 text-xs text-muted">Opening the link does not mark the problem solved. When you are done, mark it on the topic page.</p>
    </div>
  )
}
