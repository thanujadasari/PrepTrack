import { NavLink, Outlet } from 'react-router-dom'
import { LayoutDashboard, ListChecks, Link2, BarChart3, CalendarClock, Settings, Menu } from 'lucide-react'
import { useState } from 'react'
const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard }, { to: '/questions', label: 'My Questions', icon: ListChecks },
  { to: '/platforms', label: 'Connected Platforms', icon: Link2 }, { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/revisions', label: 'Revision Planner', icon: CalendarClock }, { to: '/settings', label: 'Settings', icon: Settings },
]
export default function AppLayout() {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-h-screen md:flex">
      <header className="flex items-center justify-between border-b border-border p-4 md:hidden">
        <span className="font-semibold">PrepTrack</span>
        <button aria-label="Menu" onClick={() => setOpen(!open)}><Menu size={20} /></button>
      </header>
      <aside className={`${open ? 'block' : 'hidden'} w-full shrink-0 border-r border-border bg-surface p-4 md:block md:w-60`}>
        <div className="mb-6 hidden items-center gap-2 px-2 text-lg font-semibold md:flex">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-accent text-sm">P</span>PrepTrack
        </div>
        <nav className="space-y-1">
          {nav.map(({ to, label, icon: I }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-accent/15 text-white' : 'text-slate-400 hover:bg-white/5'}`}>
              <I size={17} />{label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8"><Outlet /></main>
    </div>
  )
}
