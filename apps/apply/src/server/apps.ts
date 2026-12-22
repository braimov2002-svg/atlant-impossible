// The heart of applications, used by several routes: how an application looks in a
// list and in full, how it moves from one status to the next, and what a changed
// document does to it.
import type { Program, University } from '../shared/catalog';
import { blockers, matchNeeds, mergeItems, needsOf, progress, type DocLike, type Item, type Need } from '../shared/checklist';
import { addDays, addWorkDays, tashkentToday } from '../shared/dates';
import { aimFor, closeOf, intakeOf, openIntakes, sendByOf, type Rules } from '../shared/match';
import { missingFor } from '../shared/profile';
import { stations, turnOf, type Status } from '../shared/status';
import type { AppDetail, AppEvent, AppRow, Needed, SendBlock, UniBrief } from '../shared/types';
import type { ApplicationDb } from './access';
import { all, bad, parse, stmt, type Bindings, type Ctx, type P, type User } from './db';
import { lettersFor } from './letters';
import { deliver, noticeStmt, type NewNotice } from './notices';
import { readProfile, readStudies } from './profiles';
import { getSettings } from './settings';

/** The student still works on it: their current documents count, not the ones once sent. */
const OPEN: Status[] = ['draft', 'fix'];
/** Still in our hands: a better version of a document is taken at once. */
const OURS = `('submitted', 'preparing', 'fix')`;

export const briefOf = (id: number, u: University): UniBrief => ({ id, slug: u.slug, name: u.name, name_local: u.name_local ?? '', country: u.country, city: u.city });
export const programOf = (u: University | null | undefined, code: string) => u?.programs.find((p) => p.code === code) ?? null;

/** What follows from the chosen start: closing day, our own last day, expected answer. */
export function datesOf(program: Program, term: string, rules: Rules, today = tashkentToday()) {
  const intake = intakeOf(program, term, today, rules);
  const close = closeOf(intake, today);
  return {
    intake,
    close_on: close,
    close_sure: !!close && !!intake?.sure,
    send_by: sendByOf(close, rules),
    expected_on: intake?.result ?? (close && program.result_weeks ? addDays(close, program.result_weeks * 7) : null),
  };
}

type Row = ApplicationDb & { student: string; keeper: string | null; live: string | null; website: string | null };
interface Loaded {
  app: Row;
  row: AppRow;
  program: Program;
  needs: Need[];
  items: Item[];
  /** A draft whose programme has left the catalog. */
  gone: boolean;
  rules: Rules;
}

const chunks = <T>(list: T[], size = 90) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/** SELECT … WHERE x IN (…) for any number of ids: D1 takes at most 100 values at once. */
async function byIds<T>(db: D1Database, ids: number[], sql: (marks: string) => string) {
  const out: T[] = [];
  for (const part of chunks([...new Set(ids)])) out.push(...(await all<T>(db, sql(part.map(() => '?').join()), ...part)));
  return out;
}

const DOC = 'd.id, d.type, d.part, d.lang, d.status, d.reason, d.expires_on';

