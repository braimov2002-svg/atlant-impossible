import { Hono } from 'hono';
import { CAPS, capsOf, type Account, type Perms } from '../../shared/types';
import { can, hashPassword, validPassword } from '../auth';
import { all, bad, first, isRole, lc, need, run, text, type Env } from '../db';

const app = new Hono<Env>();
app.use(can('users'));

export const ACCOUNTS = `SELECT id, login, name, role, lang, active, position, contract, perms,
  (pass_hash IS NOT NULL) AS can_sign_in FROM users`;

type Row = Omit<Account, 'perms' | 'caps'> & { perms: string };
const account = (r: Row): Account => {
  const perms = JSON.parse(r.perms || '{}') as Perms;
  return { ...r, perms, caps: capsOf(r.role, perms) };
};

/** Keeps only known rights with true/false values. */
const cleanPerms = (v: unknown): Perms =>
  Object.fromEntries(
    Object.entries(typeof v === 'object' && v ? v : {}).filter(([k, b]) => (CAPS as readonly string[]).includes(k) && typeof b === 'boolean'),
  );

app.get('/', async (c) =>
  c.json((await all<Row>(c.env.DB, `${ACCOUNTS} ORDER BY active DESC, role, name`)).map(account)),
);

app.post('/', async (c) => {
  const b = await c.req.json();
  const login = lc(need(b.login, 'login', 40));
  const name = need(b.name, 'name', 80);
  if (!isRole(b.role)) bad('invalid:role');
  // The head of the warehouse is the top role: only a head makes another head.
  if (b.role === 'head' && c.get('user').role !== 'head') bad('forbidden', 403);
  // A driver may be added before he has a password; everyone else needs one.
  const pw = b.password ? await hashPassword(validPassword(b.password)) : b.role === 'driver' ? null : bad('password_short');
  if (await first(c.env.DB, 'SELECT 1 FROM users WHERE login = ?', login)) bad('login_taken', 409);
  const res = await run(
    c.env.DB,
    `INSERT INTO users (login, name, name_lc, role, lang, position, contract, perms, pass_hash, pass_salt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    login, name, lc(name), b.role, b.lang === 'ru' ? 'ru' : 'uz', text(b.position, 120), text(b.contract, 120),
    JSON.stringify(cleanPerms(b.perms)), pw?.hash ?? null, pw?.salt ?? null,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.patch('/:id', async (c) => {
  const uid = Number(c.req.param('id'));
  const b = await c.req.json();
  const row = await first<Row>(c.env.DB, `${ACCOUNTS} WHERE id = ?`, uid);
  if (!row) bad('not_found', 404);
  const cur = account(row!);
  const perms = b.perms === undefined ? cur.perms : cleanPerms(b.perms);
  // Nobody takes away their own right to manage accounts.
  if (uid === c.get('user').id && !capsOf(cur.role, perms).includes('users')) bad('self_lockout');
  const name = b.name === undefined ? cur.name : need(b.name, 'name', 80);
  const role = b.role === undefined ? cur.role : isRole(b.role) ? b.role : bad('invalid:role');
  // Only a head changes a head's account or makes someone a head.
  if ((cur.role === 'head' || role === 'head') && c.get('user').role !== 'head') bad('forbidden', 403);
  const active = b.active === undefined ? cur.active : b.active === false || b.active === 0 ? 0 : 1;
  const login = b.login === undefined ? cur.login : lc(need(b.login, 'login', 40));
  // Nobody locks themselves out.
  if (uid === c.get('user').id && (active === 0 || role !== cur.role)) bad('self_lockout');
  if (login !== cur.login && (await first(c.env.DB, 'SELECT 1 FROM users WHERE login = ?', login))) bad('login_taken', 409);
  await run(
    c.env.DB,
    `UPDATE users SET login = ?, name = ?, name_lc = ?, role = ?, active = ?, position = ?, contract = ?, perms = ? WHERE id = ?`,
    login, name, lc(name), role, active,
    b.position === undefined ? cur.position : text(b.position, 120),
    b.contract === undefined ? cur.contract : text(b.contract, 120), JSON.stringify(perms), uid,
  );
  if (b.password) {
    const { hash, salt } = await hashPassword(validPassword(b.password));
    await run(c.env.DB, 'UPDATE users SET pass_hash = ?, pass_salt = ?, fails = 0, locked_until = NULL WHERE id = ?', hash, salt, uid);
    await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ? AND user_id != ?', uid, c.get('user').id);
  }
  if (!active) await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ?', uid);
  return c.json({ ok: true });
});

export default app;
