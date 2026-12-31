// Reads what is really in the database (tables, columns, rules, indexes) and lists it as simple "key -> value" pairs,
// so it can be compared with database/schema-manifest.json. Reading only: nothing here changes the database.

/** One flat list, for example { "column|user_profiles|experience": "text", "default|user_profiles|experience": "'beginner'::text" }. */
export async function readSchema(client) {
  const { rows: [r] } = await client.query(`
    with t as (
      select c.oid, c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
             pg_has_role(c.relowner, 'USAGE') as mine
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p'))
    select
      (select coalesce(json_agg(json_build_object('name', name, 'rls', rls, 'forced', forced, 'mine', mine) order by name), '[]') from t) as tables,
      (select coalesce(json_agg(json_build_object('t', t.name, 'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
              'required', a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid), 'special', a.attidentity::text || a.attgenerated::text) order by t.name, a.attnum), '[]')
         from t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
         left join pg_attrdef d on d.adrelid = t.oid and d.adnum = a.attnum) as columns,
      (select coalesce(json_agg(json_build_object('t', t.name, 'name', c.conname, 'def', pg_get_constraintdef(c.oid)) order by t.name, c.conname), '[]')
         from t join pg_constraint c on c.conrelid = t.oid and c.contype in ('c', 'p', 'u', 'f', 'x')) as constraints,
      (select coalesce(json_agg(json_build_object('t', t.name, 'name', i.relname, 'def', pg_get_indexdef(x.indexrelid)) order by t.name, i.relname), '[]')
         from t join pg_index x on x.indrelid = t.oid join pg_class i on i.oid = x.indexrelid
         where not exists (select 1 from pg_constraint c where c.conindid = x.indexrelid and c.conrelid = t.oid)) as indexes`)
  const parts = {}
  for (const t of r.tables) {
    parts[`table|${t.name}`] = 'exists'
    if (t.rls) parts[`rls|${t.name}`] = 'on'
  }
  for (const c of r.columns) {
    parts[`column|${c.t}|${c.name}`] = c.type
    if (c.required) parts[`required|${c.t}|${c.name}`] = 'yes'
    if (c.default !== null) parts[`default|${c.t}|${c.name}`] = tidy(c.default)
  }
  for (const c of r.constraints) parts[`rule|${c.t}|${c.name}`] = tidy(c.def)
  for (const i of r.indexes) parts[`index|${i.t}|${i.name}`] = tidy(i.def)
  return {
    parts,
    notMine: r.tables.filter((t) => !t.mine).map((t) => t.name),
    forcedRls: r.tables.filter((t) => t.forced).map((t) => t.name),
    special: new Set(r.columns.filter((c) => c.special).map((c) => `${c.t}|${c.name}`)),
  }
}

// PostgreSQL writes the same rule with small differences ("public." or line breaks) depending on settings.
export const tidy = (def) => def.replace(/\bpublic\./g, '').replace(/\s+/g, ' ').trim()

/** Splits a .sql file into statements. Understands comments, quotes and $$ blocks, so a ";" inside those is not an end. */
export function splitSql(sql) {
  const out = []
  let start = 0, i = 0
  const skipTo = (end, from) => { const at = sql.indexOf(end, from); return at < 0 ? sql.length : at + end.length }
  while (i < sql.length) {
    if (sql.startsWith('--', i)) i = skipTo('\n', i)
    else if (sql[i] === "'" || sql[i] === '"') i = skipTo(sql[i], i + 1)
    else if (sql.startsWith('$$', i)) i = skipTo('$$', i + 2)
    else if (sql[i] === ';') { out.push(sql.slice(start, ++i)); start = i }
    else i++
  }
  out.push(sql.slice(start))
  // Drop comment lines around each statement.
  return out.map((s) => s.replace(/^(\s*(--[^\n]*)?\n)+/, '').replace(/^\s*--[^\n]*$/, '').trim()).filter(Boolean)
}

const RESERVED = new Set(('all and any as asc both case cast check collate column constraint create default desc distinct do else end except for foreign from ' +
  'grant group having in into limit not null offset on only or order primary references select table then to union unique user using when where window with').split(' '))
/** Quotes a name only when PostgreSQL needs it. */
export const q = (name) => (/^[a-z_][a-z0-9_]*$/.test(name) && !RESERVED.has(name) ? name : `"${name.replaceAll('"', '""')}"`)
