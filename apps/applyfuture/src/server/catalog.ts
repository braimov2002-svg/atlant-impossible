// The rows of the catalog and the documents students read. Every change of a row lifts `rev` of its
// institution in the same transaction; `renew` then puts the document together from all rows and notes
// which `rev` it was. Should that fail, or should somebody else have been quicker, `data_rev` lags
// behind and the hourly job makes up for it.
import { FRESH_MONTHS, type University } from '../shared/catalog';
import { tashkentToday } from '../shared/dates';
import { columnsOf, fromColumns, PROGRAM_TABLES, spec, TABLES, toColumns, type FactRow, type FactTable } from '../shared/facts';
import { compile, oldestCheck, stateNow, type CatalogRecord, type FactState, type ProgramFacts, type Stored, type StoredSource } from '../shared/publish';
import type { DataFact, DataInstitution, DataPlace, DataProgram, DataSource } from '../shared/types';
import { all, parse, stmt, type P } from './db';

// --- which are seen, and in what state ---------------------------------------

/** Students see an institution when it is published, its country is open, and its recognition is confirmed and has not run out. */
const SEEN = `(state = 'published' AND EXISTS (SELECT 1 FROM countries c WHERE c.code = institutions.country AND c.state = 'open')
  AND EXISTS (SELECT 1 FROM accreditations a WHERE a.institution_id = institutions.id AND a.state = 'confirmed' AND a.said = 1 AND (a.valid_until IS NULL OR a.valid_until >= date('now', '+5 hours')))
  AND EXISTS (SELECT 1 FROM programs p WHERE p.institution_id = institutions.id AND p.replaces_id IS NULL AND p.said = 1 AND p.state IN ('confirmed', 'outdated')))`;
/** Works out anew who is seen; `where` narrows it. */
export const activeStmt = (db: D1Database, where = '1 = 1', ...p: P[]) =>
  stmt(db, `UPDATE institutions SET active = ${SEEN}, updated_at = datetime('now') WHERE active <> ${SEEN} AND ${where}`, ...p);

const one = (t: FactTable, place: string, term: string, join = '') => `SELECT '${t}' AS tbl, f.id, ${place}.institution_id, f.source_id, f.state, f.checked_at, ${term} AS term FROM ${t} f ${join}`;
const EACH = [
  one('accreditations', 'f', `''`), one('programs', 'f', `''`), ...PROGRAM_TABLES.map((t) => one(t, 'p', 'f.term', 'JOIN programs p ON p.id = f.program_id')),
];
/** SQL: all rows of facts of institutions, with what every one of them has. In two halves: D1 takes at most five SELECTs in a row. */
export const FACTS = `(SELECT * FROM (${EACH.slice(0, 4).join(' UNION ALL ')}) UNION ALL SELECT * FROM (${EACH.slice(4).join(' UNION ALL ')}))`;
/** SQL about a row of facts: `stateNow` says 'outdated', or will within a month. */
export const OLD = (f: string, term = true) =>
  `(${f}.state = 'outdated' OR (${f}.state <> 'draft' AND (${f}.checked_at < date('now', '+5 hours', '-5 months')${term ? ` OR (${f}.term <> '' AND ${f}.term < strftime('%Y-%m', 'now', '+5 hours'))` : ''})))`;

const LIST = `i.id, i.slug, i.name, i.name_local, i.country, i.city, i.kind, i.type, i.aliases, i.demo, i.state, i.active, i.checked_at,
  (SELECT count(*) FROM programs p WHERE p.institution_id = i.id AND p.replaces_id IS NULL) AS programs,
  (SELECT count(*) FROM programs p WHERE p.institution_id = i.id AND p.replaces_id IS NULL AND p.state <> 'draft') AS confirmed,
  coalesce(n.drafts, 0) AS drafts, coalesce(n.checked, 0) AS checked, coalesce(n.old, 0) AS old,
  (SELECT count(*) FROM reports r WHERE r.institution_id = i.id AND r.state = 'open') AS reports
  FROM institutions i LEFT JOIN (
    SELECT f.institution_id, count(*) FILTER (WHERE f.state = 'draft') AS drafts, count(*) FILTER (WHERE f.state <> 'draft' AND NOT ${OLD('f')}) AS checked, count(*) FILTER (WHERE ${OLD('f')}) AS old
      FROM ${FACTS} f`;
