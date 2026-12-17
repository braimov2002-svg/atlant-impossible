import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import app from '../src/server/index';

const root = fileURLToPath(new URL('..', import.meta.url));
let env: { DB: D1Database };
let stop: () => Promise<void>;

/** A signed-in browser: remembers its cookie between calls. */
function client() {
  let cookie = '';
  /** The plain response; `body` may be a form with a file. */
  const raw = async (method: string, path: string, body?: unknown) => {
    const form = body instanceof FormData;
    const res = await app.request(
      `http://test/api${path}`,
      {
        method,
        headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      },
      env,
    );
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  const json = async (method: string, path: string, body?: unknown) => {
    const res = await raw(method, path, body);
    return { status: res.status, body: (await res.json()) as any };
  };
  return Object.assign(json, { raw });
}

const admin = client();
const warehouse = client();
const supply = client();
const boss = client();

beforeAll(async () => {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: `${root}wrangler.jsonc`,
    persist: false,
    // The AI binding is remote-only; the tests do not call it, so it stays off here.
    remoteBindings: false,
  });
  env = proxy.env;
  stop = proxy.dispose;
  const sql = ['0001_init.sql', '0002_corrections.sql', '0003_files.sql', '0004_settings.sql', '0005_light.sql', '0006_contracts.sql', '0007_contract_log.sql', '0008_expenses.sql', '0009_expense_foreman.sql', '0010_write_off.sql', '0011_hold.sql', '0012_request_price.sql', '0013_invoices.sql', '0014_invoice_photos.sql', '0015_director.sql', '0017_contractor.sql', '0018_object_foremen.sql', '0019_theme.sql', '0020_invoice_objects.sql', '0021_subcontractor.sql', '0022_subcontractor_acts.sql', '0023_subcontractor_loads.sql', '0024_contractor_acts_loads.sql', '0025_concrete.sql', '0026_concrete_firm.sql', '0027_activity.sql', '0028_journals.sql', '0029_atlant_elektron_import.sql', '0030_journal_photo_data.sql', '0031_supplier_stir.sql', '0032_suppliers_stir.sql', '0033_journal_transcribed_entries.sql', '0034_incoming_archive_entries.sql', '0035_concrete_grade_price.sql', '0036_roles_pto.sql', '0037_invoice_match.sql', '0038_object_journal_name.sql', '0039_request_changes.sql']
    .map((f) => readFileSync(`${root}migrations/${f}`, 'utf8').replace(/--.*$/gm, ''))
    .join('\n');
  // Statements end at a line end; a trigger keeps its inner ';' on one line.
  for (const stmt of sql.split(/;[ \t]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
}, 60_000);

afterAll(() => stop?.());

describe('sign-in and users', () => {
  it('lets the first visitor create the administrator, once', async () => {
    expect((await client()('GET', '/auth/state')).body).toEqual({ needsSetup: true, user: null });
    expect((await admin('POST', '/auth/setup', { login: 'admin', name: 'Админ', password: 'secret1' })).status).toBe(200);
    expect((await client()('POST', '/auth/setup', { login: 'x', name: 'X', password: 'secret1' })).status).toBe(409);
    const state = await admin('GET', '/auth/state');
    expect(state.body.user).toMatchObject({ login: 'admin', role: 'admin' });
    expect(state.body.needsSetup).toBe(false);
  });

  it('rejects calls without a session', async () => {
    expect((await client()('GET', '/requests')).status).toBe(401);
  });

  it('creates users and signs them in; a wrong password is refused', async () => {
    for (const [c, login, role] of [[warehouse, 'ombor', 'warehouse'], [supply, 'snab', 'supply'], [boss, 'rahbar', 'boss']] as const) {
      // The boss account here is a director: it may approve payments.
      expect((await admin('POST', '/users', { login, name: login, role, password: 'parol123', director: role === 'boss' })).status).toBe(200);
      expect((await c('POST', '/auth/login', { login, password: 'wrong' })).status).toBe(401);
      expect((await c('POST', '/auth/login', { login: login.toUpperCase(), password: 'parol123' })).status).toBe(200);
    }
    expect((await admin('POST', '/users', { login: 'OMBOR', name: 'again', role: 'boss', password: 'parol123' })).status).toBe(409);
    expect((await boss('POST', '/objects', { name: 'Кучлик' })).status).toBe(200);
    expect((await boss('POST', '/objects', { name: 'КУЧЛИК' })).status).toBe(409); // Cyrillic case too
  });

  it('keeps user management to administrators', async () => {
    expect((await warehouse('POST', '/users', { login: 'z', name: 'z', role: 'admin', password: 'parol123' })).status).toBe(403);
    expect((await boss('GET', '/users')).status).toBe(403);
  });

  it('locks a login after five wrong passwords', async () => {
    await admin('POST', '/users', { login: 'lock', name: 'lock', role: 'supply', password: 'parol123' });
    const c = client();
    for (let i = 0; i < 5; i++) expect((await c('POST', '/auth/login', { login: 'lock', password: 'no' })).status).toBe(401);
    expect((await c('POST', '/auth/login', { login: 'lock', password: 'parol123' })).status).toBe(429);
  });

  it('ends the sessions of a disabled user', async () => {
    await admin('POST', '/users', { login: 'temp', name: 'temp', role: 'supply', password: 'parol123' });
    const c = client();
    await c('POST', '/auth/login', { login: 'temp', password: 'parol123' });
    expect((await c('GET', '/requests')).status).toBe(200);
    const id = (await admin('GET', '/users')).body.find((u: any) => u.login === 'temp').id;
    await admin('PUT', `/users/${id}`, { name: 'temp', role: 'supply', active: false });
    expect((await c('GET', '/requests')).status).toBe(401);
    expect((await c('POST', '/auth/login', { login: 'temp', password: 'parol123' })).status).toBe(401);
  });

  it('does not let an administrator lock themselves out', async () => {
    const me = (await admin('GET', '/auth/state')).body.user;
    expect((await admin('PUT', `/users/${me.id}`, { name: 'A', role: 'boss', active: true })).status).toBe(400);
  });
});

describe('request → payment → receipt', () => {
  let objectId: number;
  let requestId: number;
  let items: any[];
  let paymentId: number;

  it('numbers requests per object prefix and month', async () => {
    objectId = (await boss('POST', '/objects', { name: 'Балтон', prefix: 'АС' })).body.id;
    const body = {
      date: '2026-11-24', object_id: objectId,
      items: [{ name: 'Бетон М300', unit: 'м3', qty: 18, place: '2-блок' }, { name: 'Арматура Д 12', unit: 'т.н', qty: 10 }],
    };
    const a = await warehouse('POST', '/requests', body);
    const b = await supply('POST', '/requests', body);
    expect(a.body.number).toBe('АС-001-11-2026');
    expect(b.body.number).toBe('АС-002-11-2026');
    expect((await warehouse('POST', '/requests', { ...body, date: '2026-12-01' })).body.number).toBe('АС-001-12-2026');
    requestId = a.body.id;
    expect((await warehouse('POST', '/requests', { ...body, items: [] })).status).toBe(400);
  });

  it('lets foremen and masters hand in requests and change only their own', async () => {
    const foreman = client();
    const master = client();
    for (const [c, login, role] of [[foreman, 'prorab', 'foreman'], [master, 'master', 'master']] as const) {
      expect((await admin('POST', '/users', { login, name: login, role, password: 'parol123' })).status).toBe(200);
      await c('POST', '/auth/login', { login, password: 'parol123' });
    }
    const body = { date: '2026-10-05', object_id: objectId, items: [{ name: 'Цемент', unit: 'мешок', qty: 40 }] };
    const mine = await foreman('POST', '/requests', body);
    expect(mine.body.number).toBe('АС-001-10-2026');
    expect((await admin('POST', '/requests', body)).body.number).toBe('АС-002-10-2026'); // the head of the warehouse too
    const edit = { number: mine.body.number, ...body, items: [{ name: 'Цемент', unit: 'мешок', qty: 50 }] };
    expect((await master('PUT', `/requests/${mine.body.id}`, edit)).status).toBe(403);
    expect((await master('DELETE', `/requests/${mine.body.id}`)).status).toBe(403);
    expect((await foreman('PUT', `/requests/${requestId}`, edit)).status).toBe(403); // the warehouse keeper's request
    expect((await foreman('PUT', `/requests/${mine.body.id}`, edit)).status).toBe(200);
    // They only ask: no payments, no receiving, no receipts journal.
    expect((await foreman('POST', '/payments', { request_id: mine.body.id, supplier: 'X', amount: 1 })).status).toBe(403);
    expect((await master('POST', `/requests/${mine.body.id}/receive`, { date: '2026-10-06', lines: [] })).status).toBe(403);
    expect((await master('POST', '/receipts', { date: '2026-10-06', name: 'x', qty: 1 })).status).toBe(403);
    expect((await foreman('DELETE', `/requests/${mine.body.id}`)).status).toBe(200);
    expect((await admin('DELETE', `/requests/${(await boss('GET', '/requests?from=2026-10-01&to=2026-10-31')).body.rows[0].id}`)).status).toBe(200);
  });

  it('shows the request with nothing received yet', async () => {
    const d = (await boss('GET', `/requests/${requestId}`)).body;
    expect(d).toMatchObject({ number: 'АС-001-11-2026', object: 'Балтон', status: 'open', item_count: 2 });
    items = d.items;
    expect(items.map((i) => i.received)).toEqual([0, 0]);
    // Head of the warehouse plus the keeper who filed the request.
    expect(d.signers).toEqual({ warehouse: 'Админ, ombor', foreman: '', manager: 'rahbar' });
  });

  it('lets only supply ask for a payment and only the boss approve it', async () => {
    const pay = { request_id: requestId, supplier: 'METALL SAVDO', amount: 90_000_000 };
    expect((await warehouse('POST', '/payments', pay)).status).toBe(403);
    expect((await supply('POST', '/payments', { ...pay, amount: 0 })).status).toBe(400);
    paymentId = (await supply('POST', '/payments', pay)).body.id;
    expect((await supply('POST', `/payments/${paymentId}/decide`, { approve: true })).status).toBe(403);
    expect((await supply('POST', `/payments/${paymentId}/paid`)).status).toBe(409); // not approved yet
    expect((await boss('POST', `/payments/${paymentId}/decide`, { approve: true })).status).toBe(200);
    expect((await boss('POST', `/payments/${paymentId}/decide`, { approve: false })).status).toBe(409); // once only
    expect((await boss('GET', `/requests/${requestId}`)).body.status).toBe('approved');
    expect((await supply('POST', `/payments/${paymentId}/paid`)).status).toBe(200);
  });

  it('turns received goods into receipts and completes the request', async () => {
    const receive = (lines: any[]) =>
      warehouse('POST', `/requests/${requestId}/receive`, { date: '2026-11-25', supplier: 'METALL SAVDO', invoice_no: '1375', lines });
    expect((await supply('POST', `/requests/${requestId}/receive`, { date: '2026-11-25', lines: [] })).status).toBe(403);
    expect((await receive([{ item_id: items[0].id, qty: 0 }])).status).toBe(400);
    expect((await receive([{ item_id: items[0].id, qty: 10, price: 700_000 }])).status).toBe(200);
    let d = (await boss('GET', `/requests/${requestId}`)).body;
    expect(d.status).toBe('approved');
    expect(d.items[0].received).toBe(10);
    // The rest of the first item, and more than was asked of the second.
    await receive([{ item_id: items[0].id, qty: 8, price: 700_000 }, { item_id: items[1].id, qty: 12, price: 9_000_000 }]);
    d = (await boss('GET', `/requests/${requestId}`)).body;
    expect(d.status).toBe('received');
    expect(d.items.map((i: any) => i.received)).toEqual([18, 12]);
    // The request shows what arrived, with prices and the invoice.
    expect(d.sum).toBe(18 * 700_000 + 12 * 9_000_000);
    expect(d.receipts.map((x: any) => [x.name, x.qty, x.price, x.invoice_no])).toEqual([
      ['Бетон М300', 10, 700_000, '1375'], ['Бетон М300', 8, 700_000, '1375'], ['Арматура Д 12', 12, 9_000_000, '1375'],
    ]);
    const list = (await boss('GET', '/receipts?q=АС-001-11-2026')).body;
    expect(list.total).toBe(3);
    expect(list.sum).toBe(18 * 700_000 + 12 * 9_000_000);
    expect(list.rows[0]).toMatchObject({ object: 'Балтон', supplier: 'METALL SAVDO', invoice_no: '1375' });
  });

  it('keeps contracts attached to a request', async () => {
    const upload = (c: ReturnType<typeof client>, name: string, bytes: Uint8Array) => {
      const form = new FormData();
      form.append('file', new File([bytes as BlobPart], name));
      return c.raw('POST', `/requests/${requestId}/files`, form);
    };
    // Bigger than one stored part, so the pieces must be joined back in order.
    const pdf = new Uint8Array(1_300_000).map((_, i) => (i * 31) % 251);
    expect((await upload(boss, 'шартнома.pdf', pdf)).status).toBe(403);
    expect((await upload(supply, 'virus.html', pdf)).status).toBe(400);
    expect((await upload(supply, 'empty.pdf', new Uint8Array(0))).status).toBe(400);
    expect((await upload(supply, 'huge.pdf', new Uint8Array(10 * 1024 * 1024 + 1))).status).toBe(400);
    expect((await upload(supply, 'Шартнома №119.pdf', pdf)).status).toBe(200);
    expect((await upload(warehouse, 'накладной.jpg', pdf.slice(0, 5000))).status).toBe(200);
    expect((await upload(admin, 'смета.xlsx', pdf.slice(0, 100))).status).toBe(200);

    const files = (await boss('GET', `/requests/${requestId}`)).body.files;
    expect(files.map((f: any) => [f.name, f.size, f.uploaded_by_name])).toEqual([
      ['Шартнома №119.pdf', 1_300_000, 'snab'], ['накладной.jpg', 5000, 'ombor'], ['смета.xlsx', 100, 'Админ'],
    ]);
    const got = await boss.raw('GET', `/files/${files[0].id}`);
    expect(got.headers.get('content-type')).toBe('application/pdf');
    expect(got.headers.get('content-disposition')).toContain('inline');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(pdf);
    expect((await boss.raw('GET', `/files/${files[2].id}`)).headers.get('content-disposition')).toContain('attachment');
    expect((await client().raw('GET', `/files/${files[0].id}`)).status).toBe(401);

    expect((await warehouse('DELETE', `/files/${files[0].id}`)).status).toBe(403); // someone else's
    expect((await warehouse('DELETE', `/files/${files[1].id}`)).status).toBe(200);
    expect((await admin('DELETE', `/files/${files[0].id}`)).status).toBe(200);
    expect((await boss('GET', `/requests/${requestId}`)).body.files).toHaveLength(1);
  }, 30_000);

  it('refuses to drop a request line that already has receipts', async () => {
    const d = (await boss('GET', `/requests/${requestId}`)).body;
    const res = await warehouse('PUT', `/requests/${requestId}`, {
      number: d.number, date: d.date, object_id: d.object_id, items: [d.items[0]],
    });
    expect(res.status).toBe(409);
    expect((await warehouse('DELETE', `/requests/${requestId}`)).status).toBe(409);
  });

  it('lists requests by object and by search text', async () => {
    const list = (await boss('GET', '/requests')).body.rows;
    expect(list.length).toBeGreaterThan(0);
    expect(list[0]).toHaveProperty('created_by_role');
    expect((await boss('GET', `/requests?object_id=${objectId}`)).body.total).toBe(3);
    expect((await boss('GET', '/requests?q=арматура&status=received')).body.rows.map((r: any) => r.number)).toEqual(['АС-001-11-2026']);
    expect((await boss('GET', '/requests?q=100%25')).body.total).toBe(0);
  });

  it('sums the period for management', async () => {
    const d = (await boss('GET', '/dashboard?from=2026-11-01&to=2026-11-30')).body;
    expect(d.receipts).toEqual({ sum: 18 * 700_000 + 12 * 9_000_000, count: 3, unpriced: 0 });
    expect(d.payments.pending.count).toBe(0);
    expect(d.objects[0]).toMatchObject({ name: 'Балтон', count: 3 });
    expect(d.badges.open_requests).toBe(2);
    expect((await boss('GET', '/dashboard?from=2025-01-01&to=2025-01-31')).body.receipts.count).toBe(0);
    const folders = (await boss('GET', '/objects')).body;
    expect(folders.find((o: any) => o.name === 'Балтон')).toMatchObject({ requests: 3, open_requests: 2, receipts: 3 });
  });

  it('lets only the head of the warehouse set how often screens refresh', async () => {
    expect((await boss('GET', '/dashboard')).body.refresh_minutes).toBe(3);
    expect((await boss('PUT', '/dashboard/refresh', { minutes: 5 })).status).toBe(403);
    expect((await warehouse('PUT', '/dashboard/refresh', { minutes: 5 })).status).toBe(403);
    expect((await admin('PUT', '/dashboard/refresh', { minutes: 4 })).status).toBe(400); // not one of the choices
    expect((await admin('PUT', '/dashboard/refresh', { minutes: 5 })).status).toBe(200);
    expect((await supply('GET', '/dashboard')).body.refresh_minutes).toBe(5);
  });

  it('tells the apps when something changed, and only then', async () => {
    const a = (await boss('GET', '/dashboard/badges')).body;
    expect(a).toMatchObject({ refresh_minutes: 5, badges: { pending: 0, to_pay: 0, open_requests: 2 } });
    expect((await boss('GET', '/dashboard/badges')).body.rev).toBe(a.rev); // reading changes nothing
    const id = (await warehouse('POST', '/receipts', { date: '2026-11-26', name: 'Леска', unit: 'шт', qty: 5, price: 1000 })).body.id;
    const b = (await boss('GET', '/dashboard/badges')).body;
    expect(b.rev).not.toBe(a.rev);
    // Cached totals follow the change at once.
    const before = (await boss('GET', '/receipts')).body;
    await warehouse('DELETE', `/receipts/${id}`);
    const after = (await boss('GET', '/receipts')).body;
    expect(after.total).toBe(before.total - 1);
    expect(after.sum).toBe(before.sum - 5000);
    expect((await boss('GET', '/dashboard/badges')).body.rev).not.toBe(b.rev);
  });

  it('keeps contracts entered by hand, and links their receipts by number', async () => {
    const body = { number: 'ШН-7', date: '2026-11-20', supplier: 'METALL SAVDO', object_id: objectId, amount: 5000, note: 'қўлда' };
    expect((await boss('POST', '/contracts', { ...body, number: 'ШН-BOSS' })).status).toBe(200); // the director adds contracts too
    const foreman = client();
    await admin('POST', '/users', { login: 'prorab-c', name: 'prorab-c', role: 'foreman', password: 'parol123' });
    await foreman('POST', '/auth/login', { login: 'prorab-c', password: 'parol123' });
    expect((await foreman('POST', '/contracts', body)).status).toBe(403);
    expect((await warehouse('POST', '/contracts', { ...body, number: '' })).status).toBe(400);
    const made = await warehouse('POST', '/contracts', body);
    expect(made.status).toBe(200);
    expect((await supply('POST', '/contracts', { ...body, number: 'шн-7' })).status).toBe(409); // the same number in any letter case
    expect((await warehouse('POST', '/receipts', {
      date: '2026-11-21', name: 'Цемент', unit: 'мешок', qty: 2, price: 500, contract_no: 'ШН-7',
      object_id: objectId, supplier: 'METALL SAVDO',
    })).status).toBe(200);
    const list = (await boss('GET', '/contracts')).body;
    expect(list.find((c: any) => c.number === 'ШН-7')).toMatchObject({
      object: 'Балтон', supplier: 'METALL SAVDO', receipts: 1, received_sum: 1000, amount: 5000,
    });
    const one = (await boss('GET', `/contracts/${made.body.id}`)).body;
    expect(one.lines.map((x: any) => x.name)).toEqual(['Цемент']);
    expect((await supply('PUT', `/contracts/${made.body.id}`, { ...body, amount: 6000 })).status).toBe(200);
    expect((await boss('GET', '/contracts')).body.find((c: any) => c.number === 'ШН-7').amount).toBe(6000);
    expect((await warehouse('DELETE', `/contracts/${made.body.id}`)).status).toBe(403);
    expect((await admin('DELETE', `/contracts/${made.body.id}`)).status).toBe(200);
    // Every change is in the log, with who made it; only the head of the warehouse reads it.
    expect((await boss('GET', '/contracts/log')).status).toBe(403);
    const log = (await admin('GET', '/contracts/log')).body.filter((k: any) => k.number === 'ШН-7');
    expect(log.map((k: any) => k.action)).toEqual(['delete', 'edit', 'create']);
    expect(log.find((k: any) => k.action === 'edit')).toMatchObject({ user: 'snab' });
    expect(JSON.parse(log.find((k: any) => k.action === 'edit').changes)).toEqual({ amount: [5000, 6000] });
  });

  it('keeps the receipts journal to the warehouse', async () => {
    const row = { date: '2026-11-25', name: 'Гвоздь 80', unit: 'кг', qty: 20, price: 11000.64, supplier: 'MIX SAVDO' };
    expect((await supply('POST', '/receipts', row)).status).toBe(403);
    expect((await warehouse('POST', '/receipts', { ...row, qty: -1 })).status).toBe(400);
    const id = (await warehouse('POST', '/receipts', row)).body.id;
    expect((await warehouse('PUT', `/receipts/${id}`, { ...row, qty: 25, price: '' })).status).toBe(200);
    const got = (await boss('GET', '/receipts?q=ГВОЗДЬ')).body.rows[0];
    expect(got).toMatchObject({ qty: 25, price: null });
    expect((await boss('GET', '/names')).body).toContainEqual({ name: 'Гвоздь 80', unit: 'кг' });
    expect((await boss('GET', '/receipts?missing=price')).body.rows.map((r: any) => r.name)).toEqual(['Гвоздь 80']);
    expect((await boss('GET', '/receipts?missing=supplier')).body.total).toBe(0);
    // Saving again with nothing changed is not a correction.
    await warehouse('PUT', `/receipts/${id}`, { ...row, qty: 25, price: '' });
    expect((await warehouse('DELETE', `/receipts/${id}?reason=${encodeURIComponent('икки марта киритилган')}`)).status).toBe(200);
    const log = (await boss('GET', '/receipts/corrections')).body.filter((k: any) => k.name === 'Гвоздь 80');
    expect(log.map((k: any) => k.action)).toEqual(['delete', 'edit']);
    expect(log[0]).toMatchObject({ name: 'Гвоздь 80', reason: 'икки марта киритилган', user: 'ombor' });
    expect(JSON.parse(log[1].changes)).toEqual({ qty: [20, 25], price: [11000.64, null] });
  });

  it('writes small materials off 15 days after receipt; large ones only by hand', async () => {
    const small = { date: '2026-01-02', name: 'Целлофан', unit: 'кг', qty: 5, price: 100, supplier: 'MIX SAVDO' };
    const large = { ...small, name: 'Арматура Д12', unit: 'т', large: 1 };
    await warehouse('POST', '/receipts', small);
    await warehouse('POST', '/receipts', large);
    // Written off on the 15th day after receipt, shown without any entry.
    const rows = (await boss('GET', '/expenses')).body;
    expect(rows).toContainEqual(expect.objectContaining({ source: 'auto', date: '2026-01-17', name: 'Целлофан', qty: 5 }));
    expect(rows.map((r: any) => r.name)).not.toContain('Арматура Д12');
    // Large materials are entered by hand; supply may not enter them.
    const exp = { date: '2026-01-20', name: 'Арматура Д12', unit: 'т', qty: 2, foreman: 'Валиев Сардор' };
    expect((await supply('POST', '/expenses', exp)).status).toBe(403);
    const id = (await warehouse('POST', '/expenses', exp)).body.id;
    expect((await boss('GET', '/expenses')).body).toContainEqual(expect.objectContaining({ source: 'manual', id, qty: 2, foreman: 'Валиев Сардор' }));
    expect((await warehouse('DELETE', `/expenses/${id}`)).status).toBe(200);
    expect((await boss('GET', '/expenses')).body.filter((r: any) => r.source === 'manual')).toEqual([]);
  });

  it('lists small materials not yet written off; a hand write-off takes one out of the 15-day rule', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await warehouse('POST', '/receipts', { date: today, name: 'Шуруп 4', unit: 'шт', qty: 60, price: 10, supplier: 'MIX SAVDO' });
    const row = (await boss('GET', '/expenses/pending')).body.find((r: any) => r.name === 'Шуруп 4');
    expect(row).toMatchObject({ qty: 60, unit: 'шт' });
    // Supply may not write off; the warehouse may, once, on the day it chooses.
    expect((await supply('POST', `/expenses/write-off/${row.id}`, { date: today, foreman: 'Ташматов' })).status).toBe(403);
    expect((await warehouse('POST', `/expenses/write-off/${row.id}`, { date: today, foreman: 'Ташматов' })).status).toBe(200);
    expect((await warehouse('POST', `/expenses/write-off/${row.id}`, { date: today, foreman: 'Ташматов' })).status).toBe(409);
    expect((await boss('GET', '/expenses/pending')).body.map((r: any) => r.name)).not.toContain('Шуруп 4');
    expect((await boss('GET', '/expenses')).body).toContainEqual(
      expect.objectContaining({ source: 'manual', name: 'Шуруп 4', qty: 60, date: today, foreman: 'Ташматов' }),
    );
    // Deleting that расход gives the material back to the list.
    const id = (await boss('GET', '/expenses')).body.find((r: any) => r.source === 'manual' && r.name === 'Шуруп 4').id;
    expect((await warehouse('DELETE', `/expenses/${id}`)).status).toBe(200);
    expect((await boss('GET', '/expenses/pending')).body.map((r: any) => r.name)).toContain('Шуруп 4');
  });

  it('turning automatic write-off off keeps a received material in the list until it is written off by hand', async () => {
    await warehouse('POST', '/receipts', { date: '2026-01-05', name: 'Кабель ВВГ', unit: 'м', qty: 30, price: 5, supplier: 'MIX SAVDO' });
    const rows = (await boss('GET', '/expenses')).body;
    expect(rows.map((r: any) => r.name)).toContain('Кабель ВВГ');
    const row = rows.find((r: any) => r.name === 'Кабель ВВГ');
    expect(row.receipt_id).toEqual(expect.any(Number));
    // Automatic write-off off: it leaves the automatic list and waits in the pending one.
    expect((await supply('POST', `/expenses/hold/${row.receipt_id}`, { hold: true })).status).toBe(403);
    expect((await warehouse('POST', `/expenses/hold/${row.receipt_id}`, { hold: true })).status).toBe(200);
    expect((await boss('GET', '/expenses')).body.map((r: any) => r.name)).not.toContain('Кабель ВВГ');
    expect((await boss('GET', '/expenses/pending')).body).toContainEqual(expect.objectContaining({ id: row.receipt_id, hold: 1 }));
    // Written off by hand, it is in the manual list only.
    expect((await warehouse('POST', `/expenses/write-off/${row.receipt_id}`, { date: '2026-01-20', foreman: 'Ахмедов' })).status).toBe(200);
    const after = (await boss('GET', '/expenses')).body.filter((r: any) => r.name === 'Кабель ВВГ');
    expect(after).toEqual([expect.objectContaining({ source: 'manual', date: '2026-01-20', foreman: 'Ахмедов' })]);
  });

  it('turning automatic write-off back on returns the material to the automatic rule', async () => {
    await warehouse('POST', '/receipts', { date: '2026-01-06', name: 'Изолента', unit: 'шт', qty: 12, price: 3, supplier: 'MIX SAVDO' });
    const id = (await boss('GET', '/expenses')).body.find((r: any) => r.name === 'Изолента').receipt_id;
    await warehouse('POST', `/expenses/hold/${id}`, { hold: true });
    expect((await boss('GET', '/expenses')).body.map((r: any) => r.name)).not.toContain('Изолента');
    await warehouse('POST', `/expenses/hold/${id}`, { hold: false });
    expect((await boss('GET', '/expenses')).body).toContainEqual(expect.objectContaining({ source: 'auto', name: 'Изолента', date: '2026-01-21' }));
  });
});