async function load(env: Bindings, me: Pick<User, 'id' | 'role'>, where: string, params: P[], tail = ''): Promise<Loaded[]> {
  const db = env.DB;
  const today = tashkentToday();
  const apps = await all<Row>(
    db,
    // A draft follows the catalog; what was sent keeps its own copy of the programme.
    `SELECT a.*, u.name AS student, s.name AS keeper, json_extract(n.data, '$.website') AS website,
            CASE WHEN a.status = 'draft' AND n.active = 1 THEN n.data END AS live
       FROM applications a
       JOIN users u ON u.id = a.user_id
       JOIN universities n ON n.id = a.university_id
       LEFT JOIN users s ON s.id = a.staff_id
      WHERE ${where} ${tail}`,
    ...params,
  );
  if (!apps.length) return [];
  const working = apps.filter((a) => OPEN.includes(a.status));
  const drafts = apps.filter((a) => a.status === 'draft');
  const ids = apps.map((a) => a.id);
  const [settings, studies, current, used, steps] = await Promise.all([
    getSettings(db),
    readStudies(db, drafts.map((a) => a.user_id)),
    byIds<DocLike & { user_id: number }>(db, working.map((a) => a.user_id), (m) => `SELECT d.user_id, ${DOC} FROM documents d WHERE d.replaced_by IS NULL AND d.user_id IN (${m}) ORDER BY d.id`),
    byIds<DocLike & { application_id: number }>(
      db, apps.filter((a) => !OPEN.includes(a.status)).map((a) => a.id),
      (m) => `SELECT ad.application_id, ${DOC} FROM application_docs ad JOIN documents d ON d.id = ad.document_id WHERE ad.replaced_at IS NULL AND ad.application_id IN (${m}) ORDER BY d.id`,
    ),
    byIds<{ application_id: number; status: Status; at: string }>(db, ids, (m) => `SELECT application_id, status, max(created_at) AS at FROM events WHERE kind = 'status' AND application_id IN (${m}) GROUP BY application_id, status`),
  ]);

  return apps.map((app) => {
    const u = parse<University | null>(app.live, null);
    const live = programOf(u, app.program_code);
    const draft = app.status === 'draft';
    const program = (draft && live) || parse<Program>(app.program, {} as Program);
    const university = draft && u ? briefOf(app.university_id, u) : { ...parse<UniBrief>(app.uni, {} as UniBrief), id: app.university_id };
    // Of an erased student only the numbers are left: no needs, no profile.
    const needs = parse<Need[] | null>(app.needs, null) ?? (draft ? needsOf(program, studies.get(app.user_id)!) : []);
    const docs = OPEN.includes(app.status) ? current.filter((d) => d.user_id === app.user_id) : used.filter((d) => d.application_id === app.id);
    const items = matchNeeds(needs, docs, today);
    // Back with the student while its round closed: the next round for the same start, if there is one.
    const missed = app.status === 'fix' && !app.sent_at && !!app.close_on && app.close_on < today;
    const dates = draft || missed ? datesOf(program, app.term, settings.rules, today) : app;
    const due =
      app.status === 'submitted' && app.check_due ? { what: 'check' as const, on: app.check_due }
      : app.status === 'preparing' && app.send_due ? { what: 'send' as const, on: app.send_due }
      : null;
    const row: AppRow = {
      id: app.id,
      status: app.status,
      turn: turnOf(app.status),
      university,
      program: { code: app.program_code, level: program.level, name: program.name },
      term: app.term,
      major: app.major,
      close_on: dates.close_on,
      close_sure: !!dates.close_sure,
      send_by: dates.send_by,
      expected_on: dates.expected_on,
      interview_at: app.interview_at,
      offer_until: app.offer_until,
      docs: progress(items),
      line: stations({
        status: app.status,
        dates: { draft: app.created_at, ...Object.fromEntries(steps.filter((s) => s.application_id === app.id).map((s) => [s.status, s.at])) },
        originals: needs.some((n) => n.original),
        interview: program.interview,
        check_due: app.check_due,
        send_due: app.send_due,
        expected: dates.expected_on,
        interview_at: app.interview_at,
      }),
      staff: app.staff_id ? { id: app.staff_id, name: app.keeper ?? '' } : null,
      created_at: app.created_at,
      submitted_at: app.submitted_at,
      updated_at: app.updated_at,
      ...(me.role === 'student' ? {} : { student: { id: app.user_id, name: app.student }, due: due && { ...due, late: due.on < today } }),
    };
    return { app, row, program, needs, items, gone: draft && !live, rules: settings.rules };
  });
}

