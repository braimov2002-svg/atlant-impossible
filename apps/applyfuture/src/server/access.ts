// The one place that decides who may see whom.
//   student – only themselves
//   staff   – students they manage or whose application they keep, and
//             sent applications nobody has taken yet
//   admin   – everyone
// Anything else does not exist for the person asking: 404, never 403.
import type { LogAction } from '../shared/types';
import { bad, first, run, stmt, type Ctx, type P, type User } from './db';

/**
 * SQL for lists: which students `me` may see. `u` is the alias of the users table.
 * Use as: `WHERE u.role = 'student' AND ${visible(me).sql}` with `...visible(me).params`.
 */
export function visible(me: User, u = 'u'): { sql: string; params: P[] } {
  if (me.role === 'admin') return { sql: '1 = 1', params: [] };
  if (me.role === 'student') return { sql: `${u}.id = ?`, params: [me.id] };
  return {
    sql: `(${u}.manager_id = ? OR EXISTS (SELECT 1 FROM applications va WHERE va.user_id = ${u}.id AND (va.staff_id = ? OR (va.staff_id IS NULL AND va.status NOT IN ('draft', 'withdrawn')))))`,
    params: [me.id, me.id],
  };
}

/**
 * SQL for lists: which applications `a` of students `u` somebody of our staff may open, by needApplication's rule.
 * It is narrower than visible(): a student I know from one application may have another that a colleague keeps.
 * `scan`: for looking through all applications. It asks once for my students and does without `u`.
 * What is found out by looking somewhere else comes last: it is only asked when nothing else decides.
 */
export function openable(me: User, scan = false): { sql: string; params: P[] } {
  if (me.role === 'admin') return { sql: '1 = 1', params: [] };
  const mine = scan ? 'a.user_id IN (SELECT id FROM users WHERE manager_id = ?)' : 'u.manager_id = ?';
  return { sql: `(a.staff_id = ? OR (a.staff_id IS NULL AND a.status NOT IN ('draft', 'withdrawn')) OR ${mine})`, params: [me.id, me.id] };
}

export async function canSee(db: D1Database, me: User, studentId: number): Promise<boolean> {
  if (me.role === 'student') return me.id === studentId;
  const v = visible(me);
  return !!(await first(db, `SELECT 1 FROM users u WHERE u.id = ? AND u.role = 'student' AND ${v.sql}`, studentId, ...v.params));
}

export interface StudentRowDb {
  id: number;
  name: string;
  email: string;
  lang: 'uz' | 'ru' | 'en';
  email_verified: number;
  manager_id: number | null;
  inbox: string | null;
  created_at: string;
  seen_at: string | null;
}
/** The student, if the signed-in person may see them; otherwise 404. */
export async function needStudent(c: Ctx, id: number): Promise<StudentRowDb> {
  const me = c.get('user');
  const row = await first<StudentRowDb>(
    c.env.DB,
    `SELECT id, name, email, lang, email_verified, manager_id, inbox, created_at, seen_at FROM users WHERE id = ? AND role = 'student' AND erased_at IS NULL`,
    id,
  );
  if (!row || !(await canSee(c.env.DB, me, id))) return bad('not_found', 404);
  return row;
}

export interface ApplicationDb {
  id: number;
  user_id: number;
  university_id: number;
  program_code: string;
  term: string;
  major: string;
  status: import('../shared/status').Status;
  staff_id: number | null;
  uni: string;
  program: string;
  needs: string | null;
  snapshot: string | null;
  close_on: string | null;
  close_sure: number;
  send_by: string | null;
  check_due: string | null;
  send_due: string | null;
  expected_on: string | null;
  interview_at: string | null;
  interview_place: string;
  offer_until: string | null;
  moved_from: string | null;
  app_number: string;
  courier: string;
  tracking: string;
  student_note: string;
  created_at: string;
  submitted_at: string | null;
  sent_at: string | null;
  decided_at: string | null;
  updated_at: string;
}
/**
 * The application, if the signed-in person may see it; otherwise 404.
 * Staff see one application when they keep it, manage the student, or nobody has taken it. Of an erased student only
 * the numbers are left, and nobody writes anything about them any more.
 */
