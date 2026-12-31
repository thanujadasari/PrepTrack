import { useEffect, useState, type ReactNode } from 'react'
import { Eye, EyeOff, Loader2, X } from 'lucide-react'
import { siCodechef, siCodeforces, siGeeksforgeeks, siHackerrank, siLeetcode, type SimpleIcon } from 'simple-icons'
import { PLATFORM_NAMES } from '../lib/types'

export const Card = ({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`min-w-0 rounded-xl border border-border bg-surface p-5 shadow-lg shadow-black/10 ${className}`}>
    {(title || action) && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">{title}</h2>{action}</div>}
    {children}
  </section>
)
export const PageHeader = ({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{action}
  </div>
)
const tone: Record<string, string> = { Easy: 'text-good', Medium: 'text-warn', Hard: 'text-bad', Solved: 'text-good', Attempted: 'text-accent-2', 'Not Started': 'text-muted', 'Needs Revision': 'text-warn', Connected: 'text-good', Pending: 'text-warn', 'Sync failed': 'text-bad', 'Not connected': 'text-muted', Syncing: 'text-accent-2', Verified: 'text-good', 'Self-reported': 'text-muted' }
export const Tag = ({ v }: { v: string }) => <span className={`whitespace-nowrap text-xs font-medium ${tone[v] ?? ''}`}>{v}</span>

export const btn = 'inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:brightness-110'
export const btnGhost = 'inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-raised'
export const input = 'w-full min-w-0 rounded-lg border border-border bg-bg px-3 py-2 text-sm'
export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-sm"><span className="mb-1 block text-muted">{label}</span>{children}</label>
)
export function PasswordInput({ value, onChange, autoComplete, className = input }: { value: string; onChange: (v: string) => void; autoComplete: string; className?: string }) {
  const [show, setShow] = useState(false)
  return (
    <span className="relative block">
      <input className={`${className} pr-10`} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required minLength={8} />
      <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} className="absolute inset-y-0 right-3 opacity-70">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  )
}
export const Spinner = () => <div role="status" aria-label="Loading" className="grid place-items-center p-10"><Loader2 className="animate-spin text-accent" /></div>
export const ErrorNote = ({ message, retry }: { message?: string; retry?: () => void }) => message ? (
  <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
    {message}{retry && <button className={btnGhost} onClick={retry}>Try again</button>}
  </div>
) : null
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="py-6 text-center text-sm text-muted"><p>{children}</p>{action && <div className="mt-3">{action}</div>}</div>
)
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="my-auto w-full max-w-lg rounded-xl border border-border bg-surface p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><button autoFocus aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        {children}
      </div>
    </div>
  )
}
const logos: Record<string, SimpleIcon> = { leetcode: siLeetcode, hackerrank: siHackerrank, geeksforgeeks: siGeeksforgeeks, codechef: siCodechef, codeforces: siCodeforces }
/** Each platform's own mark in its brand colour, on white so dark marks stay visible. */
export function PlatformLogo({ id, size = 40 }: { id: string; size?: number }) {
  const logo = logos[id]
  return (
    <span role="img" aria-label={`${PLATFORM_NAMES[id]} logo`} className="grid shrink-0 place-items-center rounded-lg border border-border bg-white" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size * 0.66} height={size * 0.66} fill={`#${logo?.hex}`} aria-hidden><path d={logo?.path} /></svg>
    </span>
  )
}

export const Skeleton = ({ className = 'h-24' }: { className?: string }) => <div aria-hidden className={`animate-pulse rounded-lg bg-raised motion-reduce:animate-none ${className}`} />
export const PageSkeleton = () => (
  <div role="status" aria-label="Loading" className="space-y-4">
    <Skeleton className="h-9 w-64" />
    <div className="grid gap-4 md:grid-cols-3"><Skeleton /><Skeleton /><Skeleton /></div>
    <Skeleton className="h-64" />
  </div>
)
