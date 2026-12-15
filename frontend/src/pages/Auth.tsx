import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { btn, input } from '../components/ui'
export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const [show, setShow] = useState(false)
  const reg = mode === 'register'
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-8">
        <h1 className="text-xl font-semibold">{reg ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mb-6 mt-1 text-sm text-slate-400">One Dashboard. Every Problem.</p>
        <div className="space-y-3">
          {reg && <input className={input} placeholder="Full name" />}
          <input className={input} type="email" placeholder="Email" />
          <div className="relative">
            <input className={input} type={show ? 'text' : 'password'} placeholder="Password" />
            <button type="button" aria-label="Toggle password" onClick={() => setShow(!show)} className="absolute right-3 top-2.5 text-slate-400">
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <button className={`${btn} w-full`} disabled title="Connected in Phase 4">{reg ? 'Sign up' : 'Log in'}</button>
          <p className="text-xs text-slate-500">Authentication is connected in Phase 4.</p>
        </div>
        <p className="mt-6 text-sm text-slate-400">
          {reg ? 'Have an account? ' : 'New here? '}
          <Link className="text-accent-2" to={reg ? '/login' : '/register'}>{reg ? 'Log in' : 'Create account'}</Link>
        </p>
      </div>
    </div>
  )
}
