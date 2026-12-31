// Works out which parts of each migration are already in the database and which SQL is still needed. Reading only.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { Stop } from './connect.mjs'
import { q, readSchema, splitSql } from './schema.mjs'

export const MIGRATIONS = new URL('../../../database/', import.meta.url)
export const fingerprint = (sql) => createHash('sha256').update(sql.replace(/\r\n/g, '\n').trim()).digest('hex')

export function loadMigrations(dir = MIGRATIONS) {
  const file = new URL('schema-manifest.json', dir)
  const known = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).migrations : []
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((name) => {
    const sql = readFileSync(new URL(name, dir), 'utf8'), entry = known.find((m) => m.name === name)
    if (entry && entry.sha256 !== fingerprint(sql)) throw new Stop(`database/${name} was edited after it was released. Restore the original file. To change the database, add a new numbered file instead.`)
    if (!entry && splitSql(sql).some((s) => /^(begin|commit|rollback|start transaction)\b/i.test(s))) throw new Stop(`database/${name} starts or ends its own transaction. Remove those lines: db:migrate already runs everything in one transaction.`)
    return { name, sql, parts: entry?.parts ?? null }
  })
}

// Types that work the same for PrepTrack, for example varchar(255) where text is expected.
const same = (type) => ({ varchar: 'text', 'character varying': 'text', citext: 'text', bigint: 'integer', smallint: 'integer' })[type.replace(/\(\d+\)$/, '')] ?? type
const count = async (client, sql, values) => Number((await client.query(sql, values)).rows[0].n)

