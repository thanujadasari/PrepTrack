import { createMiddleware } from 'hono/factory'
import { createAuth } from '../auth'
import type { AppContext } from '../env'
import { fail } from '../utils/errors'

/** Rejects requests without a valid session and remembers who is calling. */
export const requireUser = createMiddleware<AppContext>(async (c, next) => {
  const session = await createAuth(c.env, c.get('db')).api.getSession({ headers: c.req.raw.headers })
  if (!session) fail(401, 'Please sign in again.')
  c.set('userId', session!.user.id)
  await next()
})
