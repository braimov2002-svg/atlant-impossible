// Everything we have of a student, for themselves (GET /api/auth/export); the files come by their own addresses.
// What only our staff may read stays out: the privacy page says how to ask for it.
import type { Lang } from '../shared/names';
import { noticeText, type NoticeKind } from '../shared/notify';
import type { Export } from '../shared/types';
import { byStudent, snapshotOf } from './apps';
import { openText } from './crypto';
import { parse, stmt, type Bindings } from './db';
import { readLetters } from './letters';
import { readProfile } from './profiles';

const PARTS = {
  account: 'SELECT email, name, lang, google_sub IS NOT NULL AS google, mail_on, inbox, consent_at, consent_version, seen_at, created_at FROM users WHERE id = ?',
  documents: `SELECT d.id, d.type, d.part, d.lang, d.about, d.title, d.status, d.reason, d.expires_on, d.reviewed_at, d.replaced_by, d.created_at, f.name, f.mime, f.size
                FROM documents d JOIN files f ON f.id = d.file_id WHERE d.user_id = ? ORDER BY d.id`,
  applications: `SELECT id, json_extract(uni, '$.name') AS university, program_code AS program, term, major, status, student_note, iif(${byStudent('a')}, 'student', 'us') AS sender, app_number,
                        courier, tracking, interview_at, interview_place, offer_until, snapshot, created_at, submitted_at, sent_at, decided_at FROM applications a WHERE user_id = ? ORDER BY id`,
  papers: `SELECT x.application_id, x.key, x.document_id, x.added_at, x.replaced_at
             FROM application_docs x JOIN applications a ON a.id = x.application_id WHERE a.user_id = ? ORDER BY x.id`,
  // Every step is theirs to see; a private note under it is not (apps.ts).
  steps: `SELECT e.application_id, e.kind, e.status, e.doc, iif(e.public, e.note, '') AS note, e.created_at
            FROM events e JOIN applications a ON a.id = e.application_id WHERE a.user_id = ? AND (e.public OR e.kind = 'status') ORDER BY e.id`,
  messages: `SELECT coalesce(w.name, '') AS author, m.staff, m.body, m.application_id, m.created_at FROM messages m LEFT JOIN users w ON w.id = m.author_id WHERE m.student_id = ? ORDER BY m.id`,
  saved: 'SELECT i.name AS university, f.created_at FROM favorites f JOIN institutions i ON i.id = f.university_id WHERE f.user_id = ? ORDER BY f.created_at',
  watched: 'SELECT country, created_at FROM country_watch WHERE user_id = ?',
  requests: 'SELECT name, country, note, status, answer, created_at, answered_at FROM requests WHERE user_id = ? ORDER BY id',
  reports: `SELECT i.name AS university, r.program_code AS program, r.part, r.text, r.state, r.answer, r.created_at, r.answered_at
              FROM reports r JOIN institutions i ON i.id = r.institution_id WHERE r.user_id = ? ORDER BY r.id`,
  notifications: 'SELECT kind, params, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id',
  devices: 'SELECT endpoint, created_at FROM push_subs WHERE user_id = ?',
};

export async function exportOf(env: Bindings, me: { id: number; lang: Lang }): Promise<Export> {
  const [{ profile }, letters, rows] = await Promise.all([
    readProfile(env, me.id),
    readLetters(env, 'l.user_id = ?', [me.id], -1),
    env.DB.batch<any>(Object.values(PARTS).map((sql) => stmt(env.DB, sql, me.id))),
  ]);
  const { account, documents, applications, papers, steps, notifications, ...rest } = Object.fromEntries(Object.keys(PARTS).map((part, i) => [part, rows[i].results]));
  const of = (id: number, list: any[]) => list.filter((x) => x.application_id === id).map(({ application_id, ...x }) => x);
  return {
    account: account[0],
    profile,
    documents,
    applications: await Promise.all(applications.map(async ({ snapshot, ...a }) => ({
      ...a,
      sent: snapshot && parse(await openText(env, snapshot, snapshotOf(a.id)), null),
      papers: of(a.id, papers),
      steps: of(a.id, steps),
    }))),
    letters: letters.map(({ letter: { suggested, handled, ...l } }) => l),
    notifications: notifications.map(({ kind, params, ...n }) => {
      const { title, body } = noticeText(kind as NoticeKind, parse(params, {}), me.lang);
      return { title, text: body, ...n };
    }),
    ...rest,
  };
}
