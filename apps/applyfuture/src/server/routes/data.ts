// The data desk. Everybody of our staff is a moderator: they add, change and confirm facts. A fact can only
// be confirmed from an official page, by somebody who has opened that page within the last day. Publishing,
// hiding and deleting an institution, and everything about countries, is for the admin.
import { Hono } from 'hono';
import { tashkentToday } from '../../shared/dates';
import { cleanFact, cleanInstitution, cleanSource, columnsOf, FACT_TABLES, INSTITUTION_FIELDS, lacksProof, spec, TABLES, toColumns, type FactRow, type FactTable, type Raw } from '../../shared/facts';
import { CITIZENSHIPS, CURRENCIES, type Text3 } from '../../shared/names';
import type { DataCountry, DataDesk, DataGroup, DataLine, DataReport, FactRef, FactsDone } from '../../shared/types';
import { refreshDrafts } from '../apps';
import { adminOnly, staffOnly } from '../auth';
import {
  activeStmt, blocksOf, changeRow, detail, FACTS, factOf, LATER, lift, LOOK, OLD, packs, parentOf, placesOf, queueStmt, READY, renew, rowsOf, stopWhen, touch, unchanged, visaOf, wasStopped, whole, type FactDb,
} from '../catalog';
import { all, bad, badWith, body, first, idOf, later, link, longText, need, paramId, parse, stmt, text, triedSince, type Ctx, type Env, type P } from '../db';
import { draftFile, importDraft } from '../drafts';
import { deliver, noticesFor, noticeStmt } from '../notices';
import { pageOf } from './staff';

const app = new Hono<Env>();
app.use(staffOnly);

/** The code of a country as it stands in the table: nothing is guessed from what only looks like one. */
const codeOf = (v: unknown) => (typeof v === 'string' ? v : '');
const tableOf = (v: unknown): FactTable => (typeof v === 'string' && Object.hasOwn(TABLES, v) ? (v as FactTable) : bad('not_found', 404));

interface Line {
  action: DataLine['action'];
  table: DataLine['table'];
  row_id?: number | null;
  institution?: number | null;
  country?: string | null;
  source?: number | null;
  before?: object | null;
  after?: object | null;
  note?: string;
}
/** Who did what, and what stood there before and after. Many lines in few statements. */
const logLines = (c: Ctx, lines: Line[], where = '') =>
  packs(lines).map((part) => stmt(
    c.env.DB,
    `INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, source_id, before, after, note)
     SELECT ?, j.value ->> 'country', j.value ->> 'institution', j.value ->> 'table', j.value ->> 'row_id', j.value ->> 'action', j.value ->> 'source', j.value ->> 'before', j.value ->> 'after', coalesce(j.value ->> 'note', '')
       FROM json_each(?) j ${where}`,
    c.get('user').id, part,
  ));
/** Runs the changes together; somebody else was quicker: 409. `held`: what to say when something still hangs on a row that should go. */
async function together(c: Ctx, list: D1PreparedStatement[], held = 'changed') {
  try {
    return await c.env.DB.batch(list);
  } catch (err) {
    const msg = String(err);
    if (wasStopped(err)) bad('changed', 409);
    if (/UNIQUE constraint failed: institutions\.slug/.test(msg)) bad('slug_taken', 409);
    // Two at once wanted to put a draft beside the same row.
    if (/UNIQUE constraint failed: \w+\.replaces_id/.test(msg)) bad('changed', 409);
    if (/UNIQUE constraint failed: programs/.test(msg)) bad('code_taken', 409);
    if (/UNIQUE constraint failed: countries/.test(msg)) bad('country_twice', 409);
    if (/UNIQUE constraint failed.*sources/.test(msg)) bad('source_twice', 409);
    if (/FOREIGN KEY constraint failed/.test(msg)) bad(held, 409);
    throw err;
  }
}
/** Sent once more because its answer was lost: the row that says just this already, where a refusal would speak of somebody else. */
const isThere = async (c: Ctx, b: Raw, table: string, row: [string, P][]) =>
  triedSince(b) === null ? null : first<{ id: number }>(c.env.DB, `SELECT * FROM ${table} WHERE ${row.map(([k]) => `${k} IS ?`).join(' AND ')}`, ...row.map(([, v]) => v));

// --- the desk ----------------------------------------------------------------

type CountryDb = Record<'code' | 'name_en' | 'name_uz' | 'name_ru' | 'currency' | 'time_zone' | 'state' | 'list_name' | 'list_url' | 'updated_at', string> & {
  wave: number; list_count: number | null; list_checked_at: string | null; institutions: number; published: number; active: number; ready: number; programs: number; confirmed: number; drafts: number; watching: number;
};
const countries = async (db: D1Database, where = '1 = 1', ...p: P[]): Promise<DataCountry[]> =>
  (await all<CountryDb>(
    db,
    `SELECT c.*, count(i.id) AS institutions, count(i.id) FILTER (WHERE i.state = 'published') AS published, coalesce(sum(i.active), 0) AS active, coalesce(sum(i.programs), 0) AS programs,
            count(i.id) FILTER (WHERE ${READY('i')}) AS ready,
            coalesce(sum(i.confirmed), 0) AS confirmed, coalesce(sum(i.drafts), 0) + (SELECT count(*) FROM country_visa_rules v WHERE v.country = c.code AND v.state = 'draft') AS drafts,
            (SELECT count(*) FROM country_watch w WHERE w.country = c.code) AS watching
       FROM countries c LEFT JOIN institutions i ON i.country = c.code WHERE ${where} GROUP BY c.code ORDER BY c.wave, c.name_en`,
    ...p,
  )).map((r) => ({
    code: r.code, name: { uz: r.name_uz, ru: r.name_ru, en: r.name_en }, currency: r.currency as DataCountry['currency'], zone: r.time_zone, wave: r.wave, state: r.state as DataCountry['state'],
    list: { name: r.list_name, url: r.list_url, count: r.list_count, at: r.list_checked_at }, institutions: r.institutions, published: r.published, active: r.active, ready: r.ready, programs: r.programs, confirmed: r.confirmed,
    drafts: r.drafts, watching: r.watching, updated_at: r.updated_at,
  }));

