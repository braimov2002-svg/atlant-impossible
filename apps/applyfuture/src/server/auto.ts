// What a program has found on the official pages itself (scripts/auto-check.mjs): drafts it agrees with become checked rows,
// marked `auto` and without a name, so that nobody takes them for the work of a person. It never touches what a person has
// confirmed, outdated or hidden, and publishes nothing that the desk would refuse (routes/data.ts).
import { FRESH_MONTHS } from '../shared/catalog';
import { addMonths, isDay, tashkentToday } from '../shared/dates';
import { isCountryDraft, lacksProof, PROGRAM_TABLES, readCountryDraft, readDraft, says, topicOf, type DraftFact, type FactRow, type FactTable } from '../shared/facts';
import type { DataFact, DataSource } from '../shared/types';
import { blocksOf, checkedStmt, LATER, moveStmts, packs, renew, stopWhen, touch, unchanged, visaOf, wasStopped, whole, type Whole } from './catalog';
import { all, first, parse, stmt } from './db';
import { openedFor } from './noticesql';

export interface AutoDone {
  slug: string;
  /** With problems nothing was written. */
  problems: string[];
  /** Rows checked now / that were checked or confirmed before. */
  done: number;
  already: number;
  /** Rows that stay as they are, and why. */
  left: { at: string; why: string }[];
  /** published: just now; blocked: what it lacks (`blocks`); person: somebody of our staff has hidden it. */
  publish: 'published' | 'already' | 'blocked' | 'person' | null;
  blocks: string[];
}

/** One answer for each row of a draft file. */
interface Answers {
  checked_at: string;
  /** Why the row called so cannot be said to be right; '' – it is. null: nobody has looked, or not at as many rows of this name as there are. */
  why: (table: FactTable, program: string | undefined, row: FactRow, among: DraftFact[]) => string | null;
}
const hasCode = (table: FactTable) => (PROGRAM_TABLES as readonly string[]).includes(table);
function answersOf(raw: unknown): { answers: Answers; problems: string[] } {
  const r = (raw ?? {}) as { checked_at?: unknown; rows?: unknown };
  const problems: string[] = [];
  const today = tashkentToday();
  const day = typeof r.checked_at === 'string' && isDay(r.checked_at) ? r.checked_at : '';
  if (!day || day > today) problems.push('checked_at:invalid');
  else if (addMonths(day, FRESH_MONTHS) < today) problems.push('checked_at:old');
  if (!Array.isArray(r.rows)) problems.push('rows:invalid');
  const by = new Map<string, string[]>();
  const nameOf = (table: string, program: unknown, key: unknown) => `${table} ${hasCode(table as FactTable) ? program : ''} ${typeof key === 'string' ? key : JSON.stringify(key)}`;
  for (const x of (Array.isArray(r.rows) ? r.rows : []) as { table: string; program?: string | null; key: unknown; ok: unknown; why?: unknown }[]) {
    const name = nameOf(x?.table, x?.program, x?.key);
    by.set(name, [...(by.get(name) ?? []), x?.ok === true ? '' : `failed: ${typeof x?.why === 'string' && x.why ? x.why : 'no reason given'}`]);
  }
  return {
    problems,
    answers: {
      checked_at: day,
      why: (table, program, row, among) => {
        const key = topicOf(table, row);
        const found = by.get(nameOf(table, program, key)) ?? [];
        // Two rounds for one start have one name: they hold together or not at all.
        return found.find(Boolean) ?? (found.length === among.filter((x) => topicOf(table, x.row) === key).length ? '' : null);
      },
    },
  };
}

interface Turn {
  table: FactTable;
  now: DataFact;
  /** The words and the page that were compared, where the draft still names older ones. */
  fix: { quote: FactRow[string]; source: number } | null;
}
/** Which drafts can be said to be checked, given the rows there are. */
function choose(table: FactTable, program: string | undefined, list: DraftFact[], there: DataFact[], ctx: { sources: Record<string, FactRow>; pages: DataSource[]; answers: Answers; outdated: Set<string> }, out: AutoDone): Turn[] {
  const free = new Set(there);
  return list.flatMap((x): Turn[] => {
    const at = [program, table, topicOf(table, x.row)].filter(Boolean).join(' ');
    const stays = (why: string) => (out.left.push({ at, why }), []);
    const same = [...free].filter((f) => says(table, f.row) === says(table, x.row));
    const f = same.find((y) => y.state !== 'draft') ?? same[0];
    if (f) free.delete(f);
    const why = ctx.answers.why(table, program, x.row, list);
    if (f && f.state !== 'draft') {
      out.already++;
      // It held once and does not any more: nothing is taken back here, but somebody has to hear of it.
      return why && f.auto ? stays(`checked before, now ${why}`) : [];
    }
    if (why !== '') return stays(why ?? 'not checked');
    if (!f) return stays('not in the database with these values');
    const old = there.find((y) => y.id === f.replaces_id);
    if (old && old.state !== 'draft' && !old.auto) return stays('a person has confirmed the row it would replace');
    if (ctx.outdated.has(`${table}:${f.id}`)) return stays('a person has marked it as out of date since');
    const from = ctx.sources[x.source];
    if ((from.seen_at as string) > ctx.answers.checked_at) return stays('its page was read again after the check');
    const page = ctx.pages.find((s) => s.url === from.url);
    if (!page) return stays('its page is not among the sources');
    // What our staff say of a page counts, not what the file does.
    const lacks = lacksProof(table, page.kind);
    if (lacks) return stays(`its page cannot prove it (${lacks})`);
    const other = f.source_id !== page.id || f.row.quote !== x.row.quote;
    if (other && f.drafted_by === 'staff') return stays('a person has written it from other words');
    return [{ table, now: f, fix: other ? { quote: x.row.quote, source: page.id } : null }];
  });
}

