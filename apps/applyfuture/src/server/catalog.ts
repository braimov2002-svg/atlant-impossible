// The rows of the catalog and the documents students read. Every change of a row lifts `rev` of its
// institution in the same transaction; `renew` then puts the document together from all rows and notes
// which `rev` it was. Should that fail, or should somebody else have been quicker, `data_rev` lags
// behind and the hourly job makes up for it.
import { FRESH_MONTHS, type University } from '../shared/catalog';
import { tashkentToday } from '../shared/dates';
import { columnsOf, fromColumns, PROGRAM_TABLES, spec, TABLES, toColumns, type FactRow, type FactTable } from '../shared/facts';
import { briefOf, compile, oldestCheck, recordOf, stateNow, type CatalogRecord, type FactState, type RawRecord, type Stored, type StoredSource } from '../shared/publish';
import type { DataFact, DataInstitution, DataPlace, DataProgram, DataRows, DataSource } from '../shared/types';
import { all, bad, parse, stmt, type P } from './db';

// --- many at once ---------------------------------------------------------------

/**
 * SQL: the moment of a change. Moments count whole seconds, and whoever changes something says which moment they saw (`was`):
 * a second change within one gets the next, so that no two states of a row look the same.
 */
export const LATER = `max(datetime('now'), datetime(updated_at, '+1 second'))`;
/** Stops the whole batch where `wrong` holds: the name of a table is never NULL. */
export const stopWhen = (db: D1Database, wrong: string, ...p: P[]) => stmt(db, `INSERT INTO verification_log (table_name, action) SELECT NULL, 'edit' WHERE ${wrong}`, ...p);
export const wasStopped = (err: unknown) => /NOT NULL constraint failed: verification_log\.table_name/.test(String(err));
/** Stops it when these rows are no longer as somebody saw them. */
export const unchanged = (db: D1Database, table: string, refs: { id: number; was: string }[]) =>
  stopWhen(
    db, `(SELECT count(*) FROM ${table} f JOIN json_each(?1) j ON f.id = j.value ->> 'id' AND f.updated_at = j.value ->> 'was') <> ?2`,
    JSON.stringify(refs.map(({ id, was }) => ({ id, was }))), refs.length,
  );
