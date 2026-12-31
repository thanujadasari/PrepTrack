import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { createAuth } from './auth'
import { createPool } from './db/connection'
import { allowedOrigins, type AppContext } from './env'
import { requireUser } from './middleware/auth'
import { requireCompanion } from './middleware/companion'
import { companion } from './routes/companion'
import { analytics } from './routes/analytics'
import { platforms } from './routes/platforms'
import { profile } from './routes/profile'
import { questions } from './routes/questions'
import { revisions } from './routes/revisions'
import { roadmap } from './routes/roadmap'
import { dashboard } from './routes/dashboard'
import { notifications } from './routes/notifications'
import { SYNCABLE } from './services'
import { runReminders } from './services/reminders'
import { runDueSyncs } from './services/sync'
import type { Env } from './env'

const app = new Hono<AppContext>()

const appCors = cors({ origin: (origin, c) => (allowedOrigins(c.env).includes(origin) ? origin : null), credentials: true })
// The companion extension calls these with a bearer token and no cookies, from its own origin.
const companionCors = cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'OPTIONS'] })
const fromCompanion = (path: string) => path.startsWith('/api/companion/ext/')
app.use('/api/*', (c, next) => (fromCompanion(c.req.path) ? companionCors : appCors)(c, next))

app.get('/api/health', (c) => c.json({ status: 'ok', app: 'PrepTrack API' }))

// Without a secret, Better Auth would quietly use a default one that everybody knows. Stop with a clear message instead.
app.use('/api/*', async (c, next) => {
  const missing = (['APP_URL', 'BETTER_AUTH_SECRET'] as const).filter((name) => !c.env[name])
  if (missing.length) {
    const message = `${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} not set. Add ${missing.length === 1 ? 'it' : 'them'} to backend/.dev.vars (see .dev.vars.example), then restart the backend.`
    console.error(message)
    return c.json({ error: message }, 500)
  }
  await next()
})

// CSRF protection: browsers send Origin on every changing request, and it must be our app.
app.use('/api/*', async (c, next) => {
  // The companion's routes carry a bearer token, not a cookie, so a forged cross-site request has nothing to ride on.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !fromCompanion(c.req.path) && !allowedOrigins(c.env).includes(c.req.header('origin') ?? ''))
    return c.json({ error: 'Request blocked: unknown origin.' }, 403)
  await next()
})

app.use('/api/*', async (c, next) => {
  const db = createPool(c.env.HYPERDRIVE.connectionString)
  c.set('db', db)
  try { await next() } finally { c.executionCtx.waitUntil(db.end()) }
})

app.on(['GET', 'POST'], '/api/auth/*', (c) => {
  return createAuth(c.env, c.get('db'), (p) => c.executionCtx.waitUntil(p)).handler(c.req.raw)
})

for (const [path, routes] of Object.entries({ profile, questions, platforms, analytics, revisions, roadmap, dashboard, notifications })) {
  app.use(`/api/${path}/*`, requireUser)
  app.route(`/api/${path}`, routes)
}

app.use('/api/companion/*', (c, next) => (fromCompanion(c.req.path) ? requireCompanion : requireUser)(c, next))
app.route('/api/companion', companion)

app.notFound((c) => c.json({ error: 'Not found.' }, 404))
app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
  console.error(error)
  // 42P01: a table is missing. 42703: a column is missing. 23514: a value newer than the saved rules.
  if (['42P01', '42703', '23514'].includes((error as { code?: string }).code ?? ''))
    console.error('The database may be missing an update. Stop this window with Ctrl+C and run: npm run db:check')
  return c.json({ error: 'Something went wrong on the server. Please try again.' }, 500)
})

/** Runs every hour (see "triggers" in wrangler.jsonc): due platform syncs, then email reminders. */
async function scheduled(controller: { scheduledTime: number }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
  ctx.waitUntil((async () => {
    const db = createPool(env.HYPERDRIVE.connectionString)
    try {
      const syncs = await runDueSyncs(db, env, SYNCABLE)
      const emails = await runReminders(db, env, new Date(controller.scheduledTime))
      console.log(`Scheduled run: ${syncs.length} platform syncs; reminders ${JSON.stringify(emails)}`)
    } catch (error) { console.error('Scheduled run failed', error) } finally { await db.end() }
  })())
}

export default { fetch: app.fetch, scheduled }
