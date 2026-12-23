// Draft files: what somebody, or a machine, has found on the official pages. Coming in, every fact becomes
// a row that waits for a moderator. Where the catalog has the institution already, only what the file says
// differently is put beside the rows that are there; nothing confirmed is ever overwritten, and what our
// staff have corrected or thrown away does not come back with a file from before that day.
import type { University } from '../shared/catalog';
import { tashkentToday } from '../shared/dates';
import { columnsOf, FACT_TABLES, isCountryDraft, PROGRAM_TABLES, readCountryDraft, readDraft, toColumns, type Draft, type DraftFact, type FactRow, type FactTable } from '../shared/facts';
import { compile, type CatalogRecord, type ProgramFacts, type Stored, type StoredSource } from '../shared/publish';
import type { DataFact, DataImport, Role } from '../shared/types';
import { fits, insertRows, LATER, lift, packs, PAGE_OF, parentOf, renew, stopWhen, touch, unchanged, visaOf, wasStopped, whole, type NewRow } from './catalog';
import { all, bad, first, parse, stmt, type Ctx, type P } from './db';

type Own = Exclude<FactTable, 'country_visa_rules'>;
/** What a row is about: another row of the same is its newer version, not a further one. */
function topic(table: FactTable, r: FactRow): string {
  const words = (v: unknown) => (v as { en?: string; uz: string } | null)?.en ?? (v as { uz: string } | null)?.uz ?? '';
  const own: Partial<Record<FactTable, unknown[]>> = {
    accreditations: [r.body], programs: [r.code], admission_requirements: [r.kind, r.kind === 'exam' ? r.test : '', r.kind === 'other' ? words(r.note) : r.kind === 'interview' && r.form === 'exam' ? 'exam' : ''], language_routes: [r.kind, r.test, r.language],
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
  /** Drafts of a machine that get the newer values; `beside`: the row whose place they want. */
  redo: { id: number; beside: number | null; row: NewRow }[];
  same: number;
  kept: number;
}
/** What to do with the rows of a file, given those that are there. */
function plan(table: FactTable, there: DataFact[], news: NewRow[], refused: (n: NewRow) => boolean): Plan {
  const out: Plan = { add: [], redo: [], same: 0, kept: 0 };
  const known = there.map((x) => ({ x, says: says(table, x.row), topic: topic(table, x.row) }));
  const beside = new Map(known.map((y) => [y.x.replaces_id, y]));
  const left = new Set(known.filter((y) => y.x.replaces_id === null));
  const take = (fits: (y: (typeof known)[number]) => boolean) => {
    const y = [...left].find(fits);
    if (y) left.delete(y);
    return y?.x;
  };
  // Those that say the same first: of two rounds for one start each keeps its own row.
  const rest = news.filter((n) => {
    const s = says(table, n.row);
    if (take((y) => y.says === s || beside.get(y.x.id)?.says === s)) out.same++;
    else if (refused(n)) out.kept++;
    else return true;
    return false;
  });
  const over = (r: FactRow) => !!r.term && (r.term as string) < tashkentToday().slice(0, 7);
  /** What was said of a start that is over makes room for the start after it, as it does when somebody corrects it by hand. */
  const before = (n: NewRow) => (over(n.row) ? undefined : take((y) => over(y.x.row) && y.topic === topic(table, { ...n.row, term: y.x.row.term })));
  for (const { n, x = before(n) } of rest.map((r) => ({ n: r, x: take((y) => y.topic === topic(table, r.row)) }))) {
    if (!x) { out.add.push(n); continue; }
    const draft = x.state === 'draft' ? x : beside.get(x.id)?.x;
    if (draft?.drafted_by === 'staff') out.kept++;
    else if (draft) out.redo.push({ id: draft.id, beside: draft.replaces_id, row: n });
    else out.add.push({ ...n, replaces: x.id });
  }
  return out;
}

/** What our staff have done to the rows of an institution or a country, by the log. */
interface Past {
  /** Has somebody turned this value into another one, or thrown it away, since the day the file was taken from its page? */
  refused: (table: FactTable) => (n: NewRow) => boolean;
  /** Fields of the institution itself that somebody has written, if only to empty them. */
  written: Set<string>;
}
async function past(db: D1Database, institution: number | null, country: string, sources: FactRow[]): Promise<Past> {
  const seen = new Map(sources.map((s) => [s.url as string, s.seen_at as string]));
  const lines = await all<{ table: FactTable | 'institutions'; program: string; before: string; after: string | null; day: string }>(
    db,
    `SELECT table_name AS "table", note AS program, before, after, date(at, '+5 hours') AS day FROM verification_log
      WHERE institution_id IS ?1 AND country = ?2 AND before IS NOT NULL
        AND (table_name = 'institutions' OR (table_name IN (${FACT_TABLES.map((t) => `'${t}'`).join()}) AND at >= datetime(?3, '-1 day'))) ORDER BY id`,
    institution, country, [...seen.values()].sort()[0] ?? '',
  );
  const last = new Map<string, string>();
  const written = new Set<string>();
  const key = (table: FactTable, program: string | undefined, row: FactRow) => `${table} ${program ?? ''} ${says(table, row)}`;
  for (const l of lines) {
    const [before, after] = [parse<FactRow>(l.before, {}), parse<FactRow | null>(l.after, null)];
    if (l.table === 'institutions') Object.keys(after ?? {}).forEach((k) => written.add(k));
    else if (!after || says(l.table, before) !== says(l.table, after)) last.set(key(l.table, l.program, before), l.day);
  }
  return { refused: (table) => (n) => (last.get(key(table, n.program, n.row)) ?? '') >= (seen.get(n.source) ?? ''), written };
}

/** A file is held against the rows as they are. Whoever changes one of them meanwhile stops it, and it looks again. */
async function again<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (err) {
      if (!wasStopped(err)) throw err;
      if (tries === 3) return bad('changed', 409);
    }
  }
}

