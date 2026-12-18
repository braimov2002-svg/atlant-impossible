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
  it('first visitor becomes the head of the warehouse (the top role), once', async () => {
    expect((await client()('GET', '/auth/state')).body).toEqual({ needsSetup: true, user: null });
    const r = await head('POST', '/auth/setup', { login: 'head', name: 'Бош омбор мудири', password: 'secret1' });
    expect(r.status).toBe(200);
    expect((await head('GET', '/auth/state')).body.user.role).toBe('head');
    expect((await client()('POST', '/auth/setup', { login: 'x', name: 'x', password: 'secret1' })).status).toBe(409);
  });

  it('mechanic and head manage accounts, keeper cannot', async () => {
    const m = await head('POST', '/users', { login: 'Mexanik', name: 'Бош механик', role: 'mechanic', password: 'secret1' });
    expect(m.status).toBe(200);
    expect((await mech('POST', '/auth/login', { login: 'mexanik', password: 'secret1' })).status).toBe(200);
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

  it('only the head of the warehouse may create, change or promote to a head account', async () => {
    const headId = (await head('GET', '/auth/state')).body.user.id;
    expect((await mech('POST', '/users', { login: 'h2', name: 'Бошқа бош', role: 'head', password: 'secret1' })).status).toBe(403);
    expect((await mech('PATCH', `/users/${headId}`, { password: 'hacked1' })).status).toBe(403);
    expect((await mech('PATCH', `/users/${headId}`, { active: false })).status).toBe(403);
    const k = await mech('POST', '/users', { login: 'k9', name: 'Омборчи 9', role: 'keeper', password: 'secret1' });
    expect(k.status).toBe(200);
    expect((await mech('PATCH', `/users/${k.body.id}`, { role: 'head' })).status).toBe(403);
    expect((await head('PATCH', `/users/${k.body.id}`, { active: false })).status).toBe(200);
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

  it('rights chosen while adding a person are kept', async () => {
    const r = await head('POST', '/users', { login: 'keeper2', name: 'Иккинчи омборчи', role: 'keeper', password: 'secret123', perms: { counts: false, bogus: true } });
    expect(r.status).toBe(200);
    const k = (await head('GET', '/users')).body.find((u: any) => u.id === r.body.id);
    expect(k.perms).toEqual({ counts: false });
    expect(k.caps).not.toContain('counts');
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

  it('staff see the drivers list with their machines; a driver does not', async () => {
    const list = (await keeper('GET', '/drivers')).body;
    const d = list.find((x: any) => x.id === ids.drv2);
    expect(d.name).toBeTruthy();
    expect(d.machines.map((m: any) => m.id)).toContain(ids.truck);
    expect(list.every((x: any) => x.pass_hash === undefined)).toBe(true);
    expect((await drv('GET', '/drivers')).status).toBe(403);
  });

  it('mechanic cannot create entries', async () => {
    expect((await mech('POST', '/entries', { product_id: ids.fuel, date: day, recipient: 'x', qty: 1 })).status).toBe(403);
  });
});

describe('approval, receipts, counts, corrections', () => {
  it('approve moves pending to approved once', async () => {
    const r = await mech('POST', `/entries/${ids.e1}/approve`);
    expect(r.status).toBe(200);
    expect(r.body.over_stock).toBe(false);
    expect((await mech('POST', `/entries/${ids.e1}/approve`)).status).toBe(409);
    expect((await drv('GET', '/entries')).body.find((x: any) => x.id === ids.e1).decided_by_name).toBe('Бош механик');
  });

  it('reject needs a reason', async () => {
    const pending = (await keeper('GET', '/entries?status=pending')).body;
    const oil = pending.find((x: any) => x.product_id === ids.motorOil);
    expect((await keeper('POST', `/entries/${oil.id}/reject`, {})).body.error).toBe('required:reason');
    expect((await keeper('POST', `/entries/${oil.id}/reject`, { reason: 'Мой берилмаган' })).status).toBe(200);
  });

  it('driver cannot approve or correct', async () => {
    expect((await drv('POST', `/entries/${ids.e1}/approve`)).status).toBe(403);
    expect((await drv('PATCH', `/entries/${ids.e1}/correct`, { changes: { qty: 1 }, reason: 'x' })).status).toBe(403);
  });

  it('receipts by invoice create missing products and share the invoice', async () => {
    const r = await keeper('POST', '/receipts/batch', {
      date: '2026-12-09', supplier: 'Neft Trade', invoice: 'NK-17', lines: [
        { product_id: ids.fuel, qty: 1000, price: 12500 },
        { name: 'Антифриз', qty: 20, unit: 'л' },
        { name: 'Колодка тормозная', qty: 4 },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.ids).toHaveLength(3);
    const rows = (await keeper('GET', '/receipts')).body;
    expect(rows.filter((x: any) => x.invoice === 'NK-17')).toHaveLength(3);
    const products = (await keeper('GET', '/products')).body;
    expect(products.find((p: any) => p.name === 'Колодка тормозная')).toMatchObject({ kind: 'part', unit: 'дона' });
    expect(products.find((p: any) => p.name === 'Антифриз').kind).toBe('part');
    ids.receipt = rows.find((x: any) => x.product_id === ids.fuel).id;
  });

  it('a product named like an oil is created as oil', async () => {
    await keeper('POST', '/receipts/batch', { date: '2026-12-09', lines: [{ name: 'Масло ТАД-17', qty: 10 }] });
    expect((await keeper('GET', '/products')).body.find((p: any) => p.name === 'Масло ТАД-17').kind).toBe('oil');
  });

  it('correction without reason is refused', async () => {
    expect((await keeper('PATCH', `/receipts/${ids.receipt}/correct`, { changes: { qty: 900 } })).body.error).toBe('required:reason');
  });

  it('correction is logged with before and after', async () => {
    expect((await keeper('PATCH', `/receipts/${ids.receipt}/correct`, { changes: { qty: 990, supplier: 'Neft Trade' }, reason: 'Накладнойда 990' })).status).toBe(200);
    const log = (await mech('GET', `/corrections?target=receipt&target_id=${ids.receipt}`)).body;
    expect(log[0]).toMatchObject({ action: 'edit', changes: { qty: [1000, 990] }, reason: 'Накладнойда 990', user: 'Омборчи' });
  });

  it('deleting a receipt is logged and removes it', async () => {
    const extra = (await keeper('POST', '/receipts', { product_id: ids.fuel, date: '2026-12-09', qty: 5 })).body.id;
    expect((await keeper('DELETE', `/receipts/${extra}`, { reason: 'Хато' })).status).toBe(200);
    expect((await keeper('GET', '/receipts')).body.some((x: any) => x.id === extra)).toBe(false);
    expect((await keeper('GET', `/corrections?target=receipt&target_id=${extra}`)).body[0].action).toBe('delete');
  });

  it('an approved entry is corrected by staff and the change is logged', async () => {
    expect((await mech('PATCH', `/entries/${ids.e1}/correct`, { changes: { qty: 105 }, reason: 'Чек бўйича' })).status).toBe(200);
    expect((await mech('GET', `/corrections?target=entry&target_id=${ids.e1}`)).body[0].changes).toEqual({ qty: [110, 105] });
  });

  it('a count is recorded and shows its gap against the books', async () => {
    expect((await mech('POST', '/counts', { product_id: ids.fuel, date: '2026-12-12', qty: 800 })).status).toBe(403);
    const first = await keeper('POST', '/counts', { product_id: ids.fuel, date: '2026-12-12', qty: 800 });
    expect(first.status).toBe(200);
    const rows = (await keeper('GET', '/counts')).body;
    expect(rows[0].gap).toBeNull();
    await keeper('POST', '/counts', { product_id: ids.fuel, date: '2026-12-13', qty: 790 });
    expect((await keeper('GET', '/counts')).body[0].gap).toBe(-10);
  });

  it('approve reports over_stock only after a count', async () => {
    const r = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-14', machine_id: ids.exc, qty: 5000 });
    expect((await mech('POST', `/entries/${r.body.id}/approve`)).body.over_stock).toBe(true);
  });

  it('a photo is attached and served; over 5 MB is refused', async () => {
    const f = new FormData();
    f.append('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], 'nk.jpg', { type: 'image/jpeg' }));
    const r = await keeper.raw('POST', `/photos/receipt/${ids.receipt}`, f);
    expect(r.status).toBe(200);
    const pid = ((await r.json()) as any).id;
    const got = await keeper.raw('GET', `/photos/${pid}`);
    expect(got.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await got.arrayBuffer())).toHaveLength(6);
    const big = new FormData();
    big.append('file', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }));
    expect(((await (await keeper.raw('POST', `/photos/receipt/${ids.receipt}`, big)).json()) as any).error).toBe('file_size');
  });
});

describe('reading an invoice photo', () => {
  it('without a key it says so', async () => {
    await head('PATCH', '/settings', { gemini_key: '' });
    const f = new FormData();
    f.append('file', new File([new Uint8Array([1, 2, 3])], 'nk.jpg', { type: 'image/jpeg' }));
    expect(((await (await keeper.raw('POST', '/receipts/scan', f)).json()) as any).error).toBe('no_ai_key');
  });

  it('returns a checked draft from the AI answer', async () => {
    await head('PATCH', '/settings', { gemini_key: 'AIza-test' });
    const real = globalThis.fetch;
    let asked = '';
    globalThis.fetch = (async (url: string) => {
      asked = String(url);
      const answer = { date: '2026-12-15', supplier: 'Oil Market', invoice: '№ 44', lines: [{ name: 'Мотор мойи', qty: '20', unit: 'л', price: 45000 }, { name: '', qty: 1 }] };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }));
    }) as typeof fetch;
    try {
      const f = new FormData();
      f.append('file', new File([new Uint8Array([1, 2, 3])], 'nk.jpg', { type: 'image/jpeg' }));
      const r = (await (await keeper.raw('POST', '/receipts/scan', f)).json()) as any;
      expect(asked).toContain('generativelanguage.googleapis.com');
      expect(r).toEqual({ date: '2026-12-15', supplier: 'Oil Market', invoice: '№ 44', lines: [{ name: 'Мотор мойи', qty: 20, unit: 'л', price: 45000, product_id: ids.motorOil }] });
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('dashboard and reports', () => {
  it('dashboard shows stock per product and what waits', async () => {
    const d = (await keeper('GET', '/dashboard')).body;
    expect(d.start_date).toBe('2026-12-01');
    const fuel = d.products.find((p: any) => p.id === ids.fuel);
    expect(fuel.stock.received).toBe(990);
    expect(fuel.stock.known.counted).toBe(790);
    expect(typeof d.pending).toBe('number');
    expect((await drv('GET', '/dashboard')).status).toBe(403);
  });

  it('ignores everything before start_date', async () => {
    await keeper('POST', '/receipts', { product_id: ids.fuel, date: '2026-11-20', qty: 7777 });
    const fuel = (await keeper('GET', '/dashboard')).body.products.find((p: any) => p.id === ids.fuel);
    expect(fuel.stock.received).toBe(990);
    const who = (await keeper('GET', '/reports/who?from=2026-11-01&to=2026-12-31')).body;
    expect(who.rows.every((r: any) => r.qty < 7777)).toBe(true);
  });

  it('who took how much, with names', async () => {
    const who = (await mech('GET', '/reports/who?from=2026-12-01&to=2026-12-31')).body;
    const row = who.rows.find((r: any) => r.driver_id === ids.drv2);
    expect(row).toMatchObject({ driver: 'Ҳайдовчи Икки', machine: 'Чакман', product: 'Дизел ёқилғиси', qty: 50, unit: 'л' });
    expect(who.rows.some((r: any) => r.recipient === 'Генератор (ижара)')).toBe(true);
  });

  it('consumption against norm', async () => {
    const r = (await mech('GET', '/reports/consumption?from=2026-12-01&to=2026-12-31')).body;
    expect(r.rows.find((x: any) => x.machine_id === ids.exc)).toMatchObject({ machine: 'Экскаватор 210', meter: 'hours', norm: 12 });
  });

  it('timesheet for a month with object columns', async () => {
    const r = (await mech('GET', '/reports/timesheet?month=2026-12')).body;
    expect(r.objects.map((o: any) => o.name)).toEqual(['Балтон', 'Шерон']);
    const row = r.rows.find((x: any) => x.driver_id === ids.drv);
    expect(row).toMatchObject({ name: 'Ҳайдовчи Бир', position: 'Водитель Экскаватор 210' });
    expect(row.days[9]).toBe(9);
    expect(row.machines).toEqual(['Экскаватор 210']);
  });

  it('a person without the reports right is refused', async () => {
    expect((await drv('GET', '/reports/who')).status).toBe(403);
  });
});

describe('importing the «Водители» sheet', () => {
  const payload = {
    objects: ['Балтон', 'Кучлук'],
    drivers: [
      { name: 'Алиев Вали', position: 'Водитель Экскаватор 60', contract: 'ТД с 25.03.2026', machine: 'Экскаватор 60' },
      { name: 'Каримов Олим', position: 'Водитель Дамас', contract: 'ГПХ', machine: 'Дамас' },
      { name: 'Ҳайдовчи Бир', position: 'Водитель Экскаватор 210', contract: 'ТД', machine: 'Экскаватор 210' },
    ],
  };

  it('adds drivers, machines and objects', async () => {
    const r = await head('POST', '/import/drivers', payload);
    expect(r.body).toEqual({ drivers_added: 2, machines_added: 2, objects_added: 1 });
    const users = (await head('GET', '/users')).body;
    const ali = users.find((u: any) => u.name === 'Алиев Вали');
    expect(ali).toMatchObject({ role: 'driver', can_sign_in: 0, contract: 'ТД с 25.03.2026' });
    const m = (await head('GET', '/machines')).body;
    expect(m.find((x: any) => x.name === 'Дамас')).toMatchObject({ meter: 'km', drivers: [{ name: 'Каримов Олим' }] });
    expect(m.find((x: any) => x.name === 'Экскаватор 210').drivers.map((d: any) => d.name)).toContain('Ҳайдовчи Бир');
    expect(users.find((u: any) => u.name === 'Ҳайдовчи Бир').contract).toBe('ТД');
  });

  it('import is idempotent', async () => {
    expect((await head('POST', '/import/drivers', payload)).body).toEqual({ drivers_added: 0, machines_added: 0, objects_added: 0 });
  });

  it('keeper cannot import', async () => {
    expect((await keeper('POST', '/import/drivers', payload)).status).toBe(403);
  });
});

describe('fixes from the final review', () => {
  it('the timesheet ignores entries before start_date', async () => {
    const r = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-11-25', machine_id: ids.exc, hours: 7, qty: 0 });
    expect(r.status).toBe(200);
    const sheet = (await mech('GET', '/reports/timesheet?month=2026-11')).body;
    expect(sheet.rows.find((x: any) => x.driver_id === ids.drv)).toBeUndefined();
  });

  it('fuel written by the driver on a day the warehouse also gave him fuel is flagged, in either order', async () => {
    // Warehouse first (the keeper gave drv2 50 l on 2026-12-10), then the driver.
    const late = await drv2('POST', '/entries', { product_id: ids.fuel, date: '2026-12-10', machine_id: ids.truck, qty: 40 });
    expect(late.body.flagged).toBe(1);
    // Driver first, then the warehouse: both get flagged.
    const first = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-14', machine_id: ids.exc, qty: 30 });
    expect(first.body.flagged).toBe(0);
    const issue = await keeper('POST', '/entries', { product_id: ids.fuel, date: '2026-12-14', driver_id: ids.drv, machine_id: ids.exc, qty: 30 });
    expect(issue.body.flagged).toBe(1);
    const mine = (await drv('GET', '/entries?from=2026-12-14&to=2026-12-14')).body;
    expect(mine.find((x: any) => x.id === first.body.id).flagged).toBe(1);
    // A driver's own fuel line of 0 l (the warehouse already wrote it) is not flagged.
    const zero = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-15', machine_id: ids.exc, qty: 0 });
    expect(zero.body.flagged).toBe(0);
  });

  it('fuel for a driver who has machines needs the machine', async () => {
    const r = await keeper('POST', '/entries', { product_id: ids.fuel, date: '2026-12-16', driver_id: ids.drv, qty: 10 });
    expect(r.body.error).toBe('required:machine_id');
  });

  it('changing your own password signs you out everywhere else', async () => {
    const other = client();
    expect((await other('POST', '/auth/login', { login: 'keeper', password: 'secret1' })).status).toBe(200);
    expect((await keeper('POST', '/auth/me', { current: 'secret1', password: 'secret2' })).status).toBe(200);
    expect((await other('GET', '/auth/state')).body.user).toBeNull();
    expect((await keeper('GET', '/auth/state')).body.user.login).toBe('keeper');
  });

  it('two drivers with the same job title get a machine each, and a re-import adds nothing', async () => {
    const two = {
      objects: [],
      drivers: [
        { name: 'Валиев Сардор', position: 'Водитель Исузи', contract: 'ТД', machine: 'Исузи' },
        { name: 'Ғаниев Жасур', position: 'Водитель Исузи', contract: 'ТД', machine: 'Исузи' },
      ],
    };
    expect((await head('POST', '/import/drivers', two)).body).toMatchObject({ drivers_added: 2, machines_added: 2 });
    const m = (await head('GET', '/machines')).body.filter((x: any) => x.name.startsWith('Исузи'));
    expect(m.map((x: any) => x.name).sort()).toEqual(['Исузи (Валиев)', 'Исузи (Ғаниев)']);
    expect(m.every((x: any) => x.drivers.length === 1 && x.meter === 'km')).toBe(true);
    expect((await head('POST', '/import/drivers', two)).body).toEqual({ drivers_added: 0, machines_added: 0, objects_added: 0 });
  });
});

describe('worked hours', () => {
  const entry = async (eid: number) =>
    ((await mech('GET', '/entries?limit=5000')).body as any[]).find((e) => e.id === eid);

  it('are counted from the hour meter when the driver leaves them empty', async () => {
    const r = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-16', machine_id: ids.exc, meter_start: 9000, meter_end: 9007.5, qty: 0 });
    expect(r.status).toBe(200);
    expect((await entry(r.body.id)).hours).toBe(7.5);
  });

  it('keep what the driver wrote', async () => {
    const r = await drv('POST', '/entries', { product_id: ids.fuel, date: '2026-12-15', machine_id: ids.exc, meter_start: 9007.5, meter_end: 9017, hours: 8, qty: 0 });
    expect((await entry(r.body.id)).hours).toBe(8);
  });

  it('are not guessed from kilometres', async () => {
    const r = await drv2('POST', '/entries', { product_id: ids.fuel, date: '2026-12-14', machine_id: ids.truck, meter_start: 90000, meter_end: 90120, qty: 0 });
    expect((await entry(r.body.id)).hours).toBeNull();
  });
});
