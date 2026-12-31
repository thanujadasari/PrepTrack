// Saves every row of every table in the "public" schema as plain SQL, before anything is changed.
import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs'
import { q } from './schema.mjs'

export async function backup(client, folder, label) {
  mkdirSync(folder, { recursive: true })
  const file = `${folder}/backup-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${process.pid}.sql`
  const out = openSync(file, 'wx', 0o600), counts = {}
  try {
    // One consistent moment for all tables.
    await client.query('begin isolation level repeatable read read only')
    await client.query('set local search_path to public')
    const { rows: tables } = await client.query(`
      select c.relname as name,
             array(select a.attname::text from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' order by a.attnum) as columns,
             array(select f.relname::text from pg_constraint k join pg_class f on f.oid = k.confrelid where k.conrelid = c.oid and k.contype = 'f' and k.confrelid <> c.oid) as needs
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)
    writeSync(out, `-- PrepTrack data backup of ${label}, taken ${new Date().toISOString()}.
-- PRIVATE: it holds emails, password hashes and sign-in sessions. Do not share or commit this file.
-- To put lost rows back, run this file in Supabase > SQL Editor. Rows that still exist are not changed.
begin;
`)
    // Parents first, so links between tables work when the file is run.
    const done = new Set(), ordered = []
    while (ordered.length < tables.length) {
      const next = tables.filter((t) => !done.has(t.name) && t.needs.every((n) => done.has(n) || !tables.some((x) => x.name === n)))
      for (const t of next.length ? next : tables.filter((x) => !done.has(x.name))) { done.add(t.name); ordered.push(t) }
    }
    for (const t of ordered) {
      counts[t.name] = 0
      if (!t.columns.length) continue
      await client.query(`declare reader no scroll cursor for select array[${t.columns.map((c) => `quote_nullable(${q(c)}::text)`).join(', ')}] as v from ${q(t.name)}`)
      for (;;) {
        const { rows } = await client.query('fetch 500 from reader')
        if (!rows.length) break
        counts[t.name] += rows.length
        writeSync(out, `insert into ${q(t.name)} (${t.columns.map(q).join(', ')}) overriding system value values\n${rows.map((r) => `(${r.v.join(', ')})`).join(',\n')}\non conflict do nothing;\n`)
      }
      await client.query('close reader')
    }
    // Numbered tables continue after their highest number.
    const { rows: numbers } = await client.query(`
      select s.relname as seq, c.relname as tbl, a.attname as col from pg_class s
      join pg_depend d on d.objid = s.oid and d.classid = 'pg_class'::regclass and d.refclassid = 'pg_class'::regclass and d.deptype in ('a', 'i')
      join pg_class c on c.oid = d.refobjid join pg_attribute a on a.attrelid = c.oid and a.attnum = d.refobjsubid
      where s.relkind = 'S' and s.relnamespace = 'public'::regnamespace`)
    for (const n of numbers) writeSync(out, `select setval('${q(n.seq)}', greatest((select coalesce(max(${q(n.col)}), 0) from ${q(n.tbl)}), 1));\n`)
    writeSync(out, 'commit;\n')
    await client.query('commit')
  } catch (error) { await client.query('rollback').catch(() => {}); throw error } finally { closeSync(out) }
  return { file, counts, rows: Object.values(counts).reduce((a, b) => a + b, 0) }
}

/** Rows per table, to prove that nothing was lost. */
export async function rowCounts(client) {
  const { rows } = await client.query(`select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`)
  const counts = {}
  for (const { name } of rows) counts[name] = Number((await client.query(`select count(*) n from ${q(name)}`)).rows[0].n)
  return counts
}
