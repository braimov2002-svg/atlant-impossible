// Who may do what at the data desk, whatever they send.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DataInstitution } from '../src/shared/types';
import { app } from '../src/server/index';
import { detailOf, draft, enters, ofTable, ref } from './desk';
import { client, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: Client, staff: Client, student: Client, unasked: Client, guest: Client;
let id: number, d: DataInstitution;

beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  student = (await person({ email: 'student@example.com' })).c;
  unasked = (await person({ email: 'unasked@example.com', consent: false })).c;
  guest = client();
  id = await enters(admin, draft('rights'));
  d = await detailOf(admin, id);
});
afterAll(stopDb);

/** Every route of the desk, as the app itself lists them, with something real in the place of each name. */
function routes(): { method: string; path: string }[] {
  const at: Record<string, string | number> = { ':code': 'KR', ':table': 'intakes', '/institutions/:id': `/institutions/${id}`, '/sources/:id': `/sources/${d.sources[0].id}`, '/reports/:id': '/reports/1', ':id': ofTable(d, 'intakes')[0].id };
  const list = app.routes.filter((r) => r.path.startsWith('/api/data') && r.method !== 'ALL').map((r) => ({ method: r.method, path: r.path.slice('/api'.length) }));
  const unique = [...new Map(list.map((r) => [`${r.method} ${r.path}`, r])).values()];
  return unique.map((r) => ({ method: r.method, path: Object.entries(at).reduce((p, [k, v]) => p.replace(k, String(v)), r.path) }));
}
/** What the whole catalog looks like, to see that nothing has changed. */
const everything = async () =>
  JSON.stringify(await Promise.all(['countries', 'institutions', 'sources', 'accreditations', 'programs', 'intakes', 'verification_log', 'reports'].map((t) => many(`SELECT * FROM ${t}`))));

describe('students and guests', () => {
  it('get nothing of the desk, by no route and with no body', async () => {
    const before = await everything();
    const list = routes();
    expect(list.length).toBeGreaterThan(24);
    for (const { method, path } of list) {
      const body = method === 'GET' ? undefined : {};
      expect([method, path, (await guest(method, path, body)).body], path).toEqual([method, path, { error: 'unauthorized' }]);
      expect([method, path, (await student(method, path, body)).body], path).toEqual([method, path, { error: 'forbidden' }]);
      expect([401, 403], path).toContain((await unasked(method, path, body)).status);
    }
    expect(await everything()).toBe(before);
  });
  it('get no more of an address that does not exist', async () => {
    for (const path of ['/data/', '/data/nothing', '/data/facts/users', '/data/../data/log']) expect((await student('GET', path)).status, path).toBeGreaterThanOrEqual(403);
    expect((await guest('GET', '/data/nothing')).status).toBe(401);
  });
});