/** A row and the draft beside it are looked at together: when that one comes, changes or goes, the row gets a new moment too. */
export const lift = (db: D1Database, table: FactTable, ids: number[]) => stmt(db, `UPDATE ${table} SET updated_at = ${LATER} WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids));

/** A list as JSON, in parts that a statement can take: 2 MB each, and a sign has up to three bytes. */
export function packs(list: unknown[]): string[] {
  const out: string[] = [];
  let part = '';
  for (const x of list) {
    const s = JSON.stringify(x);
    if (part && part.length + s.length > 600_000) {
      out.push(`[${part}]`);
      part = '';
    }
    part += (part && ',') + s;
  }
  return part ? [...out, `[${part}]`] : out;
}

// --- which are seen, and in what state ---------------------------------------

/** SQL: the recognition of `place` is confirmed, not too long ago, and has not run out. (The plus: of its own rows only, not of all in this state.) */
export const RECOGNISED = (place: string) => `EXISTS (SELECT 1 FROM accreditations a WHERE a.institution_id = ${place}.id AND +a.state = 'confirmed' AND a.said = 1 AND a.checked_at >= date('now', '+5 hours', '-${FRESH_MONTHS} months')
    AND (a.valid_until IS NULL OR a.valid_until >= date('now', '+5 hours')))`;
/** SQL: a draft (`place`) of which everything is confirmed: only an administrator still has to publish it. */
export const READY = (place: string) => `${place}.state = 'draft' AND ${place}.confirmed > 0 AND ${place}.drafts = 0 AND ${RECOGNISED(place)}`;
/** Students see an institution when it is published, its country is open, and it is recognised. */
const SEEN = `(state = 'published' AND EXISTS (SELECT 1 FROM countries c WHERE c.code = institutions.country AND c.state = 'open') AND ${RECOGNISED('institutions')}
  AND EXISTS (SELECT 1 FROM programs p WHERE p.institution_id = institutions.id AND p.replaces_id IS NULL AND p.said = 1 AND p.state IN ('confirmed', 'outdated')))`;
/** Works out anew who is seen; `where` narrows it. */
export const activeStmt = (db: D1Database, where = '1 = 1', ...p: P[]) =>
  stmt(db, `UPDATE institutions SET active = ${SEEN}, updated_at = ${LATER} WHERE active <> ${SEEN} AND ${where}`, ...p);

const one = (t: FactTable, place = 'f', join = '') => `SELECT '${t}' AS tbl, f.id, ${place}.institution_id, f.source_id, f.state, f.checked_at, f.replaces_id, ${t === 'accreditations' ? 'f.valid_until' : 'NULL'} AS ends FROM ${t} f ${join}`;
const EACH = [one('accreditations'), one('programs'), ...PROGRAM_TABLES.map((t) => one(t, 'p', 'JOIN programs p ON p.id = f.program_id'))];
/** SQL: all rows of facts of institutions, with what every one of them has. In two halves: D1 takes at most five SELECTs in a row. */
export const FACTS = `(SELECT * FROM (${EACH.slice(0, 4).join(' UNION ALL ')}) UNION ALL SELECT * FROM (${EACH.slice(4).join(' UNION ALL ')}))`;
/**
 * SQL about a row of facts: out of date, or it will be within a month. (What was said of a start that is over is marked once a day.)
 * Where a start had no days yet somebody looks again after a month: they come out one day, and the round must not pass unseen.
 * A recognition ends on a day of its own, and with it the institution is gone. `of`: rows of FACTS, or those of a country, which have neither.
 */
export const OLD = (f: string, of: 'facts' | 'country' = 'facts') =>
  `(${f}.state = 'outdated' OR (${f}.state IN ('confirmed', 'unknown') AND ${f}.checked_at < date('now', '+5 hours', ${of === 'facts' ? `CASE WHEN ${f}.state = 'unknown' AND ${f}.tbl = 'intakes' THEN '-1 month' ELSE '-5 months' END` : `'-5 months'`}))${of === 'facts' ? ` OR (${f}.state = 'confirmed' AND coalesce(${f}.ends, '9999') < date('now', '+5 hours', '+1 month'))` : ''})`;

/** What the lists of the desk tell of an institution stands beside it: worked out for every look, each would read all facts there are. */
const COUNTED = {
  programs: `f.tbl = 'programs' AND f.replaces_id IS NULL`, confirmed: `f.tbl = 'programs' AND f.replaces_id IS NULL AND f.state <> 'draft'`, drafts: `f.state = 'draft'`, checked: `f.state <> 'draft' AND NOT ${OLD('f')}`, old: OLD('f'),
};
/** Counts anew, for one institution or for all. */
const countStmt = (db: D1Database, id?: number) => {
  const keys = Object.keys(COUNTED) as (keyof typeof COUNTED)[];
  const news = keys.map((k) => `coalesce(n.${k}, 0)`).join(', ');
  return stmt(
    db,
    `UPDATE institutions SET (${keys.join(', ')}) = (${news})
       FROM institutions i LEFT JOIN (SELECT f.institution_id, ${keys.map((k) => `count(*) FILTER (WHERE ${COUNTED[k]}) AS ${k}`).join(', ')} FROM ${FACTS} f ${id ? 'WHERE f.institution_id = ?1' : ''} GROUP BY 1) n ON n.institution_id = i.id
      WHERE i.id = institutions.id AND (${keys.map((k) => `i.${k}`).join(', ')}) IS NOT (${news}) ${id ? 'AND i.id = ?1' : ''}`,
    ...(id ? [id] : []),
  );
};

const LIST = `i.id, i.rev, i.slug, i.name, i.name_local, i.country, i.city, i.kind, i.type, i.aliases, i.demo, i.state, i.active, i.checked_at, i.programs, i.confirmed, i.drafts, i.checked, i.old, ${RECOGNISED('i')} AS recognised,
  (SELECT count(*) FROM reports r WHERE r.institution_id = i.id AND r.state = 'open') AS reports FROM institutions i`;
type PlaceDb = Omit<DataPlace, 'aliases' | 'demo' | 'active' | 'recognised'> & { aliases: string; demo: number; active: number; recognised: number };
const place = (r: PlaceDb): DataPlace => ({ ...r, aliases: parse<string[]>(r.aliases, []), demo: !!r.demo, active: !!r.active, recognised: !!r.recognised });
export const placesOf = async (db: D1Database, country: string): Promise<DataPlace[]> =>
  (await all<PlaceDb>(db, `SELECT ${LIST} WHERE i.country = ? ORDER BY i.name COLLATE NOCASE`, country)).map(place);

// --- one institution with everything it has -------------------------------------

export type FactDb = Record<string, unknown> & {
  id: number; state: FactState; source_id: number | null; checked_at: string | null; checked_by: number | null; checker: string | null; auto: number; drafted_by: DataFact['drafted_by']; replaces_id: number | null; updated_at: string;
};
export const factOf = (table: FactTable, r: FactDb, today: string): DataFact => {
  const row = fromColumns(table, r);
  return {
    table, id: r.id, row, source_id: r.source_id, state: stateNow({ ...r, row }, today), checked_at: r.checked_at, checked_by: r.checker, auto: !!r.auto, drafted_by: r.drafted_by, replaces_id: r.replaces_id, updated_at: r.updated_at,
  };
};
const CHECKER = '(SELECT u.name FROM users u WHERE u.id = f.checked_by) AS checker';
/** SQL: a look at the page `s` by user `?1` within the last day – at the address it has now, which the line notes. */
export const LOOK = `FROM verification_log l WHERE l.action = 'open' AND l.user_id = ?1 AND l.source_id = s.id AND l.at > datetime('now', '-1 day') AND l.note = s.url`;
/** SQL: whose source it is, put so that the index can lead there (sources_once), hence the plus before a column; '0' – of a country itself. */
export const PAGE_OF = (place: string) => `coalesce(s.institution_id, 0) = +${place}`;
/** `me`: whose looks at the sources count. */
const sourcesStmt = (db: D1Database, where: string, me: number, p: P) =>
  stmt(
    db,
    `SELECT s.id, s.url, s.title, s.kind, s.language, s.seen_at, (SELECT max(l.at) ${LOOK}) AS opened_at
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
    sourcesStmt(db, PAGE_OF('?2'), me, id),
    stmt(db, `SELECT f.*, ${CHECKER} FROM accreditations f WHERE f.institution_id = ? ORDER BY f.id`, id),
    stmt(db, `SELECT f.*, ${CHECKER} FROM programs f WHERE f.institution_id = ? ORDER BY f.id`, id),
    ...PROGRAM_TABLES.map((t) => stmt(db, `SELECT f.*, ${CHECKER} FROM ${t} f JOIN programs p ON p.id = f.program_id WHERE p.institution_id = ? ORDER BY f.id`, id)),
  ])).map((r) => r.results as FactDb[]);
  const i = head[0] as unknown as Record<string, never> | undefined;
  if (!i) return null;
  const under = (p: FactDb) => PROGRAM_TABLES.map((t, n) => [t, tables[n].filter((r) => r.program_id === p.id)] as const);
  const src = sources as unknown as DataSource[];
  return {
    id, rev: i.rev, published_at: i.published_at, updated_at: i.updated_at, state: i.state, active: !!i.active,
    record: recordOf({ institution: head[0], sources: src, accreditations: acc, programs, tables: Object.fromEntries(PROGRAM_TABLES.map((t, n) => [t, tables[n]])) as unknown as RawRecord['tables'] }),
    sources: src,
    accreditations: acc.map((r) => factOf('accreditations', r, today)),
    programs: programs.map((p) => ({ ...factOf('programs', p, today), facts: under(p).flatMap(([t, rows]) => rows.map((r) => factOf(t, r, today))) })),
  };
}

