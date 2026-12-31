// Tests for db:check and db:migrate. They need a PostgreSQL on YOUR OWN computer and never touch Supabase:
// set LOCAL_POSTGRES_URL (for example postgresql://postgres:password@localhost:5432/postgres), then npm run test:migrate
// Every test makes its own temporary database and removes it again.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import pg from 'pg'
import { isLocal, SETTING } from './db/connect.mjs'
import { MIGRATIONS } from './db/plan.mjs'
import { q, readSchema, splitSql } from './db/schema.mjs'

const admin = process.env.LOCAL_POSTGRES_URL
if (!admin || !isLocal(admin)) { console.error('Set LOCAL_POSTGRES_URL to a PostgreSQL on this computer (localhost). These tests never run on Supabase.'); process.exit(1) }
const root = new pg.Client({ connectionString: admin }); await root.connect()
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort(), sqlOf = (f) => readFileSync(new URL(f, MIGRATIONS), 'utf8')
const statements = files.flatMap((f) => splitSql(sqlOf(f)).map((sql) => ({ f, sql })))
const work = mkdtempSync(join(tmpdir(), 'preptrack-migrate-')), script = fileURLToPath(new URL('migrate.mjs', import.meta.url))
const rounds = Number(process.env.ROUNDS ?? 40)
let made = 0, passed = 0
const ok = (name) => { passed++; console.log('  ok', name) }

async function database(setup) {
  const name = `preptrack_test_${process.pid}_${++made}`
  await root.query(`create database ${name}`)
  const url = new URL(admin); url.pathname = `/${name}`
  const db = new pg.Client({ connectionString: url.href }); db.on('error', () => {}); await db.connect(); await db.query('set search_path to public')
  if (setup) await setup(db)
  return { db, url: url.href, drop: async () => { await db.end(); await root.query(`drop database ${name}`) } }
}
const run = (url, args = ['--yes'], extra = {}) => new Promise((done) => {
  const p = spawn(process.execPath, [script, ...args], { cwd: work, env: { ...process.env, [SETTING]: url, ...extra } })
  let out = ''; p.stdout.on('data', (d) => { out += d }); p.stderr.on('data', (d) => { out += d }); p.stdin.end()
  p.on('exit', (code) => done({ code, out }))
})
const parts = async (db) => Object.fromEntries(Object.entries((await readSchema(db)).parts).filter(([k]) => !k.includes('|schema_migrations')))
const history = async (db) => (await db.query(`select to_regclass('public.schema_migrations') is not null as there`)).rows[0].there ? (await db.query('select name from schema_migrations order by 1')).rows.map((r) => r.name) : null
/** Every row, limited to the columns that existed before, so added columns do not count as a difference. */
async function rows(db, columns) {
  const list = columns ?? (await db.query(`select table_name t, array_agg(column_name::text order by ordinal_position) c from information_schema.columns where table_schema = 'public' and table_name <> 'schema_migrations' group by 1`)).rows
  const data = {}
  for (const { t, c } of list) data[t] = (await db.query(`select ${c.map((x) => `${q(x)}::text`).join(', ')} from ${q(t)}`)).rows
  return { list, data }
}