describe('a moderator', () => {
  const kr = () => one('SELECT * FROM countries WHERE code = ?', 'KR');
  const uni = () => one('SELECT * FROM institutions WHERE id = ?', id);

  it('does not open, change or add a country', async () => {
    const before = await kr();
    for (const over of [{ state: 'open' }, { state: 'hidden' }, { list_count: 5 }, { name_en: 'x' }, {}]) {
      const r = await staff('PATCH', '/data/countries/KR', { was: before.updated_at, ...over });
      expect([r.status, r.body.error]).toEqual([403, 'forbidden']);
    }
    expect((await staff('POST', '/data/countries', { code: 'LV', name_en: 'Latvia', name_uz: 'Latviya', name_ru: 'Латвия', currency: 'EUR', zone: 'Europe/Riga' })).status).toBe(403);
    expect(await kr()).toEqual(before);
    expect(await one(`SELECT 1 AS n FROM countries WHERE code = 'LV'`)).toBeNull();
  });

  it('does not change what stands about a country by bringing in a file either', async () => {
    const file = { country: 'DE', list: { name: 'The list', url: 'https://ministry.example/list', count: 40 }, sources: { visa: { url: 'https://ministry.example/visa', title: 'Visa', kind: 'official', language: 'en', seen_at: '2026-12-22' } }, country_visa_rules: [{ kind: 'interview', said: false, source: 'visa' }] };
    const before = await one('SELECT * FROM countries WHERE code = ?', 'DE');
    expect((await staff('POST', '/data/import', { file, by: 'staff' })).body).toMatchObject({ problems: [], added: 1 });
    expect(await one('SELECT * FROM countries WHERE code = ?', 'DE')).toEqual(before);
    // The visa rules, which any moderator writes, have come in all the same.
    expect(await many(`SELECT kind, state FROM country_visa_rules WHERE country = 'DE'`)).toEqual([{ kind: 'interview', state: 'draft' }]);
    // The administrator's file does fill it in.
    expect((await admin('POST', '/data/import', { file, by: 'staff' })).status).toBe(200);
    expect(await one('SELECT list_name, list_count, list_checked_at FROM countries WHERE code = ?', 'DE')).toEqual({ list_name: 'The list', list_count: 40, list_checked_at: null });
  });

  it('does not publish, hide or delete an institution', async () => {
    const before = await uni();
    for (const state of ['published', 'hidden', 'draft']) expect((await staff('POST', `/data/institutions/${id}/state`, { state })).status).toBe(403);
    expect((await staff('DELETE', `/data/institutions/${id}`)).status).toBe(403);
    // Nor by the way of its fields.
    expect((await staff('PATCH', `/data/institutions/${id}`, { was: before.updated_at, state: 'hidden', active: 0, published_at: null, rev: 1, data: '{}', id: 99 })).status).toBe(200);
    expect(await uni()).toEqual(before);
  });

  it('does not make a new institution that is published at once', async () => {
    const r = await staff('POST', '/data/institutions', { slug: 'at-once', name: 'At once', country: 'KR', city: 'Seoul', type: 'university', website: 'https://at-once.example/', state: 'published', active: 1, published_at: '2026-01-01' });
    expect(await one('SELECT state, active, published_at FROM institutions WHERE id = ?', r.body.id)).toEqual({ state: 'draft', active: 0, published_at: null });
  });

  it('does not delete a programme that somebody has confirmed', async () => {
    const [p] = ofTable(await detailOf(staff, id), 'programs');
    await staff('POST', `/data/sources/${p.source_id}/open`);
    const r = await staff('DELETE', `/data/facts/programs/${p.id}`, { was: p.updated_at });
    expect([r.status, r.body.error]).toEqual([403, 'forbidden']);
    expect(await one('SELECT state FROM programs WHERE id = ?', p.id)).toEqual({ state: 'confirmed' });
  });
});

describe('another site', () => {
  let before = '';
  beforeEach(async () => void (before = await everything()));

  it('changes nothing with the cookies of our staff', async () => {
    const fact = ofTable(await detailOf(admin, id), 'intakes')[0];
    const changing = routes().filter((r) => r.method !== 'GET');
    expect(changing.length).toBeGreaterThan(16);
    for (const { method, path } of changing) {
      const body = { state: 'hidden', was: fact.updated_at, facts: [ref(fact)], answer: 'x', row: {} };
      for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { origin: 'http://test.evil.example' }, { origin: 'not an address' }] as Record<string, string>[]) {
        const r = await admin(method, path, body, headers);
        expect([r.status, r.body.error], `${method} ${path} ${JSON.stringify(headers)}`).toEqual([403, 'forbidden']);
      }
    }
    expect(await everything()).toBe(before);
  });
  it('nor in the name of a student', async () => {
    for (const [method, path] of [['PUT', '/catalog/notify/DE'], ['DELETE', '/catalog/notify/DE'], ['POST', '/catalog/reports']]) {
      expect((await student(method, path, { university: 'rights', part: 'price', text: 'wrong' }, { origin: 'https://evil.example' })).status).toBe(403);
    }
    expect(await many('SELECT * FROM country_watch')).toEqual([]);
    expect(await everything()).toBe(before);
  });
});
