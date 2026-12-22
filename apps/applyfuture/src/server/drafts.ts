// Draft files: what somebody, or a machine, has found on the official pages. Coming in, every fact becomes
// a row that waits for a moderator. Where the catalog has the institution already, only what the file says
// differently is put beside the rows that are there; nothing confirmed is ever overwritten.
import { columnsOf, isCountryDraft, PROGRAM_TABLES, readCountryDraft, readDraft, spec, toColumns, type FactRow, type FactTable } from '../shared/facts';
import type { DataFact, DataImport } from '../shared/types';
import { insertRows, parentOf, renew, touch, visaOf, whole, type NewRow } from './catalog';
import { first, stmt, type Ctx, type P } from './db';

type Own = Exclude<FactTable, 'country_visa_rules'>;
/** What a row is about: another row of the same is its newer version, not a further one. */
function topic(table: FactTable, r: FactRow): string {
  const words = (v: unknown) => (v as { en?: string; uz: string } | null)?.en ?? (v as { uz: string } | null)?.uz ?? '';
  const own: Partial<Record<FactTable, unknown[]>> = {
    accreditations: [r.body], programs: [r.code], admission_requirements: [r.kind, r.kind === 'exam' ? r.test : '', r.kind === 'other' ? words(r.note) : ''], language_routes: [r.kind, r.test, r.language],
    tuition_fees: [r.kind], scholarships: [words(r.name)], required_documents: [r.type, r.type === 'other' ? words(r.note) : ''],
    country_visa_rules: [r.kind, [...((r.levels as string[] | null) ?? [])].sort().join(), r.kind === 'document' || r.kind === 'other' ? words(r.note) : ''],
  };
  return JSON.stringify([...(own[table] ?? []), r.term ?? '', r.citizenship ?? '']);
}
/** Everything a row says, without the words it quotes. */
const says = (table: FactTable, r: FactRow) => {
  const at = columnsOf(table).indexOf('quote');
  return JSON.stringify(toColumns(table, r).filter((_, n) => n !== at));
};

interface Plan {
  add: NewRow[];
  /** Drafts of a machine that get the newer values. */
  redo: { id: number; row: NewRow }[];
  same: number;
  kept: number;
}
/** What to do with the rows of a file, given those that are there. */
function plan(table: FactTable, there: DataFact[], news: NewRow[]): Plan {
  const out: Plan = { add: [], redo: [], same: 0, kept: 0 };
  const left = there.filter((x) => x.replaces_id === null);
  const take = (x: DataFact) => left.splice(left.indexOf(x), 1);
  const beside = (x: DataFact) => there.find((y) => y.replaces_id === x.id);
  // Those that say the same first: of two rounds for one start each keeps its own row.
  const rest = news.filter((n) => {
    const x = left.find((y) => says(table, y.row) === says(table, n.row) || (beside(y) && says(table, beside(y)!.row) === says(table, n.row)));
    if (x) { take(x); out.same++; }
    return !x;
  });
  for (const n of rest) {
    const x = left.find((y) => topic(table, y.row) === topic(table, n.row));
    if (!x) { out.add.push(n); continue; }
    take(x);
    const draft = x.state === 'draft' ? x : beside(x);
    if (draft?.drafted_by === 'staff') out.kept++;
    else if (draft) out.redo.push({ id: draft.id, row: n });
    else out.add.push({ ...n, replaces: x.id });
  }
  return out;
}

/** What the functions here need of a request: scripts/import-drafts.mjs calls them too, without one. */
type Caller = { env: Pick<Ctx['env'], 'DB'>; get: (key: 'user') => { id: number | null } };

/** Newer values for drafts of a machine; `where` finds the source by its address (`?2`: whose source it is). */
const redoStmt = (db: D1Database, table: FactTable, rows: Plan['redo'], where: string, owner: string) => {
  const cols = columnsOf(table);
  return stmt(
    db,
    `UPDATE ${table} SET ${cols.map((k, n) => `${k} = json_extract(j.value, '$.v[${n}]')`).join(', ')}, updated_at = datetime('now'),
            source_id = (${where} AND s.url = json_extract(j.value, '$.s'))
       FROM json_each(?1) j WHERE ${table}.id = json_extract(j.value, '$.id')`,
    JSON.stringify(rows.map((x) => ({ id: x.id, s: x.row.source, v: toColumns(table, x.row.row) }))), owner,
  );
};