describe('Excel import', () => {
  const requests = [{
    number: 'SHERON 004', date: '2026-01-10', object: 'Шерон',
    items: [{ name: 'Фанера 18 мм', unit: 'шт', qty: 50 }, { name: 'Гвоздь 100', unit: 'кг', qty: 20 }],
  }];
  const rows = [
    { import_key: 'k1', date: '2026-01-10', code: 'SHERON 004', object: 'Шерон', name: 'Фанера 18 мм', unit: 'шт', qty: 50, price: 302500, supplier: 'YOGOCH SAVDO' },
    { import_key: 'k2', date: '2026-01-11', code: 'SHERON 004', object: 'Шерон', name: 'Гвоздь 100', unit: 'кг', qty: 20, price: null, supplier: '' },
    { import_key: 'k3', date: '2026-01-12', code: 'Лукоил', object: 'Лукоил', name: 'Леска', unit: 'шт', qty: 100, price: null },
  ];

  it('is for administrators only', async () => {
    expect((await boss('POST', '/import/receipts', { rows })).status).toBe(403);
  });

  it('loads objects, requests and receipts, and links them', async () => {
    await admin('POST', '/import/objects', { objects: [{ name: 'Шерон', prefix: 'SHERON' }, { name: 'Лукоил' }] });
    expect((await admin('POST', '/import/requests', { requests })).body.created).toBe(1);
    expect((await admin('POST', '/import/receipts', { rows })).body.created).toBe(3);
    await admin('POST', '/import/finish');
    const folders = (await boss('GET', '/objects')).body;
    const sheron = folders.find((o: any) => o.name === 'Шерон');
    expect(sheron).toMatchObject({ prefix: 'SHERON', requests: 1, open_requests: 0, receipts: 2, sum: 50 * 302500 });
    const list = (await boss('GET', `/requests?object_id=${sheron.id}`)).body.rows;
    expect(list[0]).toMatchObject({ number: 'SHERON 004', status: 'received', item_count: 2, sum: 50 * 302500 });
    expect((await boss('GET', `/requests/${list[0].id}`)).body.items.map((i: any) => i.received)).toEqual([50, 20]);
  });

  it('merges two spellings of one object', async () => {
    const folders = (await boss('GET', '/objects')).body;
    const from = folders.find((o: any) => o.name === 'Лукоил');
    const into = folders.find((o: any) => o.name === 'Шерон');
    expect((await supply('POST', `/objects/${from.id}/merge`, { into: into.id })).status).toBe(403);
    expect((await boss('POST', `/objects/${from.id}/merge`, { into: from.id })).status).toBe(400);
    expect((await boss('POST', `/objects/${from.id}/merge`, { into: into.id })).status).toBe(200);
    const after = (await boss('GET', '/objects')).body;
    expect(after.find((o: any) => o.name === 'Лукоил')).toBeUndefined();
    expect(after.find((o: any) => o.name === 'Шерон').receipts).toBe(3);
  });

  it('adds nothing when the same file is loaded again', async () => {
    expect((await admin('POST', '/import/requests', { requests })).body.created).toBe(0);
    expect((await admin('POST', '/import/receipts', { rows })).body.created).toBe(0);
    expect((await boss('GET', '/receipts?q=sheron')).body.total).toBe(2);
  });

  it('leaves requests made in the app alone when finishing an import', async () => {
    await admin('POST', '/import/finish');
    expect((await boss('GET', '/requests?status=approved')).body.total).toBe(0);
    expect((await boss('GET', '/requests?status=open')).body.total).toBe(2);
  });
});

