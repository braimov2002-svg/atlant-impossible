// The desk of our staff: what waits, whose day is near, and the students behind it.
import { Hono } from 'hono';
import { addDays, tashkentToday } from '../../shared/dates';
import { cleanProfile, completeness, profileProblems, type Profile } from '../../shared/profile';
import { fold } from '../../shared/search';
import { FINAL, type Status } from '../../shared/status';
import type { Dashboard, LogAction, StudentDetail, StudentRow, Thread } from '../../shared/types';
import { logAccess, needStudent, visible } from '../access';
import { appRows } from '../apps';
import { staffOnly } from '../auth';
import { all, bad, body, first, paramId, stmt, text, type Ctx, type Env, type P, type User } from '../db';
import { readProfile } from '../profiles';
import { docsOf } from './documents';
import { saveProfile } from './profile';

const app = new Hono<Env>();
app.use(staffOnly);

// `a` is an application and `u` its student in all the SQL below.
const among = (list: readonly Status[]) => `a.status IN (${list.map((s) => `'${s}'`).join(', ')})`;
const WORK = among(['submitted', 'preparing']);
const AWAY = among(['sent', 'mailed', 'review', 'interview', 'waitlist']);
const DONE = among(FINAL);
/** The day our own work must be done by. */
const DUE = `CASE a.status WHEN 'submitted' THEN a.check_due WHEN 'preparing' THEN a.send_due END`;

/**
 * Which applications `me` may open: needApplication's rule, for lists. It is narrower than
 * visible(): a student I know from one application may have another that a colleague keeps.
 */
function openable(me: User): { sql: string; params: P[] } {
  if (me.role === 'admin') return { sql: '1 = 1', params: [] };
  return { sql: `(a.staff_id = ? OR u.manager_id = ? OR (a.staff_id IS NULL AND a.status NOT IN ('draft', 'withdrawn')))`, params: [me.id, me.id] };
}

/**
 * The log line of a change that is decided inside its UPDATE: when the statement before it
 * changed nothing, `action` is NULL, which the table refuses, and the whole batch is undone.
 */
export const logOrUndo = (c: Ctx, action: LogAction, o: { student?: number | null; ref?: string } = {}) =>
  stmt(
    c.env.DB, 'INSERT INTO access_log (user_id, student_id, action, ref) SELECT ?, ?, CASE WHEN changes() = 1 THEN ? END, ?',
    c.get('user').id, o.student ?? null, action, (o.ref ?? '').slice(0, 200),
  );
export const undone = (err: unknown) => /NOT NULL constraint failed: access_log\.action/.test(String(err));

/** ?page=, counted from 1. */
export const pageOf = (c: Ctx) => Math.min(10_000, Math.max(1, Math.trunc(Number(c.req.query('page'))) || 1));

// --- searching -----------------------------------------------------------

const PHONE = /^[\d\s+()-]+$/;
/** What was typed, word by word; a phone number is one word however it is spaced, and only its digits count. */
function wordsOf(q: string | undefined) {
  const s = text(q, 100).toLowerCase();
  const words = (PHONE.test(s) ? [s] : s.split(' ')).map((w) => (PHONE.test(w) ? w.replace(/\D/g, '') : w));
  return words.filter((w) => fold(w)).slice(0, 6);
}
/** One word in users.find, where names are folded but addresses are not. Not LIKE: D1 refuses patterns over 50 bytes. */
const FOUND = 'instr(u.find, ?) OR instr(u.find, ?)';

// --- the queue -----------------------------------------------------------

const FILTERS: Record<string, string> = {
  work: WORK,
  mine: `a.staff_id = ? AND NOT ${DONE}`,
  fix: `a.status = 'fix'`,
  university: `(${AWAY} OR a.status = 'accepted')`,
  done: DONE,
  all: '1 = 1',
};
const SOONEST = `ORDER BY ${DONE}, ${DUE} NULLS LAST, a.send_by NULLS LAST, a.id`;
/** Rows at once: 200 already take most of the 10 ms a request has. The counts tell how many there really are. */
const ROWS = 100;