// Changes to rows, not to tables. "pending" counts what is left to do; "run" is the SQL. Both only touch rows that still need it.
// Counting goes through to_jsonb(row), because a half-migrated table may not have the column yet.
const DATA = {
  '002_app.sql': [{
    table: 'topics', what: (n) => `adds ${n} built-in topic${n === 1 ? '' : 's'} that ${n === 1 ? 'is' : 'are'} missing`,
    names: (sql) => [...splitSql(sql).find((s) => /^insert into topics/i.test(s)).matchAll(/\('([^']+)'\)/g)].map((m) => m[1]),
    async pending(client, sql, exists) {
      const names = this.names(sql)
      return exists ? count(client, `select count(*) n from unnest($1::text[]) b(name) where not exists (select 1 from topics t where to_jsonb(t)->>'user_id' is null and lower(to_jsonb(t)->>'name') = lower(b.name))`, [names]) : names.length
    },
    run(sql) {
      return `insert into topics (name)\n  select b.name from unnest(array[${this.names(sql).map((n) => `'${n}'`).join(', ')}]) b(name)\n  where not exists (select 1 from topics t where t.user_id is null and lower(t.name) = lower(b.name));`
    },
  }],
  '007_companion.sql': [{
    table: 'coding_questions', what: (n) => `labels ${n} already verified question${n === 1 ? '' : 's'} as confirmed by the platform's API`, match: /^update coding_questions set verified_via/,
    pending: (client, sql, exists) => (exists ? count(client, `select count(*) n from coding_questions x where to_jsonb(x)->>'verified_at' is not null and to_jsonb(x)->>'verified_via' is null`) : 0),
  }],
  '008_account_sync.sql': [{
    table: 'roadmap_progress', what: (n) => `moves ${n} saved "Find Pivot Index" result${n === 1 ? '' : 's'} to the correct LeetCode address`, match: /^update roadmap_progress/,
    pending: (client, sql, exists) => (exists ? count(client, `select count(*) n from roadmap_progress r where to_jsonb(r)->>'problem_key' = 'pivot-index' and not exists (select 1 from roadmap_progress x where to_jsonb(x)->>'user_id' = to_jsonb(r)->>'user_id' and to_jsonb(x)->>'problem_key' = 'find-pivot-index')`) : 0),
  }, {
    table: 'coding_questions', what: (n) => `corrects the address of ${n} saved "Find Pivot Index" question${n === 1 ? '' : 's'}`, match: /^update coding_questions/,
    pending: (client, sql, exists) => (exists ? count(client, `select count(*) n from coding_questions c where to_jsonb(c)->>'url_key' = 'leetcode.com/problems/pivot-index' and not exists (select 1 from coding_questions x where to_jsonb(x)->>'user_id' = to_jsonb(c)->>'user_id' and to_jsonb(x)->>'url_key' = 'leetcode.com/problems/find-pivot-index')`) : 0),
  }],
}
/** Every row-changing statement in a migration must be listed in DATA, or it would be skipped silently. */
export function uncoveredData(name, sql) {
  return splitSql(sql).filter((s) => /^(insert|update|delete|truncate)\b/i.test(s))
    .filter((s) => !(DATA[name] ?? []).some((d) => (d.match ? d.match.test(s) : new RegExp(`^insert into ${d.table}\\b`, 'i').test(s))))
}

const split = (key) => { const [kind, table, ...name] = key.split('|'); return { kind, table, name: name.join('|') } }

/**
 * Compares the database with every migration, in order, and returns the SQL still needed.
 * `steps` are safe additions. `problems` need a person to decide, so nothing is applied while there are any.
 */
export async function makePlan(client, migrations = loadMigrations()) {
  const live = await readSchema(client), now = { ...live.parts }, was = (key) => live.parts[key] !== undefined
  const recorded = new Set()
  if (was('table|schema_migrations')) {
    if (!was('column|schema_migrations|name')) throw new Stop('There is already a table called "schema_migrations" that does not belong to PrepTrack. Nothing was changed. Ask for help before going on.')
    for (const r of (await client.query('select name from schema_migrations')).rows) recorded.add(r.name)
  }
  const plan = { migrations: [], steps: [], problems: [], notes: [], live }
  const known = migrations.filter((m) => m.parts)
  const problem = (migration, text) => plan.problems.push({ migration, text })
  const rowsIn = async (table) => (was(`table|${table}`) ? count(client, `select count(*) n from ${q(table)}`) : 0)

  for (const m of migrations) {
    const isRecorded = recorded.has(m.name), steps = []
    if (!m.parts) {
      // A newer file that the manifest does not describe: run it once as a whole, like any ordinary migration.
      if (!isRecorded) steps.push({ migration: m.name, what: [`runs ${m.name} as a whole (it is not in schema-manifest.json, so its parts cannot be checked one by one)`], sql: m.sql.trim(), whole: true })
      plan.migrations.push({ name: m.name, recorded: isRecorded, total: null, found: null, state: isRecorded ? 'done' : 'missing' })
      plan.steps.push(...steps)
      continue
    }
    const later = known.slice(known.indexOf(m))
    // A part is fine when it has the value from this migration or from any later one.
    const ok = (key) => now[key] !== undefined && later.some((x) => x.parts[key] === now[key] || (key.startsWith('column|') && x.parts[key] !== undefined && same(x.parts[key]) === same(now[key])))
    const older = (key) => known.slice(0, known.indexOf(m)).some((x) => x.parts[key] === now[key])
    const keys = Object.keys(m.parts), statements = splitSql(m.sql)
    // A rule or index with the right content under another name does the same job.
    const twin = (key) => {
      const { kind, table } = split(key)
      const bare = (k, def) => (kind === 'index' ? def.replace(/ INDEX \S+ ON /, ' INDEX ON ') : def)
      return (kind === 'rule' || kind === 'index') && now[key] === undefined &&
        Object.keys(now).some((k) => k.startsWith(`${kind}|${table}|`) && bare(k, now[k]) === bare(key, m.parts[key]))
    }
    const missing = keys.filter((k) => !ok(k) && !twin(k)), found = keys.length - missing.length
    // One ALTER TABLE for each table: { what: [], sql: [] }. Links to other tables come last, when everything they point to is there.
    const changes = new Map(), links = new Map()
    const change = (table, what, sql, group = changes) => { const c = group.get(table) ?? { what: [], sql: [] }; c.what.push(what); c.sql.push(sql); group.set(table, c) }
    const creates = [], indexes = []

    for (const key of missing) {
      const { kind, table, name } = split(key), want = m.parts[key], has = now[key]
      if (now[key] !== undefined && ok(key)) continue // came along with an earlier step in this loop
      if (kind === 'table') {
        const create = statements.find((s) => new RegExp(`^create table (if not exists )?"?${table}"?\\s*\\(`, 'i').test(s))
        // A new table is closed to Supabase's public web API in the same step.
        const close = m.parts[`rls|${table}`]
        creates.push({ migration: m.name, order: statements.indexOf(create), creates: table, what: [`creates the table ${table}${close ? ", closed to Supabase's public web API" : ''}`], sql: create + (close ? `\nalter table ${q(table)} enable row level security;` : '') })
        if (close) now[`rls|${table}`] = 'on'
        // The new table arrives with everything the CREATE TABLE statement itself defines.
        for (const k of keys) { const p = split(k); if (p.table === table && p.kind !== 'index' && p.kind !== 'rls') now[k] = m.parts[k] }
        continue
      }
      if (kind === 'column') {
        const type = want, fallback = m.parts[`default|${table}|${name}`], required = m.parts[`required|${table}|${name}`]
        if (has !== undefined) {
          problem(m.name, `${table}.${name} has the type "${has}", but PrepTrack needs "${want}".`); continue
        }
        if (/^nextval\(/.test(fallback ?? '')) { problem(m.name, `${table}.${name} (the table's own number) is missing.`); continue }
        if (required && fallback === undefined && (await rowsIn(table)) > 0) { problem(m.name, `${table}.${name} is missing, has no default value, and the table already has rows. Only you can say what the existing rows should contain.`); continue }
        change(table, `adds the column ${name} (${type}${fallback !== undefined ? `, starts as ${fallback.replace(/::[a-z ]+(\[\])?$/, '')}` : required ? '' : ', empty at first'})`,
          `add column ${q(name)} ${type}${fallback !== undefined ? ` default ${fallback}` : ''}${required ? ' not null' : ''}`)
        now[key] = want
        if (fallback !== undefined) now[`default|${table}|${name}`] = fallback
        if (required) now[`required|${table}|${name}`] = 'yes'
        continue
      }
      const column = `column|${table}|${name}`
      if (kind === 'default') {
        if (live.special.has(`${table}|${name}`)) { now[key] = want; continue } // filled in by PostgreSQL itself
        if (now[column] === undefined) continue // reported above
        if (/^nextval\(/.test(want)) { problem(m.name, `${table}.${name} does not number its rows by itself any more.`); continue }
        change(table, `new rows start with ${name} = ${want.replace(/::[a-z ]+(\[\])?$/, '')}${has !== undefined ? ` (now ${has.replace(/::[a-z ]+(\[\])?$/, '')}); existing rows keep their value` : ''}`, `alter column ${q(name)} set default ${want}`)
      } else if (kind === 'required') {
        if (now[column] === undefined) continue
        const empty = was(column) ? await count(client, `select count(*) n from ${q(table)} where ${q(name)} is null`) : 0
        if (empty) { problem(m.name, `${table}.${name} must always have a value, but ${empty} row${empty === 1 ? ' has' : 's have'} none.`); continue }
        change(table, `${name} must always have a value (every existing row already has one)`, `alter column ${q(name)} set not null`)
      } else if (kind === 'rule') {
        const replaces = has !== undefined
        if (replaces && !older(key) && !new RegExp(`drop constraint if exists "?${name}"?`, 'i').test(m.sql)) { problem(m.name, `The rule ${name} on ${table} is different from PrepTrack's: it is "${has}", expected "${want}".`); continue }
        // The same rule in an older version, saved under another name, would keep refusing new values: replace it.
        const old = Object.keys(now).find((k) => k !== key && k.startsWith(`rule|${table}|`) && m.parts[k] === undefined && known.slice(0, known.indexOf(m)).some((x) => x.parts[key] === now[k]))
        const bad = await breaking(client, live, table, want)
        if (bad) { problem(m.name, `The rule ${name} on ${table} cannot be added: ${bad} existing row${bad === 1 ? '' : 's'} would break it (${want}).`); continue }
        const drop = replaces ? name : old && split(old).name
        if (old) delete now[old]
        change(table, `${drop ? 'updates' : 'adds'} the rule ${name}${want.startsWith('CHECK') ? ' (allowed values)' : want.startsWith('FOREIGN') ? ' (link to another table)' : ''}`, `${drop ? `drop constraint ${q(drop)},\n  ` : ''}add constraint ${q(name)} ${want}`, want.startsWith('FOREIGN') ? links : changes)
      } else if (kind === 'rls') change(table, 'closes the table to Supabase\'s public web API (row level security)', 'enable row level security')
      else if (kind === 'index') {
        if (has !== undefined) { problem(m.name, `The index ${name} on ${table} is different from PrepTrack's: it is "${has}".`); continue }
        const twice = want.startsWith('CREATE UNIQUE') ? await breaking(client, live, table, want) : 0
        if (twice) { problem(m.name, `The index ${name} on ${table} cannot be added: ${twice} group${twice === 1 ? '' : 's'} of rows ${twice === 1 ? 'is' : 'are'} saved twice.`); continue }
        indexes.push({ migration: m.name, what: [`adds the index ${name} on ${table} (${want.startsWith('CREATE UNIQUE') ? 'stops duplicates' : 'faster search'})`], sql: `${want};` })
      }
      now[key] = want
    }
    const alter = ([table, c]) => ({ migration: m.name, table, what: c.what, sql: `alter table ${q(table)}\n  ${c.sql.join(',\n  ')};` })
    steps.push(...[...changes].map(alter), ...creates.sort((a, b) => a.order - b.order), ...[...links].map(alter), ...indexes)

    let waiting = 0
    for (const d of DATA[m.name] ?? []) {
      const exists = was(`table|${d.table}`)
      if (isRecorded && exists) continue
      const n = await d.pending(client, m.sql, exists)
      if (n) { waiting += n; steps.push({ migration: m.name, what: [d.what(n)], sql: d.run ? d.run(m.sql) : statements.find((s) => d.match.test(s)) }) }
    }
    const broken = plan.problems.some((p) => p.migration === m.name)
    const state = !missing.length && !waiting ? (isRecorded ? 'done' : 'unrecorded') : isRecorded ? 'damaged' : found === 0 ? 'missing' : 'partial'
    plan.migrations.push({ name: m.name, recorded: isRecorded, total: keys.length, found, state, broken })
    plan.steps.push(...steps)
  }
  plan.toRecord = migrations.map((m) => m.name).filter((n) => !recorded.has(n))
  plan.unknownRecords = [...recorded].filter((n) => !migrations.some((m) => m.name === n))
  look(plan, known)
  return plan
}

/** Which required parts are still not in the database (used after applying, before anything is recorded). */
export async function stillMissing(client, migrations) {
  const plan = await makePlan(client, migrations.filter((m) => m.parts))
  return [...plan.problems.map((p) => p.text), ...plan.steps.flatMap((s) => s.what.map((w) => `${s.migration}: ${w}`))]
}

// Things worth telling the user about that PrepTrack does not change.
function look(plan, known) {
  const mine = new Set(['table|schema_migrations', ...known.flatMap((m) => Object.keys(m.parts))])
  const tables = new Set([...mine].filter((k) => k.startsWith('table|')).map((k) => split(k).table)), { parts, notMine, forcedRls } = plan.live
  const others = Object.keys(parts).filter((k) => k.startsWith('table|') && !tables.has(split(k).table)).map((k) => split(k).table)
  if (others.length) plan.notes.push(`Other tables in this database, left alone: ${others.join(', ')}.`)
  for (const key of Object.keys(parts)) {
    const { kind, table, name } = split(key)
    const want = kind === 'column' && known.map((m) => m.parts[key]).find((v) => v !== undefined)
    if (want && want !== parts[key] && same(want) === same(parts[key])) plan.notes.push(`${table}.${name} has the type ${parts[key]}; PrepTrack normally uses ${want}. That works, so it is left alone.`)
    if (!tables.has(table) || mine.has(key) || table === 'schema_migrations') continue
    if (kind === 'column') plan.notes.push(`${table} has an extra column "${name}", left alone.${parts[`required|${table}|${name}`] && parts[`default|${table}|${name}`] === undefined && !plan.live.special.has(`${table}|${name}`) ? ' It must have a value but has no default, so PrepTrack cannot add new rows to this table.' : ''}`)
    if (kind === 'rule' && parts[key].startsWith('CHECK') && !Object.keys(plan.live.parts).some((k) => mine.has(k) && parts[k] === parts[key])) plan.notes.push(`${table} has an extra rule "${name}", left alone: ${parts[key]}.`)
  }
  for (const t of forcedRls.filter((t) => tables.has(t))) plan.notes.push(`${t} has row level security forced for its owner too, so PrepTrack may see no rows in it.`)
  const locked = notMine.filter((t) => plan.steps.some((s) => s.table === t))
  if (locked.length) plan.problems.push({ migration: null, text: `The user in backend/.env does not own ${locked.join(', ')}, so it may not change ${locked.length === 1 ? 'it' : 'them'}. Use the "postgres" user from Supabase > Connect.` })
}

/** How many existing rows would break a new rule. 0 also when it cannot be counted; applying it is still all-or-nothing. */
async function breaking(client, live, table, def) {
  if (live.parts[`table|${table}`] === undefined) return 0
  let sql, m
  const list = (text) => text.split(/,\s*/)
  if ((m = def.match(/^CHECK \((.*)\)$/s))) sql = `select count(*) n from ${q(table)} where not (${m[1]})`
  else if ((m = def.match(/^(?:PRIMARY KEY|UNIQUE) \((.*)\)$/))) sql = `select count(*) n from (select 1 from ${q(table)} where num_nulls(${m[1]}) = 0 group by ${m[1]} having count(*) > 1) d`
  else if ((m = def.match(/^CREATE UNIQUE INDEX \S+ ON \S+ USING btree \((.*?)\)(?: WHERE (.*))?$/))) sql = `select count(*) n from (select 1 from ${q(table)} where num_nulls(${m[1]}) = 0${m[2] ? ` and ${m[2]}` : ''} group by ${m[1]} having count(*) > 1) d`
  else if ((m = def.match(/^FOREIGN KEY \((.*?)\) REFERENCES (\S+)\((.*?)\)/))) {
    const linked = `select count(*) n from ${q(table)} c where num_nulls(${list(m[1]).map((x) => `c.${x}`).join(', ')}) = 0`
    // If the other table or its linked column is gone, every linked row would point to nothing.
    const there = list(m[3]).every((c) => live.parts[`column|${m[2]}|${c}`.replaceAll('"', '')] !== undefined)
    sql = !there ? linked : `${linked} and not exists (select 1 from ${m[2]} p where ${list(m[1]).map((x, i) => `p.${list(m[3])[i]} = c.${x}`).join(' and ')})`
  }
  else return 0
  await client.query('savepoint counting')
  try { return await count(client, sql) } catch { return 0 } finally { await client.query('rollback to savepoint counting') }
}