describe('contractor stock', () => {
  it('keeps the contractor stock apart: only its own materials, no expense beyond what came in', async () => {
    expect((await admin('POST', '/contractor/contractors', { name: 'Гемподрят А' })).status).toBe(200);
    expect((await admin('POST', '/contractor/contractors', { name: 'гемподрят а' })).status).toBe(409);
    const k = (await admin('GET', '/contractor/contractors')).body[0].id;
    expect((await warehouse('POST', '/contractor/objects', { contractor_id: k, name: 'АС-Гемпо 1' })).status).toBe(200);
    const o = (await warehouse('GET', '/contractor/objects')).body[0].id;
    expect((await warehouse('POST', '/contractor/movements', { kind: 'in', date: '2026-12-01', object_id: o, name: 'Цемент', unit: 'т', qty: 5 })).status).toBe(200);
    expect((await warehouse('POST', '/contractor/movements', { kind: 'out', date: '2026-12-02', object_id: o, name: 'Цемент', unit: 'т', qty: 6 })).status).toBe(409);
    expect((await warehouse('POST', '/contractor/movements', { kind: 'out', date: '2026-12-02', object_id: o, name: 'Цемент', unit: 'т', qty: 2 })).status).toBe(200);
    const stock = (await warehouse('GET', '/contractor/stock')).body;
    expect(stock).toEqual([expect.objectContaining({ name: 'Цемент', qty: 3 })]);
    expect((await supply('POST', '/contractor/movements', { kind: 'in', date: '2026-12-01', object_id: o, name: 'Цемент', unit: 'т', qty: 1 })).status).toBe(403);
  });
});