/** What the preview reads of a row: neither the words of its page nor who has worked on it. */
const bare = (t: FactTable) => ['id', 'state', 'source_id', 'checked_at', 'auto', 'replaces_id', ...(spec(t).parent === 'program' ? ['program_id'] : []), ...columnsOf(t).filter((c) => c !== 'quote')].map((c) => `f.${c}`).join(', ');
/**
 * The rows of one institution as they lie here, for the preview of our staff: their browser puts them together (shared/publish.ts),
 * because the largest ones would take more time than a request has.
 */
export async function rowsOf(db: D1Database, id: number): Promise<DataRows | null> {
  const [head, sources, accreditations, programs, ...tables] = (await db.batch([
    stmt(db, 'SELECT rev, slug, name, name_local, country, city, kind, type, website, aliases, qs_rank, qs_url, submit, demo FROM institutions WHERE id = ?', id),
    stmt(db, `SELECT s.id, s.url, s.title, s.kind FROM sources s WHERE ${PAGE_OF('?1')} ORDER BY s.id`, id),
    stmt(db, `SELECT ${bare('accreditations')} FROM accreditations f WHERE f.institution_id = ? ORDER BY f.id`, id),
    stmt(db, `SELECT ${bare('programs')} FROM programs f WHERE f.institution_id = ? ORDER BY f.id`, id),
    ...PROGRAM_TABLES.map((t) => stmt(db, `SELECT ${bare(t)} FROM ${t} f JOIN programs p ON p.id = f.program_id WHERE p.institution_id = ? ORDER BY f.id`, id)),
  ])).map((r) => r.results as Record<string, unknown>[]);
  if (!head[0]) return null;
  return {
    rev: head[0].rev as number, institution: head[0], sources: sources as unknown as StoredSource[], accreditations, programs,
    tables: Object.fromEntries(PROGRAM_TABLES.map((t, n) => [t, tables[n]])) as DataRows['tables'],
  };
}

