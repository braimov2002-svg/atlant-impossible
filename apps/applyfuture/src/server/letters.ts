// Letters from universities: those that came by mail (inbox.ts) and those our staff put
// in (routes/letters.ts). The text is sealed like the documents. Who may read a letter
// is decided by the caller.
import { FILE_MAX } from '../shared/limits';
import type { Status } from '../shared/status';
import type { Letter, Person } from '../shared/types';
import { openText, sealText } from './crypto';
import { all, bad, parse, run, stmt, type Bindings, type P } from './db';
import { dropFiles, FREE, saveFile, type FileRow } from './files';
import { noticeStmt, type NewNotice } from './notices';

export const MAX_FILES = 5;
/**
 * All files of one letter together. On the free plan a request may ask the database 50
 * times, and a file takes one of them for every half megabyte.
 */
export const MAX_TOGETHER = FILE_MAX;

const about = (id: number) => `letter:${id}`;

interface Row {
  id: number;
  application_id: number | null;
  source: Letter['source'];
  sender: string;
  subject: string;
  body: string;
  suggested: Status | null;
  handled: number;
  created_at: string;
  student_id: number;
  student: string;
  university: string | null;
  files: string;
}

/** Letters opened and ready for the screen, the newest first. `where` speaks of `l`, its student `u` and its application `a`. */
export async function readLetters(env: Bindings, where: string, params: P[], limit = 100): Promise<{ letter: Letter; student: Person; university: string }[]> {
  const rows = await all<Row>(
    env.DB,
    `SELECT l.id, l.application_id, l.source, l.sender, l.subject, l.body, l.suggested, l.handled_at IS NOT NULL AS handled, l.created_at,
            u.id AS student_id, u.name AS student, json_extract(a.uni, '$.name') AS university,
            (SELECT json_group_array(json_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size))
               FROM letter_files lf JOIN files f ON f.id = lf.file_id WHERE lf.letter_id = l.id) AS files
       FROM letters l JOIN users u ON u.id = l.user_id LEFT JOIN applications a ON a.id = l.application_id
      WHERE l.body != '' AND ${where} ORDER BY l.id DESC LIMIT ${limit}`,
    ...params,
  );
  return Promise.all(
    rows.map(async (r) => ({
      letter: {
        id: r.id, application_id: r.application_id, from: r.sender, subject: r.subject, body: await openText(env, r.body, about(r.id)), source: r.source,
        suggested: r.suggested, handled: !!r.handled, files: parse<Letter['files']>(r.files, []).sort((x, y) => x.id - y.id), created_at: r.created_at,
      },
      student: { id: r.student_id, name: r.student },
      university: r.university ?? '',
    })),
  );
}

/** The letters about one application, the newest first, opened and ready for the screen. */
export const lettersFor = async (env: Bindings, applicationId: number): Promise<Letter[]> =>
  (await readLetters(env, 'l.application_id = ?', [applicationId])).map((x) => x.letter);

export interface NewLetter {
  studentId: number;
  applicationId: number | null;
  source: Letter['source'];
  /** Who of our staff wrote it down: they know what is in it, so it does not wait for anybody. */
  by?: number;
  from: string;
  subject: string;
  body: string;
  /** From a mail; or the number of a file that came ahead of our own letter (routes/files.ts), if the caller may use it. */
  files: ({ name: string; bytes: Uint8Array<ArrayBuffer> } | number)[];
  suggested?: Status | null;
  /** Message-ID of the mail. */
  messageId?: string | null;
  notices?: NewNotice[];
}

/**
 * Stores a letter with its files, its line in the history and its notifications: all of
 * it or nothing. Answers its id, or null when this very mail is already there.
 */
export async function addLetter(env: Bindings, l: NewLetter): Promise<number | null> {
  const db = env.DB;
  const by = l.by ?? null;
  const files: number[] = [];
  const ahead = l.files.filter((f) => typeof f === 'number');
  let id = 0;
  try {
    for (const f of l.files) files.push(typeof f === 'number' ? f : await saveFile(env, { studentId: l.studentId, by, ...f }));
    // The text is sealed for its own row, so the row comes first. Nothing shows it before the text is in.
    const res = await run(
      db,
      `INSERT INTO letters (user_id, application_id, source, sender, subject, suggested, handled_by, handled_at)
       SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, CASE WHEN ?7 IS NOT NULL THEN datetime('now') END FROM users WHERE id = ?1 AND erased_at IS NULL`,
      l.studentId, l.applicationId, l.source, l.from, l.subject, l.suggested ?? null, by,
    );
    // The student has been removed for good, maybe while this mail was on its way in.
    if (!res.meta.changes) bad('not_found', 404);
    id = res.meta.last_row_id;
    await db.batch([
      stmt(db, 'UPDATE letters SET body = ?, message_id = ? WHERE id = ?', await sealText(env, l.body, about(id)), l.messageId || null, id),
      // Not free any more: the number becomes NULL, which the table refuses, and the whole batch is undone.
      ...files.map((x) => stmt(db, `INSERT INTO letter_files (letter_id, file_id) VALUES (?1, (SELECT id FROM files f WHERE id = ?2 AND ${FREE}))`, id, x)),
      ...ahead.map((x) => stmt(db, 'UPDATE files SET user_id = ? WHERE id = ?', l.studentId, x)),
      ...(l.applicationId
        ? [
            stmt(db, `INSERT INTO events (application_id, user_id, kind, note, created_at) SELECT application_id, ?, 'letter', subject, created_at FROM letters WHERE id = ?`, by, id),
            stmt(db, `UPDATE applications SET updated_at = datetime('now') WHERE id = ?`, l.applicationId),
          ]
        : []),
      ...(l.notices ?? []).map((n) => noticeStmt(db, n)),
    ]);
    return id;
  } catch (err) {
    // Those that came ahead wait for the next try, unless there will be none: the student is gone.
    const ours = (err as Error).message === 'not_found' ? files : files.filter((x) => !ahead.includes(x));
    if (ours.length) {
      await dropFiles(env, await all<Pick<FileRow, 'id' | 'parts' | 'store'>>(db, 'SELECT id, parts, store FROM files WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ours)));
    }
    if (id) await run(db, 'DELETE FROM letters WHERE id = ?', id);
    if (/UNIQUE constraint failed: letters\./.test(String(err))) return null;
    if (/NOT NULL constraint failed: letter_files/.test(String(err))) bad('file_gone', 409);
    throw err;
  }
}
