import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, env, startDb, stopDb, today } from './helpers';

const mech = client();
const head = client();
const keeper = client();
const drv = client();
const drv2 = client();
let ids: Record<string, number> = {};

beforeAll(async () => {
  await startDb();
}, 60_000);
afterAll(() => stopDb());

describe('sign-in and accounts', () => {
  it('first visitor becomes the chief mechanic, once', async () => {
    expect((await client()('GET', '/auth/state')).body).toEqual({ needsSetup: true, user: null });
    const r = await mech('POST', '/auth/setup', { login: 'Mexanik', name: 'Бош механик', password: 'secret1' });
    expect(r.status).toBe(200);
    expect((await mech('GET', '/auth/state')).body.user.role).toBe('mechanic');
    expect((await client()('POST', '/auth/setup', { login: 'x', name: 'x', password: 'secret1' })).status).toBe(409);
  });

  it('mechanic and head manage accounts, keeper cannot', async () => {
    const h = await mech('POST', '/users', { login: 'head', name: 'Бош омбор мудири', role: 'head', password: 'secret1' });
    expect(h.status).toBe(200);
    expect((await head('POST', '/auth/login', { login: 'head', password: 'secret1' })).status).toBe(200);
    const k = await head('POST', '/users', { login: 'keeper', name: 'Омборчи', role: 'keeper', password: 'secret1' });
    expect(k.status).toBe(200);
    expect((await keeper('POST', '/auth/login', { login: 'keeper', password: 'secret1' })).status).toBe(200);
    expect((await keeper('POST', '/users', { login: 'z', name: 'z', role: 'driver', password: 'secret1' })).status).toBe(403);
    const d = await mech('POST', '/users', { login: 'drv', name: 'Ҳайдовчи Бир', role: 'driver', password: 'secret1', position: 'Водитель Экскаватор 210' });
    ids.drv = d.body.id;
    expect((await drv('POST', '/auth/login', { login: 'drv', password: 'secret1' })).status).toBe(200);
    const d2 = await mech('POST', '/users', { login: 'drv2', name: 'Ҳайдовчи Икки', role: 'driver', password: 'secret1' });
    ids.drv2 = d2.body.id;
    expect((await drv2('POST', '/auth/login', { login: 'drv2', password: 'secret1' })).status).toBe(200);
    const list = (await head('GET', '/users')).body;
    expect(list.find((u: any) => u.id === ids.drv).position).toBe('Водитель Экскаватор 210');
  });

  it('a driver without a password cannot sign in', async () => {
    const r = await mech('POST', '/users', { login: 'nopass', name: 'Паролсиз', role: 'driver' });
    expect(r.status).toBe(200);
    expect((await client()('POST', '/auth/login', { login: 'nopass', password: '' })).status).toBe(401);
    expect((await mech('GET', '/users')).body.find((u: any) => u.login === 'nopass').can_sign_in).toBe(0);
  });

  it('settings start_date defaults to today and only mechanic/head change it', async () => {
    expect((await keeper('GET', '/settings')).body.start_date).toBe(today());
    expect((await keeper('PATCH', '/settings', { start_date: '2026-12-01' })).status).toBe(403);
    expect((await head('PATCH', '/settings', { start_date: '2026-12-01' })).status).toBe(200);
    expect((await drv('GET', '/settings')).body.start_date).toBe('2026-12-01');
  });

  it('a user switches language to ru and it is kept', async () => {
    expect((await drv('POST', '/auth/me', { lang: 'ru' })).status).toBe(200);
    expect((await drv('GET', '/auth/state')).body.user.lang).toBe('ru');
  });

  it('session is renewed when older than a day', async () => {
    await env.DB.prepare(`UPDATE sessions SET expires_at = datetime('now', '+3 days'), renewed_at = datetime('now', '-2 days')`).run();
    expect((await drv('GET', '/auth/state')).body.user.login).toBe('drv');
    const row = await env.DB.prepare(`SELECT julianday(expires_at) - julianday('now') AS d FROM sessions WHERE user_id = (SELECT id FROM users WHERE login = 'drv')`).first<{ d: number }>();
    expect(row!.d).toBeGreaterThan(300);
  });
});
