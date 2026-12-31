// Connects with the same setting the backend uses: CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE in backend/.env.
import { existsSync } from 'node:fs'
import pg from 'pg'

export const SETTING = 'CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE'

/** A problem the user can fix. It is shown as plain text, without a stack trace. */
export class Stop extends Error {}

export function databaseUrl() {
  if (!process.env[SETTING] && existsSync('.env')) process.loadEnvFile('.env')
  const url = process.env[SETTING]
  if (!url) throw new Stop(`No database address found. Put your Supabase Session pooler string in backend/.env as ${SETTING}="…" (see backend/.env.example), and run this command inside the backend folder.`)
  if (/PROJECT-REF|YOUR-PASSWORD|:PASSWORD@|REGION\.pooler/.test(url)) throw new Stop('backend/.env still has the example text. Replace it with your own Session pooler string from Supabase > Connect.')
  return url
}
export const isLocal = (url) => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) } catch { return false } }

/** Where we are connected, without the password. */
export function describe(url) {
  try { const u = new URL(url); return `${decodeURIComponent(u.pathname.slice(1)) || 'postgres'} on ${u.hostname} (user ${decodeURIComponent(u.username)})` } catch { return 'the address in backend/.env' }
}

export async function connect(url) {
  // Like psql, "sslmode=require" means: encrypt the connection.
  try {
    const client = new pg.Client({ connectionString: url.replace('sslmode=require', 'sslmode=require&uselibpqcompat=true'), connectionTimeoutMillis: 20_000 })
    client.on('error', () => { /* reported by the query that was running */ })
    await client.connect()
    return client
  } catch (error) { throw new Stop(`Could not connect to the database: ${explain(error)}`) }
}
function explain(error) {
  const text = String(error.message || error.code || error)
  if (error.code === '28P01' || /password authentication/i.test(text)) return 'the password in backend/.env is wrong. Reset it in Supabase > Project Settings > Database (use letters and numbers only), then update backend/.env.'
  if (/tenant or user not found/i.test(text)) return 'Supabase does not know this user or region. Copy the Session pooler string again from Supabase > Connect.'
  if (['ENOTFOUND', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error.code) || /timeout/i.test(text)) return 'the server did not answer. Check your internet connection, that the Supabase project is not paused, and that you copied the Session pooler string (not "Direct connection").'
  if (error.code === 'ECONNREFUSED') return 'nothing is listening at that address.'
  if (error instanceof TypeError || /invalid url/i.test(text)) return 'the address in backend/.env is not valid. If your password has symbols such as @ or #, reset it to letters and numbers only.'
  return text
}