/** What the functions here need of a request: scripts/import-drafts.mjs calls them too, without one. */
type Caller = { env: Pick<Ctx['env'], 'DB'>; get: (key: 'user') => { id: number | null; role?: Role } };

/** Newer values for drafts of a machine; `where` finds the source by its address (`?2`: whose source it is). */
const redoStmts = (db: D1Database, table: FactTable, rows: Plan['redo'], where: string, owner: string, by: DataFact['drafted_by']) => {
  const cols = columnsOf(table);
  return packs(rows.map((x) => ({ id: x.id, s: x.row.source, v: toColumns(table, x.row.row) }))).map((part) => stmt(
    db,
    `UPDATE ${table} SET ${cols.map((k, n) => `${k} = json_extract(j.value, '$.v[${n}]')`).join(', ')}, drafted_by = ?3, updated_at = ${LATER},
            source_id = (${where} AND s.url = json_extract(j.value, '$.s'))
       FROM json_each(?1) j WHERE ${table}.id = json_extract(j.value, '$.id') AND ${table}.state = 'draft'`,
    part, owner, by,
  ));
};
/** The rows beside which something new waits. */
const lifted = (db: D1Database, table: FactTable, p: Pick<Plan, 'add' | 'redo'>) => {
  const ids = [...p.add.map((x) => x.replaces), ...p.redo.map((x) => x.beside)].filter((x) => x != null);
  return ids.length ? [lift(db, table, ids)] : [];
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
  const { refused } = await past(db, null, country, Object.values(draft.sources));
  const { add, redo, same, kept } = plan(table, facts, draft.rules.map((x) => ({ row: x.row, source: draft.sources[x.source].url as string })), refused(table));
  Object.assign(out, { added: add.length, changed: redo.length + add.filter((x) => x.replaces).length, same, kept });
  const cols = columnsOf(table);
  const source = `SELECT s.id FROM sources s WHERE ${PAGE_OF('0')} AND s.country = ?2`;
  await db.batch([
    unchanged(db, table, facts.map((f) => ({ id: f.id, was: f.updated_at }))),
    stopWhen(db, `(SELECT count(*) FROM ${table} WHERE country = ?) <> ?`, country, facts.length),
    stmt(
      db,
      `INSERT INTO sources (country, url, title, kind, language, seen_at)
       SELECT ?2, j.value ->> 'url', j.value ->> 'title', j.value ->> 'kind', j.value ->> 'language', j.value ->> 'seen_at' FROM json_each(?1) j WHERE true
       ON CONFLICT DO UPDATE SET seen_at = max(coalesce(seen_at, ''), excluded.seen_at)`,
      JSON.stringify(Object.values(draft.sources)), country,
    ),
    ...packs(add.map((r) => ({ s: r.source, r: r.replaces ?? null, v: toColumns(table, r.row) }))).map((part) => stmt(
      db,
      `INSERT INTO ${table} (${parentOf(table)}, source_id, drafted_by, replaces_id, ${cols.join(', ')})
       SELECT ?2, (${source} AND s.url = json_extract(j.value, '$.s')), ?3, json_extract(j.value, '$.r'), ${cols.map((_, n) => `json_extract(j.value, '$.v[${n}]')`).join(', ')} FROM json_each(?1) j`,
      part, country, by,
    )),
    ...redoStmts(db, table, redo, source, country, by),
    ...lifted(db, table, { add, redo }),
    // Nobody has compared the list yet: students see how far we are only once an administrator has saved it. A moderator changes nothing about a country.
    ...(list && c.get('user').role !== 'staff'
      ? [stmt(db, `UPDATE countries SET list_name = ?, list_url = ?, list_count = ?, updated_at = ${LATER} WHERE code = ? AND list_checked_at IS NULL`, list.name, list.url, list.count, country)]
      : []),
    stmt(
      db, `INSERT INTO verification_log (user_id, country, table_name, action, note) VALUES (?, ?, 'countries', 'import', ?)`,
      c.get('user').id, country, JSON.stringify({ by, added: out.added, changed: out.changed, same, kept }),
    ),
  ]);
  return out;
}