/** Applications ready for a list. `where` speaks of `a` (applications) and `u` (its student). */
export const appRows = async (env: Bindings, me: Pick<User, 'id' | 'role'>, where: string, params: P[] = [], tail = 'ORDER BY a.updated_at DESC LIMIT 200'): Promise<AppRow[]> =>
  (await load(env, me, where, params, tail)).map((x) => x.row);

/** The papers all open applications of a student ask for, each once. */
export async function neededBy(env: Bindings, me: Pick<User, 'id' | 'role'>): Promise<Needed[]> {
  const open = await load(env, me, `a.user_id = ? AND a.status IN ('draft', 'fix')`, [me.id], 'ORDER BY a.send_by IS NULL, a.send_by, a.id');
  return mergeItems(open.filter((x) => !x.gone).map(({ row, items }) => ({ from: { id: row.id, university: row.university, send_by: row.send_by }, items })));
}

/** One application in full, and what the server itself needs to send it. The caller has checked who is asking. */
export async function appDetail(env: Bindings, me: User, id: number): Promise<{ detail: AppDetail; app: ApplicationDb; needs: Need[]; profile: Awaited<ReturnType<typeof readProfile>>['profile'] | null }> {
  const db = env.DB;
  const [x] = await load(env, me, 'a.id = ?', [id]);
  if (!x) return bad('not_found', 404);
  const { app, row, program, items } = x;
  const today = tashkentToday();
  const working = OPEN.includes(app.status);
  const [person, letters, events, inbox] = await Promise.all([
    working ? readProfile(env, app.user_id) : null,
    lettersFor(env, id),
    all<Omit<AppEvent, 'at' | 'by' | 'public' | 'unusual'> & { created_at: string; user_id: number | null; who: string | null; public: number; unusual: number }>(
      db, 'SELECT e.id, e.kind, e.status, e.unusual, e.doc, e.note, e.public, e.created_at, e.user_id, w.name AS who FROM events e LEFT JOIN users w ON w.id = e.user_id WHERE e.application_id = ? ORDER BY e.id', id,
    ),
    db.prepare('SELECT inbox FROM users WHERE id = ?').bind(app.user_id).first<string>('inbox'),
  ]);
  const missing = person ? missingFor(person.profile, { level: program.level, country: row.university.country }) : [];

  const blocks: SendBlock[] = [];
  if (x.gone) blocks.push('program_gone');
  else if (working) {
    if (app.status === 'draft' && program.intakes.length && !program.intakes.some((i) => i.term === app.term)) blocks.push('no_intake');
    // Once it has been at the university, a fix is not stopped by the closing day.
    else if (row.close_on && row.close_on < today && !app.sent_at) blocks.push('closed');
    if (blockers(items).length) blocks.push('documents');
    if (missing.length) blocks.push('profile');
  }

  const mine = me.role === 'student';
  const detail: AppDetail = {
    ...row,
    full_program: program,
    website: x.app.website ?? '',
    items,
    missing,
    blocks,
    intakes:
      app.status === 'draft'
        ? openIntakes(program, today, x.rules).filter((i) => i.term !== app.term).map((i) => ({ term: i.term, close: i.close ?? null, sure: i.sure }))
        : [],
    student_note: app.student_note,
    portal:
      app.portal_url || app.portal_login || app.app_number || app.portal_secret
        ? { url: app.portal_url, login: app.portal_login, number: app.app_number, has_password: !!app.portal_secret }
        : null,
    post: app.courier || app.tracking ? { courier: app.courier, tracking: app.tracking } : null,
    interview_place: app.interview_place,
    events: events
      // The student sees every step; a private note under it stays with us.
      .filter((e) => !mine || e.public || e.kind === 'status')
      .map((e) => ({
        id: e.id, at: e.created_at, kind: e.kind, status: e.status, unusual: !!e.unusual, doc: e.doc, note: mine && !e.public ? '' : e.note, public: !!e.public,
        by: e.user_id ? { id: e.user_id, name: e.who ?? '' } : null,
      })),
    // Our guess at what a letter means is for our staff to confirm.
    letters: mine ? letters.map((l) => ({ ...l, suggested: null })) : letters,
    inbox: inbox && env.INBOX_DOMAIN ? `${inbox}@${env.INBOX_DOMAIN}` : null,
  };
  return { detail, app, needs: x.needs, profile: person?.profile ?? null };
}