app.get('/queue', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const asked = c.req.query('filter') ?? '';
  const filter = Object.hasOwn(FILTERS, asked) ? asked : 'work';
  const may = openable(me);
  const words = wordsOf(c.req.query('q'));
  // The database cannot fold, so the names of the universities people have applied to are compared here.
  const unis = words.length
    ? await all<{ id: number; names: string }>(
        db,
        `SELECT id, json_extract(data, '$.name') || ' ' || coalesce(json_extract(data, '$.name_local'), '') || ' ' || coalesce(json_extract(data, '$.aliases'), '') AS names
           FROM universities WHERE id IN (SELECT university_id FROM applications WHERE status != 'draft')`,
      )
    : [];
  const folded = unis.map((n) => ({ id: n.id, names: fold(n.names) }));
  // What is left of an erased student is a number for the statistics, nothing to work on.
  const where = `a.status != 'draft' AND u.erased_at IS NULL AND ${may.sql}${words.map(() => ` AND (${FOUND} OR a.university_id IN (SELECT value FROM json_each(?)))`).join('')}`;
  const params: P[] = [
    ...may.params,
    ...words.flatMap((w) => [fold(w), w, JSON.stringify(folded.filter((n) => n.names.includes(fold(w))).map((n) => n.id))]),
  ];
  const [applications, counts] = await Promise.all([
    appRows(
      c.env, me, `${where} AND ${FILTERS[filter]}`, filter === 'mine' ? [...params, me.id] : params,
      `${filter === 'done' ? 'ORDER BY a.updated_at DESC, a.id DESC' : SOONEST} LIMIT ${ROWS}`,
    ),
    first<Record<string, number>>(
      db,
      `SELECT ${Object.entries(FILTERS).map(([k, f]) => `count(*) FILTER (WHERE ${f}) AS "${k}"`).join(', ')}
         FROM applications a JOIN users u ON u.id = a.user_id WHERE ${where}`,
      me.id, ...params,
    ),
  ]);
  return c.json({ applications, counts });
});

// --- the dashboard -------------------------------------------------------