type PlaceDb = Omit<DataPlace, 'aliases' | 'demo' | 'active'> & { aliases: string; demo: number; active: number };
const place = (r: PlaceDb): DataPlace => ({ ...r, aliases: parse<string[]>(r.aliases, []), demo: !!r.demo, active: !!r.active });
export const placesOf = async (db: D1Database, country: string): Promise<DataPlace[]> =>
  (await all<PlaceDb>(db, `SELECT ${LIST} WHERE f.institution_id IN (SELECT id FROM institutions WHERE country = ?1) GROUP BY 1) n ON n.institution_id = i.id WHERE i.country = ?1 ORDER BY i.name COLLATE NOCASE`, country)).map(place);

// --- one institution with everything it has -------------------------------------

export type FactDb = Record<string, unknown> & {
  id: number; state: FactState; source_id: number | null; checked_at: string | null; checked_by: number | null; checker: string | null; drafted_by: DataFact['drafted_by']; replaces_id: number | null; updated_at: string;
};
export const factOf = (table: FactTable, r: FactDb, today: string): DataFact => {
  const row = fromColumns(table, r);
  return {
    table, id: r.id, row, source_id: r.source_id, state: stateNow({ ...r, row }, today), checked_at: r.checked_at, checked_by: r.checker, drafted_by: r.drafted_by, replaces_id: r.replaces_id, updated_at: r.updated_at,
  };
};
const CHECKER = '(SELECT u.name FROM users u WHERE u.id = f.checked_by) AS checker';
/** `me`: whose looks at the sources count. */
const sourcesStmt = (db: D1Database, where: string, me: number, p: P) =>
  stmt(
    db,
    `SELECT s.id, s.url, s.title, s.kind, s.language, s.seen_at, (SELECT max(l.at) FROM verification_log l WHERE l.action = 'open' AND l.user_id = ?1 AND l.source_id = s.id AND l.at > datetime('now', '-1 day')) AS opened_at
       FROM sources s WHERE ${where} ORDER BY s.id`,
    me, p,
  );

export interface Whole {
  id: number;
  rev: number;
  published_at: string | null;
  updated_at: string;
  state: DataPlace['state'];
  active: boolean;
  record: CatalogRecord;
  sources: DataSource[];
  accreditations: DataFact[];
  programs: DataProgram[];
}
/** All rows of one institution as they were at one moment; null where there is none. Nine questions. */
export async function whole(db: D1Database, id: number, me = 0): Promise<Whole | null> {
  const today = tashkentToday();
  const [head, sources, acc, programs, ...tables] = (await db.batch([
    stmt(db, 'SELECT * FROM institutions WHERE id = ?', id),
    sourcesStmt(db, 's.institution_id = ?2', me, id),
    stmt(db, `SELECT f.*, ${CHECKER} FROM accreditations f WHERE f.institution_id = ? ORDER BY f.id`, id),
    stmt(db, `SELECT f.*, ${CHECKER} FROM programs f WHERE f.institution_id = ? ORDER BY f.id`, id),
    ...PROGRAM_TABLES.map((t) => stmt(db, `SELECT f.*, ${CHECKER} FROM ${t} f JOIN programs p ON p.id = f.program_id WHERE p.institution_id = ? ORDER BY f.id`, id)),
  ])).map((r) => r.results as FactDb[]);
  const i = head[0] as unknown as Record<string, never> | undefined;
  if (!i) return null;
  const raw = (table: FactTable, r: FactDb): Stored => ({ id: r.id, row: fromColumns(table, r), state: r.state, source_id: r.source_id, checked_at: r.checked_at, replaces_id: r.replaces_id });
  const under = (p: FactDb) => PROGRAM_TABLES.map((t, n) => [t, tables[n].filter((r) => r.program_id === p.id)] as const);
  const src = sources as unknown as DataSource[];
  return {
    id, rev: i.rev, published_at: i.published_at, updated_at: i.updated_at, state: i.state, active: !!i.active,
    record: {
      institution: {
        slug: i.slug, name: i.name, name_local: i.name_local, country: i.country, city: i.city, kind: i.kind, type: i.type, website: i.website, aliases: parse(i.aliases, []),
        qs_rank: i.qs_rank, qs_url: i.qs_url, about: parse(i.about, null), submit: i.submit, demo: !!i.demo,
      },
      sources: src.map(({ id: n, url, title, kind }): StoredSource => ({ id: n, url, title, kind })),
      accreditations: acc.map((r) => raw('accreditations', r)),
      programs: programs.map((p) => ({ ...raw('programs', p), facts: Object.fromEntries(under(p).map(([t, rows]) => [t, rows.map((r) => raw(t, r))])) as unknown as ProgramFacts })),
    },
    sources: src,
    accreditations: acc.map((r) => factOf('accreditations', r, today)),
    programs: programs.map((p) => ({ ...factOf('programs', p, today), facts: under(p).flatMap(([t, rows]) => rows.map((r) => factOf(t, r, today))) })),
  };
}