app.get('/', async (c) => {
  const [list, queue] = await Promise.all([countries(c.env.DB), queueStmt(c.env.DB).first<DataDesk['queue']>()]);
  return c.json({ countries: list, queue: queue! } satisfies DataDesk);
});

/** So many institutions come up at once, the most urgent ones; the next follow when these are done. */
const AT_ONCE = 20;
app.get('/queue', async (c) => {
  const db = c.env.DB;
  const old = c.req.query('kind') === 'old';
  const country = c.req.query('country') ?? '';
  // The plus keeps SQLite from going through everything in this state, of whichever institution.
  const rows = (from: string, country: string, where: string, of?: 'country') =>
    `SELECT i.id, i.slug, i.name, ${country} AS country, f.source_id, s.url, s.title, s.kind, count(*) AS rows, min(f.checked_at) AS checked_at
       FROM ${from} LEFT JOIN sources s ON s.id = f.source_id WHERE ${old ? OLD('+f', of) : `+f.state = 'draft'`} AND ${where} GROUP BY i.id, 4, f.source_id`;
  const list = await all<{ id: number | null; slug: string; name: string; country: string; source_id: number | null; url: string; title: string; kind: 'official'; rows: number; checked_at: string | null }>(
    db,
    `SELECT * FROM (${rows(
      `${FACTS} f JOIN institutions i ON i.id = f.institution_id`, 'i.country',
      `f.institution_id IN (SELECT id FROM institutions WHERE ${old ? 'old' : 'drafts'} > 0 AND (?1 = '' OR country = ?1) ORDER BY ${old ? 'checked_at, ' : ''}country, name LIMIT ${AT_ONCE})`,
    )} UNION ALL ${rows('country_visa_rules f LEFT JOIN institutions i ON 0', 'f.country', `(?1 = '' OR f.country = ?1)`, 'country')})
      ORDER BY ${old ? 'checked_at, ' : ''}country, name, source_id LIMIT 500`,
    country,
  );
  return c.json({
    groups: list.map((r): DataGroup => ({
      institution: r.id ? { id: r.id, slug: r.slug, name: r.name, country: r.country } : null, country: r.country, source: r.source_id ? { id: r.source_id, url: r.url, title: r.title, kind: r.kind } : null,
      rows: r.rows, checked_at: r.checked_at,
    })),
  });
});

const LINES = 100;
app.get('/log', async (c) => {
  const q = (k: string) => c.req.query(k) ?? '';
  const where = [q('institution') && 'l.institution_id = ?', q('country') && 'l.country = ?', q('before') && 'l.id < ?'].filter(Boolean).join(' AND ');
  const rows = await all<Omit<DataLine, 'source' | 'institution' | 'program' | 'before' | 'after'> & { institution_id: number | null; institution: string | null; program: string | null; url: string | null; title: string | null; before: string | null; after: string | null }>(
    c.env.DB,
    `SELECT l.id, l.at, u.name AS "by", l.action, l.table_name AS "table", l.row_id, l.country, i.id AS institution_id, i.name AS institution, p.name AS program, l.note, ${['before', 'after'].map((k) => `CASE WHEN length(l.${k}) < 20000 THEN l.${k} END AS ${k}`).join(', ')}, s.url, s.title
       FROM verification_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN institutions i ON i.id = l.institution_id LEFT JOIN sources s ON s.id = l.source_id
         LEFT JOIN programs p ON p.institution_id = l.institution_id AND p.code = l.note AND p.replaces_id IS NULL ${where && `WHERE ${where}`} ORDER BY l.id DESC LIMIT ${LINES + 1}`,
    ...[q('institution') && idOf(q('institution')), q('country'), q('before') && idOf(q('before'))].filter(Boolean) as P[],
  );
  return c.json({
    lines: rows.slice(0, LINES).map(({ institution_id, institution, program, url, title, before, after, ...r }): DataLine => ({
      ...r, institution: institution_id ? { id: institution_id, name: institution ?? '' } : null, program: parse<Text3 | null>(program, null), source: url ? { url, title: title ?? '' } : null, before: parse<FactRow | null>(before, null), after: parse<FactRow | null>(after, null),
    })),
    more: rows.length > LINES,
  });
});

// --- countries -----------------------------------------------------------------

app.get('/countries/:code', async (c) => {
  const [[country], { facts, sources }] = await Promise.all([countries(c.env.DB, 'c.code = ?', c.req.param('code')), visaOf(c.env.DB, c.req.param('code'), c.get('user').id)]);
  if (!country) return bad('not_found', 404);
  return c.json({ country, visa: facts, sources });
});

const zoneOf = (v: unknown) => {
  const zone = need(v, 'zone', 60);
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return zone;
  } catch {
    return bad('invalid:zone');
  }
};
const FIELDS: Record<string, (v: unknown) => P> = {
  name_en: (v) => need(v, 'name_en', 80), name_uz: (v) => need(v, 'name_uz', 80), name_ru: (v) => need(v, 'name_ru', 80),
  currency: (v) => ((CURRENCIES as readonly unknown[]).includes(v) ? (v as string) : bad('invalid:currency')), time_zone: zoneOf,
  wave: (v) => (Number.isInteger(v) && (v as number) > 0 && (v as number) < 100 ? (v as number) : bad('invalid:wave')),
  state: (v) => (['soon', 'open', 'hidden'].includes(v as string) ? (v as string) : bad('invalid:state')),
  list_name: (v) => text(v, 200), list_url: (v) => link(v, 'list_url'),
  list_count: (v) => (v === null || v === '' ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100_000 ? (v as number) : bad('invalid:list_count')),
};
const pick = (b: Raw): [string, P][] => {
  const input: Raw = 'zone' in b ? { ...b, time_zone: b.zone } : b;
  return Object.entries(FIELDS).filter(([k]) => input[k] !== undefined).map(([k, clean]) => [k, clean(input[k])]);
};

