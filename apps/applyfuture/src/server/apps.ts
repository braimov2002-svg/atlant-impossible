// The heart of applications, used by several routes: how an application looks in a
// list and in full, how it moves from one status to the next, and what a changed
// document does to it.
import { applicationFee, programFor, type Program, type University } from '../shared/catalog';
import { answers, blockers, matchNeeds, mergeItems, needsOf, placeOf, progress, standNeeds, type DocLike, type Item, type Need } from '../shared/checklist';
import { addDays, addWorkDays, daysBetween, tashkentToday, todayIn } from '../shared/dates';
import type { DocType } from '../shared/names';
import { ownParams } from '../shared/notify';
import { changedFields, cleanProfile, missingFor, type Profile } from '../shared/profile';
import { aimFor, closeOf, intakeOf, isOpen, isSure, openIntakes, outBy, readyFrom, sendByOf, type Rounds, type Rules } from '../shared/rounds';
import { beforeSent, isFinal, marksFrom, senderOf, stations, turnOf, type Status } from '../shared/status';
import type { AppDetail, AppEvent, AppRow, Needed, SendBlock, UniBrief } from '../shared/types';
import type { ApplicationDb } from './access';
import { openText, sealText } from './crypto';
import { all, bad, parse, stamp, stmt, type Bindings, type Ctx, type P, type User } from './db';
import { lettersFor } from './letters';
import { deliver, KEEPER, noticesFor, noticeStmt, staffFor, type NewNotice } from './notices';
import { readProfile, readStudies, readySql } from './profiles';
import { getSettings } from './settings';

/** The student still works on it: their current documents count, not the ones once sent. */
const OPEN: Status[] = ['draft', 'fix'];
/** Still in our hands: a better version of a document is taken at once. */
const OURS = `('submitted', 'preparing', 'fix')`;
/** In SQL: the next step of the application `x` is ours, as `turnOf` says. */
export const withUs = (x: string) => `(${x}.status IN ('submitted', 'preparing') AND NOT (${x}.status = 'preparing' AND ${byStudent(x)}))`;
/** Whoever is here has been at the university. */
export const AT_UNIVERSITY: Status[] = ['sent', 'mailed', 'review', 'interview', 'waitlist', 'accepted', 'rejected'];
/** Nothing more will come of it. Whoever has a place may still owe papers. */
const OVER = `('declined', 'rejected', 'withdrawn')`;

export const briefOf = (id: number, u: University): UniBrief => ({ id, slug: u.slug, name: u.name, name_local: u.name_local ?? '', country: u.country, city: u.city, submit: u.submit });
/** The brief an application keeps. */
export const uniOf = (a: { uni: string }) => parse<Partial<UniBrief>>(a.uni, {});

/** In SQL: the student submits the application `a` themselves, as `senderOf` says; a draft goes by the catalog of today. */
export const byStudent = (a: string) =>
  `(CASE ${a}.status WHEN 'draft' THEN (SELECT submit FROM institutions WHERE id = ${a}.university_id) ELSE coalesce(json_extract(${a}.uni, '$.submit'), 'portal') END = 'portal')`;
/** In SQL: the letter `l`, maybe about the application `a`, waits for our staff. Whoever has applied there themselves is the one the university writes to. */
export const LETTER_WAITS = `l.handled_at IS NULL AND (a.id IS NULL OR NOT ${byStudent('a')})`;
/** In SQL, for a notice about `a`: `own` of NoticeParams. */
export const ownParam = (a: string) => `'own', CASE WHEN ${byStudent(a)} THEN CASE json_extract(${a}.program, '$.method') WHEN 'portal' THEN 2 ELSE 1 END END`;
/** A programme of the catalog as it is for this student: what is asked for may differ by citizenship and by start. */
export const programOf = (u: University | null | undefined, code: string, of: Pick<Profile, 'extra'>, term = '') => {
  const p = u?.programs.find((x) => x.code === code);
  return p ? programFor(p, of.extra.citizenship, term) : null;
};

/** In SQL: the institution `n` has the programme of the application `a`, whether students see it at the moment or not. */
export const hasProgram = (n: string, a: string) => `EXISTS (SELECT 1 FROM json_each(${n}.data, '$.programs') p WHERE json_extract(p.value, '$.code') = ${a}.program_code)`;

/** What follows from the chosen start: the closing day, our own last day and, where the university has named it, the day of the answer. */
export function datesOf(program: Program, term: string, rules: Rules, today = tashkentToday()) {
  const intake = intakeOf(program, term, today, rules);
  const close = closeOf(intake, today);
  return { intake, close_on: close, close_sure: !!close && isSure(intake, today), send_by: sendByOf(program, intake, today, rules), expected_on: intake?.result ?? null };
}

/** The university has not had it yet: such an application follows the calendar of the catalog. */
const UNSENT = `a.sent_at IS NULL AND a.status IN ('draft', 'fix')`;
/**
 * What a list shows of an application: without the longest parts, which only its own page needs. That is the sealed
 * copy of the profile and, once it has gone to the university, more of the programme than its name.
 */
const LISTED = `${['id', 'user_id', 'university_id', 'program_code', 'term', 'major', 'status', 'staff_id', 'uni', 'needs', 'close_on', 'close_sure', 'send_by', 'check_due', 'send_due',
  'expected_on', 'interview_at', 'offer_until', 'created_at', 'submitted_at', 'sent_at', 'updated_at'].map((name) => `a.${name}`).join()},
  CASE WHEN ${UNSENT} THEN a.program ELSE json_object('level', a.program -> '$.level', 'name', a.program -> '$.name', 'method', a.program -> '$.method', 'interview', a.program -> '$.interview') END AS program`;