// Realistic data for each stage. Everything here must survive.
const Q1 = '11111111-1111-4111-8111-111111111111', Q2 = '22222222-2222-4222-8222-222222222222', CP = '33333333-3333-4333-8333-333333333333'
const SEED = {
  '001_better_auth.sql': `insert into "user" (id, name, email, "emailVerified") values ('u1', 'Asha O''Neil \\ "x"', 'asha@example.com', false), ('u2', 'Ravi', 'ravi@example.com', true);
    insert into session (id, "expiresAt", token, "updatedAt", "userId") values ('s1', now() + interval '7 days', 'tok1', now(), 'u1');
    insert into account (id, "accountId", "providerId", "userId", password, "updatedAt") values ('a1', 'u1', 'credential', 'u1', 'salt:hash', now());`,
  '002_app.sql': `insert into user_profiles (user_id, time_zone, weekly_target, onboarded_at) values ('u1', 'Asia/Kolkata', 14, now()), ('u2', 'UTC', 5, null);
    insert into notification_preferences (user_id) values ('u1'), ('u2');
    insert into connected_platforms (id, user_id, platform, username, status) values ('${CP}', 'u1', 'leetcode', 'asha_codes', 'pending');
    insert into platform_stats (connected_platform_id, total, easy, medium, hard) values ('${CP}', 10, 5, 4, 1);
    insert into progress_snapshots values ('${CP}', '2026-12-01', 10, 5, 4, 1);
    insert into coding_questions (id, user_id, title, platform, problem_url, url_key, difficulty, status, solved_on, notes) values
      ('${Q1}', 'u1', 'Find Pivot Index', 'leetcode', 'https://leetcode.com/problems/pivot-index/', 'leetcode.com/problems/pivot-index', 'Easy', 'Solved', '2026-12-01', E'line one\\nline; two'),
      ('${Q2}', 'u1', 'Two Sum', 'leetcode', 'https://leetcode.com/problems/two-sum/', 'leetcode.com/problems/two-sum', 'Easy', 'Attempted', null, '');
    insert into topics (user_id, name) values ('u1', 'My own topic');
    insert into question_topics select '${Q1}', id from topics where name in ('Arrays', 'My own topic');
    insert into question_revisions (user_id, question_id, due_date) values ('u1', '${Q1}', '2026-12-08');
    insert into revision_history (revision_id, action, new_due_date) select id, 'scheduled', due_date from question_revisions;
    insert into daily_activity values ('u1', '${Q1}', '2026-12-01', 'solved');`,
  '004_roadmap.sql': `insert into roadmap_progress (user_id, problem_key, status) values ('u1', 'pivot-index', 'solved'), ('u1', 'two-sum', 'attempted');
    insert into topic_assessments (user_id, topic_id, correct, total) values ('u1', 'arrays', 4, 5); insert into daily_concepts values ('u1', '2026-12-01', 'arrays', 0);`,
  '005_learning.sql': `insert into question_attempts (user_id, question_id, attempted_on, solved) values ('u1', '${Q1}', '2026-12-01', true);`,
  '006_sync_and_email.sql': `insert into connected_platforms (user_id, platform, username, status) values ('u2', 'codeforces', 'ravi', 'connected');
    insert into platform_sync_runs (connected_platform_id, trigger, status) values ('${CP}', 'manual', 'failed');
    insert into platform_submissions values ('${CP}', 'x1', 'Two Sum', 'https://leetcode.com/problems/two-sum/', 'leetcode.com/problems/two-sum', now());
    update coding_questions set verified_at = now(), verified_platform = 'codeforces' where id = '${Q2}';
    insert into notification_deliveries (user_id, kind, period, status) values ('u1', 'daily_goal', '2026-12-01', 'sent');`,
  '007_companion.sql': `insert into companion_tokens (user_id, token_hash) values ('u1', 'abc');`,
}
/** Runs the first files by hand, as someone would in the Supabase SQL Editor, with data after each. */
const byHand = (upTo) => async (db) => { for (const f of files.slice(0, upTo)) { await db.query(sqlOf(f)); if (SEED[f]) await db.query(SEED[f]) } }
// Row changes that migrations 007 and 008 are meant to make.
function expected(before, after) {
  const fix = structuredClone(before.data)
  for (const r of fix.coding_questions ?? []) {
    if (r.url_key === 'leetcode.com/problems/pivot-index') { r.url_key = 'leetcode.com/problems/find-pivot-index'; r.problem_url = 'https://leetcode.com/problems/find-pivot-index/' }
    if (r.verified_at && 'verified_via' in r && r.verified_via === null) r.verified_via = 'api'
  }
  for (const r of fix.roadmap_progress ?? []) if (r.problem_key === 'pivot-index') r.problem_key = 'find-pivot-index'
  const key = (r) => JSON.stringify(r)
  for (const t of Object.keys(fix)) {
    const has = after.data[t].map(key).sort(), want = fix[t].map(key).sort()
    if (t === 'topics') { for (const w of want) assert.ok(has.includes(w), `topics row kept: ${w}`) } else assert.deepEqual(has, want, `rows of ${t} are unchanged`)
  }
}

