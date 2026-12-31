import type { FormEvent, ReactNode } from 'react'

export const glassInput = 'w-full rounded-lg border border-white/20 bg-black/20 px-3 py-2 text-sm text-white'
export const glassButton = 'w-full rounded-lg bg-[#e3b4ee] py-2.5 text-sm font-semibold text-[#2b1438] hover:brightness-105'
export default function AuthScene({ title, sub, onSubmit, children }: { title: string; sub: string; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <main className="auth-scene grid min-h-screen place-items-center p-4">
      <div className="relative w-full max-w-sm">
        <span aria-hidden className="sphere -right-16 -top-12 h-36 w-36 bg-[radial-gradient(circle_at_35%_30%,#ffd9c7,#d9806f_55%,#8a4256)]" />
        <span aria-hidden className="sphere -bottom-16 -left-20 h-48 w-48 bg-[radial-gradient(circle_at_35%_30%,#cdb6ff,#8b5fd6_55%,#3a1d68)]" />
        <form onSubmit={onSubmit} className="glass relative rounded-2xl p-8">
          <p className="mb-5 text-center text-sm font-bold tracking-tight">PrepTrack</p>
          <h1 className="text-center text-2xl font-semibold">{title}</h1>
          <p className="mb-6 mt-1 text-center text-sm text-white/70">{sub}</p>
          <div className="space-y-4">{children}</div>
        </form>
      </div>
    </main>
  )
}
