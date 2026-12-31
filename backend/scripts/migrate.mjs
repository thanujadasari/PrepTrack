// Checks the database against ../database/*.sql and adds only what is missing. Existing data is never deleted.
//   npm run db:check     looks and shows a preview; changes nothing
//   npm run db:migrate   shows the same preview, asks you to type APPLY, makes a backup, then applies everything or nothing
import { mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { backup, rowCounts } from './db/backup.mjs'
import { connect, databaseUrl, describe, Stop } from './db/connect.mjs'
import { loadMigrations, makePlan, stillMissing } from './db/plan.mjs'

const FOLDER = 'backups'
const checkOnly = process.argv.includes('--check'), approved = process.argv.includes('--yes')
// --dir=<folder> is used by the migration tests.
const dir = process.argv.find((a) => a.startsWith('--dir='))?.slice(6)
const STATE = {
  done: 'applied', unrecorded: 'already in the database, but not written in the history', missing: 'missing',
  partial: 'only partly in the database', damaged: 'written in the history, but parts are missing',
}
const sqlOf = (plan) => plan.steps.map((s, i) => `-- ${i + 1}. [${s.migration}] ${s.what.join('; ')}\n${s.sql}\n`).join('\n')

/** Looks at the database inside a read-only transaction, so PostgreSQL itself refuses any change. */
async function look(client, migrations) {
  await client.query('begin isolation level repeatable read read only')
  try {
    await client.query('set local search_path to public')
    return await makePlan(client, migrations)
  } finally { await client.query('rollback') }
}

function show(plan) {
  const width = Math.max(...plan.migrations.map((m) => m.name.length))
  console.log('What is in the database now:')
  for (const m of plan.migrations) console.log(`  ${m.name.padEnd(width)}  ${STATE[m.state]}${m.total && m.state !== 'done' && m.state !== 'missing' ? ` (${m.found} of ${m.total} parts found)` : ''}`)
  const profile = ['experience', 'language', 'goal', 'daily_target', 'revision_intervals']
  console.log(`\nProfile columns: ${profile.map((c) => `${c} ${plan.live.parts[`column|user_profiles|${c}`] ? 'found' : 'MISSING'}`).join(', ')}.`)
  for (const n of plan.notes) console.log(`Note: ${n}`)
  for (const n of plan.unknownRecords) console.log(`Note: the history mentions ${n}, which is not in the database folder.`)
  if (plan.problems.length) {
    console.log('\nThese need a decision from you first. Nothing can be applied until they are solved:')
    for (const p of plan.problems) console.log(`  - ${p.migration ? `[${p.migration}] ` : ''}${p.text}`)
  }
  if (plan.steps.length) {
    const added = plan.steps.filter((s) => s.creates).map((s) => s.creates), changed = [...new Set(plan.steps.filter((s) => s.table).map((s) => s.table))].filter((t) => !added.includes(t))
    console.log(`\nChanges needed: ${plan.steps.length}. They delete no table, no column and no row. An updated rule is replaced by its newer version.`)
    if (added.length) console.log(`  New tables: ${added.join(', ')}.`)
    if (changed.length) console.log(`  Tables that get new columns or rules: ${changed.join(', ')}.`)
    console.log('')
    plan.steps.forEach((s, i) => {
      console.log(`${i + 1}. [${s.migration}]${s.table ? ` table ${s.table}` : ''}`)
      for (const w of s.what) console.log(`   - ${w}`)
      console.log(s.sql.split('\n').map((l) => `     ${l}`).join('\n') + '\n')
    })
  }
}

async function apply(client, migrations, plan) {
  const wanted = sqlOf(plan)
  await client.query('begin')
  try {
    await client.query('set local search_path to public')
    await client.query(`set local lock_timeout = '15s'`)
    await client.query(`select pg_advisory_xact_lock(hashtext('preptrack-migrations'))`) // one run at a time
    const fresh = await makePlan(client, migrations)
    if (sqlOf(fresh) !== wanted || fresh.problems.length) throw new Stop('The database changed after the preview was made. Nothing was applied. Run the command again to see a new preview.')
    const before = await rowCounts(client)
    for (const s of fresh.steps) {
      try { await client.query(s.sql) } catch (error) { throw new Stop(`This step failed: [${s.migration}] ${s.what.join('; ')}\n  ${error.message}`) }
    }
    // Look again before writing anything in the history.
    const missing = await stillMissing(client, migrations)
    if (missing.length) throw new Stop(`After the changes, these parts were still not right:\n  - ${missing.join('\n  - ')}`)
    const after = await rowCounts(client)
    const lost = Object.keys(before).filter((t) => !(after[t] >= before[t]))
    if (lost.length) throw new Stop(`These tables would have fewer rows than before: ${lost.join(', ')}.`)
    await client.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())')
    await client.query('alter table schema_migrations enable row level security')
    for (const name of fresh.toRecord) await client.query('insert into schema_migrations (name) values ($1) on conflict do nothing', [name])
    await client.query('commit')
    return { before, after, recorded: fresh.toRecord }
  } catch (error) {
    await client.query('rollback').catch(() => {})
    if (error instanceof Stop) error.message += '\nEverything was undone. The database is exactly as it was before.'
    throw error
  }
}