/** Column names and values for an UPDATE. */
export type Fields = Partial<Record<keyof ApplicationDb, P>>;
/** Whoever has left the team in the meantime keeps nothing: such an application is open to all of our staff. */
const KEEPER = `(SELECT id FROM users WHERE id = ? AND active = 1 AND role IN ('staff', 'admin'))`;
export const setSql = (set: Fields) => Object.keys(set).map((k) => `${k} = ${k === 'staff_id' ? KEEPER : '?'}`).join(', ');

/**
 * Moves an application to another status: the change, its line in the history, whatever
 * belongs to it and the notifications happen together or not at all. When somebody else
 * was faster, nothing happens and the answer is 409 `changed`.
 */
export async function move(
  c: Ctx, app: Pick<ApplicationDb, 'id' | 'status'>, to: Status,
  o: { set?: Fields; note?: string; public?: boolean; unusual?: boolean; more?: D1PreparedStatement[]; notices?: NewNotice[] } = {},
) {
  const db = c.env.DB;
  const set = o.set ?? {};
  try {
    await db.batch([
      stmt(db, `UPDATE applications SET status = ?, updated_at = datetime('now')${Object.keys(set).length ? `, ${setSql(set)}` : ''} WHERE id = ? AND status = ?`, to, ...Object.values(set), app.id, app.status),
      // No row changed: application_id becomes NULL, which the table refuses, and the whole batch is undone.
      stmt(
        db, `INSERT INTO events (application_id, user_id, kind, status, unusual, note, public) SELECT CASE WHEN changes() = 1 THEN ? END, ?, 'status', ?, ?, ?, ?`,
        app.id, c.get('user').id, to, o.unusual ? 1 : 0, o.note ?? '', o.public === false ? 0 : 1,
      ),
      ...(o.more ?? []),
      ...(o.notices ?? []).map((n) => noticeStmt(db, n)),
    ]);
  } catch (err) {
    const msg = String(err);
    if (/NOT NULL constraint failed: (events\.application_id|application_docs\.document_id)/.test(msg)) bad('changed', 409);
    if (/UNIQUE constraint failed: applications\./.test(msg)) bad('duplicate', 409);
    throw err;
  }
  if (o.notices?.length) await deliver(c, o.notices.map((n) => n.to));
}

/**
 * Writes which document stands at which line; the ones they replace stay on record. When one
 * of them has just been deleted, replaced or rejected, the whole batch is undone (see `move`).
 */
export function useDocs(db: D1Database, applicationId: number, items: Item[]): D1PreparedStatement[] {
  const now = JSON.stringify(Object.fromEntries(items.filter((i) => i.doc_id).map((i) => [i.key, i.doc_id])));
  return [
    // document_id becomes NULL, which the table refuses.
    stmt(
      db,
      `INSERT INTO application_docs (application_id, key, document_id) SELECT ?1, j.key, NULL FROM json_each(?2) j
        WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.id = j.value AND d.replaced_by IS NULL AND d.status != 'rejected')`,
      applicationId, now,
    ),
    stmt(
      db,
      `UPDATE application_docs SET replaced_at = datetime('now') WHERE application_id = ? AND replaced_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM json_each(?) j WHERE j.key = application_docs.key AND j.value = application_docs.document_id)`,
      applicationId, now,
    ),
    stmt(
      db,
      `INSERT INTO application_docs (application_id, key, document_id) SELECT ?1, j.key, j.value FROM json_each(?2) j
        WHERE NOT EXISTS (SELECT 1 FROM application_docs d WHERE d.application_id = ?1 AND d.key = j.key AND d.replaced_at IS NULL)`,
      applicationId, now,
    ),
  ];
}