export async function needApplication(c: Ctx, id: number, gone = false): Promise<ApplicationDb> {
  const me = c.get('user');
  const row = await first<ApplicationDb & { manager_id: number | null }>(
    c.env.DB, 'SELECT a.*, u.manager_id FROM applications a JOIN users u ON u.id = a.user_id AND (u.erased_at IS NULL OR ?2) WHERE a.id = ?1', id, gone ? 1 : 0,
  );
  const ok =
    !!row &&
    (me.role === 'admin' ||
      (me.role === 'student'
        ? row.user_id === me.id
        : row.staff_id === me.id || row.manager_id === me.id || (row.staff_id === null && !['draft', 'withdrawn'].includes(row.status))));
  if (!ok) return bad('not_found', 404);
  const { manager_id: _, ...app } = row!;
  return app;
}

/** Notes who of the staff opened or changed what. A student's look at their own things is not logged. */
export const logStmt = (c: Ctx, action: LogAction, o: { student?: number | null; ref?: string } = {}) =>
  stmt(c.env.DB, 'INSERT INTO access_log (user_id, student_id, action, ref) VALUES (?, ?, ?, ?)', c.get('user').id, o.student ?? null, action, (o.ref ?? '').slice(0, 200));
export async function logAccess(c: Ctx, action: LogAction, o: { student?: number | null; ref?: string } = {}) {
  if (c.get('user').role !== 'student') await logStmt(c, action, o).run();
}

/**
 * The same for a mere look. A file comes piece by piece, and an open page reads itself anew: whoever looks
 * at the same thing again within the hour leaves no further line.
 */
export async function logLook(c: Ctx, action: 'file' | 'profile', o: { student: number; ref?: string }) {
  if (c.get('user').role === 'student') return;
  await run(
    c.env.DB,
    `INSERT INTO access_log (user_id, student_id, action, ref) SELECT ?1, ?2, ?3, ?4
      WHERE NOT EXISTS (SELECT 1 FROM access_log WHERE student_id = ?2 AND id > (SELECT max(id) FROM access_log) - 1000 AND user_id = ?1 AND action = ?3 AND ref = ?4 AND created_at > datetime('now', '-1 hour'))`,
    c.get('user').id, o.student, action, (o.ref ?? '').slice(0, 200),
  );
}

/** SQL: one of our staff, or a student they look after. No stranger can make such an account. */
export const inCare = (u: string) => `(${u}.role <> 'student' OR ${u}.manager_id IS NOT NULL OR EXISTS (SELECT 1 FROM applications k WHERE k.user_id = ${u}.id AND k.staff_id IS NOT NULL))`;
/** Whether that is so for whoever is asking: where strangers have used up the room, they go on. */
export const lookedAfter = async (c: Ctx) => !!(await first(c.env.DB, `SELECT 1 FROM users u WHERE u.id = ? AND ${inCare('u')}`, c.get('user').id));

/** Counts `by` more under `key`, for `minutes` from the first one on; answers how many there are. */
export const countStmt = (db: D1Database, key: string, minutes: number, by = 1) =>
  stmt(
    db,
    `INSERT INTO attempts (key, n, until) VALUES (?1, ?3, datetime('now', '+' || ?2 || ' minutes'))
     ON CONFLICT (key) DO UPDATE SET
       n = CASE WHEN until < datetime('now') THEN excluded.n ELSE n + excluded.n END,
       until = CASE WHEN until < datetime('now') THEN excluded.until ELSE until END
     RETURNING n`,
    key, minutes, by,
  );
/** Counts a try (or `by` of them); stops with 429 once there were more than `max` in `minutes`. */
export async function limit(db: D1Database, key: string, max: number, minutes: number, { by = 1, code = 'too_many' } = {}) {
  const row = await countStmt(db, key, minutes, by).first<{ n: number }>();
  if (row!.n > max) bad(code, 429);
}
/**
 * Mails a day that people ask for themselves, to prove an address or to get a new password. The mail service
 * sends a hundred a day for free: whatever anybody asks for here, news about applications find room. Made-up
 * accounts cost nothing: they must not use up what somebody who has lost the password needs.
 */
export const MAILS = { mails: 40, 'mails:proven': 20 };
export const clearLimit = (db: D1Database, key: string) => run(db, 'DELETE FROM attempts WHERE key = ?', key);
