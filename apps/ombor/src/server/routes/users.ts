import { Hono } from 'hono';
import type { User } from '../../shared/types';
import { hashPassword, only, validPassword } from '../auth';
import { all, bad, first, isRole, lc, need, run, type Env } from '../db';

const app = new Hono<Env>();
app.use(only()); // administrators only

/** A signed-in account seen within this many days counts as active. */
export const ACTIVE_DAYS = 7;

/** Account status: switched off, never signed in, active, or inactive (no sign-in for ACTIVE_DAYS). */
export function statusOf(active: number, lastSeen: string | null, now = Date.now()): 'disabled' | 'never' | 'active' | 'inactive' {
  if (!active) return 'disabled';
  if (!lastSeen) return 'never';
  const seen = Date.parse(`${lastSeen.replace(' ', 'T')}Z`); // D1 stores UTC as "YYYY-MM-DD HH:MM:SS"
  return now - seen <= ACTIVE_DAYS * 86_400_000 ? 'active' : 'inactive';
}

app.get('/activity', async (c) => {
  const rows = await all<{
    id: number; login: string; name: string; role: string; active: number;
    last_login_at: string | null; last_seen_at: string | null;
    last_action: string | null; last_action_at: string | null; actions_7d: number;
  }>(
    c.env.DB,
    `SELECT u.id, u.login, u.name, u.role, u.active, u.last_login_at, u.last_seen_at,
            (SELECT method || ' ' || path FROM activity a WHERE a.user_id = u.id ORDER BY a.id DESC LIMIT 1) AS last_action,
            (SELECT created_at FROM activity a WHERE a.user_id = u.id ORDER BY a.id DESC LIMIT 1) AS last_action_at,
            (SELECT count(*) FROM activity a WHERE a.user_id = u.id AND a.created_at >= datetime('now', '-${ACTIVE_DAYS} days')) AS actions_7d
       FROM users u ORDER BY u.active DESC, u.name`,
  );
  const now = Date.now();
  return c.json(rows.map((r) => ({
    id: r.id, login: r.login, name: r.name, role: r.role,
    status: statusOf(r.active, r.last_seen_at, now),
    last_login_at: r.last_login_at, last_seen_at: r.last_seen_at,
    last_action: r.last_action, last_action_at: r.last_action_at, actions_7d: r.actions_7d,
  })));
});

app.get('/activity/log', async (c) => {
  const userId = Number(c.req.query('user_id'));
  if (!userId) bad('need:user_id');
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  return c.json(await all(
    c.env.DB,
    'SELECT method, path, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    userId, limit,
  ));
});

app.get('/', async (c) =>
  c.json(await all<User>(c.env.DB, 'SELECT id, login, name, role, lang, active, director FROM users ORDER BY active DESC, name')),
);

app.post('/', async (c) => {
  const b = await c.req.json();
  const login = lc(need(b.login, 'login', 40));
  const name = need(b.name, 'name', 80);
  if (!isRole(b.role)) bad('invalid:role');
  const { hash, salt } = await hashPassword(validPassword(b.password));
  if (await first(c.env.DB, 'SELECT 1 FROM users WHERE login = ?', login)) bad('login_taken', 409);
  const res = await run(
    c.env.DB,
    'INSERT INTO users (login, name, role, lang, pass_hash, pass_salt, director) VALUES (?, ?, ?, ?, ?, ?, ?)',
    login, name, b.role, b.lang === 'ru' ? 'ru' : 'uz', hash, salt, b.role === 'boss' && b.director ? 1 : 0,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.put('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const name = need(b.name, 'name', 80);
  if (!isRole(b.role)) bad('invalid:role');
  const active = b.active === false || b.active === 0 ? 0 : 1;
  // An administrator cannot lock themselves out.
  if (id === c.get('user').id && (active === 0 || b.role !== 'admin')) bad('self_lockout');
  const director = b.role === 'boss' && b.director ? 1 : 0;
  const res = await run(c.env.DB, 'UPDATE users SET name = ?, role = ?, active = ?, director = ? WHERE id = ?', name, b.role, active, director, id);
  if (!res.meta.changes) bad('not_found', 404);
  if (b.password) {
    const { hash, salt } = await hashPassword(validPassword(b.password));
    await run(c.env.DB, 'UPDATE users SET pass_hash = ?, pass_salt = ?, fails = 0, locked_until = NULL WHERE id = ?', hash, salt, id);
    await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ? AND user_id != ?', id, c.get('user').id);
  }
  if (!active) await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ?', id);
  return c.json({ ok: true });
});

export default app;
