// Starts two separate test backends and runs the tests against them, then stops everything. Your own "npm run dev" can keep running.
//  - port 8788: no email provider (checks that nothing is reported as sent) and a stand-in Codeforces API; runs scripts/test-api.mjs
//  - port 8791: a local stand-in for Resend (scripts/mock-resend.mjs); runs scripts/test-email.mjs through the hourly job
// Both use the database in backend/.env and create throwaway accounts there, so by default they only run on a database on this
// computer. For a Supabase project made just for testing, run: npm test -- --use-this-database
// No real email is sent and no real platform is contacted.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { databaseUrl, describe, isLocal } from './db/connect.mjs'
import { startMock } from './mock-codeforces.mjs'
import { MOCK_RESEND_KEY, startResendMock } from './mock-resend.mjs'

let address
try { address = databaseUrl() } catch (error) { console.error(error.message); process.exit(1) }
// PowerShell can swallow the "--", and then npm passes the option as a setting instead.
const allowed = process.argv.includes('--use-this-database') || !!process.env.npm_config_use_this_database
if (!isLocal(address) && !allowed) {
  console.error(`Stopped: these tests create and delete throwaway accounts, and backend/.env points to ${describe(address)}, not to a database on this computer.\nNothing was changed. If this database is only for testing, run: npm test -- --use-this-database`)
  process.exit(1)
}

const mock = await startMock(8790)
const resend = startResendMock(8792)
const workers = []
function startWorker(port, inspector, vars) {
  // Started with node directly, without a shell, so values with spaces or < > also work on Windows.
  const args = ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(port), '--inspector-port', String(inspector), '--test-scheduled',
    ...[`APP_URL:http://localhost:${port}`, 'FRONTEND_URL:http://localhost:5173', `BETTER_AUTH_SECRET:${randomBytes(32).toString('hex')}`,
      'CODEFORCES_API_URL:http://127.0.0.1:8790/api', ...vars].flatMap((v) => ['--var', v])]
  const worker = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  const w = { worker, port, log: '' }
  worker.stdout.on('data', (d) => { w.log += d }); worker.stderr.on('data', (d) => { w.log += d })
  workers.push(w)
  return w
}
// Wrangler starts child processes, so stop the whole group.
const stop = () => {
  for (const { worker } of workers) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(worker.pid), '/T', '/F'])
    else try { process.kill(-worker.pid) } catch { /* already stopped */ }
  }
  mock.close()
  resend.close()
}
async function ready(w) {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://localhost:${w.port}/api/health`)).ok) return } catch { /* still starting */ }
    if (i > 90) throw new Error(`The test backend on port ${w.port} did not start:\n${w.log.slice(-2000)}`)
    await new Promise((r) => setTimeout(r, 1000))
  }
}
async function run(script, w, env) {
  const tests = spawn(process.execPath, [script], { stdio: 'inherit', env: { ...process.env, ...env } })
  const code = await new Promise((r) => tests.on('exit', r))
  if (code) console.error(`\nBackend log (last part):\n${w.log.slice(-3000)}`)
  return code
}
try {
  const plain = startWorker(8788, 9230, ['RESEND_API_KEY:'])
  const mail = startWorker(8791, 9231, [`RESEND_API_KEY:${MOCK_RESEND_KEY}`, 'RESEND_API_URL:http://127.0.0.1:8792/emails', 'EMAIL_FROM:PrepTrack Test <reminders@example.com>'])
  await Promise.all([ready(plain), ready(mail)])
  let code = await run('scripts/test-api.mjs', plain, { API: 'http://localhost:8788' })
  if (!code) {
    console.log('\nEmail reminders (stand-in provider):')
    code = await run('scripts/test-email.mjs', mail, { API: 'http://localhost:8791', RESEND_MOCK: 'http://127.0.0.1:8792' })
  }
  stop()
  process.exit(code ?? 1)
} catch (error) { stop(); console.error(error.message); process.exit(1) }
