import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthScene, { glassButton, glassInput } from '../components/AuthScene'
import { PasswordInput } from '../components/ui'
import { authClient } from '../lib/session'

const back = <p className="text-center text-sm"><Link className="underline" to="/login">Back to sign in</Link></p>
const note = (text: string) => text && <p role="status" className="rounded-lg bg-black/30 px-3 py-2 text-sm">{text}</p>

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: `${location.origin}/reset-password` })
    setBusy(false)
    setMessage(error ? error.message || 'Could not send the request. Try again.' : 'If that email has an account, a reset link is on its way.')
  }
  return (
    <AuthScene title="Forgot password" sub="We will email you a reset link" onSubmit={submit}>
      <label className="block text-sm">Email address<input className={`${glassInput} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      {note(message)}
      <button className={glassButton} disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      {back}
    </AuthScene>
  )
}

export function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirm) return setMessage('The two passwords do not match.')
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! })
    setDone(!error)
    setMessage(error ? error.message || 'Could not reset the password.' : 'Password changed. You can sign in now.')
  }
  return (
    <AuthScene title="Choose a new password" sub="At least 8 characters" onSubmit={submit}>
      {!token ? note('This reset link is invalid or has expired. Request a new one.') : !done && <>
        <label className="block text-sm">New password<span className="mt-1 block"><PasswordInput className={glassInput} value={password} onChange={setPassword} autoComplete="new-password" /></span></label>
        <label className="block text-sm">Confirm password<span className="mt-1 block"><PasswordInput className={glassInput} value={confirm} onChange={setConfirm} autoComplete="new-password" /></span></label>
        <button className={glassButton}>Save new password</button>
      </>}
      {note(message)}
      {back}
    </AuthScene>
  )
}