async function main() {
  const migrations = loadMigrations(dir ? new URL(dir.endsWith('/') ? dir : `${dir}/`, 'file://') : undefined), url = databaseUrl()
  console.log(`Database: ${describe(url)}\n`)
  const client = await connect(url)
  try {
    const plan = await look(client, migrations)
    show(plan)
    if (plan.problems.length) { console.log('\nNothing was changed. Copy the lines above and ask for help with them.'); return 1 }
    if (!plan.steps.length && !plan.toRecord.length) { console.log('\nDatabase is up to date.'); return 0 }
    if (!plan.steps.length) console.log(`\nAll tables and columns are there. Only the history is incomplete: ${plan.toRecord.join(', ')} would be written in the table schema_migrations.`)
    else if (plan.toRecord.length) console.log(`After that, the history table schema_migrations gets: ${plan.toRecord.join(', ')}.`)

    if (checkOnly) {
      if (plan.steps.length) {
        mkdirSync(FOLDER, { recursive: true })
        writeFileSync(`${FOLDER}/preview.sql`, `-- Preview only, made ${new Date().toISOString()} for ${describe(url)}.\n-- "npm run db:migrate" runs exactly these statements after you approve them. You do not need to run this file yourself.\n\n${sqlOf(plan)}`)
        console.log(`The same SQL is saved in backend/${FOLDER}/preview.sql.`)
      }
      console.log('\nThis was only a check: nothing was changed. To make these changes, run: npm run db:migrate')
      return 0
    }
    if (!approved) {
      if (!process.stdin.isTTY) { console.log('\nNothing was changed: this command needs you to approve the changes in a terminal window.'); return 2 }
      const ask = createInterface({ input: process.stdin, output: process.stdout })
      const answer = await ask.question('\nType APPLY and press Enter to make these changes. Anything else cancels: ')
      ask.close()
      if (answer.trim() !== 'APPLY') { console.log('Cancelled. Nothing was changed.'); return 0 }
    }
    const saved = await backup(client, FOLDER, describe(url))
    console.log(`\nBackup saved: backend/${saved.file} (${saved.rows} rows from ${Object.keys(saved.counts).length} tables). Keep it private.`)
    const result = await apply(client, migrations, plan)
    console.log(`Applied ${plan.steps.length} change${plan.steps.length === 1 ? '' : 's'} and checked every part of ${migrations.length} migrations.`)
    console.log(`Written in the history: ${result.recorded.join(', ') || 'nothing new'}.`)
    const kept = Object.entries(result.before).filter(([, n]) => n > 0)
    console.log(`Rows before and after: ${kept.map(([t, n]) => `${t} ${n} -> ${result.after[t]}`).join(', ') || 'the database had no rows'}.`)
    console.log('Database is up to date.')
    return 0
  } finally { await client.end() }
}

try { process.exitCode = await main() } catch (error) {
  // Plain words for problems the user can fix. Never print the connection string.
  console.error(`\n${error instanceof Stop ? error.message : `Something unexpected went wrong, and nothing was recorded: ${error.message}`}`)
  process.exitCode = 1
}