/** What students would read of a file, were all of it confirmed today. */
function toldBy({ institution, sources, accreditations, programs }: Draft): University {
  const names = Object.keys(sources);
  const stored = ({ row, source }: DraftFact): Stored => ({ id: 0, row, state: row.said ? 'confirmed' : 'unknown', source_id: names.indexOf(source), checked_at: tashkentToday(), replaces_id: null });
  return compile({
    institution: institution as unknown as CatalogRecord['institution'], sources: names.map((k, id) => ({ id, ...sources[k] }) as unknown as StoredSource), accreditations: accreditations.map(stored),
    programs: programs.map((p) => ({ ...stored(p), facts: Object.fromEntries(PROGRAM_TABLES.map((t) => [t, p.facts[t].map(stored)])) as unknown as ProgramFacts })),
  });
}

export const importDraft = (c: Caller, raw: unknown, by: 'ai' | 'staff'): Promise<DataImport> => again(() => (isCountryDraft(raw) ? importCountry : importInstitution)(c, raw, by));

async function importInstitution(c: Caller, raw: unknown, by: 'ai' | 'staff'): Promise<DataImport> {
  const db = c.env.DB;
  const { draft, problems } = readDraft(raw);
  const i = draft.institution as Record<string, P> & { slug: string; country: string };
  const out: DataImport = { id: null, slug: typeof i.slug === 'string' ? i.slug : '', problems, added: 0, changed: 0, same: 0, kept: 0 };
  // Said now, not when hundreds of its rows are confirmed.
  if (!problems.length && !fits(toldBy(draft))) problems.push('file:too_long');
  if (!problems.length && !(await first(db, 'SELECT 1 FROM countries WHERE code = ?', i.country))) problems.push('country:unknown');
  if (problems.length) return out;

  const known = await first<{ id: number; country: string }>(db, 'SELECT id, country FROM institutions WHERE slug = ?', i.slug);
  if (known && known.country !== i.country) return { ...out, problems: ['country:other'] };
  const now = known && (await whole(db, known.id));
  const { refused, written } = now ? await past(db, now.id, i.country, Object.values(draft.sources)) : { refused: () => () => false, written: new Set() };

  const news = (list: DraftFact[], program?: string): NewRow[] => list.map((x) => ({ row: x.row, source: draft.sources[x.source].url as string, program }));
  const changes: D1PreparedStatement[] = [];
  const programs = new Map(now?.programs.filter((p) => p.replaces_id === null).map((p) => [p.row.code as string, p]));
  /** Programmes of the file that will be there: one our staff have thrown away stays away with everything it has. */
  const here = new Set(programs.keys());
  for (const table of ['accreditations', 'programs', ...PROGRAM_TABLES] as Own[]) {
    const p = table === 'accreditations' || table === 'programs'
      ? [plan(table, now?.[table] ?? [], news(draft[table]), refused(table))]
      : draft.programs.map(({ row, facts: { [table]: list } }): Plan => {
          const code = row.code as string;
          return here.has(code) ? plan(table, programs.get(code)?.facts.filter((f) => f.table === table) ?? [], news(list, code), refused(table)) : { add: [], redo: [], same: 0, kept: list.length };
        });
    const add = p.flatMap((x) => x.add);
    const redo = p.flatMap((x) => x.redo);
    if (table === 'programs') add.forEach((x) => here.add(x.row.code as string));
    out.added += add.length;
    out.changed += redo.length + add.filter((x) => x.replaces).length;
    out.same += p.reduce((n, x) => n + x.same, 0);
    out.kept += p.reduce((n, x) => n + x.kept, 0);
    changes.push(
      ...insertRows(db, table, i.slug, add, by),
      ...redoStmts(db, table, redo, `SELECT s.id FROM institutions n JOIN sources s ON ${PAGE_OF('n.id')} AND s.country = n.country WHERE n.slug = ?2`, i.slug, by),
      ...lifted(db, table, { add, redo }),
    );
  }
  const text = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : (v as P));
  const fields = ['name_local', 'kind', 'website', 'qs_rank', 'qs_url', 'about', 'aliases'] as const;
  // What stands there stays; only what nobody has written yet is filled in, and nothing once it is out: students would read it at once. A rank and its page are one.
  const rank = now && (now.record.institution.qs_rank || written.has('qs_rank') || written.has('qs_url'));
  const free = now?.published_at ? [] : fields.filter((k) => !written.has(k) && !(rank && k.startsWith('qs_')));
  await db.batch([
    stopWhen(db, '(SELECT rev FROM institutions WHERE slug = ?) IS NOT ?', i.slug, now?.rev ?? null),
    stmt(
      db,
      `INSERT INTO institutions (slug, country, name, city, type, submit, demo, ${fields.join(', ')}) VALUES (${Array(7 + fields.length).fill('?').join(', ')})
       ON CONFLICT (slug) DO ${free.length ? `UPDATE SET ${free.map((k) => `${k} = CASE WHEN coalesce(${k}, '') IN ('', '[]') THEN excluded.${k} ELSE ${k} END`).join(', ')}` : 'NOTHING'}`,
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
    ...(now ? [touch(db, now.id)] : []),
  ]);
  const { id } = (await first<{ id: number }>(db, 'SELECT id FROM institutions WHERE slug = ?', i.slug))!;
  await renew(db, id);
  return { ...out, id };
}