app.post('/countries', adminOnly, async (c) => {
  const b = await body(c);
  const code = need(b.code, 'code', 2).toUpperCase();
  if (!CITIZENSHIPS.includes(code)) bad('invalid:code');
  const values = Object.fromEntries(pick({ wave: 9, state: 'soon', name_en: '', name_uz: '', name_ru: '', currency: '', zone: '', ...b }));
  if (await isThere(c, b, 'countries', [['code', code], ...Object.entries(values)])) return c.json({ ok: true });
  if (await first(c.env.DB, 'SELECT 1 FROM countries WHERE code = ?', code)) bad('country_twice', 409);
  const keys = Object.keys(values);
  await together(c, [
    stmt(c.env.DB, `INSERT INTO countries (code, ${keys.join(', ')}) VALUES (?, ${keys.map(() => '?').join(', ')})`, code, ...Object.values(values)),
    ...logLines(c, [{ action: 'create', table: 'countries', country: code, after: values }]),
  ]);
  return c.json({ ok: true });
});

/** To whoever waits for a country: it is open and there is an institution to see. Then they wait no longer: should it close once more, they can ask again. */
const openedFor = (db: D1Database, code: string) => [
  noticesFor(
    db,
    {
      kind: 'country_open', params: `'name', CASE u.lang WHEN 'uz' THEN k.name_uz WHEN 'ru' THEN k.name_ru ELSE k.name_en END`, link: `'/study?country=' || k.code`, once: `k.code || ':' || u.id || ':' || w.created_at`,
      from: `country_watch w JOIN countries k ON k.code = w.country AND k.state = 'open' JOIN users u ON u.id = w.user_id AND u.active = 1
        WHERE w.country = ? AND EXISTS (SELECT 1 FROM institutions i WHERE i.country = k.code AND i.active = 1)`,
    },
    code,
  ),
  stmt(db, 'DELETE FROM country_watch WHERE country = ?1 AND EXISTS (SELECT 1 FROM institutions WHERE country = ?1 AND active = 1)', code),
];
/** The same once an institution there may have become visible. */
async function tellOpened(c: Ctx, code: string) {
  const [told] = await c.env.DB.batch<{ user_id: number }>(openedFor(c.env.DB, code));
  if (told.results.length) await deliver(c, told.results.map((r) => r.user_id));
}

app.patch('/countries/:code', adminOnly, async (c) => {
  const db = c.env.DB;
  const code = c.req.param('code') ?? '';
  const b = await body(c);
  const now = await first<CountryDb>(db, 'SELECT * FROM countries WHERE code = ?', code);
  if (!now) return bad('not_found', 404);
  const was = need(b.was, 'was', 30);
  const values = pick(b);
  if (was !== now.updated_at) return (await isThere(c, b, 'countries', [['code', code], ...values])) ? c.json({ ok: true }) : bad('changed', 409);
  if (!values.length) return c.json({ ok: true });
  const listed = values.some(([k]) => k.startsWith('list_'));
  const turns = values.find(([k, v]) => k === 'state' && v !== now.state);
  const opens = turns?.[1] === 'open';
  const done = await together(c, [
    stopWhen(db, '(SELECT updated_at FROM countries WHERE code = ?) IS NOT ?', code, was),
    stmt(
      db, `UPDATE countries SET ${values.map(([k]) => `${k} = ?`).join(', ')}, updated_at = ${LATER}${listed ? ', list_checked_at = ?, list_checked_by = ?' : ''} WHERE code = ?`,
      ...values.map(([, v]) => v), ...(listed ? [tashkentToday(), c.get('user').id] : []), code,
    ),
    activeStmt(db, 'country = ?', code),
    ...logLines(c, [{ action: 'edit', table: 'countries', country: code, before: Object.fromEntries(values.map(([k]) => [k, (now as unknown as Record<string, P>)[k]])), after: Object.fromEntries(values) }]),
    ...(opens ? openedFor(db, code) : []),
  ]);
  if (opens) await deliver(c, (done.at(-2)!.results as { user_id: number }[]).map((r) => r.user_id));
  if (turns) await follow(c);
  return c.json({ ok: true });
});

// --- institutions -----------------------------------------------------------------

app.get('/institutions', async (c) => c.json({ institutions: await placesOf(c.env.DB, c.req.query('country') ?? '') }));

const REPORT = `SELECT r.id, r.institution_id, i.slug, i.name, r.program_code AS program, p.name AS program_name, r.part, r.text, s.name AS student, r.state, r.answer, r.answered_at, a.name AS answered_by, r.created_at
  FROM reports r JOIN institutions i ON i.id = r.institution_id LEFT JOIN users s ON s.id = r.user_id LEFT JOIN users a ON a.id = r.answered_by LEFT JOIN programs p ON p.institution_id = r.institution_id AND p.code = r.program_code AND p.replaces_id IS NULL`;
const reportsOf = async (db: D1Database, tail: string, ...p: P[]): Promise<DataReport[]> =>
  (await all<Omit<DataReport, 'institution' | 'program_name'> & { institution_id: number; slug: string; name: string; program_name: string | null }>(db, `${REPORT} ${tail}`, ...p)).map(
    ({ institution_id, slug, name, program_name, ...r }) => ({ ...r, program_name: parse<Text3 | null>(program_name, null), institution: { id: institution_id, slug, name } }),
  );

