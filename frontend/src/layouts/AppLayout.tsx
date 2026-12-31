import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom'
import { Map as MapIcon, LayoutDashboard, ListChecks, Link2, BarChart3, CalendarClock, Settings, Menu, User, LogOut, Bell, Search } from 'lucide-react'
import { Suspense, useEffect, useState, type FormEvent } from 'react'
import { prefetchSection } from '../lib/query'
import { preloadAllPages, preloadPage } from '../pages/sections'
import { useApi } from '../lib/api'
import { gaConfigured, getConsent, setConsent } from '../lib/analytics'
import { logout, useProfile } from '../lib/session'
import { PageSkeleton, btn, btnGhost } from '../components/ui'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard }, { to: '/roadmap', label: 'DSA Roadmap', icon: MapIcon }, { to: '/questions', label: 'My Questions', icon: ListChecks },
  { to: '/platforms', label: 'Connected Platforms', icon: Link2 }, { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/revisions', label: 'Revision Planner', icon: CalendarClock }, { to: '/profile', label: 'Profile', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
]
const link = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm'

function Notifications() {
  const { data, reload } = useApi<{ alert: boolean; items: { kind: string; text: string; to: string }[] }>('/notifications')
  return (
    <details className="relative" onToggle={reload}>
      <summary aria-label="Notifications" className="relative cursor-pointer list-none rounded-lg p-2 hover:bg-raised"><Bell size={18} />{data?.alert && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-bad" />}</summary>
      <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-border bg-surface p-4 text-sm shadow-2xl">
        {data ? <ul className="space-y-3">{data.items.map((n) => <li key={n.kind}><Link className={n.kind === 'revision' || n.kind === 'restart' ? 'text-accent-2 underline' : 'text-ink hover:underline'} to={n.to}>{n.text}</Link></li>)}</ul> : <span className="text-muted">Loading…</span>}
      </div>
    </details>
  )
}

export default function AppLayout() {
  const [open, setOpen] = useState(false)
  const [consent, setAnswer] = useState(getConsent)
  const { profile } = useProfile()
  const { pathname, search: currentSearch } = useLocation()
  // Remembers each section's filters and page number, so coming back does not reset them.
  const [saved, setSaved] = useState<Record<string, string>>({})
  const kept = new URLSearchParams(currentSearch); kept.delete('add')
  const keptSearch = kept.size ? `?${kept}` : ''
  if ((saved[pathname] ?? '') !== keptSearch) setSaved({ ...saved, [pathname]: keptSearch })
  // Download the other pages' code once the first screen is up.
  useEffect(() => { const timer = setTimeout(preloadAllPages, 1500); return () => clearTimeout(timer) }, [])
  const warm = (to: string) => { preloadPage(to); prefetchSection(to, saved[to]) }
  const navigate = useNavigate()
  const title = nav.find((n) => n.to === pathname || (n.to !== '/' && pathname.startsWith(`${n.to}/`)))?.label ?? 'PrepTrack'
  const answer = (yes: boolean) => { setConsent(yes); setAnswer(yes ? 'yes' : 'no') }
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    navigate(`/questions?search=${encodeURIComponent(new FormData(e.currentTarget).get('q') as string)}`)
  }
  return (
    <div className="min-h-screen md:flex">
      <aside className={`${open ? 'block' : 'hidden'} fixed inset-x-0 top-14 z-30 border-b border-border bg-surface p-4 md:sticky md:top-0 md:block md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r`}>
        <div className="mb-6 hidden items-center gap-2 px-2 text-lg font-bold md:flex">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-sm text-white">P</span>PrepTrack
        </div>
        <nav className="space-y-1">
          {nav.map(({ to, label, icon: I }) => (
            <NavLink key={to} to={{ pathname: to, search: saved[to] }} end={to === '/'} onPointerEnter={() => warm(to)} onPointerDown={() => warm(to)} onFocus={() => warm(to)} onClick={() => setOpen(false)}
              className={({ isActive }) => `${link} ${isActive ? 'bg-accent/20 font-semibold' : 'text-muted hover:bg-raised'}`}>
              <I size={17} />{label}
            </NavLink>
          ))}
          <button onClick={logout} className={`${link} text-muted hover:bg-raised`}><LogOut size={17} />Logout</button>
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-bg/90 px-4 backdrop-blur md:px-8">
          <button className="md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><Menu size={20} /></button>
          <span className="truncate text-sm font-semibold">{title}</span>
          <form onSubmit={search} role="search" className="relative ml-auto hidden w-64 sm:block">
            <Search size={15} className="absolute left-3 top-2.5 text-muted" />
            <input name="q" aria-label="Search questions" placeholder="Search questions" className="w-full rounded-lg border border-border bg-surface py-1.5 pl-9 pr-3 text-sm" />
          </form>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <Notifications />
            <details className="relative" key={pathname}>
              <summary aria-label="User menu" className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-full bg-accent text-sm font-semibold text-white">{profile.name[0]?.toUpperCase()}</summary>
              <div className="absolute right-0 z-20 mt-2 w-52 rounded-xl border border-border bg-surface p-2 shadow-2xl">
                <p className="truncate px-3 py-2 text-xs text-muted">{profile.email}</p>
                <Link className={`${link} hover:bg-raised`} to="/profile">Profile</Link>
                <Link className={`${link} hover:bg-raised`} to="/settings">Settings</Link>
                <button className={`${link} hover:bg-raised`} onClick={logout}>Logout</button>
              </div>
            </details>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8"><Suspense fallback={<PageSkeleton />}><Outlet /></Suspense></main>
      </div>
      {gaConfigured && !consent && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm shadow-2xl">
          <p className="flex-1">Allow anonymous usage analytics? No names, emails or questions are sent.</p>
          <button className={btnGhost} onClick={() => answer(false)}>No</button><button className={btn} onClick={() => answer(true)}>Allow</button>
        </div>
      )}
    </div>
  )
}
