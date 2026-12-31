import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import AuthScene, { glassButton, glassInput } from '../components/AuthScene'
import { PasswordInput } from '../components/ui'
import { track } from '../lib/analytics'
import { queryClient } from '../lib/query'
import { authClient } from '../lib/session'

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const reg = mode === 'register'
  const navigate = useNavigate()
  const session = authClient.useSession()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  if (session.data && !busy) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (reg && !form.name.trim()) return setError('Enter your full name.')
    if (reg && form.password !== form.confirm) return setError('The two passwords do not match.')
    setBusy(true)
    setError('')
    const { email, password, name } = form
    const result = reg ? await authClient.signUp.email({ email, password, name: name.trim() }) : await authClient.signIn.email({ email, password })
    if (result.error) {
      setBusy(false)
      return setError(result.error.status === 429 ? 'Too many tries. Wait a moment and try again.' : result.error.message || (reg ? 'Could not create your account. Try again.' : 'Could not sign you in. Try again.'))
    }
    track(reg ? 'sign_up' : 'login')
    queryClient.clear()
    navigate('/', { replace: true })
  }

  return (
    <AuthScene title={reg ? 'Create your account' : 'Welcome back'} sub={reg ? 'Track every problem in one place' : 'Sign in to your account'} onSubmit={submit}>
      {reg && <label className="block text-sm">Full name<input className={`${glassInput} mt-1`} value={form.name} onChange={(e) => set('name')(e.target.value)} autoComplete="name" required /></label>}
      <label className="block text-sm">Email address<input className={`${glassInput} mt-1`} type="email" value={form.email} onChange={(e) => set('email')(e.target.value)} autoComplete="email" required /></label>
      <label className="block text-sm">Password<span className="mt-1 block"><PasswordInput className={glassInput} value={form.password} onChange={set('password')} autoComplete={reg ? 'new-password' : 'current-password'} /></span></label>
      {reg && <label className="block text-sm">Confirm password<span className="mt-1 block"><PasswordInput className={glassInput} value={form.confirm} onChange={set('confirm')} autoComplete="new-password" /></span></label>}
      {!reg && <p className="text-right text-xs"><Link className="text-white/80 underline" to="/forgot-password">Forgot password?</Link></p>}
      {error && <p role="alert" className="rounded-lg bg-rose-950/60 px-3 py-2 text-sm text-rose-200">{error}</p>}
      <button className={glassButton} disabled={busy}>{busy ? 'Please wait…' : reg ? 'Sign up' : 'Sign in'}</button>
      <p className="text-center text-sm text-white/70">{reg ? 'Already have an account? ' : 'New here? '}<Link className="text-white underline" to={reg ? '/login' : '/register'}>{reg ? 'Sign in' : 'Create an account'}</Link></p>
    </AuthScene>
  )
}