/** A country's file: its visa rules become drafts, and its official list is filled in where nobody has written one. */
async function importCountry(c: Caller, raw: unknown, by: 'ai' | 'staff'): Promise<DataImport> {
  const db = c.env.DB;
  const { draft, problems } = readCountryDraft(raw);
  const { country, list } = draft;
  const out: DataImport = { id: null, slug: country, problems, added: 0, changed: 0, same: 0, kept: 0 };
  if (!problems.length && !(await first(db, 'SELECT 1 FROM countries WHERE code = ?', country))) problems.push('country:unknown');
  if (problems.length) return out;
  const table = 'country_visa_rules';
  const { facts } = await visaOf(db, country);
  const { add, redo, same, kept } = plan(table, facts, draft.rules.map((x) => ({ row: x.row, source: draft.sources[x.source].url as string })));
  Object.assign(out, { added: add.length, changed: redo.length + add.filter((x) => x.replaces).length, same, kept });
  const cols = columnsOf(table);
  const source = `SELECT s.id FROM sources s WHERE s.institution_id IS NULL AND s.country = ?2`;
  await db.batch([
    stmt(
      db,
      `INSERT INTO sources (country, url, title, kind, language, seen_at)
       SELECT ?2, j.value ->> 'url', j.value ->> 'title', j.value ->> 'kind', j.value ->> 'language', j.value ->> 'seen_at' FROM json_each(?1) j WHERE true
       ON CONFLICT DO UPDATE SET seen_at = max(coalesce(seen_at, ''), excluded.seen_at)`,
      JSON.stringify(Object.values(draft.sources)), country,
    ),
    ...(add.length
      ? [stmt(
          db,
          `INSERT INTO ${table} (${parentOf(table)}, source_id, drafted_by, replaces_id, ${cols.join(', ')})
           SELECT ?2, (${source} AND s.url = json_extract(j.value, '$.s')), ?3, json_extract(j.value, '$.r'), ${cols.map((_, n) => `json_extract(j.value, '$.v[${n}]')`).join(', ')} FROM json_each(?1) j`,
          JSON.stringify(add.map((r) => ({ s: r.source, r: r.replaces ?? null, v: toColumns(table, r.row) }))), country, by,
        )]
      : []),
    ...(redo.length ? [redoStmt(db, table, redo, source, country)] : []),
    // Nobody has compared the list yet: students see how far we are only once an administrator has saved it.
    ...(list ? [stmt(db, `UPDATE countries SET list_name = ?, list_url = ?, list_count = ?, updated_at = datetime('now') WHERE code = ? AND list_checked_at IS NULL`, list.name, list.url, list.count, country)] : []),
    stmt(
      db, `INSERT INTO verification_log (user_id, country, table_name, action, note) VALUES (?, ?, 'countries', 'import', ?)`,
      c.get('user').id, country, JSON.stringify({ by, added: out.added, changed: out.changed, same, kept }),
    ),
  ]);
  return out;
}

