import type { Env } from '../env'

/** What really happened to an email. "sent" only when the provider accepted it. */
export type EmailResult = { status: 'sent'; detail: null } | { status: 'skipped' | 'failed'; detail: string }

/** Sends through Resend when RESEND_API_KEY is set. Without it nothing is sent, and the result says so. */
export async function sendEmail(env: Env, to: string, subject: string, text: string): Promise<EmailResult> {
  if (!env.RESEND_API_KEY) return { status: 'skipped', detail: 'No email provider is set up (RESEND_API_KEY is empty), so nothing was sent.' }
  let res: Response
  try {
    res = await fetch(env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM || 'PrepTrack <onboarding@resend.dev>', to, subject, text }),
    })
  } catch { return { status: 'failed', detail: 'Could not reach the email provider.' } }
  if (res.ok) return { status: 'sent', detail: null }
  let reason = ''
  try { reason = String(((await res.json()) as { message?: string }).message ?? '') } catch { /* no details */ }
  return { status: 'failed', detail: `The email provider refused it (HTTP ${res.status})${reason ? `: ${reason}` : ''}.`.slice(0, 300) }
}

export async function sendResetEmail(env: Env, to: string, url: string) {
  const result = await sendEmail(env, to, 'Reset your PrepTrack password',
    `Open this link to choose a new password:\n\n${url}\n\nIf you did not ask for this, ignore this email.`)
  // Local development only: show the link in the terminal instead of emailing it.
  if (result.status === 'skipped' && new URL(env.APP_URL).hostname === 'localhost') console.log(`Password reset link for ${to}: ${url}`)
  else if (result.status !== 'sent') console.error(`Password reset email not sent: ${result.detail}`)
}