/** Puts the document of an institution together anew and works out whether it is seen. Answers all of it. */
export async function renew(db: D1Database, id: number, me = 0): Promise<{ whole: Whole; shown: University } | null> {
  const w = await whole(db, id, me);
  if (!w) return null;
  const shown = compile(w.record);
  await db.batch([
    // Whoever changed something since then puts it together after us.
    stmt(db, 'UPDATE institutions SET data = ?, checked_at = ?, data_rev = rev WHERE id = ? AND rev = ?', JSON.stringify(shown), oldestCheck(shown), id, w.rev),
    activeStmt(db, 'id = ?', id),
  ]);
  return { whole: w, shown };
}
/** For the hourly job: documents that lag behind their rows. */
export async function renewLate(db: D1Database, most = 1) {
  for (const r of await all<{ id: number }>(db, 'SELECT id FROM institutions WHERE data_rev < rev LIMIT ?', most)) await renew(db, r.id);
}
export const touch = (db: D1Database, id: number) => stmt(db, `UPDATE institutions SET rev = rev + 1, updated_at = datetime('now') WHERE id = ?`, id);

export async function detail(db: D1Database, id: number, me: number, reports: DataInstitution['reports']): Promise<DataInstitution | null> {
  const w = await whole(db, id, me);
  if (!w) return null;
  const [[r], [n]] = (await db.batch([
    stmt(db, `SELECT ${LIST} WHERE f.institution_id = ?1) n ON n.institution_id = i.id WHERE i.id = ?1`, id),
    stmt(db, `SELECT (SELECT count(*) FROM applications WHERE university_id = i.id) AS applications, (SELECT state FROM countries WHERE code = i.country) AS country FROM institutions i WHERE i.id = ?`, id),
  ])).map((x) => x.results as never[]) as unknown as [[PlaceDb], [{ applications: number; country: string }]];
  const { institution } = w.record;
  return {
    place: place(r), website: institution.website, qs_rank: institution.qs_rank ?? null, qs_url: institution.qs_url ?? null, about: institution.about ?? null, submit: institution.submit,
    published_at: w.published_at, updated_at: w.updated_at, applications: n.applications, sources: w.sources, accreditations: w.accreditations, programs: w.programs, reports, shown: compile(w.record),
    blocks: [...blocksOf(w), ...(n.country === 'open' ? [] : (['country'] as const))],
  };
}
/** What an institution lacks before it can be published. */
export function blocksOf(w: Pick<Whole, 'accreditations' | 'programs'>): ('accreditation' | 'programs')[] {
  const today = tashkentToday();
  const known = w.accreditations.some((a) => a.state === 'confirmed' && a.row.said !== false && (!a.row.valid_until || (a.row.valid_until as string) >= today));
  return [...(known ? [] : (['accreditation'] as const)), ...(w.programs.some((p) => p.replaces_id === null && p.state !== 'draft' && p.row.said !== false) ? [] : (['programs'] as const))];
}

