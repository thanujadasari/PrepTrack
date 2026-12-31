// For developers, after adding a new file to ../database: records what each migration must produce, so db:check and
// db:migrate can verify it part by part. It runs the files in an empty temporary database on YOUR OWN computer, never Supabase.
// Usage: set LOCAL_POSTGRES_URL (for example postgresql://postgres:password@localhost:5432/postgres), then npm run db:manifest
import { writeFileSync, readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'
import { isLocal } from './db/connect.mjs'
import { fingerprint, MIGRATIONS, uncoveredData } from './db/plan.mjs'
import { readSchema } from './db/schema.mjs'

const admin = process.env.LOCAL_POSTGRES_URL
if (!admin || !isLocal(admin)) { console.error('Set LOCAL_POSTGRES_URL to a PostgreSQL on this computer (localhost).'); process.exit(1) }
const name = `preptrack_manifest_${Date.now()}`, root = new pg.Client({ connectionString: admin })
await root.connect()
await root.query(`create database ${name}`)
const url = new URL(admin); url.pathname = `/${name}`
const client = new pg.Client({ connectionString: url.href })
try {
  await client.connect()
  await client.query('set search_path to public')
  let before = {}
  const migrations = []
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, MIGRATIONS), 'utf8')
    const uncovered = uncoveredData(file, sql)
    if (uncovered.length) throw new Error(`${file} changes rows. Describe that in DATA in scripts/db/plan.mjs first:\n${uncovered.join('\n')}`)
    await client.query(sql)
    const { parts } = await readSchema(client)
    const removed = Object.keys(before).filter((k) => parts[k] === undefined)
    if (removed.length) throw new Error(`${file} removes ${removed.join(', ')}. db:migrate only adds or updates; removing needs its own support.`)
    migrations.push({ name: file, sha256: fingerprint(sql), parts: Object.fromEntries(Object.entries(parts).filter(([k, v]) => before[k] !== v)) })
    before = parts
  }
  writeFileSync(new URL('schema-manifest.json', MIGRATIONS), JSON.stringify({ about: 'What each migration must produce. Written by "npm run db:manifest"; do not edit by hand.', migrations }, null, 1) + '\n')
  console.log(`Wrote database/schema-manifest.json: ${migrations.map((m) => `${m.name} ${Object.keys(m.parts).length}`).join(', ')} parts.`)
} finally {
  await client.end()
  await root.query(`drop database ${name}`)
  await root.end()
}