app.get('/institutions/:id', async (c) => {
  const id = paramId(c);
  const reports = await reportsOf(c.env.DB, `WHERE r.institution_id = ? AND r.state = 'open' ORDER BY r.id`, id);
  return c.json((await detail(c.env.DB, id, c.get('user').id, reports)) ?? bad('not_found', 404));
});
app.get('/institutions/:id/rows', async (c) => c.json((await rowsOf(c.env.DB, paramId(c))) ?? bad('not_found', 404)));
app.get('/institutions/:id/file', async (c) => {
  const w = await whole(c.env.DB, paramId(c));
  if (!w) return bad('not_found', 404);
  return c.body(`${JSON.stringify(draftFile(w), null, 1)}\n`, 200, { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${w.record.institution.slug}.json"` });
});

/** The fields of an institution that were sent, cleaned; the others from what is there. */
function placeRow(b: Raw, now?: Raw): [string, P][] {
  const { row, problems } = cleanInstitution({ ...now, ...Object.fromEntries(Object.entries(b).filter(([k]) => k in INSTITUTION_FIELDS)) });
  if (problems.length) badWith('invalid_fact', 400, { problems });
  return Object.entries(row).map(([k, v]) => [k, v !== null && typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v]);
}
app.post('/institutions', async (c) => {
  const b = await body(c);
  const row = placeRow(b);
  const there = await isThere(c, b, 'institutions', row);
  if (there) return c.json({ id: there.id });
  const country = row.find(([k]) => k === 'country')![1];
  if (!(await first(c.env.DB, 'SELECT 1 FROM countries WHERE code = ?', country))) bad('invalid:country');
  const [res] = await together(c, [
    stmt(c.env.DB, `INSERT INTO institutions (${row.map(([k]) => k).join(', ')}) VALUES (${row.map(() => '?').join(', ')})`, ...row.map(([, v]) => v)),
    stmt(c.env.DB, `INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, after) VALUES (?, ?, last_insert_rowid(), 'institutions', last_insert_rowid(), 'create', ?)`, c.get('user').id, country, JSON.stringify(Object.fromEntries(row))),
  ]);
  const id = res.meta.last_row_id;
  await renew(c.env.DB, id);
  return c.json({ id });
});
app.patch('/institutions/:id', async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const b = await body(c);
  const w = await whole(db, id);
  if (!w) return bad('not_found', 404);
  const was = need(b.was, 'was', 30);
  if (was !== w.updated_at) bad('changed', 409);
  const before = Object.fromEntries(placeRow({}, w.record.institution as unknown as Raw));
  const row = placeRow(b, w.record.institution as unknown as Raw).filter(([k, v]) => before[k] !== v);
  // Links to it are out in the world once it has been published, and its country is where it is.
  if (row.some(([k]) => k === 'country' || (k === 'slug' && w.published_at))) bad('fixed_field', 409);
  if (row.length) {
    await together(c, [
      unchanged(db, 'institutions', [{ id, was }]),
      stmt(db, `UPDATE institutions SET ${row.map(([k]) => `${k} = ?`).join(', ')}, rev = rev + 1, updated_at = ${LATER} WHERE id = ?`, ...row.map(([, v]) => v), id),
      ...logLines(c, [{ action: 'edit', table: 'institutions', row_id: id, institution: id, country: w.record.institution.country, before: Object.fromEntries(row.map(([k]) => [k, before[k]])), after: Object.fromEntries(row) }]),
    ]);
    await renew(db, id);
  }
  return c.json({ ok: true });
});
app.post('/institutions/:id/state', adminOnly, async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const { state } = await body(c);
  if (state !== 'published' && state !== 'hidden') bad('invalid:state');
  const w = await whole(db, id);
  if (!w) return bad('not_found', 404);
  const blocks = blocksOf(w);
  if (state === 'published' && blocks.length) badWith('not_ready', 409, { blocks });
  await together(c, [
    stmt(
      db, `UPDATE institutions SET state = ?1, published_at = CASE ?1 WHEN 'published' THEN coalesce(published_at, datetime('now')) ELSE published_at END, published_by = CASE ?1 WHEN 'published' THEN ?2 ELSE published_by END,
              rev = rev + 1, updated_at = ${LATER} WHERE id = ?3 AND state <> ?1`,
      state as string, c.get('user').id, id,
    ),
    // Asked twice, it is done once.
    ...logLines(c, [{ action: state === 'published' ? 'publish' : 'hide', table: 'institutions', row_id: id, institution: id, country: w.record.institution.country }], 'WHERE changes() = 1'),
  ]);
  await renew(db, id);
  await follow(c, id);
  if (state === 'published') await tellOpened(c, w.record.institution.country);
  return c.json({ ok: true });
});
/** Applications hold on to their institution: such a one can only be hidden. */
app.delete('/institutions/:id', adminOnly, async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const w = await whole(db, id);
  if (!w) return bad('not_found', 404);
  const { country, slug } = w.record.institution;
  const { programs, ...rest } = draftFile(w);
  await together(c, [
    // Nobody has worked on it since: what goes is what the log keeps.
    stopWhen(db, '(SELECT rev FROM institutions WHERE id = ?) IS NOT ?', id, w.rev),
    ...logLines(c, [
      { action: 'delete', table: 'institutions', row_id: id, country, before: rest, note: slug }, ...programs.map((before): Line => ({ action: 'delete', table: 'programs', country, before, note: slug })),
    ]),
    stmt(db, 'DELETE FROM institutions WHERE id = ?', id),
  ], 'in_use');
  return c.json({ ok: true });
});