/**
 * Has a document room in its row? A row takes 2 MB, and its other columns come to 110 KB at most. It is measured piece by
 * piece: for every citizenship with rows of its own the whole lists are in it once more, so that little can become a lot.
 */
export function fits(u: University): boolean {
  let left = 1_850_000;
  const takes = (x: unknown) => (left -= new TextEncoder().encode(JSON.stringify(x)).length) >= 0;
  return takes({ ...u, programs: [] }) && u.programs.every(({ only = {}, ...p }) => takes(p) && Object.values(only).every((x) => takes(x)));
}
/** Puts the document of an institution together anew and works out whether it is seen. Answers all of it. */
export async function renew(db: D1Database, id: number, me = 0): Promise<{ whole: Whole; shown: University } | null> {
  const w = await whole(db, id, me);
  if (!w) return null;
  const shown = compile(w.record);
  // The rows are changed; students keep what they had until something is taken out again.
  if (!fits(shown)) bad('full', 503);
  await db.batch([
    // Whoever changed something since then puts it together after us.
    stmt(db, 'UPDATE institutions SET data = ?, checked_at = ?, data_rev = rev WHERE id = ? AND rev = ?', JSON.stringify(shown), oldestCheck(shown), id, w.rev),
    stmt(
      db, 'INSERT INTO briefs (institution_id, data) SELECT id, ? FROM institutions WHERE id = ? AND rev = ? ON CONFLICT (institution_id) DO UPDATE SET data = excluded.data',
      JSON.stringify(briefOf(shown)), id, w.rev,
    ),
    countStmt(db, id),
    activeStmt(db, 'id = ?', id),
  ]);
  return { whole: w, shown };
}
/**
 * For the hourly job: who may still be shown, because a recognition runs out at midnight; and documents that lag behind
 * their rows – any of them, so that one that cannot be put together does not keep the others waiting.
 */
export async function renewLate(db: D1Database, most = 1) {
  const [, late] = await db.batch<{ id: number }>([activeStmt(db), stmt(db, 'SELECT id FROM institutions WHERE data_rev < rev ORDER BY random() LIMIT ?', most)]);
  for (const r of late.results) await renew(db, r.id);
}
export const touch = (db: D1Database, id: number) => stmt(db, `UPDATE institutions SET rev = rev + 1, updated_at = ${LATER} WHERE id = ?`, id);

