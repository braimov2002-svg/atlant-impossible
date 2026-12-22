// How the draft files get into the app that is online: over Cloudflare's HTTP API, which this test imitates with a local database.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { DataCountryDetail, DataInstitution } from '../src/shared/types';
// @ts-expect-error a script without types
import { databaseBy, importFiles } from '../scripts/import-drafts.mjs';
// @ts-expect-error a script without types
import { demoFiles } from '../scripts/invent.mjs';
import { env, person, startDb, stopDb, type Client } from './helpers';

let admin: Client;
const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
const put = (name: string, data: unknown) => {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify(data));
  return file;
};
interface Query {
  sql: string;
  params: unknown[];
}
/** What goes over the wire is JSON; a batch comes back as one result for each statement. */
const ask = async (sent: Query | { batch: Query[] }) => {
  const body = JSON.parse(JSON.stringify(sent)) as typeof sent;
  const make = (q: Query) => env.DB.prepare(q.sql).bind(...q.params);
  return JSON.parse(JSON.stringify('batch' in body ? await env.DB.batch(body.batch.map(make)) : [await make(body).all()]));
};
const load = async (...files: string[]) => {
  const said: string[] = [];
  const bad: number = await importFiles(databaseBy(ask), files, (x: string) => said.push(x));
  return { bad, said };
};
const NOTE = { en: 'In a bank.', uz: 'Bankda.', ru: 'В банке.' };
const country = {
  country: 'KR',
  list: { name: 'The list', url: 'https://ministry.example/list', count: 40 },
  sources: { visa: { url: 'https://ministry.example/visa', title: 'Visa', kind: 'official', language: 'en', seen_at: '2026-12-22' } },
  country_visa_rules: [
    { kind: 'funds', citizenship: 'UZ', levels: ['bachelor', 'master'], amount: 20_000_000, currency: 'KRW', note: NOTE, source: 'visa', quote: 'KRW 20,000,000' },
    { kind: 'interview', said: false, source: 'visa' },
  ],
};

beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
});
afterAll(stopDb);

it('institutions and a country come in as drafts, and a second time nothing happens', async () => {
  const files = [...demoFiles().map((f: { slug: string }) => put(`${f.slug}.json`, f)), put('country.json', country)];
  const once = await load(...files);
  expect(once.bad).toBe(0);
  expect(once.said[0]).toMatch(/^KR: 2 new/);
  const detail: DataCountryDetail = (await admin('GET', '/data/countries/KR')).body;
  expect(detail.visa).toMatchObject([
    { state: 'draft', row: { kind: 'funds', citizenship: 'UZ', levels: ['bachelor', 'master'], amount: 20_000_000, currency: 'KRW', note: NOTE, quote: 'KRW 20,000,000' } },
    { state: 'draft', row: { kind: 'interview', said: false } },
  ]);
  expect(detail.country.list).toEqual({ name: 'The list', url: 'https://ministry.example/list', count: 40, at: null });
  const list: DataInstitution[] = (await admin('GET', '/data/institutions?country=KR')).body;
  expect(JSON.stringify(list)).toContain('demo-hangang');
  // Students see nothing of any of it.
  const head = (await admin('GET', '/catalog')).body;
  expect(head.places).toEqual([]);
  expect(head.countries.find((k: { code: string }) => k.code === 'KR')).toMatchObject({ list: null, visa: [] });
  const again = await load(...files);
  expect(again.bad).toBe(0);
  for (const line of again.said) expect(line).toMatch(/: 0 new, 0 changed, \d+ as they were, 0 kept/);
});

it('an institution whose recognition nobody has found yet comes in too, and cannot be published', async () => {
  const file = { ...demoFiles()[0], slug: 'demo-unproven', accreditations: [] };
  const { bad, said } = await load(put('demo-unproven.json', file));
  expect([bad, said[0]]).toEqual([0, expect.stringMatching(/^demo-unproven: \d+ new/)]);
  const list: DataInstitution[] = (await admin('GET', '/data/institutions?country=KR')).body;
  const id = await env.DB.prepare(`SELECT id, updated_at FROM institutions WHERE slug = 'demo-unproven'`).first<{ id: number; updated_at: string }>();
  expect(JSON.stringify(list)).toContain('demo-unproven');
  expect((await admin('GET', `/data/institutions/${id!.id}`)).body.blocks).toContain('accreditation');
  const { status, body } = await admin('POST', `/data/institutions/${id!.id}/state`, { state: 'published', was: id!.updated_at });
  expect([status, body.error, body.blocks]).toEqual([409, 'not_ready', expect.arrayContaining(['accreditation'])]);
});

it('a newer file changes drafts, never what an administrator has saved', async () => {
  const was = ((await admin('GET', '/data/countries/KR')).body as DataCountryDetail).country.updated_at;
  expect((await admin('PATCH', '/data/countries/KR', { was, list_count: 41 })).status).toBe(200);
  const newer = { ...country, list: { ...country.list, count: 50 }, country_visa_rules: [{ ...country.country_visa_rules[0], amount: 21_000_000, quote: 'KRW 21,000,000' }, country.country_visa_rules[1]] };
  expect((await load(put('country.json', newer))).said).toEqual(['KR: 0 new, 1 changed, 1 as they were, 0 kept as our staff left them']);
  const detail: DataCountryDetail = (await admin('GET', '/data/countries/KR')).body;
  expect(detail.visa.map((v) => v.row.amount)).toEqual([21_000_000, null]);
  expect(detail.country.list.count).toBe(41);
  // What the list says is told now, because somebody has looked at it.
  expect((await admin('GET', '/catalog')).body.countries.find((k: { code: string }) => k.code === 'KR').list).toMatchObject({ count: 41 });
});

it('a file with mistakes changes nothing and says what is wrong', async () => {
  const r = await load(put('country.json', { ...country, country: 'Korea', extra: 1, country_visa_rules: [{ kind: 'funds', source: 'nobody' }] }));
  expect(r.bad).toBe(1);
  for (const x of ['country:invalid', 'extra:unknown', 'country_visa_rules.0.source:unknown', 'country_visa_rules.0.quote:required']) expect(r.said[0]).toContain(x);
  expect(((await admin('GET', '/data/countries/KR')).body as DataCountryDetail).visa).toHaveLength(2);
});

it('a country the app does not have is not made up', async () => {
  const r = await load(put('country.json', { ...country, country: 'XX' }));
  expect(r.said[0]).toContain('country:unknown');
});