/** The same kind of file again, from the rows as they are; what waits beside a confirmed row is left out. */
export function draftFile(w: NonNullable<Awaited<ReturnType<typeof whole>>>): Record<string, unknown> & { programs: object[] } {
  const name = (id: number | null) => `s${w.sources.findIndex((s) => s.id === id) + 1}`;
  const full = (row: FactRow) => Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(k === 'said' && v === true)));
  // Our staff may leave the words of the page out. The file says so, or it would not come in again.
  const fact = (x: DataFact) => ({ ...full(x.row), ...(x.row.said && !x.row.quote ? { quote: null } : {}), source: name(x.source_id) });
  const own = (list: DataFact[]) => list.filter((x) => x.replaces_id === null);
  return {
    ...full(w.record.institution as unknown as FactRow),
    sources: Object.fromEntries(w.sources.map((s) => [name(s.id), full({ url: s.url, title: s.title, kind: s.kind, language: s.language, seen_at: s.seen_at })])),
    accreditations: own(w.accreditations).map(fact),
    programs: w.programs.filter((p) => p.replaces_id === null).map((p) => ({ ...fact(p), ...Object.fromEntries(PROGRAM_TABLES.map((t) => [t, own(p.facts.filter((f) => f.table === t)).map(fact)])) })),
  };
}
