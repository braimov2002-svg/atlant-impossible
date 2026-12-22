import { Hono } from 'hono';
import { sha256 } from '../crypto';
import { all, first, type Env } from '../db';
import { DEFAULTS, getSettings } from '../settings';

const app = new Hono<Env>();

/**
 * All that the answer depends on, without opening a document. updated_at counts whole seconds:
 * as long as the second of the last change is running another one may follow unseen, so until
 * then no two answers get the same version. The numbers of our students are open to everybody: one
 * or two answers would tell how a certain person fared, and the app uses them only from safe_count on.
 */
const STATE = `
  SELECT count(*) AS n, sum(active) AS shown, max(updated_at) AS changed,
         CASE WHEN max(updated_at) >= datetime('now') THEN random() END AS fresh,
         (SELECT json_group_object(key, value) FROM settings WHERE key IN ('rates', 'rates_on', 'rules')) AS settings,
         (SELECT json_group_object(u.id || ':' || d.level, json_object('answers', d.answers, 'accepted', d.accepted)) FROM (
            SELECT university_id, json_extract(program, '$.level') AS level, count(*) AS answers, sum(status <> 'rejected') AS accepted
              FROM applications WHERE status IN ('accepted', 'enrolled', 'declined', 'rejected') GROUP BY 1, 2
             HAVING count(*) >= max(3, coalesce((SELECT json_extract(value, '$.safe_count') FROM settings WHERE key = 'rules'), ${DEFAULTS.rules.safe_count}))) d
            JOIN universities u ON u.id = d.university_id AND u.active = 1) AS stats
    FROM universities`;

/**
 * The last full answer, kept as long as this copy of the Worker lives. Reading and joining a
 * megabyte of documents takes about all of the 10 ms a request has; it must not happen for
 * every visitor.
 */
let last = { version: '', body: new Uint8Array() };

app.get('/', async (c) => {
  const db = c.env.DB;
  const state = (await first<{ stats: string }>(db, STATE))!;
  // The defaults fill what the settings leave out, and a new release may bring other ones.
  const version = (await sha256(JSON.stringify([state, DEFAULTS]))).slice(0, 16);
  const etag = `"${version}"`;
  // Handed over with the answer: set on `c` they would go out with an error too, and browsers would keep it.
  const headers = { etag, 'cache-control': 'public, max-age=60, stale-while-revalidate=86400' };
  // A compressed answer comes back with the weak form, W/"…".
  const known = (c.req.header('if-none-match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''));
  if (known.includes(etag)) return c.body(null, 304, headers);

  if (last.version !== version) {
    const [rows, { rates, rates_on, rules }] = await Promise.all([
      all<{ id: number; data: string }>(db, `SELECT id, data FROM universities WHERE active = 1 ORDER BY country, json_extract(data, '$.name')`),
      getSettings(db),
    ]);
    // Joined as they are: parsing and writing every document again would double the work. And as
    // bytes: one long text of them all would cost a third more.
    const rest = JSON.stringify({ version, rates, rates_on, rules }).slice(0, -1);
    const text = new TextEncoder();
    const parts = rows.flatMap((r, i) => [text.encode(`${i ? ',' : ''}{"id":${r.id},`), text.encode(r.data).subarray(1)]);
    const body = new Blob([text.encode(`${rest},"stats":${state.stats},"universities":[`), ...parts, text.encode(']}')]);
    last = { version, body: new Uint8Array(await body.arrayBuffer()) };
  }
  return c.body(last.body, 200, { ...headers, 'content-type': 'application/json' });
});

export default app;
