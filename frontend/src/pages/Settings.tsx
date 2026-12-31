import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Card, Field, Modal, PageHeader, PasswordInput, btn, btnGhost, input } from '../components/ui'
import Companion from '../components/Companion'
import EmailReminders from '../components/EmailReminders'
import { api } from '../lib/api'
import { gaConfigured, getConsent, setConsent } from '../lib/analytics'
import { authClient, logout, useProfile } from '../lib/session'

export default function Settings() {
  const { profile, reload } = useProfile()
  const [target, setTarget] = useState(String(profile.weeklyTarget))
  const [passwords, setPasswords] = useState({ current: '', next: '' })
  const [consent, setAnswer] = useState(getConsent)
  const [message, setMessage] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const update = async (body: object) => { try { await api('/profile', 'PUT', body); reload(); setMessage('Settings saved.') } catch (e) { setMessage((e as Error).message) } }
  async function changePassword(e: FormEvent) {
    e.preventDefault()
    const { error } = await authClient.changePassword({ currentPassword: passwords.current, newPassword: passwords.next, revokeOtherSessions: true })
    setMessage(error ? error.message || 'Could not change the password.' : 'Password changed.')
    if (!error) setPasswords({ current: '', next: '' })
  }
  async function deleteAccount(e: FormEvent) {
    e.preventDefault()
    const { error } = await authClient.deleteUser({ password })
    if (error) return setDeleteError(error.message || 'Could not delete the account.')
    window.location.assign('/register')
  }
  return (
    <>
      <PageHeader title="Settings" />
      <p role="status" className="mb-3 min-h-5 text-sm text-accent-2">{message}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Preferences">
          <div className="space-y-4">
            <Field label="Theme"><select className={input} value={profile.theme} onChange={(e) => update({ theme: e.target.value })}><option value="dark">Dark</option><option value="light">Light</option></select></Field>
            <Field label="Weekly target (questions)"><span className="flex gap-2"><input type="number" min={1} max={200} className={input} value={target} onChange={(e) => setTarget(e.target.value)} /><button className={btnGhost} onClick={() => update({ weeklyTarget: Number(target) })}>Save</button></span></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={profile.revisionReminders} onChange={(e) => update({ revisionReminders: e.target.checked })} />Show revision reminders in the app</label>
          </div>
        </Card>
        <Companion />
        <EmailReminders profile={profile} update={update} />
        <Card title="Password">
          <form onSubmit={changePassword} className="space-y-3">
            <Field label="Current password"><PasswordInput value={passwords.current} onChange={(v) => setPasswords({ ...passwords, current: v })} autoComplete="current-password" /></Field>
            <Field label="New password"><PasswordInput value={passwords.next} onChange={(v) => setPasswords({ ...passwords, next: v })} autoComplete="new-password" /></Field>
            <button className={btn}>Change password</button>
          </form>
        </Card>
        <Card title="Privacy">
          <p className="text-sm text-muted">Your questions are visible only to you. Platform passwords are never asked for.</p>
          {gaConfigured ? <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={consent === 'yes'} onChange={(e) => { setConsent(e.target.checked); setAnswer(e.target.checked ? 'yes' : 'no'); if (!e.target.checked) window.location.reload() }} />Allow anonymous usage analytics</label> : <p className="mt-3 text-sm text-muted">Usage analytics is switched off.</p>}
        </Card>
        <Card title="Account">
          <p className="mb-3 text-sm text-muted">{profile.email}</p>
          <div className="flex flex-wrap gap-2"><Link className={btnGhost} to="/profile">Edit profile</Link><Link className={btnGhost} to="/platforms">Manage platforms</Link><button className={btnGhost} onClick={logout}>Logout</button><button className={`${btnGhost} !border-bad/50 text-bad`} onClick={() => setDeleting(true)}>Delete account</button></div>
        </Card>
      </div>
      {deleting && <Modal title="Delete account" onClose={() => setDeleting(false)}>
        <form onSubmit={deleteAccount} className="space-y-3">
          <p className="text-sm">This permanently removes your account, questions, revisions and platforms. It cannot be undone.</p>
          <Field label="Enter your password to confirm"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
          {deleteError && <p role="alert" className="text-sm text-bad">{deleteError}</p>}
          <button className={`${btn} w-full !bg-rose-600`}>Delete my account</button>
        </form>
      </Modal>}
    </>
  )
}
