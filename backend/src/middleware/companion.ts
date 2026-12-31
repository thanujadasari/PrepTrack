import { createMiddleware } from 'hono/factory'
import type { AppContext } from '../env'
import { fail } from '../utils/errors'

export const hashToken = async (token: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** For the companion extension: a bearer token instead of a session cookie. */
export const requireCompanion = createMiddleware<AppContext>(async (c, next) => {
  const token = c.req.header('authorization')?.match(/^Bearer (ptc_[A-Za-z0-9_-]{40,60})$/)?.[1]
  if (!token) fail(401, 'Missing or malformed companion token. Create one in PrepTrack under Settings.')
  const { rows } = await c.get('db').query(
    'update companion_tokens set last_used_at = now() where token_hash = $1 returning user_id as "userId"', [await hashToken(token!)])
  if (!rows[0]) fail(401, 'This companion token is not valid any more. Create a new one in PrepTrack under Settings.')
  c.set('userId', rows[0].userId)
  await next()
})