/**
 * Our staff rejected a document: applications not yet at the university that use it go
 * back to the student («Tuzatish kerak»). Answers the statements for the caller's batch
 * and people to `deliver` to besides the student, whom the caller tells about the document.
 */
export async function docRejected(c: Ctx, doc: { id: number; user_id: number; type: string; reason: string }): Promise<{ stmts: D1PreparedStatement[]; tell: number[] }> {
  const db = c.env.DB;
  const apps = await all<{ id: number }>(
    db,
    `SELECT a.id FROM applications a JOIN application_docs d ON d.application_id = a.id AND d.replaced_at IS NULL
      WHERE d.document_id = ? AND a.user_id = ? AND a.status IN ('submitted', 'preparing') GROUP BY a.id`,
    doc.id, doc.user_id,
  );
  return {
    stmts: apps.flatMap((a) => [
      stmt(db, `UPDATE applications SET status = 'fix', updated_at = datetime('now') WHERE id = ? AND status IN ('submitted', 'preparing')`, a.id),
      stmt(db, `INSERT INTO events (application_id, user_id, kind, status, doc, note) SELECT ?, ?, 'status', 'fix', ?, ? WHERE changes() = 1`, a.id, c.get('user').id, doc.type, doc.reason),
    ]),
    tell: [],
  };
}

/** A new version took the place of a document: applications still in our hands take the new one. */
export function docReplaced(db: D1Database, oldId: number, newId: number): D1PreparedStatement[] {
  return [
    stmt(
      db,
      `UPDATE application_docs SET replaced_at = datetime('now') WHERE document_id = ? AND replaced_at IS NULL
          AND application_id IN (SELECT id FROM applications WHERE status IN ${OURS})`,
      oldId,
    ),
    stmt(
      db,
      `INSERT INTO application_docs (application_id, key, document_id)
       SELECT DISTINCT d.application_id, d.key, ? FROM application_docs d JOIN applications a ON a.id = d.application_id
        WHERE d.document_id = ? AND a.status IN ${OURS}
          AND NOT EXISTS (SELECT 1 FROM application_docs x WHERE x.application_id = d.application_id AND x.key = d.key AND x.replaced_at IS NULL)`,
      newId, oldId,
    ),
  ];
}

/**
 * Brings drafts up to date with the catalog and the calendar (all, or one university's):
 * their closing days, and those whose start has closed go on to the next one there is.
 * Answers who got a notification about that, for the caller to `deliver` to.
 */
