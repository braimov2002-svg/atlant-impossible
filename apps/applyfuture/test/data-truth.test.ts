// The heart of the module: no student ever reads a value that no person has confirmed, and what is old never counts as good.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outdateStmts, renewLate } from '../src/server/catalog';
import { isStale } from '../src/shared/catalog';
import { addMonths } from '../src/shared/dates';
import type { FactTable } from '../src/shared/facts';
import { findAll } from '../src/shared/find';
import { cleanProfile } from '../src/shared/profile';
import type { Catalog, CatalogHead, DataCountryDetail, DataFact, DataInstitution, DataLine } from '../src/shared/types';
import { brings, checks, confirm, day, detailOf, does, draft, enters, looks, ofTable, programme, ref, rowsOf, TERM, TODAY, wholes } from './desk';
import { env, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: Client, staff: Client, student: Client;
let me: number;
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  ({ c: staff } = await person({ email: 'staff@example.com', role: 'staff', name: 'Sardor Moderator' }));
  ({ c: student, id: me } = await person({ email: 'student@example.com' }));
});
afterAll(stopDb);

const korea = () => wholes(student);
const seen = async (slug: string) => (await korea()).find((u) => u.slug === slug);
/** Everything a student can ask for that has to do with the catalog. */
async function read(): Promise<string> {
  const places = (await does(student)<CatalogHead>('GET', '/catalog')).places.map((p) => `/catalog/${p.country}/${p.slug}`);
  const paths = ['/catalog', '/catalog/KR', '/catalog/DE', ...places, '/favorites', '/applications', '/notifications', '/requests', '/catalog/notify'];
  const apps = await many<{ id: number }>('SELECT id FROM applications WHERE user_id = ?', me);
  const out: string[] = [];
  for (const p of [...paths, ...apps.map((a) => `/applications/${a.id}`)]) out.push(JSON.stringify((await student('GET', p)).body));
  // Every currency there is has a rate of exchange and a country of its own.
  return out.join('\n').replace(/"version":"\w+"|"rates":\{[^}]*\}|"currency":"\w+","zone"/g, '');
}

/** What only the drafts below say: none of it occurs in anything that has been confirmed. */
const secret = { uz: 'DRAFT-ONLY', ru: 'DRAFT-ONLY', en: 'DRAFT-ONLY' };
const HIDDEN = /DRAFT|987|2031|NZD|"month"|"women"|"full"|"zh"|"soft"|"bachelor-secret"/g;
const leaks = (text: string) => [...text.matchAll(HIDDEN)].map((m) => text.slice(Math.max(0, m.index - 80), m.index + 30));