app.post('/import', async (c) => {
  const b = await body(c);
  if (b.by !== 'ai' && b.by !== 'staff') bad('invalid:by');
  return c.json(await importDraft(c, b.file, b.by as 'ai'));
});

// --- the pages facts are taken from --------------------------------------------------

interface SourceDb {
  id: number;
  institution_id: number | null;
  country: string;
  url: string;
  title: string;
  kind: string;
  language: string | null;
}
const needSource = async (c: Ctx, id: number) => (await first<SourceDb>(c.env.DB, 'SELECT * FROM sources WHERE id = ?', id)) ?? bad('not_found', 404);
function sourceRow(b: Raw) {
  const { row, problems } = cleanSource(b);
  if (problems.length) badWith('invalid_fact', 400, { problems });
  return row as Record<string, P>;
}
/** What makes a page this one. */
const cellsOf = (row: Record<string, P>) => (['url', 'title', 'kind', 'language'] as const).map((k): [string, P] => [k, row[k]]);
app.post('/sources', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  const row = sourceRow(b);
  const at = b.institution != null
    ? await first<{ id: number | null; country: string }>(db, 'SELECT id, country FROM institutions WHERE id = ?', idOf(b.institution))
    : await first<{ id: number | null; country: string }>(db, 'SELECT NULL AS id, code AS country FROM countries WHERE code = ?', codeOf(b.country));
  if (!at) return bad('not_found', 404);
  const there = await isThere(c, b, 'sources', [['institution_id', at.id], ['country', at.country], ...cellsOf(row)]);
  if (there) return c.json({ id: there.id });
  const [res] = await together(c, [
    stmt(db, `INSERT INTO sources (institution_id, country, url, title, kind, language, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, at.id, at.country, row.url, row.title, row.kind, row.language, tashkentToday()),
    ...logLines(c, [{ action: 'create', table: 'sources', institution: at.id, country: at.country, after: row }]),
  ]);
  return c.json({ id: res.meta.last_row_id });
});
/** A page has no moment of its last change: here `was` is the page itself, as one has seen it. */
app.patch('/sources/:id', async (c) => {
  const db = c.env.DB;
  const s = await needSource(c, paramId(c));
  const { was, moved, ...b } = await body(c);
  if (!was || typeof was !== 'object') bad('required:was');
  const row = sourceRow({ ...s, ...b });
  if ((['url', 'title', 'kind', 'language'] as const).some((k) => ((was as Raw)[k] ?? null) !== s[k])) return (await isThere(c, b, 'sources', [['id', s.id], ...cellsOf(row)])) ? c.json({ ok: true }) : bad('changed', 409);
  const other = row.url !== s.url || row.kind !== s.kind;
  // What was confirmed was compared with that very page: another page is another source. The same page at a new address stays one, and is compared again.
  const again = moved === true && row.kind === s.kind;
  const used = `EXISTS (SELECT 1 FROM ${s.institution_id ? FACTS : `(SELECT source_id, state FROM country_visa_rules)`} f WHERE f.source_id = ? AND f.state <> 'draft')`;
  if (other && !again && (await first(db, `SELECT 1 WHERE ${used}`, s.id))) bad('source_in_use', 409);
  await change(c, s.institution_id, [
    stopWhen(db, 'NOT EXISTS (SELECT 1 FROM sources WHERE id = ? AND url = ? AND title = ? AND kind = ? AND language IS ?)', s.id, s.url, s.title, s.kind, s.language),
    ...(!other ? [] : !again ? [stopWhen(db, used, s.id)] : FACT_TABLES.map((t) => stmt(db, `UPDATE ${t} SET state = 'outdated' WHERE source_id = ? AND state IN ('confirmed', 'unknown')`, s.id))),
    stmt(db, 'UPDATE sources SET url = ?, title = ?, kind = ?, language = ? WHERE id = ?', row.url, row.title, row.kind, row.language, s.id),
    ...logLines(c, [{ action: 'edit', table: 'sources', row_id: s.id, source: s.id, institution: s.institution_id, country: s.country, before: { url: s.url, title: s.title, kind: s.kind }, after: { url: row.url, title: row.title, kind: row.kind } }]),
    // Students read its title in the head of the catalog.
    ...(s.institution_id ? [] : [stmt(db, `UPDATE countries SET updated_at = ${LATER} WHERE code = ?`, s.country)]),
  ], other && again);
  return c.json({ ok: true });
});
app.delete('/sources/:id', async (c) => {
  const s = await needSource(c, paramId(c));
  await together(c, [
    ...logLines(c, [{ action: 'delete', table: 'sources', institution: s.institution_id, country: s.country, before: { url: s.url, title: s.title, kind: s.kind } }]),
    // One that a fact is taken from stays: the tables refuse.
    stmt(c.env.DB, 'DELETE FROM sources WHERE id = ?', s.id),
  ], 'source_in_use');
  return c.json({ ok: true });
});
/** "I am looking at that page now", at the address it has now: should it get another one, that is another page. */
app.post('/sources/:id/open', async (c) => {
  const s = await needSource(c, paramId(c));
  const row = await first<{ at: string }>(
    c.env.DB, `INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, source_id, note) VALUES (?, ?, ?, 'sources', ?4, 'open', ?4, ?) RETURNING at`,
    c.get('user').id, s.country, s.institution_id, s.id, s.url,
  );
  return c.json({ opened_at: row!.at });
});

// --- facts ------------------------------------------------------------------------

type Loaded = FactDb & { place: number | null; land: string; program: string | null; source_kind: string | null; source_url: string | null; opened: number };
/** Rows of one table with where they belong, and whether I have opened their source within the last day. */
const load = (c: Ctx, table: FactTable, ids: number[]) => {
  const { parent } = spec(table);
  const [where, from] =
    parent === 'country' ? ['NULL AS place, f.country AS land, NULL AS program', '']
    : parent === 'institution' ? ['i.id AS place, i.country AS land, NULL AS program', 'JOIN institutions i ON i.id = f.institution_id']
    : ['i.id AS place, i.country AS land, p.code AS program', 'JOIN programs p ON p.id = f.program_id JOIN institutions i ON i.id = p.institution_id'];
  return stmt(
    c.env.DB,
    `SELECT f.*, NULL AS checker, ${where}, s.kind AS source_kind, s.url AS source_url, EXISTS (SELECT 1 ${LOOK}) AS opened
       FROM ${table} f ${from} LEFT JOIN sources s ON s.id = f.source_id WHERE f.id IN (SELECT value FROM json_each(?2))`,
    c.get('user').id, JSON.stringify(ids),
  );
};
/** Where a row belongs, for its line in the log: a fact of a programme is noted with the programme's code (drafts.ts looks for it). */
const at = (r: Loaded) => ({ institution: r.place, country: r.land, note: r.program ?? '' });
const one = async (c: Ctx, table: FactTable, id: number) => (await load(c, table, [id]).first<Loaded>()) ?? bad('not_found', 404);
/** Applications follow the catalog. Those that go on to another start: their students hear of it right away. */
const follow = (c: Ctx, id?: number) => later(c, refreshDrafts(c.env, id).then((told) => (told.length ? deliver(c, told) : null)));
/** Makes the change and puts the document of the institution together anew. `seen`: it is more than a draft that changes. */
async function change(c: Ctx, place: number | null, list: D1PreparedStatement[], seen = false) {
  const done = await together(c, [...list, ...(place ? [touch(c.env.DB, place)] : [])]);
  const now = place ? await renew(c.env.DB, place) : null;
  if (place && now && seen) {
    await follow(c, place);
    await tellOpened(c, now.whole.record.institution.country);
  }
  return done;
}
function factRow(table: FactTable, v: unknown): FactRow {
  const { row, problems } = cleanFact(table, v);
  if (problems.length) badWith('invalid_fact', 400, { problems });
  return row;
}
/** A page of the same institution (or country); a draft may still be without one. */
async function sourceFor(c: Ctx, v: unknown, place: number | null, land: string): Promise<number | null> {
  if (v == null) return null;
  const s = await needSource(c, idOf(v));
  if (s.institution_id !== place || s.country !== land) bad('invalid:source_id');
  return s.id;
}

app.post('/facts/:table', async (c) => {
  const db = c.env.DB;
  const table = tableOf(c.req.param('table'));
  const b = await body(c);
  const kind = spec(table).parent;
  const parent = kind === 'country' ? codeOf(b.parent) : idOf(b.parent);
  const to = await first<{ place: number | null; land: string }>(
    db,
    kind === 'country' ? 'SELECT NULL AS place, code AS land FROM countries WHERE code = ?'
    : kind === 'institution' ? 'SELECT id AS place, country AS land FROM institutions WHERE id = ?'
    : 'SELECT i.id AS place, i.country AS land FROM programs p JOIN institutions i ON i.id = p.institution_id WHERE p.id = ? AND p.replaces_id IS NULL',
    parent,
  );
  if (!to) return bad('not_found', 404);
  const row = factRow(table, b.row);
  const source = await sourceFor(c, b.source_id, to.place, to.land);
  const cols = [parentOf(table), 'source_id', ...columnsOf(table)];
  const values = [parent, source, ...toColumns(table, row)];
  // Sent twice, it is there once: the second is told the number of the first.
  const same = `SELECT id FROM ${table} WHERE ${cols.map((k, n) => `${k} IS ?${n + 1}`).join(' AND ')} AND replaces_id IS NULL`;
  const [, , there] = await change(c, to.place, [
    stmt(db, `INSERT INTO ${table} (${cols.join(', ')}) SELECT ${cols.map((_, n) => `?${n + 1}`).join(', ')} WHERE NOT EXISTS (${same})`, ...values),
    stmt(
      db, `INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, source_id, after) SELECT ?, ?, ?, ?, last_insert_rowid(), 'create', ?, ? WHERE changes() = 1`,
      c.get('user').id, to.land, to.place, table, source, JSON.stringify(row),
    ),
    stmt(db, same, ...values),
  ]);
  return c.json({ id: (there.results as { id: number }[])[0].id });
});

app.put('/facts/:table/:id', async (c) => {
  const db = c.env.DB;
  const table = tableOf(c.req.param('table'));
  const id = paramId(c);
  const b = await body(c);
  const now = await one(c, table, id);
  const was = need(b.was, 'was', 30);
  const row = factRow(table, b.row);
  const source = await sourceFor(c, b.source_id, now.place, now.land);
  if (was !== now.updated_at) {
    const cells = toColumns(table, row);
    // The row itself, or the change that waits beside it.
    const there = await isThere(c, b, table, [[now.state === 'draft' ? 'id' : 'replaces_id', id], ['source_id', source], ...columnsOf(table).map((k, n): [string, P] => [k, cells[n]])]);
    return there ? c.json({ id: there.id }) : bad('changed', 409);
  }
  const today = tashkentToday();
  const before = factOf(table, now, today).row;
  // Applications and links find a programme by its code.
  if (table === 'programs' && row.code !== before.code && (now.state !== 'draft' || now.replaces_id)) badWith('invalid_fact', 400, { problems: ['code:fixed'] });
  const line = (row_id: number, old = before): Line => ({ action: 'edit', table, row_id, source, before: old, after: row, ...at(now) });
  if (now.state === 'draft') {
    await change(c, now.place, [
      unchanged(db, table, [{ id, was }]), changeRow(db, table, id, row, source), ...(now.replaces_id ? [lift(db, table, [now.replaces_id])] : []), ...logLines(c, [line(id)]),
    ]);
    return c.json({ id });
  }
  // What students see stays as it is until somebody has confirmed the change.
  const waiting = await first<FactDb>(db, `SELECT * FROM ${table} WHERE replaces_id = ?`, id);
  if (waiting) {
    await change(c, now.place, [
      unchanged(db, table, [{ id, was }, { id: waiting.id, was: waiting.updated_at }]), changeRow(db, table, waiting.id, row, source), lift(db, table, [id]), ...logLines(c, [line(waiting.id, factOf(table, waiting, today).row)]),
    ]);
    return c.json({ id: waiting.id });
  }
  if (source === now.source_id && JSON.stringify(toColumns(table, row)) === JSON.stringify(toColumns(table, before))) return c.json({ id });
  const cols = columnsOf(table);
  const parent = parentOf(table);
  const [, res] = await change(c, now.place, [
    unchanged(db, table, [{ id, was }]),
    stmt(db, `INSERT INTO ${table} (${parent}, source_id, replaces_id, ${cols.join(', ')}) VALUES (?, ?, ?, ${cols.map(() => '?').join(', ')})`, now[parent] as P, source, id, ...toColumns(table, row)),
    lift(db, table, [id]),
    ...logLines(c, [line(id)]),
  ]);
  return c.json({ id: res.meta.last_row_id });
});

app.delete('/facts/:table/:id', async (c) => {
  const db = c.env.DB;
  const table = tableOf(c.req.param('table'));
  const id = paramId(c);
  const b = await body(c);
  const now = await one(c, table, id);
  const was = need(b.was, 'was', 30);
  if (was !== now.updated_at) bad('changed', 409);
  if (now.state !== 'draft') {
    // A requirement that disappears lets people through as much as one that is changed.
    if (now.source_id && !now.opened) bad('not_opened', 409);
    if (table === 'programs' && c.get('user').role !== 'admin') bad('forbidden', 403);
  }
  await change(c, now.place, [
    unchanged(db, table, [{ id, was }]),
    // A draft that waited beside it stands for itself from now on; with a programme everything of it goes.
    ...(table === 'programs' ? [stmt(db, 'DELETE FROM programs WHERE replaces_id = ?', id)] : [stmt(db, `UPDATE ${table} SET replaces_id = NULL, updated_at = ${LATER} WHERE replaces_id = ?`, id)]),
    ...(now.replaces_id ? [lift(db, table, [now.replaces_id])] : []),
    stmt(db, `DELETE FROM ${table} WHERE id = ?`, id),
    ...logLines(c, [{ action: 'delete', table, row_id: id, source: now.source_id, before: factOf(table, now, tashkentToday()).row, ...at(now) }]),
  ], now.state !== 'draft');
  return c.json({ ok: true });
});

const MOST = 50;
/** The rows a request is about, those that cannot be done with the reason, and what they all belong to. */
async function asked(c: Ctx, may: (table: FactTable, r: Loaded) => FactsDone['refused'][number]['why'] | null) {
  const { facts } = await body(c);
  if (!Array.isArray(facts) || !facts.length || facts.length > MOST) bad('invalid:facts');
  // Named twice, it is one row.
  const refs = [...new Map((facts as Raw[]).map((f): FactRef => ({ table: tableOf(f?.table), id: idOf(f?.id), was: text(f?.was) })).map((r) => [`${r.table}:${r.id}`, r])).values()];
  const tables = [...new Set(refs.map((r) => r.table))];
  const loaded = await c.env.DB.batch<Loaded>(tables.map((t) => load(c, t, refs.filter((r) => r.table === t).map((r) => r.id))));
  const refused: FactsDone['refused'] = [];
  const good: { ref: FactRef; now: Loaded }[] = [];
  for (const ref of refs) {
    const now = loaded[tables.indexOf(ref.table)].results.find((r) => r.id === ref.id);
    const why = !now ? 'gone' : now.updated_at !== ref.was ? 'changed' : may(ref.table, now);
    if (why) refused.push({ table: ref.table, id: ref.id, why });
    else good.push({ ref, now: now! });
  }
  const places = new Set(good.map(({ now }) => `${now.land}:${now.place}`));
  if (places.size > 1) bad('invalid:facts');
  // A draft takes the place of its row: that one as it was is not meant as well.
  const taken = new Set(good.map(({ ref, now }) => `${ref.table}:${now.replaces_id}`));
  for (const x of good.filter(({ ref }) => taken.has(`${ref.table}:${ref.id}`))) {
    good.splice(good.indexOf(x), 1);
    refused.push({ table: x.ref.table, id: x.ref.id, why: 'changed' });
  }
  return { good, refused, place: good[0]?.now.place ?? null, land: good[0]?.now.land ?? '', tables: tables.filter((t) => good.some((g) => g.ref.table === t)) };
}

app.post('/confirm', async (c) => {
  const db = c.env.DB;
  const today = tashkentToday();
  const { good, refused, place, tables } = await asked(c, (table, r) => {
    const lacks = lacksProof(table, r.source_kind);
    if (lacks) return lacks;
    if (cleanFact(table, factOf(table, r, today).row).problems.length) return 'wrong';
    return r.opened ? null : 'not_opened';
  });
  if (good.length) {
    // Rows a draft wants to take the place of: they get its values and keep their number.
    const replaced = good.filter((g) => g.now.replaces_id);
    const olds = replaced.length
      ? await db.batch<FactDb>(tables.map((t) => stmt(db, `SELECT f.*, NULL AS checker FROM ${t} f WHERE f.id IN (SELECT value FROM json_each(?))`, JSON.stringify(replaced.filter((g) => g.ref.table === t).map((g) => g.now.replaces_id)))))
      : [];
    const old = (g: (typeof good)[number]) => (g.now.replaces_id ? olds[tables.indexOf(g.ref.table)].results.find((r) => r.id === g.now.replaces_id) : undefined);
    await change(c, place, [
      // The pages are the ones that were looked at.
      stopWhen(
        db, `EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN sources s ON s.id = j.value ->> 'id' WHERE s.url IS NOT j.value ->> 'url' OR s.kind IS NOT j.value ->> 'kind')`,
        JSON.stringify([...new Map(good.map(({ now }) => [now.source_id, { id: now.source_id, url: now.source_url, kind: now.source_kind }])).values()]),
      ),
      ...tables.flatMap((t) => {
        const mine = good.filter((g) => g.ref.table === t);
        const moved = JSON.stringify(mine.filter(old).map((g) => g.ref.id));
        const final = JSON.stringify(mine.map((g) => old(g)?.id ?? g.ref.id));
        const cols = [...columnsOf(t), 'source_id', 'drafted_by'];
        return [
          unchanged(db, t, mine.map((g) => g.ref)),
          ...(mine.some(old)
            ? [
                stmt(db, `UPDATE ${t} SET ${cols.map((k) => `${k} = d.${k}`).join(', ')} FROM ${t} AS d WHERE d.replaces_id = ${t}.id AND d.id IN (SELECT value FROM json_each(?))`, moved),
                stmt(db, `DELETE FROM ${t} WHERE id IN (SELECT value FROM json_each(?))`, moved),
              ]
            : []),
          stmt(
            db,
            `UPDATE ${t} SET state = CASE ${columnsOf(t).includes('term') ? `WHEN term <> '' AND term < ?1 THEN 'outdated' ` : ''}WHEN said = 0 THEN 'unknown' ELSE 'confirmed' END, checked_at = ?2, checked_by = ?3, replaces_id = NULL, updated_at = ${LATER}
              WHERE id IN (SELECT value FROM json_each(?4))`,
            today.slice(0, 7), today, c.get('user').id, final,
          ),
        ];
      }),
      ...logLines(c, good.map((g) => {
        const after = factOf(g.ref.table, g.now, today).row;
        const was = old(g) ?? (g.now.state === 'draft' ? undefined : g.now);
        return { action: after.said === false ? 'unknown' : 'confirm', table: g.ref.table, row_id: old(g)?.id ?? g.ref.id, source: g.now.source_id, before: was ? factOf(g.ref.table, was, today).row : null, after, ...at(g.now) };
      })),
    ], true);
  }
  return c.json({ done: good.length, refused } satisfies FactsDone);
});

app.post('/outdate', async (c) => {
  const db = c.env.DB;
  const { good, refused, place, tables } = await asked(c, (_, r) => (r.state === 'draft' ? 'wrong' : null));
  if (good.length) {
    await change(c, place, [
      ...tables.flatMap((t) => {
        const mine = good.filter((g) => g.ref.table === t).map((g) => g.ref);
        return [unchanged(db, t, mine), stmt(db, `UPDATE ${t} SET state = 'outdated', updated_at = ${LATER} WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(mine.map((r) => r.id)))];
      }),
      ...logLines(c, good.map((g) => ({ action: 'outdate', table: g.ref.table, row_id: g.ref.id, source: g.now.source_id, ...at(g.now) }))),
    ], true);
  }
  return c.json({ done: good.length, refused } satisfies FactsDone);
});

