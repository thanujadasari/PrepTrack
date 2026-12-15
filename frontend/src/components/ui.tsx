import type { ReactNode } from 'react'
export const Card = ({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) => (
  <section className={`rounded-lg border border-border bg-surface p-5 ${className}`}>
    {title && <h2 className="mb-4 text-sm font-medium text-slate-300">{title}</h2>}
    {children}
  </section>
)
export const PageHeader = ({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) => (
  <div className="mb-6 flex items-start justify-between gap-4">
    <div><h1 className="text-xl font-semibold">{title}</h1>{sub && <p className="mt-1 text-sm text-slate-400">{sub}</p>}</div>{action}
  </div>
)
export const SampleBadge = () => <span className="rounded border border-border px-2 py-0.5 text-xs text-slate-400">Sample data</span>
const tone: Record<string, string> = { Easy: 'text-emerald-400', Medium: 'text-amber-400', Hard: 'text-rose-400', Solved: 'text-emerald-400', 'In Progress': 'text-blue-400', 'Not Started': 'text-slate-400', Overdue: 'text-rose-400', Due: 'text-amber-400', Upcoming: 'text-blue-400', Completed: 'text-emerald-400' }
export const Tag = ({ v }: { v: string }) => <span className={`text-xs font-medium ${tone[v] ?? ''}`}>{v}</span>
export const btn = 'rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90'
export const input = 'w-full rounded-md border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'