/** The line that says a program did it: no name, and the note tells. */
const line = (db: D1Database, w: { id: number | null; country: string }, action: 'confirm' | 'outdate' | 'publish' | 'hide', more: object = {}) =>
  stmt(
    db, 'INSERT INTO verification_log (user_id, country, institution_id, table_name, row_id, action, note) VALUES (NULL, ?1, ?2, ?3, ?2, ?4, ?5)',
    w.country, w.id, w.id === null ? 'countries' : 'institutions', action, JSON.stringify({ by: 'program', ...more }),
  );
const tablesOf = (rows: { table: FactTable }[]) => [...new Set(rows.map((x) => x.table))];
const rowsOf = (w: Pick<Whole, 'accreditations' | 'programs'>): DataFact[] => [...w.accreditations, ...w.programs.flatMap((p) => [p, ...p.facts])];
const refs = (rows: DataFact[]) => rows.map((f) => ({ id: f.id, was: f.updated_at }));

/** Somebody was quicker: look again. */
async function again<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (err) {
      if (!wasStopped(err) || tries === 3) throw err;
    }
  }
}

/** `file`: a draft file, `result`: what the program found when it held it against the pages. */
export const applyAuto = (db: D1Database, file: unknown, result: unknown, publish = false): Promise<AutoDone> => again(async () => {
  const land = isCountryDraft(file);
  const read = land ? readCountryDraft(file) : readDraft(file);
  const { answers, problems } = answersOf(result);
  const slug = 'institution' in read.draft ? (read.draft.institution.slug as string) : read.draft.country;
  const named = (result as { slug?: unknown } | null)?.slug;
  const out: AutoDone = { slug, problems: [...read.problems, ...problems], done: 0, already: 0, left: [], publish: null, blocks: [] };
  if (typeof named !== 'string' || (land ? named.toUpperCase() : named) !== slug) out.problems.push('slug:other');
  if (out.problems.length) return out;

  const known = land ? null : await first<{ id: number; country: string }>(db, 'SELECT id, country FROM institutions WHERE slug = ?', slug);
  const now = known && (await whole(db, known.id));
  if (!land && !now) return { ...out, problems: ['institution:unknown'] };
  const place = { id: known?.id ?? null, country: known?.country ?? slug };
  const visa = land ? await visaOf(db, slug) : null;
  const marked = await all<{ row: string }>(
    db, `SELECT table_name || ':' || row_id AS row FROM verification_log WHERE institution_id IS ? AND country = ? AND action = 'outdate' AND table_name NOT IN ('institutions', 'countries') AND date(at, '+5 hours') >= ?`,
    place.id, place.country, answers.checked_at,
  );
  const ctx = { sources: read.draft.sources, pages: now?.sources ?? visa!.sources, answers, outdated: new Set(marked.map((x) => x.row)) };
  const turns = 'rules' in read.draft
    ? choose('country_visa_rules', undefined, read.draft.rules, visa!.facts, ctx, out)
    : [
        ...choose('accreditations', undefined, read.draft.accreditations, now!.accreditations, ctx, out),
        ...choose('programs', undefined, read.draft.programs, now!.programs, ctx, out),
        ...read.draft.programs.flatMap((p) => {
          const facts = now!.programs.find((x) => x.replaces_id === null && x.row.code === p.row.code)?.facts ?? [];
          return PROGRAM_TABLES.flatMap((t) => choose(t, p.row.code as string, p.facts[t], facts.filter((f) => f.table === t), ctx, out));
        }),
      ];
  out.done = turns.length;
  if (turns.length) {
    await db.batch([
      ...(now ? [stopWhen(db, '(SELECT rev FROM institutions WHERE id = ?) IS NOT ?', now.id, now.rev)] : []),
      ...tablesOf(turns).flatMap((t) => {
        const mine = turns.filter((x) => x.table === t);
        return [
          unchanged(db, t, refs(mine.map((x) => x.now))),
          ...packs(mine.flatMap(({ now: f, fix }) => (fix ? [{ id: f.id, q: fix.quote, s: fix.source }] : []))).map((part) =>
            stmt(db, `UPDATE ${t} SET quote = j.value ->> 'q', source_id = j.value ->> 's' FROM json_each(?) j WHERE ${t}.id = j.value ->> 'id'`, part)),
          ...moveStmts(db, t, mine.flatMap(({ now: f }) => (f.replaces_id === null ? [] : [f.id]))),
          checkedStmt(db, t, mine.map(({ now: f }) => f.replaces_id ?? f.id), answers.checked_at, null),
        ];
      }),
      line(db, place, 'confirm', { rows: turns.length, left: out.left.length, checked_at: answers.checked_at }),
      ...(now ? [touch(db, now.id)] : []),
    ]);
    if (now) await renew(db, now.id);
  }
  if (publish && now) Object.assign(out, await publishes(db, now.id));
  return out;
});