type Row = ApplicationDb & { student: string; keeper: string | null; live: string | null; live_uni: string | null; website: string | null; listed: number; waits: number | null; zone: string | null };
interface Loaded {
  app: Row;
  row: AppRow;
  program: Program;
  /** The programme as the catalog has it today, for its rounds: they may have moved since. */
  starts: Program;
  needs: Need[];
  items: Item[];
  rules: Rules;
  /** What day it is at the university: a round ends there with its day, in Seoul four hours before Tashkent. */
  there: string;
}

/** Looking through the whole list again for each row would cost a hundred rows ten thousand looks. */
function groupBy<T, K>(list: T[], key: (x: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const x of list) {
    const k = key(x);
    const group = out.get(k);
    if (group) group.push(x);
    else out.set(k, [x]);
  }
  return out;
}
const chunks = <T>(list: T[], size = 90) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/** SELECT … WHERE x IN (…) for any number of ids: D1 takes at most 100 values at once. */
async function byIds<T>(db: D1Database, ids: number[], sql: (marks: string) => string) {
  const out: T[] = [];
  for (const part of chunks([...new Set(ids)])) out.push(...(await all<T>(db, sql(part.map(() => '?').join()), ...part)));
  return out;
}

const DOC = 'd.id, d.type, d.part, d.lang, d.about, d.status, d.reason, d.expires_on';

async function load(env: Bindings, me: Pick<User, 'id' | 'role'>, where: string, params: P[], tail = '', columns = LISTED): Promise<Loaded[]> {
  const db = env.DB;
  const today = tashkentToday();
  const apps = await all<Row>(
    db,
    // A draft follows the catalog; what was sent keeps its own copy of the programme.
    `SELECT ${columns}, u.name AS student, s.name AS keeper, n.website, n.active AS listed, k.time_zone AS zone,
            CASE WHEN a.status = 'draft' AND n.active = 0 THEN ${hasProgram('n', 'a')} END AS waits,
            CASE WHEN ${UNSENT} AND n.active = 1 THEN (SELECT p.value FROM json_each(n.data, '$.programs') p WHERE json_extract(p.value, '$.code') = a.program_code) END AS live,
            CASE WHEN a.status = 'draft' AND n.active = 1 THEN json_object('slug', n.slug, 'name', n.name, 'name_local', n.name_local, 'country', n.country, 'city', n.city, 'submit', n.submit) END AS live_uni
       FROM applications a
       JOIN users u ON u.id = a.user_id
       JOIN institutions n ON n.id = a.university_id
       LEFT JOIN countries k ON k.code = n.country
       LEFT JOIN users s ON s.id = a.staff_id
      WHERE ${where} ${tail}`,
    ...params,
  );
  if (!apps.length) return [];
  const working = apps.filter((a) => OPEN.includes(a.status));
  const ids = apps.map((a) => a.id);
  const [settings, studies, current, used, steps] = await Promise.all([
    getSettings(db),
    readStudies(db, working.map((a) => a.user_id)),
    byIds<DocLike & { user_id: number }>(db, working.map((a) => a.user_id), (m) => `SELECT d.user_id, ${DOC} FROM documents d WHERE d.replaced_by IS NULL AND d.user_id IN (${m}) ORDER BY d.id`),
    byIds<DocLike & { application_id: number; key: string }>(
      db, apps.filter((a) => !OPEN.includes(a.status)).map((a) => a.id),
      (m) => `SELECT ad.application_id, ad.key, ${DOC} FROM application_docs ad JOIN documents d ON d.id = ad.document_id WHERE ad.replaced_at IS NULL AND ad.application_id IN (${m}) ORDER BY d.id`,
    ),
    byIds<{ application_id: number; status: Status; at: string }>(db, ids, (m) => `SELECT application_id, status, max(created_at) AS at FROM events WHERE kind = 'status' AND (unusual = 0 OR note != '') AND application_id IN (${m}) GROUP BY application_id, status`),
  ]);

  const mine = groupBy(current, (d) => d.user_id);
  const stood = groupBy(used, (d) => d.application_id);
  const went = groupBy(steps, (s) => s.application_id);
  return apps.map((app) => {
    // When it was last at each step. «Sent» taken back was never there; gone on past it by hand, it was there all the same.
    const at: Partial<Record<Status, string>> = Object.fromEntries((went.get(app.id) ?? []).map((s) => [s.status, s.at]));
    const brief = parse<Partial<UniBrief>>(app.live_uni ?? app.uni, {});
    const sender = senderOf(brief.submit);
    if (!app.sent_at) for (const s of AT_UNIVERSITY) delete at[s];
    // The student says on which day it was, and may put that right later.
    else if (sender === 'student' || !at.sent || at.sent < app.sent_at) at.sent = app.sent_at;
    const study = studies.get(app.user_id);
    const now = parse<Program | null>(app.live, null);
    const live = now && study ? programFor(now, study.extra.citizenship, app.term) : null;
    const draft = app.status === 'draft';
    const unsent = OPEN.includes(app.status) && !app.sent_at;
    const program = (draft && live) || parse<Program>(app.program, {} as Program);
    const starts = live ?? program;
    const university = { ...brief, id: app.university_id, submit: brief.submit ?? 'portal' } as UniBrief;
    // Of an erased student only the numbers are left: no needs, no profile.
    const needs = parse<Need[] | null>(app.needs, null) ?? (draft ? needsOf(program, study!) : []);
    const around = { place: placeOf(app.university_id, app.program_code), term: app.term };
    const items = OPEN.includes(app.status)
      ? matchNeeds(needs, mine.get(app.user_id) ?? [], today, around)
      // With us or the university: each paper stays at the line it was handed in for.
      : standNeeds(needs, stood.get(app.id) ?? [], today, around);
    const there = todayIn(app.zone ?? 'Asia/Tashkent');
    // Back with the student while its round closed: the next round for the same start, if there is one.
    const missed = unsent && !!app.close_on && app.close_on < today;
    let dates: Pick<ReturnType<typeof datesOf>, 'close_on' | 'send_by' | 'expected_on'> & { close_sure: boolean | number } = draft || missed ? datesOf(starts, app.term, settings.rules, today) : app;
    // Our own days are counted in Tashkent; the door itself closes by the clock of the university.
    if (unsent && dates.close_on && dates.close_on < there) dates = datesOf(starts, app.term, settings.rules, there);
    const shut =
      draft && !live ? (app.waits ? 'hidden' as const : 'gone' as const)
      // Without any start in the catalog our staff find out when the university takes applications.
      : unsent && starts.intakes?.length && (dates.close_on ? dates.close_on < there : !starts.intakes.some((i) => i.term === app.term && isOpen(i, today))) ? 'closed' as const
      : draft && app.term && app.term < readyFrom(program, study!) ? 'early' as const
      : null;
    const due =
      app.status === 'submitted' && app.check_due ? { what: 'check' as const, on: app.check_due }
      : app.status === 'preparing' && app.send_due ? { what: 'send' as const, on: app.send_due }
      : null;
    const back = app.status === 'fix' && items.find((i) => i.state === 'rejected');
    const row: AppRow = {
      id: app.id,
      status: app.status,
      turn: turnOf(app.status, sender),
      university,
      program: { code: app.program_code, level: program.level, name: program.name, method: program.method ?? '' },
      term: app.term,
      major: app.major,
      close_on: dates.close_on,
      close_sure: !!dates.close_sure,
      send_by: dates.send_by,
      expected_on: dates.expected_on,
      interview_at: app.interview_at,
      offer_until: app.offer_until,
      docs: progress(items),
      ...(back ? { back } : {}),
      line: stations({
        status: app.status,
        sender,
        dates: { draft: app.created_at, ...at },
        originals: needs.some((n) => n.original),
        interview: program.interview,
        close_on: dates.close_on,
        close_sure: !!dates.close_sure,
        check_due: app.check_due,
        send_due: app.send_due,
        expected: dates.expected_on,
        interview_at: app.interview_at,
      }),
      staff: app.staff_id ? { id: app.staff_id, name: app.keeper ?? '' } : null,
      created_at: app.created_at,
      submitted_at: app.submitted_at,
      updated_at: app.updated_at,
      ...(shut ? { shut } : {}),
      ...(me.role === 'student' ? {} : { student: { id: app.user_id, name: app.student }, due: due && { ...due, late: due.on < today } }),
    };
    return { app, row, program, starts, needs, items, rules: settings.rules, there };
  });
}