export async function detail(db: D1Database, id: number, me: number, reports: DataInstitution['reports']): Promise<DataInstitution | null> {
  const w = await whole(db, id, me);
  if (!w) return null;
  const [[r], [n]] = (await db.batch([
    stmt(db, `SELECT ${LIST} WHERE i.id = ?`, id),
    stmt(db, `SELECT (SELECT count(*) FROM applications WHERE university_id = i.id) AS applications, (SELECT state FROM countries WHERE code = i.country) AS country FROM institutions i WHERE i.id = ?`, id),
  ])).map((x) => x.results as never[]) as unknown as [[PlaceDb?], [{ applications: number; country: string }?]];
  if (!r || !n) return null; // deleted in this moment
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
    sourcesStmt(db, `${PAGE_OF('0')} AND s.country = ?2`, me, country),
  ])).map((r) => r.results as FactDb[]);
  return {
    facts: rows.map((r) => factOf('country_visa_rules', r, today)),
    stored: rows.map((r) => ({ id: r.id, row: fromColumns('country_visa_rules', r), state: r.state, source_id: r.source_id, checked_at: r.checked_at, auto: !!r.auto, replaces_id: r.replaces_id })),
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
 * Puts rows of one table in with a statement or two, however many they are. The institution, its programmes and
 * its sources may have come in with the statements before it: they are found by slug, code and address.
 */
export const insertRows = (db: D1Database, table: Exclude<FactTable, 'country_visa_rules'>, slug: string, rows: NewRow[], by: DataFact['drafted_by']) => {
  const cols = columnsOf(table);
  const own = spec(table).parent === 'institution';
  return packs(rows.map((r) => ({ p: r.program ?? null, s: r.source, r: r.replaces ?? null, v: toColumns(table, r.row) }))).map((part) => stmt(
    db,
    `INSERT INTO ${table} (${parentOf(table)}, source_id, drafted_by, replaces_id, ${cols.join(', ')})
     SELECT ${own ? 'i.id' : `(SELECT p.id FROM programs p WHERE p.institution_id = i.id AND p.replaces_id IS NULL AND p.code = json_extract(j.value, '$.p'))`},
            (SELECT s.id FROM sources s WHERE ${PAGE_OF('i.id')} AND s.country = i.country AND s.url = json_extract(j.value, '$.s')), ?1, json_extract(j.value, '$.r'),
            ${cols.map((_, n) => `json_extract(j.value, '$.v[${n}]')`).join(', ')}
       FROM json_each(?2) j JOIN institutions i ON i.slug = ?3`,
    by, part, slug,
  ));
};
/** New values for a row, whose state the caller decides. */
export const changeRow = (db: D1Database, table: FactTable, id: number, row: FactRow, source: number | null, more = `drafted_by = 'staff'`) =>
  stmt(db, `UPDATE ${table} SET ${columnsOf(table).map((c) => `${c} = ?`).join(', ')}, source_id = ?, ${more}, updated_at = ${LATER} WHERE id = ?`, ...toColumns(table, row), source, id);

/** Rows a draft wants to take the place of get its values and keep their number; `ids`: the drafts, which are gone then. */
export const moveStmts = (db: D1Database, table: FactTable, ids: number[]) =>
  ids.length
    ? [
        stmt(
          db, `UPDATE ${table} SET ${[...columnsOf(table), 'source_id', 'drafted_by'].map((k) => `${k} = d.${k}`).join(', ')} FROM ${table} AS d WHERE d.replaces_id = ${table}.id AND d.id IN (SELECT value FROM json_each(?))`,
          JSON.stringify(ids),
        ),
        stmt(db, `DELETE FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(ids)),
      ]
    : [];
/** These rows were compared with their pages on `day`: by this user, or (null) by a program. */
export const checkedStmt = (db: D1Database, table: FactTable, ids: number[], day: string, by: number | null) =>
  stmt(
    db,
    `UPDATE ${table} SET state = CASE ${hasTerm(table) ? `WHEN term <> '' AND term < ?1 THEN 'outdated' ` : ''}WHEN said = 0 THEN 'unknown' ELSE 'confirmed' END, checked_at = ?2, checked_by = ?3, auto = ?3 IS NULL, replaces_id = NULL, updated_at = ${LATER}
      WHERE id IN (SELECT value FROM json_each(?4))`,
    tashkentToday().slice(0, 7), day, by, JSON.stringify(ids),
  );

const ALL = Object.keys(TABLES) as FactTable[];
const hasTerm = (table: FactTable) => columnsOf(table).includes('term');
/** What waits at the data desk: { drafts, old, reports }. Asked often. */
export const queueStmt = (db: D1Database) =>
  stmt(
    db,
    `SELECT coalesce(sum(drafts), 0) + (SELECT count(*) FROM country_visa_rules f WHERE f.state = 'draft') AS drafts, coalesce(sum(old), 0) + (SELECT count(*) FROM country_visa_rules f WHERE ${OLD('f', 'country')}) AS old,
            (SELECT count(*) FROM reports WHERE state = 'open') AS reports FROM institutions`,
  );

/** Once a day: marks what nobody has compared with its page for half a year, or was said of a start that is over, and sees who may still be shown. */
export const outdateStmts = (db: D1Database) => [
  ...ALL.map((t) =>
    stmt(
      db,
      `UPDATE ${t} SET state = 'outdated' WHERE state IN ('confirmed', 'unknown') AND (checked_at < date('now', '+5 hours', '-${FRESH_MONTHS} months')${hasTerm(t) ? ` OR (term <> '' AND term < strftime('%Y-%m', 'now', '+5 hours'))` : ''})`,
    )),
  countStmt(db),
  activeStmt(db),
];