describe('personal colours', () => {
  it('saves the signed-in user colours, rejects bad ones, and returns them with the user', async () => {
    expect((await warehouse('PUT', '/theme', { bg: '#EEF4EA', accent: 'nope' })).status).toBe(400);
    expect((await warehouse('PUT', '/theme', { bg: '#EEF4EA', card: '#f9fbf7' })).status).toBe(200);
    const state = (await warehouse('GET', '/auth/state')).body;
    expect(JSON.parse(state.user.theme)).toEqual({ bg: '#eef4ea', card: '#f9fbf7' });
    expect((await warehouse('PUT', '/theme', {})).status).toBe(200);
    expect(JSON.parse((await warehouse('GET', '/auth/state')).body.user.theme)).toEqual({});
  });
});

describe('ПТО role', () => {
  const pto = client();

  it('lets the head create a ПТО user, who signs in', async () => {
    expect((await admin('POST', '/users', { login: 'pto', name: 'ПТО', role: 'pto', password: 'parol123' })).status).toBe(200);
    expect((await pto('POST', '/auth/login', { login: 'pto', password: 'parol123' })).status).toBe(200);
  });

  it('writes each concrete delivery into the incoming control journal, once, and drops it with the delivery', async () => {
    const objectId = (await boss('POST', '/objects', { name: 'Журнал-объект', prefix: 'ЖО' })).body.id;
    const made = await warehouse('POST', '/concrete', { date: '2026-12-01', grade: 'Бетон М 400 F200 W-8', qty: 4.5, supplier: 'METALL SAVDO', object_id: objectId });
    expect(made.status).toBe(200);
    const journals = (await warehouse('GET', '/journals')).body as any[];
    const incoming = journals.find((j) => j.kind === 'incoming_control' && j.object === 'Журнал-объект');
    expect(incoming).toBeTruthy();
    const rowsOf = async () => ((await warehouse('GET', `/journals/${incoming.id}`)).body.entries as any[])
      .filter((e) => e.data.qty === 4.5 && e.data.supplier === 'METALL SAVDO');
    const [row] = await rowsOf();
    expect(row).toMatchObject({ date: '2026-12-01', data: { material: 'Бетон М 400 F200 W-8', unit: 'м3', qty: 4.5, accepted_qty: 4.5, defect: 'нет дефекта', signer: 'Каримов Х' } });
    // Another write re-runs the sync: the same delivery is not written again.
    await warehouse('POST', '/concrete', { date: '2026-12-02', grade: 'Бетон М 400 F200 W-8', qty: 1, object_id: objectId });
    expect(await rowsOf()).toHaveLength(1);
    expect((await warehouse('DELETE', `/concrete/${made.body.id}`)).status).toBe(200);
    expect(await rowsOf()).toHaveLength(0);
  });

  it('shows the object, subcontractor, contractor and journal reports', async () => {
    const objs = await pto('GET', '/objects');
    expect(objs.status).toBe(200);
    const id = objs.body[0].id;
    expect((await pto('GET', `/reports/object?object_id=${id}&from=2026-01-01&to=2026-12-31`)).status).toBe(200);
    expect((await pto('GET', '/subcontractor/stock')).status).toBe(200);
    expect((await pto('GET', '/contractor/movements')).status).toBe(200);
    expect((await pto('GET', '/journals')).status).toBe(200);
  });

  it('refuses every other section and every write', async () => {
    for (const p of ['/requests', '/receipts', '/dashboard', '/suppliers', '/contracts', '/invoices', '/supply', '/boss', '/journals/photos/1']) {
      expect((await pto('GET', p)).status, p).toBe(403);
    }
    expect((await pto('POST', '/journals', {})).status).toBe(403);
    expect((await pto('POST', '/subcontractor/movements', {})).status).toBe(403);
  });
});
