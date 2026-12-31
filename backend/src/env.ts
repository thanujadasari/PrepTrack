import type { Pool } from 'pg'

export type Env = {
  HYPERDRIVE: { connectionString: string }
  /** Where the backend runs. Better Auth uses it as its baseURL. On your computer: http://localhost:8787 */
  APP_URL: string
  /** Where the pages open. On your computer wrangler.jsonc sets it to http://localhost:5173. After a deploy the Worker serves the pages too, so it is not set and APP_URL is used. */
  FRONTEND_URL?: string
  BETTER_AUTH_SECRET: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  /** Tests point this at a local stand-in for Resend. Leave it unset to use the real one. */
  RESEND_API_URL?: string
  /** Tests point this at a local copy of the Codeforces API. Leave it unset to use the real one. */
  CODEFORCES_API_URL?: string
}
const origin = (url: string) => { try { return new URL(url).origin } catch { return url } }
/** The address of the pages, for links in emails. */
export const frontendUrl = (env: Env) => origin(env.FRONTEND_URL || env.APP_URL)
/** The only websites that may send requests with a sign-in cookie: our pages and the backend itself. */
export const allowedOrigins = (env: Env) => [...new Set([origin(env.APP_URL), frontendUrl(env)])]

export type AppContext = {
  Bindings: Env
  Variables: { db: Pool; userId: string }
}