// --- what students have found wrong -------------------------------------------------

const REPORTS = 100;
app.get('/reports', async (c) => {
  const done = c.req.query('state') === 'done';
  const rows = await reportsOf(c.env.DB, `WHERE r.state ${done ? '<>' : '='} 'open' ORDER BY ${done ? 'r.answered_at DESC, ' : ''}r.id LIMIT ${REPORTS + 1} OFFSET ?`, (pageOf(c) - 1) * REPORTS);
  return c.json({ reports: rows.slice(0, REPORTS), more: rows.length > REPORTS });
});
app.post('/reports/:id', async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const b = await body(c);
  if (b.state !== 'fixed' && b.state !== 'right') bad('invalid:state');
  const answer = longText(b.answer, 1000);
  if (!answer) bad('required:answer');
  const r = await first<{ user_id: number | null; institution_id: number; country: string; slug: string; name: string; state: string }>(
    db, 'SELECT r.user_id, r.institution_id, r.state, i.country, i.slug, i.name FROM reports r JOIN institutions i ON i.id = r.institution_id WHERE r.id = ?', id,
  );
  if (!r) return bad('not_found', 404);
  if (r.state !== 'open') return (await isThere(c, b, 'reports', [['id', id], ['state', b.state as string], ['answer', answer], ['answered_by', c.get('user').id]])) ? c.json({ ok: true }) : bad('changed', 409);
  await together(c, [
    stopWhen(db, `(SELECT state FROM reports WHERE id = ?) IS NOT 'open'`, id),
    stmt(db, `UPDATE reports SET state = ?, answer = ?, answered_by = ?, answered_at = datetime('now') WHERE id = ?`, b.state as string, answer, c.get('user').id, id),
    ...(r.user_id ? [noticeStmt(db, { to: r.user_id, kind: 'report', params: { uni: r.name, text: answer }, link: `/u/${r.slug}` })] : []),
    ...logLines(c, [{ action: 'answer', table: 'reports', row_id: id, institution: r.institution_id, country: r.country, note: `${b.state}: ${answer}`.slice(0, 300) }]),
  ]);
  if (r.user_id) await deliver(c, [r.user_id]);
  return c.json({ ok: true });
});

export default app;