/** Applications ready for a list. `where` speaks of `a` (applications) and `u` (its student). */
export const appRows = async (env: Bindings, me: Pick<User, 'id' | 'role'>, where: string, params: P[] = [], tail = 'ORDER BY a.updated_at DESC LIMIT 200'): Promise<AppRow[]> =>
  (await load(env, me, where, params, tail)).map((x) => x.row);

/**
 * The papers all applications of a student still ask for, each once: all of the open ones, and what those already sent
 * are waiting for. Where the doors are closed nothing is needed, and what the student has handed in themselves is no
 * longer ours to ask for, but for a paper that everybody brings later.
 */
export async function neededBy(env: Bindings, me: Pick<User, 'id' | 'role'>): Promise<Needed[]> {
  const list = await load(env, me, `a.user_id = ? AND a.status NOT IN ${OVER}`, [me.id], `ORDER BY a.status NOT IN ('draft', 'fix'), a.send_by IS NULL, a.send_by, a.id`);
  return mergeItems(list.filter((x) => !x.row.shut).map(({ app, row, items }) => {
    const out = !!app.sent_at && senderOf(row.university.submit) === 'student';
    const open = OPEN.includes(row.status) && !out;
    const owed = items.filter((i) => open || (i.required && (i.later || !out) && ['missing', 'rejected', 'expired'].includes(i.state)));
    return { from: { id: row.id, university: row.university, send_by: open ? row.send_by : null }, items: owed };
  }));
}

/** What the sealed copy of the profile in applications.snapshot belongs to: { at, profile } as they were when it was sent. */
export const snapshotOf = (id: number) => `snapshot:${id}`;