/** Published by the rules of the desk. What somebody of our staff has hidden stays hidden; what `undoAuto` has hidden may come back. */
async function publishes(db: D1Database, id: number): Promise<Pick<AutoDone, 'publish' | 'blocks'>> {
  const w = (await whole(db, id))!;
  if (w.state === 'published') return { publish: 'already', blocks: [] };
  const blocks: string[] = blocksOf(w);
  // The desk lets a person publish a programme that is out of date; a program does not.
  if (!blocks.includes('programs') && !w.programs.some((p) => p.replaces_id === null && p.state === 'confirmed' && p.row.said !== false)) blocks.push('programs');
  if (blocks.length) return { publish: 'blocked', blocks };
  const last = await first<{ note: string }>(db, `SELECT note FROM verification_log WHERE institution_id = ? AND table_name = 'institutions' AND action = 'hide' ORDER BY id DESC LIMIT 1`, id);
  if (w.state === 'hidden' && parse<{ by?: string }>(last?.note ?? '', {}).by !== 'program') return { publish: 'person', blocks: [] };
  const { country } = w.record.institution;
  await db.batch([
    stopWhen(db, '(SELECT rev FROM institutions WHERE id = ?) IS NOT ?', id, w.rev),
    stmt(db, `UPDATE institutions SET state = 'published', published_at = coalesce(published_at, datetime('now')), published_by = NULL WHERE id = ?`, id),
    touch(db, id),
    line(db, { id, country }, 'publish'),
  ]);
  await renew(db, id);
  await db.batch(openedFor(db, country));
  return { publish: 'published', blocks: [] };
}

export interface Undone {
  slug: string;
  problems: string[];
  /** Rows that are drafts again. */
  rows: number;
  hidden: boolean;
}
/** Rows a program has checked are drafts again; nothing left to hold the institution up: it is hidden. `slug`: also the code of a country, for its visa rules. */
export const undoAuto = (db: D1Database, slug: string): Promise<Undone> => again(async () => {
  const known = await first<{ id: number }>(db, 'SELECT id FROM institutions WHERE slug = ?', slug);
  const now = known && (await whole(db, known.id));
  const country = now ? now.record.institution.country : slug.toUpperCase();
  if (!now && !(await first(db, 'SELECT 1 FROM countries WHERE code = ?', country))) return { slug, problems: ['slug:unknown'], rows: 0, hidden: false };
  const there = now ? rowsOf(now) : (await visaOf(db, country)).facts;
  const mine = there.filter((f) => f.auto);
  if (!mine.length) return { slug, problems: [], rows: 0, hidden: false };
  const key = (table: FactTable, id: number | null) => `${table}:${id}`;
  const ids = new Set(mine.map((f) => key(f.table, f.id)));
  // Two drafts of one row would be one too many: the newer one is left.
  const beside = there.filter((f) => ids.has(key(f.table, f.replaces_id)));
  const back = <T extends DataFact>(f: T): T => (f.auto ? { ...f, state: 'draft' } : f);
  const hidden = now?.state === 'published' && blocksOf({ accreditations: now.accreditations.map(back), programs: now.programs.map(back) }).length > 0;
  const place = { id: now?.id ?? null, country };
  await db.batch([
    ...(now ? [stopWhen(db, '(SELECT rev FROM institutions WHERE id = ?) IS NOT ?', now.id, now.rev)] : []),
    ...tablesOf(mine).flatMap((t) => {
      const rows = mine.filter((f) => f.table === t);
      const news = beside.filter((f) => f.table === t);
      return [
        unchanged(db, t, refs([...rows, ...news])),
        ...moveStmts(db, t, news.map((f) => f.id)),
        stmt(db, `UPDATE ${t} SET state = 'draft', auto = 0, checked_at = NULL, checked_by = NULL, updated_at = ${LATER} WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(rows.map((f) => f.id))),
      ];
    }),
    line(db, place, 'outdate', { rows: mine.length }),
    ...(hidden ? [stmt(db, `UPDATE institutions SET state = 'hidden' WHERE id = ?`, now!.id), line(db, place, 'hide')] : []),
    ...(now ? [touch(db, now.id)] : []),
  ]);
  if (now) await renew(db, now.id);
  return { slug, problems: [], rows: mine.length, hidden };
});
