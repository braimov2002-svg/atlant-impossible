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

describe('rights per person', () => {
  it('state lists the rights; keeper has issue, mechanic has not', async () => {
    expect((await keeper('GET', '/auth/state')).body.user.caps).toContain('issue');
    expect((await mech('GET', '/auth/state')).body.user.caps).not.toContain('issue');
  });

  it('head switches a right off for the keeper, and on for a driver', async () => {
    const kid = (await head('GET', '/users')).body.find((u: any) => u.login === 'keeper').id;
    expect((await head('PATCH', `/users/${kid}`, { perms: { approve: false, bogus: true } })).status).toBe(200);
    const k = (await head('GET', '/users')).body.find((u: any) => u.id === kid);
    expect(k.perms).toEqual({ approve: false });
    expect((await keeper('GET', '/auth/state')).body.user.caps).not.toContain('approve');
    await head('PATCH', `/users/${kid}`, { perms: {} });
    await head('PATCH', `/users/${ids.drv2}`, { perms: { reports: true } });
    expect((await drv2('GET', '/auth/state')).body.user.caps).toEqual(['reports']);
    await head('PATCH', `/users/${ids.drv2}`, { perms: {} });
  });

  it('nobody removes their own right to manage accounts', async () => {
    const me = (await head('GET', '/auth/state')).body.user.id;
    expect((await head('PATCH', `/users/${me}`, { perms: { users: false } })).body.error).toBe('self_lockout');
  });

  it('the AI key is stored but never shown', async () => {
    expect((await head('PATCH', '/settings', { gemini_key: 'AIza-test' })).status).toBe(200);
    const s = (await keeper('GET', '/settings')).body;
    expect(s.gemini_key_set).toBe(true);
    expect(JSON.stringify(s)).not.toContain('AIza');
  });
});

describe('objects, products and machines', () => {
  it('four products are there from the start', async () => {
    const p = (await drv('GET', '/products')).body;
    expect(p.map((x: any) => x.kind)).toEqual(['fuel', 'oil', 'oil', 'oil']);
    expect(p[0].unit).toBe('л');
    ids.fuel = p[0].id;
    ids.motorOil = p[1].id;
  });

  it('a spare part is added with its own unit', async () => {
    const r = await head('POST', '/products', { name: 'Фильтр масляный', kind: 'part', unit: 'дона' });
    expect(r.status).toBe(200);
    ids.filter = r.body.id;
    expect((await head('POST', '/products', { name: 'фильтр МАСЛЯНЫЙ', kind: 'part' })).status).toBe(409);
    expect((await keeper('POST', '/products', { name: 'Болт', kind: 'part' })).status).toBe(403);
  });

  it('objects are added and listed', async () => {
    const r = await mech('POST', '/objects', { name: 'Балтон' });
    ids.balton = r.body.id;
    ids.sheron = (await mech('POST', '/objects', { name: 'Шерон' })).body.id;
    expect((await drv('GET', '/objects')).body.map((o: any) => o.name)).toEqual(['Балтон', 'Шерон']);
  });

  it('machines carry meter type, norm and drivers', async () => {
    const r = await mech('POST', '/machines', {
      name: 'Экскаватор 210', plate: '01A123BC', meter: 'hours', norm: 12, start_meter: 4500, driver_ids: [ids.drv],
    });
    expect(r.status).toBe(200);
    ids.exc = r.body.id;
    ids.truck = (await mech('POST', '/machines', { name: 'Чакман', meter: 'km', norm: 35, driver_ids: [ids.drv2] })).body.id;
    const m = (await mech('GET', '/machines')).body.find((x: any) => x.id === ids.exc);
    expect(m).toMatchObject({ meter: 'hours', norm: 12, start_meter: 4500, drivers: [{ id: ids.drv }] });
  });

  it('a driver sees only his own machines', async () => {
    expect((await drv('GET', '/machines')).body.map((x: any) => x.id)).toEqual([ids.exc]);
  });

  it('duplicate machine name in any case is refused', async () => {
    expect((await mech('POST', '/machines', { name: 'экскаватор 210' })).status).toBe(409);
  });

  it('keeper cannot edit machines', async () => {
    expect((await keeper('PATCH', `/machines/${ids.exc}`, { norm: 1 })).status).toBe(403);
  });
});