/** The last twelve months, 'YYYY-MM', this one last. */
const monthsTo = (today: string) => {
  const now = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => now - 11 + i).map((m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`);
};

app.get('/dashboard', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const today = tashkentToday();
  const months = monthsTo(today);
  const may = openable(me);
  const see = visible(me);
  const [urgent, [work, rest, stale, closing, results]] = await Promise.all([
    appRows(c.env, me, `${WORK} AND ${may.sql}`, may.params, `${SOONEST} LIMIT 10`),
    db.batch([
      stmt(
        db,
        `SELECT count(*) FILTER (WHERE ${WORK}) AS waiting, count(*) FILTER (WHERE ${DUE} < ?) AS late,
                count(*) FILTER (WHERE a.staff_id = ? AND NOT ${DONE}) AS mine, count(*) FILTER (WHERE a.status = 'fix') AS fix,
                count(*) FILTER (WHERE ${AWAY}) AS at_university, count(*) FILTER (WHERE a.status = 'accepted') AS accepted
           FROM applications a JOIN users u ON u.id = a.user_id WHERE ${may.sql}`,
        today, me.id, ...may.params,
      ),
      // Each number is that of the list it opens; the requests are open to all of our staff.
      stmt(
        db,
        `SELECT (SELECT count(*) FROM users u WHERE u.role = 'student' AND u.erased_at IS NULL AND ${see.sql}) AS students,
                (SELECT count(*) FROM requests WHERE status = 'open') AS requests,
                (SELECT count(DISTINCT m.student_id) FROM messages m JOIN users u ON u.id = m.student_id
                  WHERE u.role = 'student' AND m.staff = 0 AND m.read_at IS NULL AND ${see.sql}) AS threads,
                (SELECT count(*) FROM letters l JOIN users u ON u.id = l.user_id LEFT JOIN applications a ON a.id = l.application_id
                  WHERE l.handled_at IS NULL AND l.body != '' AND ${see.sql} AND (a.id IS NULL OR ${may.sql})) AS letters`,
        ...see.params, ...see.params, ...see.params, ...may.params,
      ),
      stmt(db, `SELECT id, json_extract(data, '$.name') AS name, checked_at FROM universities WHERE active = 1 AND checked_at < ? ORDER BY checked_at, id`, addDays(today, -90)),
      stmt(
        db,
        `SELECT a.id, json_extract(a.uni, '$.name') AS university, u.name AS student, a.status, a.send_by, a.close_on
           FROM applications a JOIN users u ON u.id = a.user_id
          WHERE (a.status = 'draft' OR a.status = 'fix' OR ${WORK}) AND a.sent_at IS NULL AND a.close_on BETWEEN ? AND ? AND ${may.sql}
          ORDER BY a.close_on, a.id LIMIT 50`,
        today, addDays(today, 30), ...may.params,
      ),
      // Each application counts once in the month it was sent and once in the month of the answer.
      stmt(
        db,
        `SELECT strftime('%Y-%m', d.value, '+5 hours') AS month, count(*) FILTER (WHERE d.key = 0) AS sent,
                count(*) FILTER (WHERE d.key = 1 AND a.status IN ('accepted', 'enrolled', 'declined')) AS accepted,
                count(*) FILTER (WHERE d.key = 1 AND a.status = 'rejected') AS rejected
           FROM applications a JOIN users u ON u.id = a.user_id JOIN json_each(json_array(a.sent_at, a.decided_at)) d
          WHERE d.value >= datetime(?, '-5 hours') AND ${may.sql} GROUP BY 1`,
        `${months[0]}-01`, ...may.params,
      ),
    ]),
  ]);
  const by = new Map((results.results as Dashboard['results']).map((r) => [r.month, r]));
  return c.json({
    urgent,
    counts: { ...(work.results[0] as object), ...(rest.results[0] as object) } as Dashboard['counts'],
    stale: stale.results as Dashboard['stale'],
    closing: closing.results as Dashboard['closing'],
    results: months.map((month) => by.get(month) ?? { month, sent: 0, accepted: 0, rejected: 0 }),
  } satisfies Dashboard);
});

// --- students ------------------------------------------------------------

const PAGE = 50;

/** Our own work first, then the student's step, then the university; drafts and finished ones last. */
const ATTENTION = `CASE WHEN ${WORK} THEN 0 WHEN ${among(['fix', 'interview', 'accepted'])} THEN 1 WHEN a.status = 'draft' THEN 3 WHEN ${DONE} THEN 4 ELSE 2 END,
  coalesce(${DUE}, CASE a.status WHEN 'fix' THEN a.send_by WHEN 'interview' THEN a.interview_at WHEN 'accepted' THEN a.offer_until ELSE a.expected_on END) NULLS LAST, a.id`;

interface Row {
  id: number;
  name: string;
  email: string;
  find: string;
  percent: number | null;
  manager_id: number | null;
  manager: string | null;
  applications: number;
  status: Status | null;
  created_at: string;
  seen_at: string | null;
}
function studentRows(me: User): { sql: string; params: P[] } {
  const may = openable(me);
  return {
    sql: `SELECT u.id, u.name, u.email, u.find, p.percent, u.manager_id, w.name AS manager, u.created_at, u.seen_at,
                 (SELECT count(*) FROM applications a WHERE a.user_id = u.id AND ${may.sql}) AS applications,
                 (SELECT a.status FROM applications a WHERE a.user_id = u.id AND ${may.sql} ORDER BY ${ATTENTION} LIMIT 1) AS status
            FROM users u LEFT JOIN profiles p ON p.user_id = u.id LEFT JOIN users w ON w.id = u.manager_id`,
    params: [...may.params, ...may.params],
  };
}
const studentRow = ({ find, manager_id, manager, percent, ...r }: Row): StudentRow => {
  // The profile is sealed; the digits at the end of users.find are the same number.
  const phone = / (\d+)$/.exec(find)?.[1];
  return { ...r, phone: phone ? `+${phone}` : '', percent: percent ?? 0, manager: manager_id ? { id: manager_id, name: manager ?? '' } : null };
};

app.get('/students', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const words = wordsOf(c.req.query('q'));
  const see = visible(me);
  const where = `u.role = 'student' AND u.erased_at IS NULL AND ${see.sql}${words.map(() => ` AND (${FOUND})`).join('')}`;
  const params = [...see.params, ...words.flatMap((w) => [fold(w), w])];
  const rows = studentRows(me);
  const [list, count] = await db.batch([
    stmt(db, `${rows.sql} WHERE ${where} ORDER BY u.id DESC LIMIT ${PAGE} OFFSET ?`, ...rows.params, ...params, (pageOf(c) - 1) * PAGE),
    stmt(db, `SELECT count(*) AS n FROM users u WHERE ${where}`, ...params),
  ]);
  return c.json({ students: (list.results as unknown as Row[]).map(studentRow), total: (count.results[0] as { n: number }).n, page_size: PAGE });
});

app.get('/students/:id', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const s = await needStudent(c, paramId(c));
  await logAccess(c, 'profile', { student: s.id });
  const rows = studentRows(me);
  const may = openable(me);
  const [row, { profile }, documents, apps] = await Promise.all([
    first<Row>(db, `${rows.sql} WHERE u.id = ?`, ...rows.params, s.id),
    readProfile(c.env, s.id),
    docsOf(db, s.id),
    appRows(c.env, me, `a.user_id = ? AND ${may.sql}`, [s.id, ...may.params]),
  ]);
  return c.json({
    ...studentRow(row!),
    ...completeness(profile),
    lang: s.lang,
    email_verified: !!s.email_verified,
    profile,
    problems: profileProblems(profile),
    documents,
    apps,
    inbox: s.inbox && c.env.INBOX_DOMAIN ? `${s.inbox}@${c.env.INBOX_DOMAIN}` : null,
  } satisfies StudentDetail);
});

/** Of the users table: who may keep a student. */
const OURS = `active = 1 AND role IN ('staff', 'admin')`;

/** Who manages the student: staff take a free one or give up their own, the admin gives them to anyone. */
app.patch('/students/:id', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const s = await needStudent(c, paramId(c));
  const { manager_id: to } = await body(c);
  if (to === undefined) bad('required:manager_id');
  const own = s.manager_id === null || s.manager_id === me.id;
  if (me.role !== 'admin' && (!own || (to !== null && to !== me.id))) bad('has_manager', 409);
  const keeper = typeof to === 'number' ? await first<{ name: string }>(db, `SELECT name FROM users WHERE id = ? AND ${OURS}`, to) : null;
  if (to !== null && !keeper) bad('invalid:manager_id');
  if (to === s.manager_id) return c.json({ ok: true });
  try {
    await db.batch([
      stmt(
        db, `UPDATE users SET manager_id = ?1 WHERE id = ?2 AND manager_id IS ?3 AND (?1 IS NULL OR EXISTS (SELECT 1 FROM users WHERE id = ?1 AND ${OURS}))`,
        to as number | null, s.id, s.manager_id,
      ),
      logOrUndo(c, 'take', { student: s.id, ref: keeper?.name }),
    ]);
  } catch (err) {
    if (!undone(err)) throw err;
    // Somebody else was faster, or the keeper has just been switched off.
    if (me.role === 'admin') bad('changed', 409);
    bad('has_manager', 409);
  }
  return c.json({ ok: true });
});

/** Staff correct what the student typed. */
app.patch('/students/:id/profile', async (c) => {
  const s = await needStudent(c, paramId(c));
  const b = await body(c);
  const { profile: old } = await readProfile(c.env, s.id);
  const next = cleanProfile(b, old);
  const changed = (Object.keys(next) as (keyof Profile)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(old[k]));
  // Written before the change, so that there is none without its line; and also when nothing
  // changes, because the answer shows the whole profile.
  await logAccess(c, 'profile', { student: s.id, ref: changed.join() });
  return c.json(await saveProfile(c.env, s, b));
});

// --- colleagues and conversations ----------------------------------------

app.get('/people', async (c) =>
  c.json({ people: await all(c.env.DB, `SELECT id, name FROM users WHERE ${OURS} ORDER BY name COLLATE NOCASE, id`) }),
);

app.get('/threads', async (c) => {
  const see = visible(c.get('user'));
  const rows = await all<{ id: number; name: string; body: string; at: string; staff: number; unread: number }>(
    c.env.DB,
    `SELECT u.id, u.name, substr(m.body, 1, 200) AS body, m.created_at AS at, m.staff,
            (SELECT count(*) FROM messages x WHERE x.student_id = u.id AND x.staff = 0 AND x.read_at IS NULL) AS unread
       FROM users u JOIN messages m ON m.id = (SELECT max(id) FROM messages WHERE student_id = u.id)
      WHERE u.role = 'student' AND ${see.sql} ORDER BY unread > 0 DESC, m.id DESC LIMIT 200`,
    ...see.params,
  );
  return c.json({ threads: rows.map((r): Thread => ({ student: { id: r.id, name: r.name }, last: { body: r.body, at: r.at, staff: !!r.staff }, unread: r.unread })) });
});

export default app;
