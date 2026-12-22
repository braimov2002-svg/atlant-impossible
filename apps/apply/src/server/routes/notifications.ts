// The bell, the devices to wake, and the small "anything new?" every open app asks.
import { Hono } from 'hono';
import { noticeText, type NoticeKind, type NoticeParams } from '../../shared/notify';
import type { Notice, Pulse } from '../../shared/types';
import { openable, visible } from '../access';
import { sha256 } from '../crypto';
import { bad, body, first, parse, run, stmt, type Ctx, type Env, type P, type User } from '../db';
import { pushEndpoint } from '../push';

const app = new Hono<Env>();

app.get('/notifications', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  // By time and not by number: a renewed one comes to the top again.
  const [list, count] = await db.batch([
    stmt(
      db,
      `SELECT id, kind, params, link, created_at, read_at IS NOT NULL AS read FROM notifications
        WHERE user_id = ?1 AND (?2 = 0 OR (created_at, id) < (SELECT created_at, id FROM notifications WHERE id = ?2 AND user_id = ?1))
        ORDER BY created_at DESC, id DESC LIMIT 50`,
      me.id, Number(c.req.query('before')) || 0,
    ),
    stmt(db, 'SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', me.id),
  ]);
  return c.json({
    notifications: (list.results as (Omit<Notice, 'params' | 'read'> & { params: string; read: number })[]).map((n): Notice => ({ ...n, params: parse(n.params, {}), read: !!n.read })),
    unread: (count.results[0] as { n: number }).n,
  });
});

app.post('/notifications/read', async (c) => {
  const { ids } = c.req.header('content-type') ? await body(c) : {};
  if (ids != null && !Array.isArray(ids)) bad('invalid:ids');
  await run(
    c.env.DB,
    `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ?1 AND read_at IS NULL AND (?2 IS NULL OR id IN (SELECT value FROM json_each(?2)))`,
    c.get('user').id, ids == null ? null : JSON.stringify((ids as unknown[]).slice(0, 1000)),
  );
  return c.json({ ok: true });
});

/** What a push was about: the service worker asks, because the push itself says nothing. */
app.get('/notifications/latest', async (c) => {
  const me = c.get('user');
  const n = await first<{ id: number; kind: NoticeKind; params: string; link: string }>(
    c.env.DB, 'SELECT id, kind, params, link FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1', me.id,
  );
  return c.json(n ? { id: n.id, ...noticeText(n.kind, parse<NoticeParams>(n.params, {}), me.lang), link: n.link } : { id: 0 });
});

// --- devices -------------------------------------------------------------

const endpointOf = async (c: Ctx) => pushEndpoint((await body(c)).endpoint) ?? bad('invalid:endpoint');

app.post('/push', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const endpoint = await endpointOf(c);
  await db.batch([
    // A shared device tells its news to whoever signed in on it last.
    stmt(db, `INSERT INTO push_subs (endpoint, user_id) VALUES (?, ?) ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, created_at = datetime('now')`, endpoint, me.id),
    stmt(
      db,
      `DELETE FROM push_subs WHERE user_id = ?1 AND endpoint NOT IN (
         SELECT endpoint FROM push_subs WHERE user_id = ?1 ORDER BY endpoint = ?2 DESC, created_at DESC, rowid DESC LIMIT 10)`,
      me.id, endpoint,
    ),
  ]);
  return c.json({ ok: true });
});

app.delete('/push', async (c) => {
  await run(c.env.DB, 'DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', await endpointOf(c), c.get('user').id);
  return c.json({ ok: true });
});

// --- the pulse -----------------------------------------------------------

/**
 * One query, indexes only: every open app asks it twice a minute. `marks` is anything
 * that comes out differently once something the person may see has changed.
 */
export function pulseSql(me: User): { sql: string; params: P[] } {
  const notices = '(SELECT count(*) FROM notifications WHERE user_id = ?1 AND read_at IS NULL) AS notices';
  const newest = '(SELECT max(id) FROM notifications WHERE user_id = ?1)';
  if (me.role === 'student') {
    return {
      sql: `SELECT ${notices},
                   (SELECT count(*) FROM messages WHERE student_id = ?1 AND staff = 1 AND read_at IS NULL) AS messages,
                   json_array(
                     ${newest},
                     (SELECT max(id) FROM messages WHERE student_id = ?1),
                     (SELECT count(*) FROM messages WHERE student_id = ?1 AND staff = 0 AND read_at IS NULL),
                     (SELECT max(id) FROM letters WHERE user_id = ?1),
                     (SELECT count(*) || max(updated_at) FROM applications WHERE user_id = ?1),
                     (SELECT count(*) || max(created_at) || coalesce(max(reviewed_at), '') FROM documents WHERE user_id = ?1),
                     (SELECT updated_at FROM profiles WHERE user_id = ?1)) AS marks`,
      params: [me.id],
    };
  }
  const see = visible(me);
  const may = openable(me);
  return {
    sql: `SELECT ${notices},
                 (SELECT count(DISTINCT m.student_id) FROM messages m JOIN users u ON u.id = m.student_id WHERE m.read_at IS NULL AND m.staff = 0 AND ${see.sql}) AS messages,
                 (SELECT count(*) FROM applications a JOIN users u ON u.id = a.user_id WHERE a.status IN ('submitted', 'preparing') AND u.erased_at IS NULL AND ${may.sql}) AS queue,
                 (SELECT count(*) FROM requests WHERE status = 'open') AS requests,
                 json_array(
                   ${newest},
                   (SELECT max(id) FROM events),
                   (SELECT max(id) FROM messages),
                   (SELECT count(*) FROM messages WHERE read_at IS NULL),
                   (SELECT max(id) FROM letters),
                   (SELECT count(*) FROM letters WHERE handled_at IS NULL),
                   (SELECT max(id) FROM documents),
                   (SELECT max(reviewed_at) FROM documents WHERE reviewed_at IS NOT NULL),
                   (SELECT max(id) FROM requests)) AS marks`,
    params: [me.id, ...see.params, ...may.params],
  };
}

app.get('/pulse', async (c) => {
  const { sql, params } = pulseSql(c.get('user'));
  const { marks, ...counts } = (await first<Omit<Pulse, 'stamp'> & { marks: string }>(c.env.DB, sql, ...params))!;
  // Hashed, because a colleague need not know how much there is of what they may not see.
  return c.json({ ...counts, stamp: (await sha256(marks + JSON.stringify(counts))).slice(0, 16) } satisfies Pulse);
});

export default app;