export async function importDraft(c: Caller, raw: unknown, by: 'ai' | 'staff'): Promise<DataImport> {
  if (isCountryDraft(raw)) return importCountry(c, raw, by);
  const db = c.env.DB;
  const { draft, problems } = readDraft(raw);
  const i = draft.institution as Record<string, P> & { slug: string; country: string };
  const out: DataImport = { id: null, slug: typeof i.slug === 'string' ? i.slug : '', problems, added: 0, changed: 0, same: 0, kept: 0 };
  if (!problems.length && !(await first(db, 'SELECT 1 FROM countries WHERE code = ?', i.country))) problems.push('country:unknown');
  if (problems.length) return out;

  const known = await first<{ id: number; country: string }>(db, 'SELECT id, country FROM institutions WHERE slug = ?', i.slug);
  if (known && known.country !== i.country) return { ...out, problems: ['country:other'] };
  const now = known && (await whole(db, known.id));

  const url = (source: string) => draft.sources[source].url as string;
  const rows = (table: Own): NewRow[] =>
    table === 'accreditations' ? draft.accreditations.map((x) => ({ row: x.row, source: url(x.source) }))
    : table === 'programs' ? draft.programs.map((x) => ({ row: x.row, source: url(x.source) }))
    : draft.programs.flatMap((p) => p.facts[table].map((x) => ({ row: x.row, source: url(x.source), program: p.row.code as string })));
  const changes: D1PreparedStatement[] = [];
  for (const table of ['accreditations', 'programs', ...PROGRAM_TABLES] as Own[]) {
    const news = rows(table);
    const there = (code?: string): DataFact[] => {
      if (!now) return [];
      if (table === 'accreditations') return now.accreditations;
      return table === 'programs' ? now.programs : (now.programs.find((p) => p.replaces_id === null && p.row.code === code)?.facts.filter((f) => f.table === table) ?? []);
    };
    const parts = spec(table).parent === 'institution' ? [undefined] : draft.programs.map((p) => p.row.code as string);
    const p = parts.map((code) => plan(table, there(code), news.filter((n) => n.program === code)));
    const add = p.flatMap((x) => x.add);
    const redo = p.flatMap((x) => x.redo);
    out.added += add.length;
    out.changed += redo.length + add.filter((x) => x.replaces).length;
    out.same += p.reduce((n, x) => n + x.same, 0);
    out.kept += p.reduce((n, x) => n + x.kept, 0);
    if (add.length) changes.push(insertRows(db, table, i.slug, add, by));
    if (redo.length) changes.push(redoStmt(db, table, redo, 'SELECT s.id FROM sources s JOIN institutions n ON n.id = s.institution_id WHERE n.slug = ?2', i.slug));
  }
  const text = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : (v as P));
  const fields = ['name_local', 'kind', 'website', 'qs_rank', 'qs_url', 'about', 'aliases'] as const;
  await db.batch([
    // What stands there stays; only what was empty is filled in.
    stmt(
      db,
      `INSERT INTO institutions (slug, country, name, city, type, submit, demo, ${fields.join(', ')}) VALUES (${Array(7 + fields.length).fill('?').join(', ')})
       ON CONFLICT (slug) DO UPDATE SET ${fields.map((k) => `${k} = CASE WHEN coalesce(${k}, '') IN ('', '[]') THEN excluded.${k} ELSE ${k} END`).join(', ')}`,
      i.slug, i.country, i.name, i.city, i.type, i.submit, i.demo ? 1 : 0, ...fields.map((k) => text(i[k])),
    ),
    stmt(
      db,
      `INSERT INTO sources (institution_id, country, url, title, kind, language, seen_at)
       SELECT i.id, i.country, j.value ->> 'url', j.value ->> 'title', j.value ->> 'kind', j.value ->> 'language', j.value ->> 'seen_at' FROM json_each(?) j JOIN institutions i ON i.slug = ?
       ON CONFLICT DO UPDATE SET seen_at = max(coalesce(seen_at, ''), excluded.seen_at)`,
      JSON.stringify(Object.values(draft.sources)), i.slug,
    ),
    ...changes,
    stmt(
      db,
      `INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, note) SELECT ?, country, id, 'institutions', id, 'import', ? FROM institutions WHERE slug = ?`,
      c.get('user').id, JSON.stringify({ by, added: out.added, changed: out.changed, same: out.same, kept: out.kept }), i.slug,
    ),
    ...(known ? [touch(db, known.id)] : []),
  ]);
  const { id } = (await first<{ id: number }>(db, 'SELECT id FROM institutions WHERE slug = ?', i.slug))!;
  await renew(db, id);
  return { ...out, id };
}

/** The same kind of file again, from the rows as they are; what waits beside a confirmed row is left out. */
export function draftFile(w: NonNullable<Awaited<ReturnType<typeof whole>>>): object {
  const name = (id: number | null) => `s${w.sources.findIndex((s) => s.id === id) + 1}`;
  const full = (row: FactRow) => Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(k === 'said' && v === true)));
  const fact = (x: DataFact) => ({ ...full(x.row), source: name(x.source_id) });
  const own = (list: DataFact[]) => list.filter((x) => x.replaces_id === null);
  return {
    ...full(w.record.institution as unknown as FactRow),
    sources: Object.fromEntries(w.sources.map((s) => [name(s.id), full({ url: s.url, title: s.title, kind: s.kind, language: s.language, seen_at: s.seen_at })])),
    accreditations: own(w.accreditations).map(fact),
    programs: w.programs.filter((p) => p.replaces_id === null).map((p) => ({ ...fact(p), ...Object.fromEntries(PROGRAM_TABLES.map((t) => [t, own(p.facts.filter((f) => f.table === t)).map(fact)])) })),
  };
}