export async function refreshDrafts(env: Bindings, universityId?: number): Promise<number[]> {
  const db = env.DB;
  const { rules } = await getSettings(db);
  const today = tashkentToday();
  // One line per round of the chosen start; a start no longer in the catalog has one empty line.
  const lines = await all<{ university_id: number; program_code: string; term: string; close_on: string | null; sure: number | null; soft: number | null }>(
    db,
    `SELECT DISTINCT a.university_id, a.program_code, a.term, json_extract(i.value, '$.close') AS close_on, json_extract(i.value, '$.sure') AS sure, json_extract(i.value, '$.soft') AS soft
       FROM applications a JOIN universities n ON n.id = a.university_id
       LEFT JOIN json_each(n.data, '$.programs') p ON json_extract(p.value, '$.code') = a.program_code
       LEFT JOIN json_each(p.value, '$.intakes') i ON json_extract(i.value, '$.term') = a.term
      WHERE a.status = 'draft' ${universityId ? 'AND a.university_id = ?' : ''}`,
    ...(universityId ? [universityId] : []),
  );
  const starts = new Map<string, typeof lines>();
  for (const l of lines) {
    const key = JSON.stringify([l.university_id, l.program_code, l.term]);
    starts.set(key, [...(starts.get(key) ?? []), l]);
  }
  const changes = [...starts.values()].map((rounds) => {
    const [g] = rounds;
    const now = intakeOf({ intakes: rounds.map((r) => ({ term: r.term, close: r.close_on, sure: !!r.sure, soft: !!r.soft })) }, g.term, today, rules)!;
    const close = closeOf(now, today);
    return stmt(
      db,
      `UPDATE applications SET close_on = ?1, close_sure = ?2, send_by = ?3
        WHERE status = 'draft' AND university_id = ?4 AND program_code = ?5 AND term = ?6 AND (close_on IS NOT ?1 OR close_sure IS NOT ?2 OR send_by IS NOT ?3)`,
      close, close && now.sure ? 1 : 0, sendByOf(close, rules), g.university_id, g.program_code, g.term,
    );
  });
  for (const part of chunks(changes, 200)) await db.batch(part);

  // Drafts that stand before a closed door while the same programme has a later start open.
  const open = (i: string) => `(json_extract(${i}.value, '$.close') >= ?1 OR ((json_extract(${i}.value, '$.close') IS NULL OR json_extract(${i}.value, '$.soft') = 1) AND json_extract(${i}.value, '$.term') || '-01' > ?1))`;
  const stuck = await all<{ id: number; user_id: number; term: string; uni: string; program: string }>(
    db,
    `SELECT a.id, a.user_id, a.term, json_extract(n.data, '$.name') AS uni, p.value AS program
       FROM applications a JOIN universities n ON n.id = a.university_id AND n.active = 1, json_each(n.data, '$.programs') p
      WHERE a.status = 'draft' AND json_extract(p.value, '$.code') = a.program_code ${universityId ? 'AND a.university_id = ?2' : ''}
        AND NOT EXISTS (SELECT 1 FROM json_each(p.value, '$.intakes') i WHERE json_extract(i.value, '$.term') = a.term AND ${open('i')})
        AND EXISTS (SELECT 1 FROM json_each(p.value, '$.intakes') i WHERE json_extract(i.value, '$.term') > a.term AND ${open('i')})
      ORDER BY a.id LIMIT 200`,
    today, ...(universityId ? [universityId] : []),
  );
  if (!stuck.length) return [];
  const studies = await readStudies(db, stuck.map((a) => a.user_id));
  const told = new Set<number>();
  const moves = stuck.flatMap((a) => {
    const program = parse<Program>(a.program, {} as Program);
    const p = studies.get(a.user_id)!;
    // The wish was for the start that has closed: from here on the nearest one will do.
    const next = aimFor(program, { ...p, goals: { ...p.goals, term: '' } }, today, rules);
    if (!next || next.term <= a.term) return [];
    const d = datesOf(program, next.term, rules, today);
    const date = d.send_by && d.send_by >= today ? { date: d.send_by } : {};
    told.add(a.user_id);
    return [
      stmt(
        db,
        `UPDATE OR IGNORE applications SET term = ?, close_on = ?, close_sure = ?, send_by = ?, updated_at = datetime('now') WHERE id = ? AND status = 'draft' AND term = ?`,
        next.term, d.close_on, d.close_sure ? 1 : 0, d.send_by, a.id, a.term,
      ),
      // Nothing moves when the same programme already stands at the new start.
      noticeStmt(db, { to: a.user_id, kind: 'intake', params: { uni: a.uni, term: next.term, ...date }, link: `/apps/${a.id}`, once: `intake:${a.id}:${next.term}`, ifChanged: true }),
    ];
  });
  for (const part of chunks(moves, 200)) await db.batch(part);
  return [...told];
}

/** Our own working days, but never later than the university's closing day. */
export function dueDay(days: number, close: string | null | undefined, today = tashkentToday()) {
  const day = addWorkDays(today, days);
  return close && close >= today && close < day ? close : day;
}