/** One application in full, and what the server itself needs to send it. The caller has checked who is asking. */
export async function appDetail(env: Bindings, me: User, id: number): Promise<{ detail: AppDetail; app: ApplicationDb; needs: Need[]; starts: Program; there: string; profile: Awaited<ReturnType<typeof readProfile>>['profile'] | null }> {
  const db = env.DB;
  const [x] = await load(env, me, 'a.id = ?', [id], '', 'a.*');
  if (!x) return bad('not_found', 404);
  const { app, row, program, items } = x;
  const today = tashkentToday();
  const working = OPEN.includes(app.status);
  const mine = me.role === 'student';
  const own = senderOf(row.university.submit) === 'student';
  const originals = x.needs.some((n) => n.original);
  const compare = !mine && !!app.snapshot && !isFinal(app.status);
  const [person, sent, letters, events, inbox] = await Promise.all([
    working || compare ? readProfile(env, app.user_id) : null,
    compare ? openText(env, app.snapshot!, snapshotOf(id)) : null,
    lettersFor(env, id),
    all<Omit<AppEvent, 'at' | 'by' | 'public' | 'unusual'> & { created_at: string; user_id: number | null; who: string | null; public: number; unusual: number }>(
      db, 'SELECT e.id, e.kind, e.status, e.unusual, e.doc, e.note, e.public, e.created_at, e.user_id, w.name AS who FROM events e LEFT JOIN users w ON w.id = e.user_id WHERE e.application_id = ? ORDER BY e.id', id,
    ),
    db.prepare('SELECT inbox FROM users WHERE id = ?').bind(app.user_id).first<string>('inbox'),
  ]);
  const missing = working ? missingFor(person!.profile, { level: program.level, country: row.university.country }) : [];

  const blocks: SendBlock[] = [];
  if (row.shut === 'gone') blocks.push('program_gone');
  else if (row.shut === 'hidden') blocks.push('hidden');
  // What the university asks for it gets from the student: nothing of it goes through us.
  else if (working && !(own && app.sent_at)) {
    if (row.shut) blocks.push(row.shut === 'early' ? 'too_early' : x.starts.intakes.some((i) => i.term === app.term) ? 'closed' : 'no_intake');
    if (blockers(items).length) blocks.push('documents');
    if (missing.length) blocks.push('profile');
  }

  const detail: AppDetail = {
    ...row,
    full_program: program,
    listed: !!x.app.listed,
    website: x.app.website ?? '',
    items,
    missing,
    changed: sent ? changedFields(cleanProfile(JSON.parse(sent).profile), person!.profile) : [],
    blocks,
    // One that came back before the university had it may still be moved to another start the student will be ready for.
    intakes:
      working && !app.sent_at && row.shut !== 'gone' && row.shut !== 'hidden'
        ? openIntakes(x.starts, x.there, x.rules).filter((i) => i.term !== app.term && i.term >= readyFrom(program, person!.profile)).map((i) => ({ term: i.term, close: i.close ?? null, sure: isSure(i, x.there) }))
        : [],
    student_note: app.student_note,
    number: app.app_number,
    apply: { url: program.apply_url || (x.app.website ?? ''), fee: applicationFee({ fees: program.fees ?? [] }), originals },
    // Without originals to post there is nothing to say about the post.
    marks: own ? marksFrom(app.status, !!app.sent_at).filter((m) => m !== 'mailed' || originals || app.status === m) : [],
    undo: own ? beforeSent(events.filter((e) => e.kind === 'status').map((e) => ({ status: e.status, by: e.user_id })), app.user_id) : null,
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
  return { detail, app, needs: x.needs, starts: x.starts, there: x.there, profile: person?.profile ?? null };
}

/**
 * What an application keeps from the moment it leaves the student, to us or straight to the university: the programme
 * and its days, what is asked for, and the profile as it stands now. Whoever looks after the student gets it.
 */
export async function frozen(env: Bindings, { detail: d, app: a, needs, profile }: Awaited<ReturnType<typeof appDetail>>): Promise<Fields> {
  const manager = a.staff_id ? null : await env.DB.prepare('SELECT manager_id FROM users WHERE id = ?').bind(a.user_id).first<number | null>('manager_id');
  return {
    uni: JSON.stringify(d.university),
    program: JSON.stringify(d.full_program),
    needs: JSON.stringify(needs),
    // What the university has is what was sent to it, not what stands in the profile when it asks for one paper more.
    ...(a.sent_at ? {} : { snapshot: await sealText(env, JSON.stringify({ at: stamp(), profile }), snapshotOf(a.id)) }),
    term: d.term,
    close_on: d.close_on,
    close_sure: d.close_sure ? 1 : 0,
    send_by: d.send_by,
    expected_on: d.expected_on,
    staff_id: a.staff_id ?? manager,
  };
}

/** Column names and values for an UPDATE. */
export type Fields = Partial<Record<keyof ApplicationDb, P>>;
/** Whoever has left the team in the meantime keeps nothing: such an application is open to all of our staff. */
const OF_US = `(SELECT id FROM users WHERE id = ? AND active = 1 AND role IN ('staff', 'admin'))`;
export const setSql = (set: Fields) => Object.keys(set).map((k) => `${k} = ${k === 'staff_id' ? OF_US : '?'}`).join(', ');

/** What undoes a batch of `move` or `useDocs`. */
const FASTER = /NOT NULL constraint failed: (events\.application_id|application_docs\.document_id)/;

/**
 * Moves an application to another status: the change, its line in the history, whatever
 * belongs to it and the notifications happen together or not at all. When somebody else
 * was faster, nothing happens and the answer is 409 `changed`. (Its needs are compared too:
 * while it is being fixed, one paper more may be asked for without another status.)
 */
export async function move(
  c: Ctx, app: Pick<ApplicationDb, 'id' | 'status' | 'needs'>, to: Status,
  o: { set?: Fields; note?: string; public?: boolean; unusual?: boolean; /** It stays where it is: only these fields are written down. */ edit?: string; more?: D1PreparedStatement[]; notices?: NewNotice[] } = {},
) {
  const db = c.env.DB;
  const set = o.set ?? {};
  try {
    await db.batch([
      stmt(db, `UPDATE applications SET status = ?, updated_at = datetime('now')${Object.keys(set).length ? `, ${setSql(set)}` : ''} WHERE id = ? AND status = ? AND needs IS ?`, to, ...Object.values(set), app.id, app.status, app.needs),
      // No row changed: application_id becomes NULL, which the table refuses, and the whole batch is undone.
      stmt(
        db, `INSERT INTO events (application_id, user_id, kind, status, unusual, note, public) SELECT CASE WHEN changes() = 1 THEN ? END, ?, ?, ?, ?, ?, ?`,
        app.id, c.get('user').id, o.edit ? 'edit' : 'status', o.edit ? null : to, o.unusual ? 1 : 0, o.edit ?? o.note ?? '', o.public === false ? 0 : 1,
      ),
      ...(o.more ?? []),
      ...(o.notices ?? []).map((n) => noticeStmt(db, n)),
    ]);
  } catch (err) {
    const msg = String(err);
    if (FASTER.test(msg)) bad('changed', 409);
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
  const at = (list: Item[]) => JSON.stringify(Object.fromEntries(list.filter((i) => i.doc_id).map((i) => [i.key, i.doc_id])));
  // One that was rejected before stays where it stands, if it stands anywhere.
  const now = at(items.filter((i) => i.state !== 'rejected'));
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
      applicationId, at(items),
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
  const me = c.get('user').id;
  const uses = `a.user_id = ?1 AND a.status IN ('submitted', 'preparing') AND EXISTS (SELECT 1 FROM application_docs d WHERE d.application_id = a.id AND d.document_id = ?2 AND d.replaced_at IS NULL)`;
  // A colleague may be in the middle of submitting it.
  const others = await all<{ id: number; staff_id: number; uni: string; student: string }>(
    db, `SELECT a.id, a.staff_id, json_extract(a.uni, '$.name') AS uni, u.name AS student FROM applications a JOIN users u ON u.id = a.user_id WHERE ${uses} AND a.staff_id != ?3`, doc.user_id, doc.id, me,
  );
  return {
    stmts: [
      // Which ones it is looked up here: the student may be sending one, or a colleague moving one on, right now.
      stmt(db, `INSERT INTO events (application_id, user_id, kind, status, doc, note) SELECT a.id, ?3, 'status', 'fix', ?4, ?5 FROM applications a WHERE ${uses}`, doc.user_id, doc.id, me, doc.type, doc.reason),
      // Whoever sends it back keeps it, if nobody does: they are the one to hear when the student has put it right.
      stmt(db, `UPDATE applications AS a SET status = 'fix', staff_id = coalesce(staff_id, ?3), updated_at = datetime('now') WHERE ${uses}`, doc.user_id, doc.id, me),
      ...others.map((a) => noticeStmt(db, { to: a.staff_id, kind: 'student_step', params: { uni: a.uni, status: 'fix', student: a.student }, link: `/staff/queue/${a.id}` })),
    ],
    tell: others.map((a) => a.staff_id),
  };
}

/**
 * Rejected by mistake and put right: an application that came back only because of it goes on from
 * where it was, with what the student has brought meanwhile. Not when anything else is wrong or was
 * asked for, nor when its door has closed. Answers whom to `deliver` to.
 */
export async function docRestored(c: Ctx, doc: { id: number; user_id: number }): Promise<number[]> {
  const db = c.env.DB;
  const me = c.get('user');
  const today = tashkentToday();
  const back = await load(
    c.env, me,
    `a.user_id = ? AND a.status = 'fix' AND EXISTS (SELECT 1 FROM application_docs d WHERE d.application_id = a.id AND d.document_id = ? AND d.replaced_at IS NULL)
       AND (SELECT e.status = 'fix' AND e.doc IS NOT NULL FROM events e WHERE e.application_id = a.id AND e.kind != 'note' ORDER BY e.id DESC LIMIT 1)`,
    [doc.user_id, doc.id], '',
    `${LISTED}, (SELECT e.status FROM events e WHERE e.application_id = a.id AND e.status IN ('submitted', 'preparing') ORDER BY e.id DESC LIMIT 1) AS was`,
  );
  const tell: number[] = [];
  const stmts = back.filter(({ row, items }) => !row.shut && !blockers(items).length && !items.some((i) => i.state === 'rejected')).flatMap(({ app, row, program, items, starts, rules }) => {
    const to = (app as Row & { was: Status | null }).was ?? 'submitted';
    const open = app.sent_at ? null : { program: starts, term: app.term, close_on: row.close_on };
    const own = ownParams(row.university.submit, program.method, to, open && { on: row.close_on, sure: row.close_sure });
    const [due, on] = to === 'preparing' ? ['send_due', own.own ? null : sendDay(rules.portal_days, open, rules, today)] : ['check_due', dueDay(rules.check_days, open, rules, today)];
    const keeper = app.staff_id && app.staff_id !== me.id ? [app.staff_id] : [];
    tell.push(app.user_id, ...keeper);
    return [
      stmt(db, `UPDATE applications SET status = ?, ${due} = ?, updated_at = datetime('now') WHERE id = ? AND status = 'fix' AND needs IS ?`, to, on, app.id, app.needs),
      // Undoes them all, as in `move`.
      stmt(db, `INSERT INTO events (application_id, user_id, kind, status) SELECT CASE WHEN changes() = 1 THEN ? END, ?, 'status', ?`, app.id, me.id, to),
      ...useDocs(db, app.id, items),
      noticeStmt(db, { to: app.user_id, kind: 'status', params: { uni: row.university.name, status: to, ...own }, link: `/apps/${app.id}` }),
      ...keeper.map((id) => noticeStmt(db, { to: id, kind: 'student_step', params: { uni: row.university.name, status: to, student: app.student }, link: `/staff/queue/${app.id}` })),
    ];
  });
  if (!stmts.length) return [];
  try {
    await db.batch(stmts);
    return tell;
  } catch (err) {
    // The student or a colleague was faster: it stays as they have left it.
    if (FASTER.test(String(err))) return [];
    throw err;
  }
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

/** «Sent» taken back: so are the versions of its papers that have come since, which the university was not to get. */
export async function caughtUp(db: D1Database, id: number): Promise<D1PreparedStatement[]> {
  const since = await all<{ old: number; now: number }>(
    db,
    `WITH RECURSIVE v(old, id, next) AS (
       SELECT d.id, d.id, d.replaced_by FROM application_docs x JOIN documents d ON d.id = x.document_id WHERE x.application_id = ? AND x.replaced_at IS NULL
       UNION ALL SELECT v.old, d.id, d.replaced_by FROM v JOIN documents d ON d.id = v.next)
     SELECT DISTINCT old, id AS now FROM v WHERE next IS NULL AND id != old`,
    id,
  );
  return since.flatMap((v) => docReplaced(db, v.old, v.now));
}

/**
 * What a new paper means for the applications that have left the student. The university keeps
 * what it was sent, but a line that still waits for such a paper, or whose paper was refused or
 * runs out, takes it. Whoever keeps the application hears of it, also when `docReplaced` has just
 * swapped a version (`old`). Answers the statements for the end of the caller's batch and whom
 * to `deliver` to.
 */
export async function docArrived(c: Ctx, student: number, doc: DocLike, old: number[]): Promise<{ stmts: D1PreparedStatement[]; tell: number[] }> {
  const db = c.env.DB;
  const me = c.get('user');
  const [apps, held] = await Promise.all([
    all<Pick<ApplicationDb, 'id' | 'status' | 'staff_id' | 'university_id' | 'program_code' | 'term' | 'uni' | 'needs'>>(
      db, `SELECT id, status, staff_id, university_id, program_code, term, uni, needs FROM applications WHERE user_id = ? AND status NOT IN ('draft', 'fix') AND status NOT IN ${OVER}`, student,
    ),
    all<{ application_id: number; key: string; document_id: number; about: string; status: DocLike['status']; expires_on: string | null }>(
      db,
      `SELECT x.application_id, x.key, x.document_id, d.about, d.status, d.expires_on
         FROM application_docs x JOIN applications a ON a.id = x.application_id JOIN documents d ON d.id = x.document_id WHERE a.user_id = ? AND x.replaced_at IS NULL`,
      student,
    ),
  ]);
  const today = tashkentToday();
  const stmts: D1PreparedStatement[] = [];
  const tell: number[] = [];
  for (const a of apps) {
    const lines = held.filter((x) => x.application_id === a.id);
    const mine = lines.filter((x) => old.includes(x.document_id));
    const swapped = mine.length > 0 && (a.status === 'submitted' || a.status === 'preparing');
    if (!swapped) {
      const place = placeOf(a.university_id, a.program_code);
      const needs = parse<Need[]>(a.needs, []);
      // A paper has to last until studies begin, and three months before its end we ask for a new one (`doc_expiring`).
      const begin = [today, a.term && `${a.term}-01`].sort().at(-1)!;
      const soon = [begin, addDays(today, 90)].sort().at(-1)!;
      /** Refused, or it ends before `by` and before the new one. */
      const over = (x: (typeof lines)[number], by: string) =>
        x.status === 'rejected' || (!!x.expires_on && x.expires_on < by && !(doc.expires_on && doc.expires_on <= x.expires_on));
      // Of those to follow also what nobody has looked at yet.
      const worn = mine.find((x) => over(x, soon) || (x.status === 'uploaded' && needs.some((n) => n.key === x.key && n.later)))
        // Not the version that goes now, but one before it, or another exam.
        ?? lines.find((x) => over(x, x.about === doc.about ? soon : begin) && needs.some((n) => n.key === x.key && answers(n, doc, place)));
      const ours = a.status === 'submitted' || a.status === 'preparing';
      const waits = needs.find((n) => (ours || n.required) && !lines.some((x) => x.key === n.key) && answers(n, doc, place))?.key;
      const key = worn?.key ?? waits;
      if (!key) continue;
      stmts.push(
        stmt(db, `UPDATE application_docs SET replaced_at = datetime('now') WHERE application_id = ? AND key = ? AND replaced_at IS NULL AND document_id = ?`, a.id, key, worn?.document_id ?? 0),
        // Not when another paper was faster.
        stmt(
          db,
          `INSERT INTO application_docs (application_id, key, document_id)
           SELECT a.id, ?2, ?3 FROM applications a WHERE a.id = ?1 AND NOT EXISTS (SELECT 1 FROM application_docs x WHERE x.application_id = a.id AND x.key = ?2 AND x.replaced_at IS NULL)`,
          a.id, key, doc.id,
        ),
      );
    }
    stmts.push(stmt(db, `INSERT INTO events (application_id, user_id, kind, doc) SELECT ?, ?, 'edit', ?${swapped ? '' : ' WHERE changes() = 1'}`, a.id, me.id, doc.type));
    if (me.role !== 'student') continue;
    const uni = parse<{ name: string }>(a.uni, { name: '' }).name;
    for (const to of await staffFor(db, student, a.staff_id)) {
      tell.push(to);
      stmts.push(noticeStmt(db, { to, kind: 'new_paper', params: { uni, student: me.name, doc: doc.type as DocType }, link: `/staff/queue/${a.id}`, mail: false, ifChanged: true }));
    }
  }
  return { stmts, tell };
}

/** A list of the programme `p` as it is for citizens of `land`: programFor() of shared/catalog.ts. */
const listOf = (key: string, land: string) => `coalesce(CASE WHEN ${land} <> '' THEN p.value -> ('$.only.' || ${land} || '.${key}') END, p.value -> '$.${key}')`;

/** In SQL: how the draft `a` of the student `s` (profiles) stands today (?1) among the starts of its programme `p`. */
export function startsFor(a: string) {
  const at = (key: string) => `json_extract(i.value, '$.${key}')`;
  const term = at('term');
  // isOpen() of shared/rounds.ts.
  const open = `(${term} >= substr(?1, 1, 7) AND (${at('close')} >= ?1 OR ((${at('close')} IS NULL OR ${at('soft')} = 1)
                  AND min(coalesce(${at('docs_by')}, '9'), coalesce(${at('result')}, '9'), date(coalesce(${at('start')}, ${term} || '-01'), '-28 days')) >= ?1)))`;
  const has = (what: string) => `EXISTS (SELECT 1 FROM json_each(${listOf('intakes', `coalesce(json_extract(s.study, '$.extra.citizenship'), '')`)}) i WHERE ${what})`;
  const ready = readySql(`json_extract(p.value, '$.level')`);
  const fits = `${open} AND ${term} >= ${ready}`;
  return {
    /** Its start is open, and not too early for the student. */
    stands: has(`${term} = ${a}.term AND ${fits}`),
    /** It stands before a closed door, or at a start too early for the student, while there is another one open: the one it was moved from, or a later one. */
    goes: `(${has(`${term} = ${a}.moved_from AND ${fits}`)}
          OR ((${a}.term < ${ready} OR NOT ${has(`${term} = ${a}.term AND ${open}`)}) AND ${has(`${fits} AND ${term} > ${a}.term`)})
          OR (NOT ${has(`${term} = ${a}.term`)} AND ${has(fits)}))`,
    /** The student has the same programme at another start as well: the next one may be taken. */
    twin: `EXISTS (SELECT 1 FROM applications y WHERE y.user_id = ${a}.user_id AND y.university_id = ${a}.university_id AND y.program_code = ${a}.program_code
            AND y.id != ${a}.id AND y.status NOT IN ${OVER})`,
  };
}

/**
 * Brings applications the university has not had yet up to date with the catalog and the
 * calendar (all, or one university's): their closing days, and when our own work on them is due.
 * Drafts whose start has closed, or comes too early for the student, go on to the next one there is, and back when it opens again.
 * Answers who got a notification about that, for the caller to `deliver` to.
 */
export async function refreshDrafts(env: Bindings, universityId?: number): Promise<number[]> {
  const db = env.DB;
  const { rules } = await getSettings(db);
  const today = tashkentToday();
  const one = universityId ? [universityId] : [];
  const told = new Set<number>();
  /** Runs the statements and notes the people they answer. */
  const write = async (list: D1PreparedStatement[]) => {
    for (const part of chunks(list, 200)) for (const r of await db.batch<{ user_id?: number }>(part)) for (const x of r.results ?? []) if (x.user_id) told.add(x.user_id);
  };

  /** Whose citizen the student (`x`: the application) is; '' – not told. */
  const landOf = (x: string) => `coalesce((SELECT json_extract(study, '$.extra.citizenship') FROM profiles WHERE user_id = ${x}.user_id), '')`;
  // What has left the student stays in the round it was sent for, also when its day is moved, until that has closed.
  const round = (now: string, x = '') => `CASE WHEN ${x}status != 'draft' AND ${x}close_on >= ${now} THEN ${x}close_on END`;
  // One line per round of the chosen start; a start no longer in the catalog has one empty line.
  const lines = await all<{ university_id: number; program_code: string; term: string; round: string | null; land: string; ours: number; close: string | null; sure: number | null; at: string | null; soft: number | null; docs_by: string | null; postmark: number | null; open: string | null; rolling: number | null; result: string | null; start: string | null; post: number | null }>(
    db,
    `SELECT a.*, json_extract(i.value, '$.close') AS close, json_extract(i.value, '$.sure') AS sure, json_extract(i.value, '$.proof.at') AS at, json_extract(i.value, '$.soft') AS soft, json_extract(i.value, '$.docs_by') AS docs_by,
            json_extract(i.value, '$.postmark') AS postmark, json_extract(i.value, '$.open') AS open, json_extract(i.value, '$.rolling') AS rolling,
            json_extract(i.value, '$.result') AS result, json_extract(i.value, '$.start') AS start,
            json_extract(p.value, '$.method') = 'post' OR EXISTS (SELECT 1 FROM json_each(${listOf('docs', 'a.land')}) d WHERE json_extract(d.value, '$.original') = 1 AND json_extract(d.value, '$.required') = 1 AND json_extract(d.value, '$.later') IS NOT 1) AS post
       FROM (SELECT university_id, program_code, term, ${round('?')} AS round, ${landOf('applications')} AS land, max(status IN ('submitted', 'preparing')) AS ours FROM applications
              WHERE sent_at IS NULL AND (status = 'draft' OR status IN ${OURS}) ${universityId ? 'AND university_id = ?' : ''} GROUP BY 1, 2, 3, 4, 5) a
       JOIN institutions n ON n.id = a.university_id
       LEFT JOIN json_each(CASE n.active WHEN 1 THEN n.data ELSE '{}' END, '$.programs') p ON json_extract(p.value, '$.code') = a.program_code
       LEFT JOIN json_each(${listOf('intakes', 'a.land')}) i ON json_extract(i.value, '$.term') = a.term`,
    today, ...one,
  );
  const starts = new Map<string, typeof lines>();
  for (const l of lines) {
    const key = JSON.stringify([l.university_id, l.program_code, l.term, l.round, l.land]);
    starts.set(key, [...(starts.get(key) ?? []), l]);
  }
  await write([...starts.values()].flatMap((rounds) => {
    const [g] = rounds;
    const program: Rounds = {
      intakes: rounds.map((r) => ({ term: r.term, open: r.open, close: r.close, sure: !!r.sure, ...(r.soft ? { soft: true } : {}), ...(r.rolling ? { rolling: true } : {}), ...(r.postmark ? { postmark: true } : {}), docs_by: r.docs_by, result: r.result, start: r.start, proof: { state: 'unknown', src: -1, at: r.at ?? '' } })),
      method: g.post ? 'post' : '',
    };
    const away = (day: string) => Math.abs(daysBetween(g.round!, day));
    const own = g.round ? program.intakes.filter((i) => i.close).sort((a, b) => away(a.close!) - away(b.close!))[0] : undefined;
    const now = own ?? intakeOf(program, g.term, today, rules)!;
    const close = closeOf(now, today);
    const out = outBy(program, now, today, rules);
    const at = [g.university_id, g.program_code, g.term];
    // What lies with us keeps its days when the catalog no longer knows its start.
    const known = g.sure !== null;
    return [
      // Less time than our staff think they have, or none at all; or open again after all.
      ...(known && close && g.ours
        ? [noticesFor(db, {
            kind: close < today ? 'closed' : 'closing', params: `'uni', json_extract(x.uni, '$.name'), 'student', o.name, 'date', ?1${isSure(now, today) ? '' : `, 'about', 1`}, ${ownParam('x')}`, link: `'/staff/queue/' || x.id`, once: `x.id || ':' || ?1 || ':' || u.id`,
            from: `applications x JOIN users o ON o.id = x.user_id JOIN users u ON ${KEEPER}
                    WHERE x.university_id = ?2 AND x.program_code = ?3 AND x.term = ?4 AND x.sent_at IS NULL AND ${withUs('x')}
                      AND x.close_on IS NOT ?1 AND (x.close_on IS NULL OR x.close_on > ?1 OR x.close_on < ?5) AND ${round('?5', 'x.')} IS ?6 AND ${landOf('x')} = ?7`,
          }, close, ...at, today, g.round, g.land)]
        : []),
      stmt(
        db,
        `UPDATE applications SET close_on = ?4, close_sure = ?5, send_by = ?6,
                check_due = CASE WHEN ?7 < check_due THEN ?7 ELSE check_due END, send_due = CASE WHEN ?7 < send_due THEN ?7 ELSE send_due END
          WHERE university_id = ?1 AND program_code = ?2 AND term = ?3 AND sent_at IS NULL AND (status = 'draft'${known ? ` OR status IN ${OURS}` : ''})
            AND ${round('?8')} IS ?9 AND ${landOf('applications')} = ?10 AND (close_on IS NOT ?4 OR close_sure IS NOT ?5 OR send_by IS NOT ?6)`,
        ...at, close, close && isSure(now, today) ? 1 : 0, sendByOf(program, now, today, rules), out && out < today ? today : out, today, g.round, g.land,
      ),
    ];
  }));

  // First those that are sure to find room: where the same programme stands already nothing moves, today or on any other day.
  const { goes, twin } = startsFor('a');
  const stuck = await all<{ id: number; user_id: number; term: string; moved_from: string | null; uni: string; program: string }>(
    db,
    `SELECT a.id, a.user_id, a.term, a.moved_from, n.name AS uni, p.value AS program
       FROM applications a JOIN institutions n ON n.id = a.university_id AND n.active = 1 LEFT JOIN profiles s ON s.user_id = a.user_id, json_each(n.data, '$.programs') p
      WHERE a.status = 'draft' AND json_extract(p.value, '$.code') = a.program_code ${universityId ? 'AND a.university_id = ?2' : ''} AND ${goes}
      ORDER BY ${twin}, a.id LIMIT 200`,
    today, ...one,
  );
  if (!stuck.length) return [...told];
  const studies = await readStudies(db, stuck.map((a) => a.user_id));
  await write(stuck.flatMap((a) => {
    const p = studies.get(a.user_id)!;
    const program = programFor(parse<Program>(a.program, {} as Program), p.extra.citizenship);
    const from = readyFrom(program, p);
    const back = openIntakes(program, today, rules).find((i) => i.term === a.moved_from && i.term >= from);
    // The wish was for the start that has closed: from here on the nearest one will do.
    const lost = !program.intakes.some((i) => i.term === a.term);
    const next = back ?? aimFor(lost ? program : { ...program, intakes: program.intakes.filter((i) => i.term > a.term) }, { ...p, goals: { ...p.goals, term: lost ? a.term : '' } }, today, rules);
    if (!next || next.term < from || (!back && !lost && next.term <= a.term)) return [];
    const d = datesOf(program, next.term, rules, today);
    // Our own last day may have passed while the university still takes applications.
    const date = d.send_by && d.send_by >= today ? d.send_by : d.close_on;
    return [
      stmt(
        db,
        `UPDATE OR IGNORE applications SET term = ?, close_on = ?, close_sure = ?, send_by = ?, moved_from = ?, updated_at = datetime('now') WHERE id = ? AND status = 'draft' AND term = ? RETURNING user_id`,
        next.term, d.close_on, d.close_sure ? 1 : 0, d.send_by, back ? null : (a.moved_from ?? a.term), a.id, a.term,
      ),
      // Nothing moves when the same programme already stands at the new start.
      noticeStmt(db, { to: a.user_id, kind: 'intake', params: { uni: a.uni, term: next.term, ...(date ? { date, ...(d.close_sure ? {} : { about: 1 }) } : {}) }, link: `/apps/${a.id}`, ifChanged: true }),
    ];
  }));
  return [...told];
}

/**
 * Our own working days, but never later than the last day it may leave us (`a`: what the
 * university has not had yet); at once when that day has passed and the door is still open.
 */
export function dueDay(days: number, a: { program: Rounds; term: string; close_on: string | null } | null, rules: Rules, today = tashkentToday()) {
  const day = addWorkDays(today, days);
  if (!a?.close_on || a.close_on < today) return day;
  const out = outBy(a.program, { ...intakeOf(a.program, a.term, today, rules), close: a.close_on, soft: undefined }, today, rules)!;
  const last = out < today ? today : out;
  return last < day ? last : day;
}
/** The day by which it goes to the university: our days count from when that takes applications. */
export function sendDay(days: number, a: Parameters<typeof dueDay>[1], rules: Rules, today = tashkentToday()) {
  const opens = a && intakeOf(a.program, a.term, today, rules)?.open;
  return dueDay(days, a, rules, opens && opens > today ? opens : today);
}