/** Rules about the visa, and the pages they are from. */
export async function visaOf(db: D1Database, country: string, me = 0): Promise<{ facts: DataFact[]; stored: Stored[]; sources: DataSource[] }> {
  const today = tashkentToday();
  const [rows, sources] = (await db.batch([
    stmt(db, `SELECT f.*, ${CHECKER} FROM country_visa_rules f WHERE f.country = ? ORDER BY f.id`, country),
    sourcesStmt(db, 's.institution_id IS NULL AND s.country = ?2', me, country),
  ])).map((r) => r.results as FactDb[]);
  return {
    facts: rows.map((r) => factOf('country_visa_rules', r, today)),
    stored: rows.map((r) => ({ id: r.id, row: fromColumns('country_visa_rules', r), state: r.state, source_id: r.source_id, checked_at: r.checked_at, replaces_id: r.replaces_id })),
    sources: sources as unknown as DataSource[],
  };
}

// --- writing rows --------------------------------------------------------------

/** What a row of this table hangs on. */
export const parentOf = (table: FactTable) => ({ institution: 'institution_id', program: 'program_id', country: 'country' })[spec(table).parent];

export interface NewRow {
  row: FactRow;
  source: string;
  /** Of a programme's fact: the code of the programme. */
  program?: string;
  replaces?: number | null;
}
/**
 * Puts rows of one table in with one statement, however many they are. The institution, its programmes and
 * its sources may have come in with the statements before it: they are found by slug, code and address.
 */
export const insertRows = (db: D1Database, table: Exclude<FactTable, 'country_visa_rules'>, slug: string, rows: NewRow[], by: DataFact['drafted_by']) => {
  const cols = columnsOf(table);
  const own = spec(table).parent === 'institution';
  return stmt(
    db,
    `INSERT INTO ${table} (${parentOf(table)}, source_id, drafted_by, replaces_id, ${cols.join(', ')})
     SELECT ${own ? 'i.id' : `(SELECT p.id FROM programs p WHERE p.institution_id = i.id AND p.replaces_id IS NULL AND p.code = json_extract(j.value, '$.p'))`},
            (SELECT s.id FROM sources s WHERE s.institution_id = i.id AND s.url = json_extract(j.value, '$.s')), ?1, json_extract(j.value, '$.r'),
            ${cols.map((_, n) => `json_extract(j.value, '$.v[${n}]')`).join(', ')}
       FROM json_each(?2) j JOIN institutions i ON i.slug = ?3`,
    by, JSON.stringify(rows.map((r) => ({ p: r.program ?? null, s: r.source, r: r.replaces ?? null, v: toColumns(table, r.row) }))), slug,
  );
};
/** New values for a row, whose state the caller decides. */
export const changeRow = (db: D1Database, table: FactTable, id: number, row: FactRow, source: number | null, more = `drafted_by = 'staff'`) =>
  stmt(db, `UPDATE ${table} SET ${columnsOf(table).map((c) => `${c} = ?`).join(', ')}, source_id = ?, ${more}, updated_at = datetime('now') WHERE id = ?`, ...toColumns(table, row), source, id);

const ALL = Object.keys(TABLES) as FactTable[];
const hasTerm = (table: FactTable) => columnsOf(table).includes('term');
const count = (where: string) => ALL.map((t) => `(SELECT count(*) FROM ${t} WHERE ${where})`).join(' + ');
/** What waits at the data desk: { drafts, old, reports }. Asked often; the indexes lead straight to those rows. */
export const queueStmt = (db: D1Database) =>
  stmt(
    db,
    `SELECT ${count(`state = 'draft'`)} AS drafts, ${count(`state = 'outdated'`)} + ${count(`state IN ('confirmed', 'unknown') AND checked_at < date('now', '+5 hours', '-5 months')`)} AS old,
            (SELECT count(*) FROM reports WHERE state = 'open') AS reports`,
  );

/** Once a day: marks what nobody has compared with its page for half a year, or was said of a start that is over, and sees who may still be shown. */
export const outdateStmts = (db: D1Database) => [
  ...ALL.map((t) =>
    stmt(
      db,
      `UPDATE ${t} SET state = 'outdated' WHERE state IN ('confirmed', 'unknown') AND (checked_at < date('now', '+5 hours', '-${FRESH_MONTHS} months')${hasTerm(t) ? ` OR (term <> '' AND term < strftime('%Y-%m', 'now', '+5 hours'))` : ''})`,
    )),
  activeStmt(db),
];