describe('drafts', () => {
  it('a draft beside every row, and every field it may fill in, change nothing of what students read', async () => {
    const file = draft('beside');
    const id = await enters(admin, file);
    await does(student)('PUT', `/favorites/${id}`);
    await does(student)('POST', '/applications', { university_id: id, program_code: 'bachelor-en' });
    const before = await read();
    expect(before).toContain('DEMO beside');

    const newer = structuredClone(file) as Record<string, any>;
    // The institution's own fields that nobody has filled in yet.
    Object.assign(newer, { name_local: 'DRAFT-ONLY', aliases: ['DRAFT-ONLY'], qs_rank: 987, qs_url: 'https://ranking.example/DRAFT', about: secret });
    Object.assign(newer.accreditations[0], { number: 'DRAFT-987', valid_until: '2031-01-01', quote: 'DRAFT-ONLY' });
    const [p] = newer.programs;
    Object.assign(p, { name: secret, months: 98, teach: ['en', 'zh'], majors: ['DRAFT-ONLY'], quote: 'DRAFT-ONLY', apply_url: 'https://beside.example/DRAFT', note: secret });
    Object.assign(p.intakes[0], { closes: day(61), result_on: null, rolling: true, note: secret });
    Object.assign(p.admission_requirements[0], { expected: false, mandatory: false, note: secret });
    Object.assign(p.language_routes[0], { min_total: 9, note: secret });
    Object.assign(p.tuition_fees[0], { amount_min: 987, currency: 'NZD', per: 'month', note: secret });
    Object.assign(p.scholarships[0], { covers: 'full', note: secret });
    Object.assign(p.required_documents[0], { apostille: 'yes', translate: ['zh'], original: 'yes', note: secret });
    const r = await brings(staff, newer);
    expect(r).toMatchObject({ added: 8, changed: 8, same: 0, kept: 0 });
    expect(await read()).toBe(before);
    // Somebody who changes them by hand does no more than that either.
    for (const f of rowsOf(await detailOf(staff, id)).filter((x) => x.replaces_id)) await does(staff)('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, quote: 'DRAFT-ONLY 2' } });
    expect(await read()).toBe(before);
  });

  it('of drafts of their own students hear at most that something is not determined yet', async () => {
    const id = await enters(admin, draft('alone'));
    const more = draft('alone') as Record<string, any>;
    more.accreditations.push({ body: 'DRAFT Board', source: 'register', quote: 'x' });
    more.programs.push(programme('bachelor-secret', { name: secret, level: 'phd' }));
    const [p] = more.programs;
    p.intakes.push({ term: '2031-03', closes: '2030-12-01', source: 'guide', quote: 'x' });
    p.admission_requirements.push(
      { kind: 'exam', test: 'topik', min: 6, mandatory: false, note: secret, source: 'guide', quote: 'x' }, { kind: 'funds', amount: 987, currency: 'NZD', note: secret, source: 'guide', quote: 'x' },
      { kind: 'other', note: secret, mandatory: false, source: 'guide', quote: 'x' },
    );
    p.language_routes.push({ kind: 'certificate', test: 'toefl', min_total: 98, note: secret, source: 'guide', quote: 'x' }, { kind: 'none', note: secret, source: 'guide', quote: 'x' });
    p.tuition_fees.push({ kind: 'application', amount_min: 987, currency: 'NZD', per: 'month', note: secret, source: 'guide', quote: 'x' });
    p.scholarships.push({ name: secret, covers: 'full', source: 'guide', quote: 'x' });
    p.required_documents.push({ type: 'motivation', note: secret, apostille: 'yes', translate: ['zh'], source: 'guide', quote: 'x' });
    expect(await brings(staff, more)).toMatchObject({ changed: 0, kept: 0 });
    const text = await read();
    expect(leaks(text)).toEqual([]);
    const u = (await seen('alone'))!;
    expect(u.programs.map((x) => x.code)).toEqual(['bachelor-en']);
    // What waits is said to be open, so that nobody counts on it.
    expect(u.programs[0].checked.state).toBe('unknown');
    expect(u.programs[0].needs.map((n) => [n.kind, n.value])).toEqual([['education', { need: 'school', expected: true }], ['exam', null], ['funds', null], ['other', null]]);
    expect(id).toBeGreaterThan(0);
  });

  it('visa rules and the official list of a country neither', async () => {
    const file = {
      country: 'DE', list: { name: 'DRAFT list', url: 'https://ministry.example/DRAFT', count: 987 },
      sources: { visa: { url: 'https://ministry.example/DRAFT-visa', title: 'DRAFT', kind: 'official', language: 'en', seen_at: TODAY } },
      country_visa_rules: [{ kind: 'funds', levels: ['phd'], amount: 987, currency: 'NZD', note: secret, source: 'visa', quote: 'x' }, { kind: 'interview', said: false, source: 'visa' }],
    };
    expect((await does(admin)('POST', '/data/import', { file, by: 'ai' })).added).toBe(2);
    expect(leaks(await read())).toEqual([]);
    const d = await does(staff)<DataCountryDetail>('GET', '/data/countries/DE');
    await checks(staff, d.visa.filter((v) => v.row.kind === 'interview'));
    const head = await does(student)('GET', '/catalog');
    expect(head.countries.find((k: { code: string }) => k.code === 'DE')).toMatchObject({ list: null, visa: [{ kind: 'interview', amount: null, proof: { state: 'unknown', at: TODAY } }] });
    // Its page is named, as somebody has looked at it; the rest of the draft beside it is not.
    expect(JSON.stringify(head.countries.map((k: object) => ({ ...k, currency: '' })))).not.toMatch(/987|NZD|DRAFT-ONLY|DRAFT list/);
  });

  it('nobody makes a row confirmed by saying so', async () => {
    const { id } = await brings(admin, draft('claims'));
    const claim = { state: 'confirmed', checked_at: TODAY, checked_by: me, drafted_by: 'staff', replaces_id: null, active: 1, id: 1 };
    const d = await detailOf(staff, id);
    const [p] = d.programs;
    const guide = d.sources[0].id;
    const row = { kind: 'years', min: 12, ...claim };
    await does(staff)('POST', '/data/facts/admission_requirements', { parent: p.id, source_id: guide, row, ...claim });
    for (const f of rowsOf(d)) await does(staff)('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, ...claim }, ...claim });
    expect([...new Set(rowsOf(await detailOf(staff, id)).map((f) => `${f.state} ${f.checked_at} ${f.checked_by}`))]).toEqual(['draft null null']);
    // A file that says so is refused as a whole.
    const file = draft('claims-too') as Record<string, any>;
    Object.assign(file, { state: 'published' });
    Object.assign(file.programs[0], { state: 'confirmed' });
    Object.assign(file.programs[0].intakes[0], { checked_at: TODAY });
    expect((await admin('POST', '/data/import', { file, by: 'staff' })).body.problems).toEqual(['state:unknown', 'programs.0.state:unknown', 'programs.0.intakes.0.checked_at:unknown']);
    expect(await one(`SELECT 1 AS n FROM institutions WHERE slug = 'claims-too'`)).toBeNull();
    // And with nothing confirmed there is nothing to publish.
    const r = await admin('POST', `/data/institutions/${id}/state`, { state: 'published' });
    expect([r.status, r.body]).toEqual([409, { error: 'not_ready', blocks: ['accreditation', 'programs'] }]);
  });
});

describe('an institution students may not see', () => {
  let id: number, acc: DataFact, sources: DataInstitution['sources'];
  const slug = 'unseen';
  const state = (s: string) => does(admin)('POST', `/data/institutions/${id}/state`, { state: s });
  const country = async (s: string) => does(admin)('PATCH', '/data/countries/KR', { was: (await one('SELECT updated_at FROM countries WHERE code = ?', 'KR')).updated_at, state: s });
  const recognition = async (row: object) => {
    const now = ofTable(await detailOf(admin, id), 'accreditations').find((a) => a.replaces_id === null)!;
    await does(admin)('PUT', `/data/facts/accreditations/${now.id}`, { was: now.updated_at, source_id: now.source_id, row: { ...acc.row, ...row } });
    await checks(admin, ofTable(await detailOf(admin, id), 'accreditations').filter((a) => a.state === 'draft'));
  };
  beforeAll(async () => {
    id = await enters(admin, draft(slug));
    const d = await detailOf(admin, id);
    [acc] = ofTable(d, 'accreditations');
    sources = d.sources;
  });
  const nothing = async (why: string) => {
    expect(await read(), why).not.toContain(slug);
    for (const [method, path, body] of [
      ['PUT', `/favorites/${id}`], ['POST', '/applications', { university_id: id, program_code: 'bachelor-en' }], ['POST', '/catalog/reports', { university: slug, part: 'price', text: 'Is this right?' }],
    ] as [string, string, object?][]) {
      const r = await student(method, path, body);
      expect([r.status, r.body.error], `${why}: ${path}`).toEqual([404, 'not_found']);
    }
  };
  const all = async (why: string) => expect(await read(), why).toContain(slug);

  it('is nowhere, for whichever reason, and is back once that is over', async () => {
    await all('published');
    await state('hidden');
    await nothing('hidden');
    await state('published');
    await all('published again');

    await country('soon');
    await nothing('its country is not open yet');
    await country('hidden');
    await nothing('its country is hidden');
    expect((await student('GET', '/catalog/KR')).status).toBe(404);
    await country('open');
    await all('the country is open again');

    await recognition({ valid_until: day(-1) });
    await nothing('its recognition has run out');
    await recognition({ valid_until: TODAY });
    await all('its recognition runs out tonight');
    await recognition({ said: false });
    await nothing('the register does not say that it is recognised');
    await recognition({ valid_until: null });
    await all('recognised without an end');

    const [now] = ofTable(await detailOf(admin, id), 'accreditations');
    await does(admin)('POST', '/data/outdate', { facts: [ref(now)] });
    await nothing('nobody knows whether it is still recognised');
    await checks(admin, ofTable(await detailOf(admin, id), 'accreditations'));
    await all('looked at again');

    const [gone] = ofTable(await detailOf(admin, id), 'accreditations');
    await does(admin)('DELETE', `/data/facts/accreditations/${gone.id}`, { was: gone.updated_at });
    await nothing('no recognition at all');
    await does(admin)('POST', '/data/facts/accreditations', { parent: id, source_id: sources.find((s) => s.kind === 'register')!.id, row: acc.row });
    await nothing('a recognition nobody has confirmed');
  });

  it('one that was never published is as if it were not there', async () => {
    const { id: other } = await brings(admin, draft('never-out'));
    await checks(admin, rowsOf(await detailOf(admin, other)));
    expect(await read()).not.toContain('never-out');
    expect((await student('PUT', `/favorites/${other}`)).status).toBe(404);
  });

  it('one that comes in for a country that is not open stays inside when it is published', async () => {
    const id = await enters(admin, draft('too-early', { country: 'DE' }));
    expect(await one('SELECT state, active FROM institutions WHERE id = ?', id)).toEqual({ state: 'published', active: 0 });
    expect(await read()).not.toContain('too-early');
  });
});

describe('confirming', () => {
  let id: number, d: DataInstitution, facts: DataFact[];
  const guide = () => d.sources.find((s) => s.kind === 'official')!.id;
  const of = (table: FactTable) => facts.find((f) => f.table === table)!;
  const why = async (c: Client, f: DataFact) => (await confirm(c, [f])).refused[0]?.why;
  const reload = async () => {
    d = await detailOf(staff, id);
    facts = rowsOf(d);
  };
  beforeAll(async () => {
    ({ id } = await brings(admin, draft('confirming')));
    await reload();
  });

  it('needs the page opened, by the same person, within a day', async () => {
    const f = of('intakes');
    expect(await why(staff, f)).toBe('not_opened');
    await looks(admin, guide());
    expect(await why(staff, f)).toBe('not_opened');
    // Another page of the same institution is not that page.
    await looks(staff, d.sources.find((s) => s.kind === 'register')!.id);
    expect(await why(staff, f)).toBe('not_opened');
    await looks(staff, guide());
    await sql(`UPDATE verification_log SET at = datetime('now', '-24 hours', '-1 minute') WHERE action = 'open' AND source_id = ?`, guide());
    expect(await why(staff, f)).toBe('not_opened');
    expect((await detailOf(staff, id)).sources.find((s) => s.id === guide())!.opened_at).toBeNull();
    await sql(`UPDATE verification_log SET at = datetime('now', '-23 hours', '-59 minutes') WHERE action = 'open' AND source_id = ?`, guide());
    expect(await confirm(staff, [f])).toEqual({ done: 1, refused: [] });
    await reload();
    expect(of('intakes')).toMatchObject({ state: 'confirmed', checked_at: TODAY, checked_by: 'Sardor Moderator' });
  });

  it('is not possible from a page that is nobody\'s official one, or from none', async () => {
    const blog = await does(staff)('POST', '/data/sources', { institution: id, url: 'https://blog.example/confirming', title: 'A blog', kind: 'other', language: 'en' });
    await looks(staff, blog.id);
    let f = of('tuition_fees');
    await does(staff)('PUT', `/data/facts/tuition_fees/${f.id}`, { was: f.updated_at, source_id: blog.id, row: f.row });
    await reload();
    expect(await why(staff, of('tuition_fees'))).toBe('source');
    f = of('tuition_fees');
    await does(staff)('PUT', `/data/facts/tuition_fees/${f.id}`, { was: f.updated_at, source_id: null, row: f.row });
    await reload();
    expect(await why(staff, of('tuition_fees'))).toBe('source');
    for (const kind of ['official', 'register', 'portal']) {
      const s = await does(staff)('POST', '/data/sources', { institution: id, url: `https://${kind}.example/confirming`, title: kind, kind, language: 'en' });
      f = of('tuition_fees');
      await does(staff)('PUT', `/data/facts/tuition_fees/${f.id}`, { was: f.updated_at, source_id: s.id, row: { ...f.row, note: { uz: kind } } });
      await looks(staff, s.id);
      await reload();
      const mine = facts.filter((x) => x.table === 'tuition_fees').at(-1)!;
      expect(await confirm(staff, [mine]), kind).toEqual({ done: 1, refused: [] });
      await reload();
    }
  });

  it('of a recognition is possible from a register only: no place says of itself that it is recognised', async () => {
    // Without it nothing can be published: the list of the country says so.
    const recognised = async () => (await does(staff)('GET', '/data/institutions?country=KR')).institutions.find((x: { id: number }) => x.id === id).recognised;
    expect(await recognised()).toBe(false);
    for (const kind of ['official', 'portal', 'register']) {
      const s = await does(staff)('POST', '/data/sources', { institution: id, url: `https://${kind}.example/recognised`, title: kind, kind, language: 'en' });
      const f = of('accreditations');
      await does(staff)('PUT', `/data/facts/accreditations/${f.id}`, { was: f.updated_at, source_id: s.id, row: f.row });
      await looks(staff, s.id);
      await reload();
      expect(await why(staff, of('accreditations')), kind).toBe(kind === 'register' ? undefined : 'register');
    }
    await reload();
    expect(of('accreditations')).toMatchObject({ state: 'confirmed' });
    expect(await recognised()).toBe(true);
  });

  it('looking at one page is no look at the page that is later put in its place', async () => {
    const s = await does(staff)('POST', '/data/sources', { institution: id, url: 'https://confirming.example/old', title: 'Papers', kind: 'official', language: 'en' });
    const f = of('required_documents');
    await does(staff)('PUT', `/data/facts/required_documents/${f.id}`, { was: f.updated_at, source_id: s.id, row: f.row });
    await looks(staff, s.id);
    const page = () => d.sources.find((x) => x.id === s.id)!;
    await reload();
    await does(staff)('PATCH', `/data/sources/${s.id}`, { was: page(), url: 'https://confirming.example/never-opened' });
    await reload();
    expect(page().opened_at).toBeNull();
    expect(await why(staff, of('required_documents'))).toBe('not_opened');
    await looks(staff, s.id);
    // Only its title in other words: that is the page I have looked at.
    await does(staff)('PATCH', `/data/sources/${s.id}`, { was: page(), title: 'Papers to send' });
    expect(await confirm(staff, [of('required_documents')])).toEqual({ done: 1, refused: [] });
    await reload();
  });

  it('a page that has moved keeps its facts, and each is compared with it again', async () => {
    const f = of('required_documents');
    const page = () => d.sources.find((x) => x.id === f.source_id)!;
    const goes = (more: object) => staff('PATCH', `/data/sources/${f.source_id}`, { was: page(), url: 'https://confirming.example/moved', ...more });
    expect(f.state).toBe('confirmed');
    for (const more of [{}, { moved: true, kind: 'portal' }]) expect(await goes(more)).toMatchObject({ status: 409, body: { error: 'source_in_use' } });
    const others = facts.filter((x) => x.source_id !== f.source_id).map((x) => [x.table, x.id, x.state]);
    expect(await goes({ moved: true })).toMatchObject({ status: 200 });
    await reload();
    expect(page()).toMatchObject({ url: 'https://confirming.example/moved', opened_at: null });
    expect(of('required_documents')).toMatchObject({ id: f.id, state: 'outdated', checked_at: f.checked_at });
    expect(facts.filter((x) => x.source_id !== f.source_id).map((x) => [x.table, x.id, x.state])).toEqual(others);
    expect(await why(staff, of('required_documents'))).toBe('not_opened');
    await looks(staff, page().id);
    expect(await confirm(staff, [of('required_documents')])).toEqual({ done: 1, refused: [] });
    await reload();
    expect(of('required_documents')).toMatchObject({ state: 'confirmed', checked_at: TODAY });
  });

  it('is written down: who, when, from which page, what stood there before and what stands there now', async () => {
    const f = of('language_routes');
    await looks(staff, guide());
    await does(staff)('PUT', `/data/facts/language_routes/${f.id}`, { was: f.updated_at, source_id: guide(), row: { ...f.row, min_total: 6 } });
    await reload();
    await confirm(staff, [of('language_routes')]);
    await reload();
    const now = of('language_routes');
    // Another value beside it, from another page, by somebody else.
    const s = await does(admin)('POST', '/data/sources', { institution: id, url: 'https://confirming.example/2028', title: 'Guide 2028', kind: 'official', language: 'en' });
    const { id: beside } = await does(admin)('PUT', `/data/facts/language_routes/${now.id}`, { was: now.updated_at, source_id: s.id, row: { ...now.row, min_total: 6.5 } });
    await looks(admin, s.id);
    await reload();
    await confirm(admin, [facts.find((x) => x.id === beside && x.table === 'language_routes')!]);
    const { lines } = await does(admin)<{ lines: DataLine[] }>('GET', `/data/log?institution=${id}`);
    const [second, first] = lines.filter((l) => l.action === 'confirm' && l.table === 'language_routes');
    expect(first).toMatchObject({ by: 'Sardor Moderator', row_id: now.id, source: { url: d.sources.find((x) => x.id === guide())!.url }, before: null, after: { min_total: 6 } });
    expect(second).toMatchObject({ by: 'admin', row_id: now.id, source: { url: 'https://confirming.example/2028', title: 'Guide 2028' }, before: { min_total: 6 }, after: { min_total: 6.5 } });
    for (const l of [first, second]) expect(Math.abs(Date.parse(`${l.at.replace(' ', 'T')}Z`) - Date.now())).toBeLessThan(120_000);
    await reload();
    // «The page does not say» is another word of its own.
    const doc = of('scholarships');
    await does(staff)('PUT', `/data/facts/scholarships/${doc.id}`, { was: doc.updated_at, source_id: guide(), row: { ...doc.row, said: false } });
    await reload();
    await confirm(staff, [of('scholarships')]);
    await reload();
    expect(of('scholarships').state).toBe('unknown');
    expect((await does(admin)<{ lines: DataLine[] }>('GET', `/data/log?institution=${id}`)).lines[0]).toMatchObject({ action: 'unknown', table: 'scholarships', after: { said: false } });
  });

  it('a row that cannot be as it is stays a draft', async () => {
    const f = of('admission_requirements');
    await sql(`UPDATE admission_requirements SET value = '{"need":"kindergarten"}' WHERE id = ?`, f.id);
    await looks(staff, guide());
    expect(await why(staff, f)).toBe('wrong');
    await sql(`UPDATE admission_requirements SET value = '{"need":"school"}' WHERE id = ?`, f.id);
  });
});

describe('what is old', () => {
  const slug = 'grows-old';
  let id: number;
  /** Somebody who has everything this institution asks for. */
  const who = cleanProfile({
    school: { kind: 'school', end_year: Number(TODAY.slice(0, 4)) - 1, finished: true, grade: 4.6, scale: '5' }, certs: [{ test: 'ielts', score: 7, date: day(-30) }], goals: { level: 'bachelor', countries: ['KR'] },
    extra: { citizenship: 'UZ', parents: 'same', interview: [], ready: ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert'], levels: { en: 4 } },
  });
  const catalog = async (): Promise<Catalog> => ({ ...(await does(student)('GET', '/catalog')), universities: await korea() });
  const group = async (now = new Date()) => findAll(await catalog(), who, now).find((x) => x.university.slug === slug)?.group;
  const months = (n: number) => new Date(`${addMonths(TODAY, n)}T06:00:00Z`);
  beforeAll(async () => void (id = await enters(admin, draft(slug))));

  it('today it can be applied for; half a year later nothing of it is good any more, though nobody has touched it', async () => {
    expect(await group()).toBe('a');
    const u = (await seen(slug))!;
    for (const p of [u.accreditations[0].proof, u.programs[0].checked, u.programs[0].routes[0].proof!]) {
      expect(isStale(p, addMonths(TODAY, 6))).toBe(false);
      expect(isStale(p, addMonths(day(1), 7))).toBe(true);
    }
    expect(['c', 'no']).toContain(await group(months(7)));
  });

  it('each single row that is older than half a year, was marked as old, or waits as a draft keeps it out of a and b', async () => {
    const parent = (t: FactTable) => (t === 'accreditations' || t === 'programs' ? 'institution_id = ?' : 'program_id IN (SELECT id FROM programs WHERE institution_id = ?)');
    const lagging = () => sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id).then(() => renewLate(env.DB, 50));
    for (const t of ['accreditations', 'programs', 'intakes', 'admission_requirements', 'language_routes', 'required_documents'] as FactTable[]) {
      for (const [how, set] of [
        ['too long ago', `checked_at = date('now', '+5 hours', '-6 months', '-3 days')`], ['marked', `state = 'outdated'`], ['a draft', `state = 'draft', checked_at = NULL`], ['not said', `state = 'unknown', said = 0`],
      ]) {
        await sql(`UPDATE ${t} SET ${set} WHERE ${parent(t)}`, id);
        await lagging();
        // A paper the page does not name is none that is missing: the programme says that nothing is.
        if (!(t === 'required_documents' && how === 'not said')) expect(['c', 'no', undefined], `${t}: ${how}`).toContain(await group());
        await sql(`UPDATE ${t} SET state = 'confirmed', said = 1, checked_at = ? WHERE ${parent(t)}`, TODAY, id);
        await lagging();
        expect(await group(), `${t}: back`).toBe('a');
      }
    }
  });

  it('a start that is over is none one can apply for, whatever its days say', async () => {
    const [i] = ofTable(await detailOf(admin, id), 'intakes');
    const last = addMonths(TODAY, -1).slice(0, 7);
    for (const over of [{ closes: null, rolling: true }, { closes: day(30), rolling: true }, { closes: day(30) }]) {
      const row = { ...i.row, term: last, opens: day(-90), ...over };
      await sql('UPDATE intakes SET term = ?, closes = ?, opens = ?, rolling = ? WHERE id = ?', last, row.closes as string | null, row.opens, over.rolling ? 1 : 0, i.id);
      await sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id);
      await renewLate(env.DB, 50);
      expect(['c', 'no'], JSON.stringify(over)).toContain(await group());
      expect(ofTable(await detailOf(admin, id), 'intakes')[0].state).toBe('outdated');
    }
    await sql('UPDATE intakes SET term = ?, closes = ?, opens = ?, rolling = 0 WHERE id = ?', TERM, day(60), day(-20), i.id);
    await sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id);
    await renewLate(env.DB, 50);
    expect(await group()).toBe('a');
  });

  it('the desk says so of the row at once, and has it in its lists from the next morning on', async () => {
    const [f] = ofTable(await detailOf(admin, id), 'language_routes');
    await sql(`UPDATE language_routes SET checked_at = date('now', '+5 hours', '-6 months', '-3 days') WHERE id = ?`, f.id);
    expect(ofTable(await detailOf(admin, id), 'language_routes')[0].state).toBe('outdated');
    await env.DB.batch(outdateStmts(env.DB));
    expect((await does(admin)('GET', '/data')).queue.old).toBeGreaterThan(0);
    const { groups } = await does(admin)('GET', '/data/queue?kind=old&country=KR');
    expect(groups.find((g: { institution: { id: number } }) => g.institution.id === id)).toMatchObject({ rows: 1 });
    await checks(admin, ofTable(await detailOf(admin, id), 'language_routes'));
    expect(await group()).toBe('a');
  });

  it('a start without published days is told with its page, never as one to apply for, and looked at again after a month', async () => {
    const [i] = ofTable(await detailOf(admin, id), 'intakes');
    const waits = async () => {
      await env.DB.batch(outdateStmts(env.DB));
      const { groups } = await does(admin)('GET', '/data/queue?kind=old&country=KR');
      return groups.find((g: { institution: { id: number } }) => g.institution.id === id)?.rows ?? 0;
    };
    const silent = (when: string) => sql(`UPDATE intakes SET said = 0, state = 'unknown', opens = NULL, closes = NULL, docs_by = NULL, result_on = NULL, starts_on = NULL, rolling = 0, checked_at = date('now', '+5 hours', ?) WHERE id = ?`, when, i.id);
    await silent('-20 days');
    expect(await waits()).toBe(0);
    await silent('-40 days');
    expect(await waits()).toBe(1);
    await sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id);
    await renewLate(env.DB, 50);
    const u = (await seen(slug))!;
    const [told] = u.programs[0].intakes;
    expect(told).toMatchObject({ term: TERM, open: null, close: null, sure: false, proof: { state: 'unknown' } });
    expect(u.sources[told.proof.src].url).toMatch(/^https:/);
    const found = findAll(await catalog(), who).find((x) => x.university.slug === slug)!;
    expect([found.group, found.open, found.days, found.steps.map((s) => s.kind)]).toEqual(['c', false, null, ['next_round']]);
    await sql(`UPDATE intakes SET said = 1, state = 'confirmed', closes = ?, opens = ?, checked_at = ? WHERE id = ?`, day(60), day(-20), TODAY, i.id);
    await sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id);
    await renewLate(env.DB, 50);
    expect(await group()).toBe('a');
  });

  it('of a start the page says nothing about no day gets out, though a file or a form has written some beside it', async () => {
    const days = { opens: day(-20), closes: day(60), docs_by: day(61), result_on: day(80), starts_on: `${TERM}-01` };
    const p = programme('bachelor-en', { intakes: [{ term: TERM, ...days, soft: true, said: false, note: { en: 'Out in spring.' }, source: 'guide', quote: 'To be announced.' }] });
    await enters(admin, draft('unsaid', { programs: [p] }));
    const { proof, ...told } = (await seen('unsaid'))!.programs[0].intakes[0];
    expect(proof.state).toBe('unknown');
    expect(told).toEqual({ term: TERM, open: null, close: null, docs_by: null, result: null, start: null, sure: false, note: expect.objectContaining({ en: 'Out in spring.' }) });
  });

  it('a recognition nobody has looked at for half a year does not let an institution out', async () => {
    await sql(`UPDATE accreditations SET checked_at = date('now', '+5 hours', '-6 months', '-3 days') WHERE institution_id = ?`, id);
    const was = (await one('SELECT updated_at FROM countries WHERE code = ?', 'KR')).updated_at;
    await does(admin)('PATCH', '/data/countries/KR', { was, state: 'soon' });
    await does(admin)('PATCH', '/data/countries/KR', { was: (await one('SELECT updated_at FROM countries WHERE code = ?', 'KR')).updated_at, state: 'open' });
    expect(await seen(slug)).toBeUndefined();
    const r = await admin('POST', `/data/institutions/${id}/state`, { state: 'published' });
    expect(r.body).toEqual({ error: 'not_ready', blocks: ['accreditation'] });
  });
});
