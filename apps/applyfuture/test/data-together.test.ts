// Several moderators at once: nothing one of them has written is ever lost without a word, and nobody reaches rows by the numbers of others.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { detail } from '../src/server/catalog';
import type { FactTable } from '../src/shared/facts';
import type { DataCountryDetail, DataFact, DataInstitution, DataLine, DataSource } from '../src/shared/types';
import { between, brings, checks, confirm, detailOf, does, draft, looks, ofTable, programme, ref, rowsOf } from './desk';
import { env, many, one, person, startDb, stopDb, type Client } from './helpers';

let staff: Client, admin: Client, student: Client;
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  student = (await person({ email: 'student@example.com' })).c;
});
afterAll(stopDb);

let nth = 0;
/** A new institution with one programme, its rows confirmed or not. */
async function fresh(confirmed = false, over: Record<string, unknown> = {}) {
  const slug = `together-${++nth}`;
  const { id } = await brings(admin, draft(slug, over));
  if (confirmed) await checks(admin, rowsOf(await detailOf(admin, id)));
  return id;
}
const fact = async (id: number, table: FactTable) => ofTable(await detailOf(staff, id), table)[0];
const put = (c: Client, f: DataFact, over: Record<string, unknown>) => c('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, ...over } });
const said = (r: { status: number; body: { error?: string } }) => [r.status, r.body.error];
const CHANGED = [409, 'changed'];
const country = (code: string) => one('SELECT * FROM countries WHERE code = ?', code);

describe('somebody else was quicker', () => {
  it('whoever says what they saw is refused when it is no longer so; whoever does not say it is asked', async () => {
    const id = await fresh(true);
    const [fee, doc, uni, k] = [await fact(id, 'tuition_fees'), await fact(id, 'required_documents'), await detailOf(staff, id), await country('CN')];
    await looks(staff, fee.source_id);
    expect((await put(admin, fee, { amount_min: 1 })).status).toBe(200);
    await does(admin)('PATCH', `/data/institutions/${id}`, { was: (await detailOf(admin, id)).updated_at, city: 'Busan' });
    await does(admin)('PATCH', '/data/countries/CN', { was: k.updated_at, list_count: 10 });
    expect(said(await put(staff, fee, { amount_min: 2 }))).toEqual(CHANGED);
    expect(said(await staff('DELETE', `/data/facts/tuition_fees/${fee.id}`, { was: fee.updated_at }))).toEqual(CHANGED);
    expect((await confirm(staff, [fee])).refused).toMatchObject([{ why: 'changed' }]);
    expect((await does(staff)('POST', '/data/outdate', { facts: [ref(fee)] })).refused).toMatchObject([{ why: 'changed' }]);
    expect(said(await staff('PATCH', `/data/institutions/${id}`, { was: uni.updated_at, city: 'Daegu' }))).toEqual(CHANGED);
    expect(said(await admin('PATCH', '/data/countries/CN', { was: k.updated_at, list_count: 20 }))).toEqual(CHANGED);
    // Nobody has touched this one.
    expect((await put(staff, doc, { apostille: 'yes' })).status).toBe(200);

    // Of a page `was` is the page itself: two had its form open, and each has corrected something else.
    const [page] = uni.sources;
    await does(admin)('PATCH', `/data/sources/${page.id}`, { was: page, title: 'Guide for foreigners' });
    const mine = { url: page.url, title: page.title, kind: page.kind, language: 'ko' };
    expect(said(await staff('PATCH', `/data/sources/${page.id}`, { was: page, ...mine }))).toEqual(CHANGED);
    expect((await detailOf(staff, id)).sources[0]).toMatchObject({ title: 'Guide for foreigners', language: page.language });

    for (const [method, path, body] of [
      ['PUT', `/data/facts/tuition_fees/${fee.id}`, { source_id: fee.source_id, row: fee.row }], ['DELETE', `/data/facts/tuition_fees/${fee.id}`, {}],
      ['PATCH', `/data/institutions/${id}`, { city: 'Daegu' }], ['PATCH', '/data/countries/CN', { list_count: 20 }], ['PATCH', `/data/sources/${page.id}`, mine],
    ] as [string, string, object][]) expect(said(await admin(method, path, body)), `${method} ${path}`).toEqual([400, 'required:was']);
    expect((await confirm(staff, [{ ...fee, updated_at: undefined as unknown as string }])).refused).toMatchObject([{ why: 'changed' }]);
    expect((await detailOf(staff, id)).place.city).toBe('Busan');
    expect((await country('CN')).list_count).toBe(10);
  });

  it('two changes within the same second are two changes', async () => {
    const id = await fresh(true);
    // Three times: a second may end in between.
    for (let i = 0; i < 3; i++) {
      const route = await fact(id, 'language_routes');
      const intake = await fact(id, 'intakes');
      await sql(`UPDATE language_routes SET updated_at = datetime('now') WHERE id = ?`, route.id);
      await sql(`UPDATE institutions SET updated_at = datetime('now') WHERE id = ?`, id);
      await sql(`UPDATE countries SET updated_at = datetime('now') WHERE code = 'DE'`);
      const [seen, uni, k] = [await fact(id, 'language_routes'), await detailOf(staff, id), await country('DE')];
      const again = await Promise.all([
        put(admin, seen, { min_total: 6 + i / 2 }), admin('PATCH', `/data/institutions/${id}`, { was: uni.updated_at, city: `Seoul ${i}` }), admin('PATCH', '/data/countries/DE', { was: k.updated_at, list_count: 40 + i }),
      ]);
      expect(again.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(said(await put(staff, seen, { min_total: 9 }))).toEqual(CHANGED);
      expect(said(await staff('PATCH', `/data/institutions/${id}`, { was: uni.updated_at, city: 'Lost' }))).toEqual(CHANGED);
      expect(said(await admin('PATCH', '/data/countries/DE', { was: k.updated_at, list_count: 1 }))).toEqual(CHANGED);
      await checks(admin, [intake]);
      expect((await confirm(admin, [intake])).refused).toMatchObject([{ why: 'changed' }]);
    }
  });

  it('a change that waits beside a confirmed row is not written over by whoever has not seen it', async () => {
    const id = await fresh(true);
    const fee = await fact(id, 'tuition_fees');
    const beside = async () => ofTable(await detailOf(staff, id), 'tuition_fees').find((f) => f.replaces_id === fee.id);
    // Both had the page open when there was only the confirmed row.
    expect((await put(admin, fee, { amount_min: 111 })).status).toBe(200);
    expect(said(await put(staff, fee, { amount_min: 222 }))).toEqual(CHANGED);
    expect((await beside())!.row.amount_min).toBe(111);
    // Then somebody changes the draft itself.
    const seen = await fact(id, 'tuition_fees');
    expect((await put(admin, (await beside())!, { amount_min: 112 })).status).toBe(200);
    expect(said(await put(staff, seen, { amount_min: 222 }))).toEqual(CHANGED);
    expect((await beside())!.row.amount_min).toBe(112);
    // Who has seen it may change it; what was written there before is in the log.
    expect((await put(staff, await fact(id, 'tuition_fees'), { amount_min: 222 })).status).toBe(200);
    const { lines } = await does(admin)<{ lines: DataLine[] }>('GET', `/data/log?institution=${id}`);
    expect(lines[0]).toMatchObject({ action: 'edit', before: { amount_min: 112 }, after: { amount_min: 222 } });
    // And the confirmed row cannot be taken away under a draft one has not seen.
    const old = await fact(id, 'tuition_fees');
    expect((await put(admin, (await beside())!, { amount_min: 113 })).status).toBe(200);
    await looks(staff, fee.source_id);
    expect(said(await staff('DELETE', `/data/facts/tuition_fees/${fee.id}`, { was: old.updated_at }))).toEqual(CHANGED);
  });

  /** What I want to do, and what a colleague does between my reading and my writing. */
  type Race = [name: string, confirmed: boolean, other: (id: number, d: DataInstitution) => Promise<unknown>, mine: (id: number, d: DataInstitution) => ReturnType<Client>, left: (id: number) => Promise<unknown>, is: unknown];
  const row = (d: DataInstitution, t: FactTable) => ofTable(d, t)[0];
  const value = (table: FactTable, column: string) => async (id: number) => (await many(`SELECT f.${column} AS v FROM ${table} f JOIN programs p ON p.id = f.program_id WHERE p.institution_id = ? ORDER BY f.id`, id)).map((r) => r.v);
  const races: Race[] = [
    ['a draft changed twice', false, (_, d) => put(admin, row(d, 'tuition_fees'), { amount_min: 5 }), (_, d) => put(staff, row(d, 'tuition_fees'), { amount_min: 6 }), value('tuition_fees', 'amount_min'), [5]],
    ['two put a draft beside the same row', true, (_, d) => put(admin, row(d, 'tuition_fees'), { amount_min: 5 }), (_, d) => put(staff, row(d, 'tuition_fees'), { amount_min: 6 }), value('tuition_fees', 'amount_min'), [3_000_000, 5]],
    ['a draft deleted while it is changed', false, (_, d) => put(admin, row(d, 'intakes'), { note: { en: 'Mine' } }), (_, d) => staff('DELETE', `/data/facts/intakes/${row(d, 'intakes').id}`, { was: row(d, 'intakes').updated_at }), async (id) => (await value('intakes', 'note')(id)).length, 1],
    ['a draft changed while it is deleted', false, (_, d) => admin('DELETE', `/data/facts/intakes/${row(d, 'intakes').id}`, { was: row(d, 'intakes').updated_at }), (_, d) => put(staff, row(d, 'intakes'), { note: { en: 'Mine' } }), async (id) => (await value('intakes', 'note')(id)).length, 0],
    ['confirmed while it is changed', false, (_, d) => put(admin, row(d, 'tuition_fees'), { amount_min: 5 }), (_, d) => staff('POST', '/data/confirm', { facts: [ref(row(d, 'tuition_fees')), ref(row(d, 'intakes'))] }), value('tuition_fees', 'state'), ['draft']],
    ['confirmed while the address of its page is changed', false, (_, d) => admin('PATCH', `/data/sources/${row(d, 'intakes').source_id}`, { was: d.sources.find((s) => s.id === row(d, 'intakes').source_id), url: 'https://together.example/other' }), (_, d) => staff('POST', '/data/confirm', { facts: [ref(row(d, 'intakes'))] }), value('intakes', 'state'), ['draft']],
    ['confirmed while its page becomes nobody\'s official one', false, (_, d) => admin('PATCH', `/data/sources/${row(d, 'intakes').source_id}`, { was: d.sources.find((s) => s.id === row(d, 'intakes').source_id), kind: 'other' }), (_, d) => staff('POST', '/data/confirm', { facts: [ref(row(d, 'intakes'))] }), value('intakes', 'state'), ['draft']],
    ['the address of a page is changed while something is confirmed from it', false, (_, d) => checks(admin, [row(d, 'intakes')]), (_, d) => staff('PATCH', `/data/sources/${row(d, 'intakes').source_id}`, { was: d.sources.find((s) => s.id === row(d, 'intakes').source_id), url: 'https://together.example/other' }), async (id) => (await detailOf(staff, id)).sources.some((s) => s.url.endsWith('/other')), false],
    ['marked as old while it is looked at anew', true, (_, d) => checks(admin, [row(d, 'intakes')]), (_, d) => staff('POST', '/data/outdate', { facts: [ref(row(d, 'intakes'))] }), value('intakes', 'state'), ['confirmed']],
    ['the fields of an institution', false, (id, d) => admin('PATCH', `/data/institutions/${id}`, { was: d.updated_at, city: 'Busan' }), (id, d) => staff('PATCH', `/data/institutions/${id}`, { was: d.updated_at, city: 'Daegu', kind: 'public' }), async (id) => (await detailOf(staff, id)).place.city, 'Busan'],
    ['an institution deleted while somebody works on it', false, (_, d) => put(admin, row(d, 'tuition_fees'), { amount_min: 5 }), (id) => admin('DELETE', `/data/institutions/${id}`), value('tuition_fees', 'amount_min'), [5]],
  ];
  it.each(races)('%s', async (_, confirmed, other, mine, left, is) => {
    const id = await fresh(confirmed);
    const d = await detailOf(staff, id);
    for (const s of d.sources) await looks(staff, s.id);
    const r = await between(() => other(id, d), () => mine(id, d));
    expect([409, 404]).toContain(r.status);
    // Another page than the one that was confirmed from: that is said in its own words.
    expect(['changed', 'source_in_use']).toContain(r.body.error);
    expect(await left(id)).toEqual(is);
  });

  it('two administrators change a country', async () => {
    const k = await country('SG');
    const r = await between(() => admin('PATCH', '/data/countries/SG', { was: k.updated_at, name_en: 'Singapore!' }), () => admin('PATCH', '/data/countries/SG', { was: k.updated_at, name_en: 'Singapore?', wave: 7 }));
    expect(said(r)).toEqual(CHANGED);
    expect(await country('SG')).toMatchObject({ name_en: 'Singapore!', wave: k.wave });
  });

  it('two answer the same report', async () => {
    const id = await fresh(true);
    await does(admin)('POST', `/data/institutions/${id}/state`, { state: 'published' });
    await does(student)('POST', '/catalog/reports', { university: `together-${nth}`, part: 'dates', text: 'The day is another one' });
    const { id: report } = await one('SELECT id FROM reports WHERE institution_id = ?', id);
    const answer = (c: Client, text: string) => c('POST', `/data/reports/${report}`, { state: 'fixed', answer: text });
    const r = await between(() => answer(admin, 'First'), () => answer(staff, 'Second'));
    expect(said(r)).toEqual(CHANGED);
    expect(await one('SELECT answer FROM reports WHERE id = ?', report)).toEqual({ answer: 'First' });
    const { notifications } = await does(student)('GET', '/notifications');
    expect(notifications.filter((n: { kind: string }) => n.kind === 'report').map((n: { params: { text: string } }) => n.params.text)).toEqual(['First']);
  });

  it('an institution is not shown when its recognition goes while it is published', async () => {
    const id = await fresh(true);
    const [acc] = ofTable(await detailOf(staff, id), 'accreditations');
    await between(() => staff('POST', '/data/outdate', { facts: [ref(acc)] }), () => admin('POST', `/data/institutions/${id}/state`, { state: 'published' }));
    expect(await one('SELECT active FROM institutions WHERE id = ?', id)).toEqual({ active: 0 });
  });
});

describe('fifty rows at once', () => {
  it('each row that cannot be confirmed is named with the reason, all others are confirmed and written down', async () => {
    const id = await fresh(false, { programs: Array.from({ length: 8 }, (_, i) => programme(`way-${i}`)) });
    const d = await detailOf(staff, id);
    const facts = rowsOf(d).slice(0, 50);
    const at = (...n: number[]) => n.map((i) => facts[i]);
    const guide = d.sources.find((s) => s.kind === 'official')!;
    const [blog, unread] = await Promise.all([{ url: 'https://blog.example/', kind: 'other' }, { url: 'https://together.example/unread', kind: 'official' }].map((s) => does(staff)('POST', '/data/sources', { institution: id, title: 'Page', language: 'en', ...s })));
    const from = (source: number) => async (f: DataFact) => void (await does(admin)('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: source, row: f.row }));
    // Rows 1, 9, … are programmes: everything below is done to facts of theirs.
    for (const f of at(3, 12, 21)) await put(admin, f, { note: { en: 'A colleague was here' } });
    for (const f of at(5, 47)) await admin('DELETE', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at });
    for (const f of at(6, 14)) await from(blog.id)(f);
    for (const f of at(30, 31)) await from(unread.id)(f);
    await sql(`UPDATE ${facts[40].table} SET term = 'soon' WHERE id = ?`, facts[40].id);
    for (const s of [guide, ...d.sources, blog]) await looks(staff, s.id);
    // As they are now, but for those a colleague has changed since.
    const now = new Map(rowsOf(await detailOf(staff, id)).map((f) => [`${f.table}:${f.id}`, f]));
    const stale = new Set(at(3, 12, 21, 5, 47));
    const { done, refused } = await confirm(staff, facts.map((f) => (stale.has(f) ? f : now.get(`${f.table}:${f.id}`)!)));
    const why = Object.fromEntries(refused.map((r) => [`${r.table}:${r.id}`, r.why]));
    const key = (f: DataFact) => `${f.table}:${f.id}`;
    expect(why).toEqual(Object.fromEntries([...at(3, 12, 21).map((f) => [key(f), 'changed']), ...at(5, 47).map((f) => [key(f), 'gone']), ...at(6, 14).map((f) => [key(f), 'source']), ...at(30, 31).map((f) => [key(f), 'not_opened']), [key(facts[40]), 'wrong']]));
    expect(done).toBe(40);
    const after = new Map(rowsOf(await detailOf(staff, id)).map((f) => [key(f), f]));
    expect(facts.filter((f) => after.get(key(f))?.state === 'confirmed').map(key)).toEqual(facts.filter((f) => !why[key(f)]).map(key));
    const logged = await many(`SELECT table_name || ':' || row_id AS k FROM verification_log WHERE institution_id = ? AND action = 'confirm'`, id);
    expect(logged.map((l) => l.k).sort()).toEqual(facts.filter((f) => !why[key(f)]).map(key).sort());
  });

  it('a row named twice is one row; a row and the draft that takes its place are not both confirmed', async () => {
    const id = await fresh(true);
    const [doc, fee] = [await fact(id, 'required_documents'), await fact(id, 'tuition_fees')];
    await put(admin, fee, { amount_min: 7 });
    const [now, beside] = ofTable(await detailOf(admin, id), 'tuition_fees');
    const lines = async () => many(`SELECT table_name, row_id, before, after FROM verification_log WHERE institution_id = ? AND action = 'confirm' ORDER BY id`, id);
    const before = (await lines()).length;
    const r = await confirm(admin, [doc, doc, now, beside]);
    expect(r).toEqual({ done: 2, refused: [{ table: 'tuition_fees', id: fee.id, why: 'changed' }] });
    const added = (await lines()).slice(before);
    expect(added.map((l) => [l.table_name, l.row_id])).toEqual([['required_documents', doc.id], ['tuition_fees', fee.id]]);
    expect([JSON.parse(added[1].before).amount_min, JSON.parse(added[1].after).amount_min]).toEqual([3_000_000, 7]);
    expect(ofTable(await detailOf(admin, id), 'tuition_fees')).toMatchObject([{ id: fee.id, state: 'confirmed', replaces_id: null, row: { amount_min: 7 } }]);
  });

  it('no more than fifty, no fewer than one, and only of one institution', async () => {
    const [a, b] = [await fresh(), await fresh()];
    const [x, y] = [await detailOf(staff, a), await detailOf(staff, b)];
    for (const s of [...x.sources, ...y.sources]) await looks(staff, s.id);
    for (const facts of [[], undefined, 'all', {}, Array(51).fill(ref(rowsOf(x)[0])), [ref(rowsOf(x)[0]), ref(rowsOf(y)[0])]]) {
      for (const path of ['/data/confirm', '/data/outdate']) expect(said(await staff('POST', path, { facts })), JSON.stringify(facts)?.slice(0, 80)).toEqual(path.endsWith('confirm') || !Array.isArray(facts) || facts.length !== 2 ? [400, 'invalid:facts'] : [200, undefined]);
    }
    expect(new Set([...rowsOf(await detailOf(staff, a)), ...rowsOf(await detailOf(staff, b))].map((f) => f.state))).toEqual(new Set(['draft']));
  });
});

describe('numbers of others', () => {
  let a: number, b: number, mine: DataInstitution, theirs: DataInstitution, visa: DataSource;
  beforeAll(async () => {
    [a, b] = [await fresh(true), await fresh(true)];
    [mine, theirs] = [await detailOf(staff, a), await detailOf(staff, b)];
    await does(staff)('POST', '/data/sources', { country: 'KR', url: 'https://ministry.example/visa', title: 'Visa', kind: 'official', language: 'en' });
    await does(staff)('POST', '/data/sources', { country: 'DE', url: 'https://ministry.example/visum', title: 'Visa', kind: 'official', language: 'en' });
    [visa] = (await does(staff)<DataCountryDetail>('GET', '/data/countries/KR')).sources;
  });
  let before: string;
  const all = async () => JSON.stringify([await detailOf(admin, a), await detailOf(admin, b), await does(admin)('GET', '/data/countries/KR'), await does(admin)('GET', '/data/countries/DE')]);
  beforeEach(async () => void (before = await all()));

  it('a fact cannot be given a page of another institution or country', async () => {
    const [p] = mine.programs;
    const [fee] = ofTable(mine, 'tuition_fees');
    const german = (await does(staff)<DataCountryDetail>('GET', '/data/countries/DE')).sources[0].id;
    for (const source_id of [theirs.sources[0].id, visa.id, german]) {
      expect(said(await staff('POST', '/data/facts/intakes', { parent: p.id, source_id, row: { term: '2028-03', closes: '2028-01-10' } }))).toEqual([400, 'invalid:source_id']);
      expect(said(await staff('PUT', `/data/facts/tuition_fees/${fee.id}`, { was: fee.updated_at, source_id, row: { ...fee.row, amount_min: 1 } }))).toEqual([400, 'invalid:source_id']);
    }
    for (const source_id of [mine.sources[0].id, german]) expect(said(await staff('POST', '/data/facts/country_visa_rules', { parent: 'KR', source_id, row: { kind: 'interview' } }))).toEqual([400, 'invalid:source_id']);
    expect(said(await staff('POST', '/data/facts/intakes', { parent: p.id, source_id: 999_999, row: { term: '2028-03', closes: '2028-01-10' } }))).toEqual([404, 'not_found']);
    expect(await all()).toBe(before);
  });

  it('a fact hangs on what is there, and on a programme itself, not on a draft that waits beside one', async () => {
    const row = { term: '2028-03', closes: '2028-01-10' };
    for (const parent of [0, -1, 999_999, null, undefined, 'KR', [mine.programs[0].id], { id: 1 }, true, '1 OR 1=1', 1.5, 1e300]) {
      const r = await staff('POST', '/data/facts/intakes', { parent, row });
      expect([400, 404], JSON.stringify(parent)).toContain(r.status);
    }
    for (const parent of ['', 'KRX', 'kr', ['KR'], null, 1, 'XX', 'KR ']) {
      const r = await staff('POST', '/data/facts/country_visa_rules', { parent, row: { kind: 'interview' } });
      expect([400, 404], JSON.stringify(parent)).toContain(r.status);
    }
    expect(await all()).toBe(before);
    const [p] = mine.programs;
    const { id: beside } = await does(staff)('PUT', `/data/facts/programs/${p.id}`, { was: p.updated_at, source_id: p.source_id, row: { ...p.row, months: 24 } });
    expect((await staff('POST', '/data/facts/intakes', { parent: beside, row })).status).toBe(404);
    const waiting = (await detailOf(staff, a)).programs.find((x) => x.id === beside)!;
    await does(staff)('DELETE', `/data/facts/programs/${beside}`, { was: waiting.updated_at });
  });

  it('a row is found in its own table only', async () => {
    const [fee] = ofTable(mine, 'tuition_fees');
    for (const table of ['users', 'sessions', 'verification_log', 'sources', '__proto__', 'constructor', 'TUITION_FEES', 'tuition_fees;']) {
      expect((await staff('PUT', `/data/facts/${table}/${fee.id}`, { was: fee.updated_at, row: fee.row })).status, table).toBe(404);
      expect((await staff('DELETE', `/data/facts/${table}/${fee.id}`, { was: fee.updated_at })).status, table).toBe(404);
      expect((await staff('POST', `/data/facts/${table}`, { parent: 1, row: {} })).status, table).toBe(404);
      expect((await staff('POST', '/data/confirm', { facts: [{ table, id: fee.id, was: fee.updated_at }] })).status, table).toBe(404);
    }
    expect(await all()).toBe(before);
  });
});

describe('the same request twice', () => {
  /** A double click: both are on their way at once. */
  const twice = async (ask: () => ReturnType<Client>) => (await Promise.all([ask(), ask()])).map(said).sort();

  it('makes one row, not two', async () => {
    const id = await fresh();
    const d = await detailOf(staff, id);
    const [p] = d.programs;
    const guide = d.sources.find((s) => s.kind === 'official')!.id;
    const count = async (t: FactTable) => ofTable(await detailOf(staff, id), t).length;
    const add = (table: FactTable, parent: number, row: object) => () => staff('POST', `/data/facts/${table}`, { parent, source_id: guide, row });
    const years = add('admission_requirements', p.id, { kind: 'years', min: 12, quote: 'Twelve years' });
    const [one1, one2] = await Promise.all([years(), years()]);
    expect([one1.status, one2.status]).toEqual([200, 200]);
    expect(one1.body.id).toBe(one2.body.id);
    expect((await years()).body.id).toBe(one1.body.id);
    expect(await count('admission_requirements')).toBe(2);
    expect(await many(`SELECT row_id FROM verification_log WHERE institution_id = ? AND action = 'create' AND table_name = 'admission_requirements'`, id)).toEqual([{ row_id: one1.body.id }]);
    // Another value is another row.
    await does(staff)('POST', '/data/facts/admission_requirements', { parent: p.id, source_id: guide, row: { kind: 'gap', max: 5 } });
    expect(await count('admission_requirements')).toBe(3);
    const program = add('programs', id, { code: 'master', level: 'master', name: { en: 'Master' }, teach: ['en'], fields: ['it'] });
    const both = await Promise.all([program(), program()]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await count('programs')).toBe(2);
    // The same code for something else is refused.
    expect(said(await staff('POST', '/data/facts/programs', { parent: id, source_id: guide, row: { code: 'master', level: 'phd', name: { en: 'Doctor' }, teach: ['en'], fields: ['it'] } }))).toEqual([409, 'code_taken']);
  });

  it('is refused with a word where a second one makes no sense', async () => {
    const id = await fresh(true);
    const uni = { slug: 'twice', name: 'Twice', country: 'KR', city: 'Seoul', type: 'university', website: 'https://twice.example/' };
    expect(await twice(() => staff('POST', '/data/institutions', uni))).toEqual([[200, undefined], [409, 'slug_taken']]);
    expect(await twice(() => staff('POST', '/data/sources', { institution: id, url: 'https://twice.example/page', title: 'Page', kind: 'official' }))).toEqual([[200, undefined], [409, 'source_twice']]);
    expect(await twice(() => staff('POST', '/data/sources', { country: 'KR', url: 'https://twice.example/page', title: 'Page', kind: 'official' }))).toEqual([[200, undefined], [409, 'source_twice']]);
    expect(await twice(() => admin('POST', '/data/countries', { code: 'LV', name_en: 'Latvia', name_uz: 'Latviya', name_ru: 'Латвия', currency: 'EUR', zone: 'Europe/Riga' }))).toEqual([[200, undefined], [409, 'country_twice']]);
    const fee = await fact(id, 'tuition_fees');
    expect(await twice(() => put(staff, fee, { amount_min: 9 }))).toEqual([[200, undefined], CHANGED]);
    const draftRow = (await detailOf(staff, id)).programs[0].facts.find((f) => f.replaces_id === fee.id)!;
    const gone = (await twice(() => staff('DELETE', `/data/facts/tuition_fees/${draftRow.id}`, { was: draftRow.updated_at }))).sort();
    expect(gone[0]).toEqual([200, undefined]);
    expect([404, 409]).toContain(gone[1][0]);
  });

  it('is the same deed where only the answer to the first was lost, and still nobody else is overwritten', async () => {
    const id = await fresh(true);
    const again = async (c: Client, method: string, path: string, b: object) => {
      const first = await c(method, path, b);
      expect(first.status, path).toBe(200);
      expect(await c(method, path, { ...b, tried: 2 }), path).toEqual(first);
    };
    const uni = { slug: 'lost', name: 'Lost', country: 'KR', city: 'Seoul', type: 'university', website: 'https://lost.example/', aliases: ['Gone'] };
    const page = { institution: id, url: 'https://lost.example/page', title: 'Page', kind: 'official' };
    await again(staff, 'POST', '/data/institutions', uni);
    await again(staff, 'POST', '/data/sources', page);
    const source = (await detailOf(staff, id)).sources.find((s) => s.url === page.url)!;
    await again(staff, 'PATCH', `/data/sources/${source.id}`, { was: source, title: 'The page' });
    await again(admin, 'POST', '/data/countries', { code: 'EE', name_en: 'Estonia', name_uz: 'Estoniya', name_ru: 'Эстония', currency: 'EUR', zone: 'Europe/Tallinn' });
    await again(admin, 'PATCH', '/data/countries/EE', { was: (await country('EE')).updated_at, name_en: 'Republic of Estonia', list_count: 5 });
    // What students see: the change waits beside it. Then that one, which is a draft.
    const fee = await fact(id, 'tuition_fees');
    const price = (f: DataFact, n: number) => ({ was: f.updated_at, source_id: f.source_id, row: { ...f.row, amount_min: n } });
    await again(staff, 'PUT', `/data/facts/tuition_fees/${fee.id}`, price(fee, 9));
    const waits = (await detailOf(staff, id)).programs[0].facts.find((f) => f.replaces_id === fee.id)!;
    await again(staff, 'PUT', `/data/facts/tuition_fees/${waits.id}`, price(waits, 10));

    // Something else is refused as ever.
    expect(said(await staff('POST', '/data/institutions', { ...uni, city: 'Busan', tried: 2 }))).toEqual([409, 'slug_taken']);
    expect(said(await staff('POST', '/data/sources', { ...page, title: 'Another', tried: 2 }))).toEqual([409, 'source_twice']);
    for (const f of [fee, waits]) expect(said(await staff('PUT', `/data/facts/tuition_fees/${f.id}`, { ...price(f, 11), tried: 2 }))).toEqual(CHANGED);
    expect(await many('SELECT amount_min FROM tuition_fees WHERE replaces_id = ?', fee.id)).toEqual([{ amount_min: 10 }]);
  });

  it('publishing twice is written down once, and a page can be looked at as often as one likes', async () => {
    const id = await fresh(true);
    const publish = () => admin('POST', `/data/institutions/${id}/state`, { state: 'published' });
    expect((await Promise.all([publish(), publish()])).map((r) => r.status)).toEqual([200, 200]);
    expect((await publish()).status).toBe(200);
    expect(await many(`SELECT action FROM verification_log WHERE institution_id = ? AND action = 'publish'`, id)).toHaveLength(1);
    const [s] = (await detailOf(staff, id)).sources;
    await Promise.all([looks(staff, s.id), looks(staff, s.id)]);
    expect((await detailOf(staff, id)).sources[0].opened_at).toBeTruthy();
  });

  it('confirming twice: the second finds that somebody was quicker', async () => {
    const id = await fresh();
    const d = await detailOf(staff, id);
    for (const s of d.sources) await looks(staff, s.id);
    const both = await Promise.all([staff('POST', '/data/confirm', { facts: rowsOf(d).map(ref) }), staff('POST', '/data/confirm', { facts: rowsOf(d).map(ref) })]);
    const done = both.map((r) => r.body.done ?? 0).sort();
    expect(done).toEqual([0, 8]);
    expect(await many(`SELECT id FROM verification_log WHERE institution_id = ? AND action = 'confirm'`, id)).toHaveLength(8);
  });

  it('an institution that a colleague deletes while it is being read is not there, and nothing breaks', async () => {
    const id = await fresh();
    let batches = 0;
    const db = new Proxy(env.DB, {
      get: (d, k) => (k === 'batch'
        ? async (list: D1PreparedStatement[]) => {
          if (++batches === 2) await does(admin)('DELETE', `/data/institutions/${id}`);
          return d.batch(list);
        }
        : (d[k as keyof D1Database] as (...a: never[]) => unknown).bind(d)),
    });
    expect(await detail(db, id, 0, [])).toBeNull();
    expect(batches).toBe(2);
  });
});