try {
  const clean = await database(async (db) => { for (const f of files) await db.query(sqlOf(f)) })
  const target = await parts(clean.db); await clean.drop()
  const version = (await root.query('show server_version')).rows[0].server_version
  console.log(`PostgreSQL ${version}; ${files.length} migrations, ${statements.length} statements, ${Object.keys(target).length} parts`)

  // 1. Migrations run by hand up to every possible file, with data.
  for (let n = 0; n <= files.length; n++) {
    const d = await database(byHand(n)), before = await rows(d.db), schema = await parts(d.db)
    const check = await run(d.url, ['--check'])
    assert.equal(check.code, 0, check.out)
    assert.deepEqual([await parts(d.db), await history(d.db)], [schema, null], 'db:check changes nothing')
    const refused = await run(d.url, [])
    assert.equal(refused.code, 2, 'no approval, no changes')
    assert.deepEqual([await parts(d.db), await history(d.db)], [schema, null], 'without approval nothing changes')
    const first = await run(d.url)
    assert.equal(first.code, 0, first.out)
    assert.deepEqual(await parts(d.db), target, `complete after starting from ${n}`)
    assert.deepEqual(await history(d.db), files)
    expected(before, await rows(d.db, before.list))
    if (n === 3) assert.ok(/experience MISSING/.test(check.out) && /001_better_auth.sql\s+already in the database/.test(check.out) && /004_roadmap.sql\s+missing/.test(check.out), check.out)
    const again = await run(d.url)
    assert.ok(again.code === 0 && again.out.includes('Database is up to date.') && !again.out.includes('Applied'), again.out)
    await d.drop()
    ok(n ? `001 to ${files[n - 1].slice(0, 3)} run by hand, no history: completed, data kept, second run does nothing` : 'empty database: everything created')
  }

  // 2. A script that stopped after any single statement.
  let next = 0, checked = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < statements.length) {
      const n = ++next
      const d = await database(async (db) => {
        for (const [i, s] of statements.slice(0, n).entries()) {
          await db.query(s.sql)
          const last = statements[i + 1]?.f !== s.f
          if (last && i + 1 < n && SEED[s.f]) await db.query(SEED[s.f])
        }
      })
      const before = await rows(d.db), r = await run(d.url)
      assert.equal(r.code, 0, `stopped after statement ${n}: ${r.out}`)
      assert.deepEqual(await parts(d.db), target, `stopped after statement ${n}`)
      assert.deepEqual(await history(d.db), files)
      expected(before, await rows(d.db, before.list))
      await d.drop(); checked++
    }
  }))
  ok(`stopped after any of the ${checked} statements: always completed, data kept`)

  // 3. The old runner's history, right and wrong.
  {
    const d = await database(async (db) => { await byHand(3)(db); await db.query('create table schema_migrations (name text primary key, applied_at timestamptz default now())') })
    assert.equal((await run(d.url)).code, 0); assert.deepEqual(await parts(d.db), target); await d.drop()
    ok('empty history table left by the old runner')
    const full = await database(async (db) => { await byHand(8)(db); await db.query('create table schema_migrations (name text primary key, applied_at timestamptz default now())'); for (const f of files) await db.query('insert into schema_migrations values ($1)', [f]) })
    const r = await run(full.url); assert.ok(r.code === 0 && r.out.includes('Database is up to date.') && !r.out.includes('Backup'), r.out)
    ok('fully migrated with history: nothing to do')
    await full.db.query('alter table user_profiles drop column experience; drop index roadmap_progress_status; alter table platform_stats disable row level security')
    const check = await run(full.url, ['--check'])
    assert.ok(/004_roadmap.sql\s+written in the history, but parts are missing/.test(check.out), check.out)
    assert.equal((await run(full.url)).code, 0); assert.deepEqual(await parts(full.db), target); await full.drop()
    ok('history says 004 is applied, but a column, an index and row level security are missing: found and repaired')
  }

  // 4. Random damage to a complete database: either repaired completely, or reported with nothing changed.
  {
    let seed = Number(process.env.SEED ?? 7), repaired = 0, reported = 0; const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
    for (let round = 0; round < rounds; round++) {
      const d = await database(byHand(8)), done = []
      for (let i = 0; i < 1 + random(6); i++) {
        const now = Object.keys(await parts(d.db)), key = now[random(now.length)], [kind, t, name] = key.split('|')
        const sql = { table: `drop table ${q(t)} cascade`, column: `alter table ${q(t)} drop column ${q(name)} cascade`, required: `alter table ${q(t)} alter column ${q(name)} drop not null`,
          default: `alter table ${q(t)} alter column ${q(name)} drop default`, rule: `alter table ${q(t)} drop constraint ${q(name)} cascade`, index: `drop index ${q(name)}`, rls: `alter table ${q(t)} disable row level security` }[kind]
        try { await d.db.query(sql); done.push(sql) } catch { /* not possible for this part, for example NOT NULL of a primary key */ }
      }
      const before = await parts(d.db), data = await rows(d.db), r = await run(d.url)
      if (r.code === 0) { assert.deepEqual(await parts(d.db), target, `${done.join('; ')}\n${r.out}`); expected(data, await rows(d.db, data.list)); repaired++ } else {
        assert.ok(/need a decision from you/.test(r.out), `${done.join('; ')}\n${r.out}`)
        assert.deepEqual([await parts(d.db), await history(d.db)], [before, null], 'nothing changed'); reported++
      }
      await d.drop()
    }
    assert.ok(repaired >= 10 && reported >= 3)
    ok(`${rounds} randomly damaged databases: ${repaired} repaired completely, ${reported} reported with nothing changed`)
  }

  // 5. Problems that need a person: nothing changes.
  for (const [name, sql, text] of [
    ['a column has the wrong type', `alter table user_profiles add column experience int`, /experience has the type "integer"/],
    ['existing rows would break a rule', `alter table connected_platforms drop constraint connected_platforms_status_check; update connected_platforms set status = 'odd'`, /connected_platforms_status_check.*1 existing row would break it/],
    ['rows saved twice', `drop index coding_questions_url; update coding_questions set url_key = 'same'`, /coding_questions_url.*saved twice/],
    ['a link to a deleted user', `alter table session drop constraint "session_userId_fkey"; update session set "userId" = 'gone'`, /session_userId_fkey.*1 existing row/],
    ['a value is missing', `alter table user_profiles alter column time_zone drop not null; update user_profiles set time_zone = null where user_id = 'u2'`, /time_zone must always have a value, but 1 row has none/],
    ['someone else\'s schema_migrations table', `create table schema_migrations (version text)`, /does not belong to PrepTrack/],
  ]) {
    const d = await database(async (db) => { await byHand(3)(db); await db.query(sql) }), before = await parts(d.db), r = await run(d.url)
    assert.equal(r.code, 1, r.out); assert.match(r.out, text); assert.deepEqual(await parts(d.db), before, 'nothing changed'); assert.equal((await parts(d.db))['column|user_profiles|goal'], undefined)
    await d.drop(); ok(`${name}: explained, nothing changed`)
  }

  // 6. Differences that do not matter, and things that are not ours.
  {
    const d = await database(async (db) => {
      await byHand(3)(db)
      await db.query(`create table my_other_app (id int primary key, note text); insert into my_other_app values (1, 'mine'); alter table user_profiles add column nickname text; alter table "user" alter column name type varchar(255);
        alter table coding_questions rename constraint coding_questions_platform_check to old_platform_rule; alter index coding_questions_solved rename to my_index`)
    })
    const r = await run(d.url); assert.equal(r.code, 0, r.out)
    const now = await parts(d.db)
    assert.deepEqual([now['rls|my_other_app'], now['column|user_profiles|nickname'], now['column|user|name'], now['rule|coding_questions|old_platform_rule'], !!now['rule|coding_questions|coding_questions_platform_check']], [undefined, 'text', 'character varying(255)', undefined, true])
    assert.equal((await d.db.query('select note from my_other_app')).rows[0].note, 'mine')
    assert.ok(/Other tables in this database, left alone: my_other_app/.test(r.out) && /extra column "nickname", left alone/.test(r.out), r.out)
    await d.db.query(`insert into connected_platforms (user_id, platform) values ('u1', 'codeforces')`); await d.db.query(`insert into coding_questions (user_id, title, platform, difficulty, status) values ('u1', 'x', 'codeforces', 'Easy', 'Solved')`)
    await d.drop(); ok('other tables, extra columns, renamed rules and compatible types are handled and left alone')
  }

  // 7. A failure halfway undoes everything, including earlier migrations. Newer files that the manifest does not know still run.
  {
    const dir = join(work, 'database'); cpSync(new URL('.', MIGRATIONS), dir, { recursive: true })
    const arg = `--dir=${pathToFileURL(dir).pathname}`
    writeFileSync(join(dir, '009_broken.sql'), 'create table later (id int primary key);\nselect 1 / 0;\n')
    const d = await database(byHand(3)), before = await parts(d.db), r = await run(d.url, ['--yes', arg])
    assert.equal(r.code, 1); assert.match(r.out, /division by zero[\s\S]*Everything was undone/)
    assert.deepEqual([await parts(d.db), await history(d.db)], [before, null]); ok('a failing step undoes everything and records nothing')
    writeFileSync(join(dir, '009_broken.sql'), 'create table later (id int primary key);\n')
    const good = await run(d.url, ['--yes', arg]); assert.equal(good.code, 0, good.out)
    assert.equal((await history(d.db)).at(-1), '009_broken.sql'); assert.equal((await parts(d.db))['table|later'], 'exists'); ok('a newer migration file runs once as a whole')
    writeFileSync(join(dir, '004_roadmap.sql'), sqlOf('004_roadmap.sql') + '\nalter table user_profiles add column x int;\n')
    const edited = await run(d.url, ['--yes', arg]); assert.equal(edited.code, 1); assert.match(edited.out, /004_roadmap.sql was edited/); ok('an edited migration file is refused')
    writeFileSync(join(dir, '004_roadmap.sql'), sqlOf('004_roadmap.sql').replace(/\n/g, '\r\n'))
    assert.equal((await run(d.url, ['--yes', arg])).code, 0); await d.drop(); ok('Windows line endings are fine')
  }

  // 8. The backup really brings lost rows back.
  {
    const d = await database(byHand(3)), before = await rows(d.db), r = await run(d.url), file = join(work, r.out.match(/backend\/(backups\/backup-\S+\.sql)/)[1])
    await d.db.query('delete from "user"; delete from topics'); assert.equal((await d.db.query('select count(*)::int n from coding_questions')).rows[0].n, 0)
    await d.db.query(readFileSync(file, 'utf8')); expected({ data: Object.fromEntries(Object.entries(before.data).filter(([t]) => t !== 'coding_questions')) }, await rows(d.db, before.list))
    assert.equal((await d.db.query('select notes from coding_questions where id = $1', [Q1])).rows[0].notes, 'line one\nline; two')
    await d.db.query(`insert into topics (user_id, name) values ('u1', 'after restore')`)
    assert.ok(!readFileSync(file, 'utf8').includes(new URL(admin).password || 'no password set')); await d.drop(); ok('the backup file restores deleted rows')
  }

  // 9. Clear messages, and never the password.
  {
    const url = new URL(admin); url.password = 'SECRET-WRONG'; url.pathname = '/nope'
    const r = await run(url.href, ['--check']); assert.equal(r.code, 1); assert.ok(!r.out.includes('SECRET-WRONG') && /Could not connect/.test(r.out), r.out)
    const e = await run('postgresql://postgres.PROJECT-REF:PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres', ['--check']); assert.match(e.out, /still has the example text/)
    const n = await run('', ['--check']); assert.match(n.out, /No database address found/); ok('connection problems are explained without showing the password')
  }
  console.log(`\nAll ${passed} migration checks passed on PostgreSQL ${version}.`)
} finally {
  const { rows: left } = await root.query(`select datname from pg_database where datname like $1`, [`preptrack_test_${process.pid}_%`])
  for (const { datname } of left) await root.query(`drop database ${datname} with (force)`)
  await root.end(); rmSync(work, { recursive: true, force: true })
}