describe('driver entries and warehouse issues', () => {
  const day = '2026-12-10';

  it('driver entry starts pending', async () => {
    const r = await drv('POST', '/entries', {
      product_id: ids.fuel, date: day, machine_id: ids.exc, object_id: ids.balton,
      meter_start: 4500, meter_end: 4509, hours: 9, qty: 100,
    });
    expect(r.status).toBe(200);
    expect(r.body.flagged).toBe(0);
    ids.e1 = r.body.id;
    const list = (await drv('GET', '/entries')).body;
    expect(list[0]).toMatchObject({ id: ids.e1, status: 'pending', kind: 'driver', driver_id: ids.drv, machine: 'Экскаватор 210' });
  });

  it('issue by keeper is approved at once', async () => {
    const r = await keeper('POST', '/entries', { product_id: ids.fuel, date: day, driver_id: ids.drv2, machine_id: ids.truck, object_id: ids.sheron, qty: 50 });
    expect(r.status).toBe(200);
    ids.issue1 = r.body.id;
    const e = (await keeper('GET', `/entries?kind=issue`)).body[0];
    expect(e).toMatchObject({ status: 'approved', kind: 'issue', qty: 50, decided_by_name: 'Омборчи' });
  });

  it('issue needs a driver or a recipient name', async () => {
    expect((await keeper('POST', '/entries', { product_id: ids.fuel, date: day, qty: 5 })).body.error).toBe('required:recipient');
    const r = await keeper('POST', '/entries', { product_id: ids.fuel, date: day, recipient: 'Генератор (ижара)', qty: 20 });
    expect(r.status).toBe(200);
  });

  it('driver cannot use a machine that is not his', async () => {
    expect((await drv('POST', '/entries', { product_id: ids.fuel, date: day, machine_id: ids.truck, qty: 1 })).status).toBe(403);
  });

  it('oil and part lines save with the fuel entry and carry no meter', async () => {
    const r = await drv('POST', '/entries/batch', {
      main: { product_id: ids.fuel, date: '2026-12-11', machine_id: ids.exc, object_id: ids.balton, meter_start: 4509, meter_end: 4518, hours: 9, qty: 90 },
      extras: [{ product_id: ids.motorOil, qty: 4 }, { product_id: ids.filter, qty: 1 }],
    });
    expect(r.status).toBe(200);
    expect(r.body.ids).toHaveLength(3);
    const rows = (await drv('GET', '/entries?from=2026-12-11&to=2026-12-11')).body;
    const oil = rows.find((x: any) => x.product_id === ids.motorOil);
    expect(oil).toMatchObject({ qty: 4, meter_start: null, hours: null, machine_id: ids.exc, status: 'pending', unit: 'л' });
    expect(rows.find((x: any) => x.product_id === ids.filter).unit).toBe('дона');
  });

  it('flags readings that go backwards', async () => {
    const r = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-12', machine_id: ids.exc, meter_start: 4510, meter_end: 4505, hours: 8, qty: 0 });
    expect(r.status).toBe(200);
    expect(r.body.flagged).toBe(1);
    ids.flagged = r.body.id;
  });

  it('prefill gives the last reading and what the warehouse issued today', async () => {
    const p = (await drv2('GET', `/entries/prefill?machine_id=${ids.truck}&date=${day}`)).body;
    expect(p).toEqual({ meter_start: null, issued: [{ product_id: ids.fuel, qty: 50 }] });
    const q = (await drv('GET', `/entries/prefill?machine_id=${ids.exc}&date=2026-12-13`)).body;
    expect(q.meter_start).toBe(4505);
  });

  it('driver edits own pending entry, not someone else\'s or an approved one', async () => {
    expect((await drv('PATCH', `/entries/${ids.e1}`, { qty: 110 })).status).toBe(200);
    expect((await drv2('PATCH', `/entries/${ids.e1}`, { qty: 1 })).status).toBe(403);
    expect((await drv2('PATCH', `/entries/${ids.issue1}`, { qty: 1 })).status).toBe(403);
    expect((await drv('DELETE', `/entries/${ids.flagged}`)).status).toBe(200);
  });

  it('a driver sees only his own entries', async () => {
    const rows = (await drv2('GET', '/entries')).body;
    expect(rows.every((x: any) => x.driver_id === ids.drv2)).toBe(true);
  });

  it('mechanic cannot create entries', async () => {
    expect((await mech('POST', '/entries', { product_id: ids.fuel, date: day, recipient: 'x', qty: 1 })).status).toBe(403);
  });
});
