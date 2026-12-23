// A confirmed row and the draft that wants its place; files that come in again and again, and what our staff have made of them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROGRAM_TABLES, type FactTable } from '../src/shared/facts';
import type { DataCountryDetail, DataFact, DataImport, DataLine } from '../src/shared/types';
import { between, brings, checks, confirm, day, detailOf, does, draft, enters, looks, ofTable, programme, rowsOf, TERM, TODAY } from './desk';
import { env, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: Client, staff: Client;
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
});
afterAll(stopDb);

type File = ReturnType<typeof draft> & Record<string, any>;
const key = (f: DataFact) => `${f.table}:${f.id}`;
const rows = async (id: number | null) => (id ? rowsOf(await detailOf(admin, id)) : []);
const of = async (id: number, t: FactTable) => ofTable(await detailOf(staff, id), t);
const put = (c: Client, f: DataFact, over: Record<string, unknown>) => does(c)<{ id: number }>('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, ...over } });
const drop = async (c: Client, f: DataFact) => {
  if (f.state !== 'draft') await looks(c, f.source_id);
  return does(c)('DELETE', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at });
};
const total = (f: File) => f.accreditations.length + f.programs.reduce((n: number, p: Record<string, any>) => n + 1 + PROGRAM_TABLES.reduce((m, t) => m + (p[t]?.length ?? 0), 0), 0);

/** Brings a file in and holds what it says it did against the rows as they were and as they are. */
async function loads(file: File, by: 'ai' | 'staff' = 'ai'): Promise<Pick<DataImport, 'added' | 'changed' | 'same' | 'kept'> & { id: number }> {
  const known = await one<{ id: number }>('SELECT id FROM institutions WHERE slug = ?', file.slug);
  const before = new Map((await rows(known?.id ?? null)).map((f) => [key(f), f]));
  const { id, slug, problems, ...n } = await does(staff)<DataImport>('POST', '/data/import', { file, by });
  expect(problems).toEqual([]);
  const after = await rows(id);
  const news = after.filter((f) => !before.has(key(f)));
  const redone = after.filter((f) => before.has(key(f)) && JSON.stringify(f.row) !== JSON.stringify(before.get(key(f))!.row));
  expect([...before.keys()].filter((k) => !after.some((f) => key(f) === k))).toEqual([]);
  expect({ added: news.length, changed: news.filter((f) => f.replaces_id).length + redone.length, all: n.added + redone.length + n.same + n.kept }).toEqual({ added: n.added, changed: n.changed, all: total(file) });
  expect(news.every((f) => f.state === 'draft' && f.drafted_by === by && f.checked_at === null)).toBe(true);
  expect(redone.every((f) => f.state === 'draft' && f.drafted_by === by)).toBe(true);
  // What somebody has confirmed stands as it stood.
  const solid = (list: DataFact[]) => list.filter((f) => f.state !== 'draft').map((f) => ({ ...f, updated_at: '', facts: [] }));
  expect(solid(after)).toEqual(solid([...before.values()]));
  return { ...n, id: id! };
}
/** The same file, but another page's words for every row. */
const changed = (file: File, n: number): File => {
  const f = structuredClone(file);
  f.accreditations[0].valid_until = day(400 + n);
  const p = f.programs[0] as Record<string, any>;
  Object.assign(p, { months: 48 + n });
  p.intakes[0].closes = day(60 + n);
  p.admission_requirements[0].mandatory = n % 2 === 0;
  p.admission_requirements[0].note = { en: `Note ${n}` };
  p.language_routes[0].min_total = 6 + n / 2;
  p.tuition_fees[0].amount_min = 3_000_000 + n;
  p.scholarships[0].note = { en: `Note ${n}` };
  p.required_documents[0].note = { en: `Note ${n}` };
  return f;
};

describe('a row and the draft beside it', () => {
  it('takes its place once confirmed, again and again, and keeps its number', async () => {
    const id = await enters(admin, draft('place'));
    const [first] = await of(id, 'tuition_fees');
    for (const amount of [1, 2, 3]) {
      const [now] = await of(id, 'tuition_fees');
      const { id: beside } = await put(staff, now, { amount_min: 100 + amount });
      // Changed once more before anybody has looked at it: still one draft.
      const again = await put(staff, (await of(id, 'tuition_fees'))[0], { amount_min: amount });
      expect(again.id).toBe(beside);
      const [old, waits, ...more] = await of(id, 'tuition_fees');
      expect(more).toEqual([]);
      expect([old.id, old.state, old.row.amount_min, waits.replaces_id, waits.state, waits.row.amount_min]).toEqual([first.id, 'confirmed', amount === 1 ? 3_000_000 : amount - 1, first.id, 'draft', amount]);
      await checks(staff, [waits]);
      expect(await of(id, 'tuition_fees')).toMatchObject([{ id: first.id, state: 'confirmed', replaces_id: null, checked_at: TODAY, checked_by: 'staff', drafted_by: 'staff', row: { amount_min: amount } }]);
    }
  });

  it('a programme keeps all that hangs on it when its own row is replaced, and gives it up only when it goes itself', async () => {
    const id = await enters(admin, draft('programme'));
    const [p] = (await detailOf(staff, id)).programs;
    await put(staff, p, { months: 24 });
    const all = await detailOf(staff, id);
    expect(all.programs.map((x) => [x.replaces_id, x.facts.length])).toEqual([[null, 6], [p.id, 0]]);
    await checks(staff, [all.programs[1]]);
    const [now, ...more] = (await detailOf(staff, id)).programs;
    expect(more).toEqual([]);
    expect([now.id, now.row.months, now.facts.map((f) => f.state)]).toEqual([p.id, 24, Array(6).fill('confirmed')]);
    // Its code is in links and applications.
    expect((await staff('PUT', `/data/facts/programs/${now.id}`, { was: now.updated_at, source_id: now.source_id, row: { ...now.row, code: 'other' } })).body).toEqual({ error: 'invalid_fact', problems: ['code:fixed'] });
    await put(staff, now, { months: 36 });
    await drop(admin, (await detailOf(admin, id)).programs[0]);
    expect((await detailOf(staff, id)).programs).toEqual([]);
    for (const t of ['programs', ...PROGRAM_TABLES]) expect(await one(`SELECT count(*) AS n FROM ${t} f WHERE NOT EXISTS (SELECT 1 FROM programs p WHERE p.id = ${t === 'programs' ? 'f.id' : 'f.program_id'})`)).toEqual({ n: 0 });
  });

  it('either of the two can go', async () => {
    const id = await enters(admin, draft('either'));
    const [doc] = await of(id, 'required_documents');
    await put(staff, doc, { apostille: 'yes' });
    await drop(staff, (await of(id, 'required_documents'))[1]);
    const [left, ...none] = await of(id, 'required_documents');
    expect(none).toEqual([]);
    expect([left.id, left.state, left.row.apostille]).toEqual([doc.id, 'confirmed', null]);
    // The confirmed one goes: what waited beside it stands for itself, and still waits.
    await put(staff, left, { apostille: 'after' });
    await drop(staff, (await of(id, 'required_documents'))[0]);
    expect(await of(id, 'required_documents')).toMatchObject([{ state: 'draft', replaces_id: null, row: { apostille: 'after' } }]);
    const { universities } = await does(staff)('GET', '/catalog/KR');
    expect(universities.find((u: { slug: string }) => u.slug === 'either').programs[0]).toMatchObject({ docs: [], checked: { state: 'unknown' } });
  });

  it('the same values make no draft, unless one waits already: then it gets them', async () => {
    const id = await enters(admin, draft('same'));
    const [fee] = await of(id, 'tuition_fees');
    expect((await put(staff, fee, {})).id).toBe(fee.id);
    expect(await of(id, 'tuition_fees')).toHaveLength(1);
    await put(staff, fee, { amount_min: 4 });
    // "It is right as it stands after all."
    await put(staff, (await of(id, 'tuition_fees'))[0], {});
    expect((await of(id, 'tuition_fees')).map((f) => f.row.amount_min)).toEqual([3_000_000, 3_000_000]);
  });

  it('the page does not say it any more: the value is gone for students, and comes back with another confirmation', async () => {
    const id = await enters(admin, draft('silent'));
    const fees = async () => (await does(staff)('GET', '/catalog/KR')).universities.find((u: { slug: string }) => u.slug === 'silent').programs[0].fees.map((f: { min: number | null; proof: { state: string } }) => [f.min, f.proof.state]);
    await put(staff, (await of(id, 'tuition_fees'))[0], { said: false });
    expect(await fees()).toEqual([[3_000_000, 'confirmed']]);
    await checks(staff, (await of(id, 'tuition_fees')).filter((f) => f.replaces_id));
    expect(await fees()).toEqual([[null, 'unknown']]);
    await put(staff, (await of(id, 'tuition_fees'))[0], { said: true, amount_min: 5, currency: 'KRW', per: 'year' });
    expect(await fees()).toEqual([[null, 'unknown']]);
    await checks(staff, (await of(id, 'tuition_fees')).filter((f) => f.replaces_id));
    expect(await fees()).toEqual([[5, 'confirmed']]);
  });
});

describe('a file that comes in again', () => {
  it('says exactly what it has done, whichever state the rows are in', async () => {
    const file = draft('again') as File;
    expect(await loads(file)).toMatchObject({ added: 8, changed: 0, same: 0, kept: 0 });
    expect(await loads(file)).toMatchObject({ added: 0, changed: 0, same: 8, kept: 0 });
    // Drafts of a machine get the newer values.
    expect(await loads(changed(file, 1))).toMatchObject({ added: 0, changed: 8, same: 0, kept: 0 });
    const { id } = await loads(changed(file, 1));
    await checks(staff, await rows(id));
    // Beside confirmed rows only what is different is put, once.
    expect(await loads(changed(file, 1))).toMatchObject({ added: 0, changed: 0, same: 8, kept: 0 });
    expect(await loads(changed(file, 2))).toMatchObject({ added: 8, changed: 8, same: 0, kept: 0 });
    expect(await loads(changed(file, 2))).toMatchObject({ added: 0, changed: 0, same: 8, kept: 0 });
    expect(await loads(changed(file, 3))).toMatchObject({ added: 0, changed: 8, same: 0, kept: 0 });
    await checks(staff, (await rows(id)).filter((f) => f.replaces_id));
    expect(await rows(id)).toHaveLength(8);
    // One more programme, one more fact in the old one, and one that is no longer in the file: that one stays.
    const more = changed(file, 3);
    more.programs.push(programme('master', { level: 'master' }));
    more.programs[0].required_documents = [{ type: 'photo', source: 'guide', quote: 'A photo' }];
    expect(await loads(more)).toMatchObject({ added: 8, changed: 0, same: 7, kept: 0 });
    expect((await detailOf(staff, id)).programs.map((p) => [p.row.code, p.facts.length])).toEqual([['bachelor-en', 7], ['master', 6]]);
  });

  it('two rounds for one start keep their own rows', async () => {
    const file = draft('rounds') as File;
    const [first] = file.programs[0].intakes;
    file.programs[0].intakes = [first, { ...first, closes: day(90), quote: 'Second round' }];
    const { id } = await loads(file);
    await checks(staff, await rows(id));
    const newer = structuredClone(file);
    newer.programs[0].intakes[1].closes = day(95);
    expect(await loads(newer)).toMatchObject({ added: 1, changed: 1, same: 8, kept: 0 });
    const list = await of(id, 'intakes');
    expect(list.map((f) => [f.row.closes, f.replaces_id])).toEqual([[day(60), null], [day(90), null], [day(95), list[1].id]]);
  });

  it('what was said of a start that is over makes room for the start after it', async () => {
    const file = draft('next-start') as File;
    const [p] = file.programs as Record<string, any>[];
    p.tuition_fees = [{ ...p.tuition_fees[0], term: TERM }, { ...p.tuition_fees[0], kind: 'application', per: 'once' }];
    const { id } = await loads(file);
    await checks(staff, await rows(id));
    for (const t of ['intakes', 'tuition_fees']) await sql(`UPDATE ${t} SET term = '2020-03' WHERE term <> '' AND program_id IN (SELECT id FROM programs WHERE institution_id = ?)`, id);
    const last = await does(staff)<File>('GET', `/data/institutions/${id}/file`);
    expect(await loads(file)).toMatchObject({ added: 2, changed: 2, same: 7, kept: 0 });
    await checks(staff, (await rows(id)).filter((f) => f.replaces_id));
    expect((await of(id, 'tuition_fees')).map((f) => [f.row.kind, f.row.term, f.state])).toEqual([['tuition', TERM, 'confirmed'], ['application', '', 'confirmed']]);
    expect((await of(id, 'intakes')).map((f) => [f.row.term, f.state])).toEqual([[TERM, 'confirmed']]);
    // The file of the start before takes none of it back.
    Object.assign(last.programs[0].intakes[0], { opens: '2020-01-01', closes: '2020-02-01' });
    expect(await loads(last)).toMatchObject({ changed: 0, same: 7, kept: 1 });
  });

  it('what our staff have begun to change is left alone', async () => {
    const file = draft('begun') as File;
    const { id } = await loads(file);
    await put(staff, (await of(id, 'tuition_fees'))[0], { amount_min: 1 });
    expect(await loads(file)).toMatchObject({ added: 0, changed: 0, same: 7, kept: 1 });
    expect(await loads(changed(file, 1))).toMatchObject({ added: 0, changed: 7, same: 0, kept: 1 });
    await checks(staff, (await rows(id)).filter((f) => f.table !== 'tuition_fees'));
    await put(staff, (await of(id, 'intakes'))[0], { closes: day(70) });
    expect(await loads(changed(file, 2))).toMatchObject({ added: 6, changed: 6, same: 0, kept: 2 });
    expect((await of(id, 'tuition_fees')).map((f) => f.row.amount_min)).toEqual([1]);
    expect((await of(id, 'intakes')).map((f) => f.row.closes)).toEqual([day(61), day(70)]);
  });

  it('what our staff have corrected and confirmed is not proposed again by the same old file', async () => {
    const file = draft('corrected') as File;
    const { id } = await loads(file);
    await put(staff, (await of(id, 'tuition_fees'))[0], { amount_min: 1 });
    await put(staff, (await of(id, 'language_routes'))[0], { said: false });
    await checks(staff, await rows(id));
    // A row confirmed first and corrected later.
    await put(staff, (await of(id, 'intakes'))[0], { closes: day(70) });
    await checks(staff, (await of(id, 'intakes')).filter((f) => f.replaces_id));
    expect(await loads(file)).toMatchObject({ added: 0, changed: 0, same: 5, kept: 3 });
    expect(await loads(file)).toMatchObject({ added: 0, changed: 0, same: 5, kept: 3 });
    // A newer file with yet another value is news.
    expect(await loads(changed(file, 5))).toMatchObject({ added: 8, changed: 8, same: 0, kept: 0 });
  });

  it('what our staff have deleted does not come back with the same old file, but with one that is newer', async () => {
    const file = draft('deleted') as File;
    file.programs.push(programme('master', { level: 'master' }));
    const { id } = await loads(file);
    await drop(staff, (await of(id, 'scholarships'))[0]);
    // A programme goes with everything it has.
    await drop(staff, (await detailOf(staff, id)).programs[1]);
    expect(await rows(id)).toHaveLength(7);
    expect(await loads(file)).toMatchObject({ added: 0, changed: 0, same: 7, kept: 8 });
    // Somebody has found it on the page after that.
    await sql(`UPDATE verification_log SET at = datetime(at, '-3 days') WHERE institution_id = ?`, id);
    expect(await loads(file)).toMatchObject({ added: 8, changed: 0, same: 7, kept: 0 });
  });

  it('what a person has typed into a file is a person\'s: a machine does not write over it', async () => {
    const file = draft('typed') as File;
    const { id } = await loads(file);
    expect(await loads(changed(file, 1), 'staff')).toMatchObject({ changed: 8 });
    expect(await loads(changed(file, 2), 'ai')).toMatchObject({ changed: 0, kept: 8 });
    expect((await of(id, 'tuition_fees')).map((f) => f.row.amount_min)).toEqual([3_000_001]);
  });

  it('fills in what is empty about the institution itself, but neither what was emptied on purpose nor what students would read at once', async () => {
    const bare = draft('fields') as File;
    const full = { ...bare, qs_rank: 500, qs_url: 'https://ranking.example/500', about: { en: 'About' }, name_local: '한글', aliases: ['maydonlar'] } as File;
    const { id } = await loads(bare);
    await loads(full);
    const head = async () => { const d = await detailOf(staff, id); return [d.qs_rank, d.qs_url, d.about?.en ?? null, d.place.name_local, d.place.aliases]; };
    expect(await head()).toEqual([500, 'https://ranking.example/500', 'About', '한글', ['maydonlar']]);
    const { updated_at } = await detailOf(staff, id);
    await does(staff)('PATCH', `/data/institutions/${id}`, { was: updated_at, qs_rank: null, qs_url: null, aliases: [] });
    await loads(full);
    expect(await head()).toEqual([null, null, 'About', '한글', []]);
    // A name in two parts belongs together: no page of a ranking without its rank.
    await loads({ ...full, qs_rank: 501, qs_url: 'https://ranking.example/501' });
    expect(await head()).toEqual([null, null, 'About', '한글', []]);

    const { id: out } = await brings(admin, draft('fields-out'));
    await checks(admin, await rows(out));
    await does(admin)('POST', `/data/institutions/${out}/state`, { state: 'published' });
    await loads({ ...draft('fields-out'), qs_rank: 1, qs_url: 'https://ranking.example/1', about: { en: 'Unread by anybody' } } as File);
    expect(await detailOf(staff, out)).toMatchObject({ qs_rank: null, qs_url: null, about: null });
  });

  it('goes out as a file and comes in again without a difference', async () => {
    const file = draft('round-trip') as File;
    const [p] = file.programs as Record<string, any>[];
    p.admission_requirements.push({ kind: 'grade', on: { 100: 70, 4.5: 2.5 }, source: 'guide', quote: '70 %' }, { kind: 'funds', said: false, source: 'guide' }, { kind: 'foreign', parents: true, citizenship: 'KZ', source: 'guide', quote: 'x' });
    p.language_routes.push({ kind: 'conditional', language: 'ko', course: 'language', test: 'topik', min_total: 2, source: 'guide', quote: 'x' });
    p.required_documents.push({ type: 'other', note: { en: 'A letter 😀', uz: 'Xat', ru: 'Письмо' }, translate: ['en', 'ko'], original: 'after', source: 'guide', quote: '편지' });
    const { id } = await loads(file);
    // One that somebody has written down without the words of its page.
    await put(staff, (await of(id, 'accreditations'))[0], { quote: '' });
    await checks(staff, (await rows(id)).slice(0, 6));
    const out = await does(staff)<File>('GET', `/data/institutions/${id}/file`);
    expect(await loads(out)).toMatchObject({ added: 0, changed: 0, same: total(file), kept: 0 });
    // And makes the same institution anew elsewhere.
    const copy = await loads({ ...out, slug: 'round-trip-2' } as File);
    const bare = (list: DataFact[]) => list.map((f) => [f.table, f.row]);
    expect(bare(await rows(copy.id))).toEqual(bare(await rows(id)));
  });
});

describe('a file that comes in while others work', () => {
  const file = (slug: string) => draft(slug) as File;
  const unique = async (id: number) => {
    const list = (await rows(id)).map((f) => JSON.stringify([f.table, f.replaces_id, f.row]));
    expect(new Set(list).size).toBe(list.length);
    return list.length;
  };

  it('does not put a machine\'s value into a row somebody has just confirmed', async () => {
    const { id } = await loads(file('race-confirm'));
    const r = await between(() => rows(id).then((list) => checks(admin, list)), () => staff('POST', '/data/import', { file: changed(file('race-confirm'), 1), by: 'ai' }));
    const list = await rows(id);
    expect(list.filter((f) => f.state !== 'draft').map((f) => f.row.amount_min ?? null)).toEqual(expect.arrayContaining([3_000_000]));
    expect(list.filter((f) => f.state !== 'draft' && (f.row.amount_min === 3_000_001 || f.row.months === 49 || f.row.valid_until === day(401)))).toEqual([]);
    // It has looked again: the newer values wait beside the confirmed ones.
    expect([r.status, r.body.added, r.body.changed]).toEqual([200, 8, 8]);
    expect(await unique(id)).toBe(16);
  });
  it('nor over what somebody has just corrected', async () => {
    const { id } = await loads(file('race-edit'));
    const r = await between(async () => put(admin, (await of(id, 'tuition_fees'))[0], { amount_min: 1 }), () => staff('POST', '/data/import', { file: changed(file('race-edit'), 1), by: 'ai' }));
    expect((await of(id, 'tuition_fees')).map((f) => f.row.amount_min)).toEqual([1]);
    expect([r.status, r.body.changed, r.body.kept]).toEqual([200, 7, 1]);
  });
  it('nor twice when it is brought twice at once, new or known', async () => {
    const twice = (f: File) => Promise.all([staff('POST', '/data/import', { file: f, by: 'ai' }), admin('POST', '/data/import', { file: f, by: 'ai' })]);
    for (const [f, n] of [[file('race-new'), 8], [changed(file('race-new'), 1), 8]] as const) {
      const both = await twice(f);
      expect(both.map((r) => [r.status, r.body.problems])).toEqual([[200, []], [200, []]]);
      expect(await unique(both[0].body.id)).toBe(n);
    }
    const { id } = await one('SELECT id FROM institutions WHERE slug = ?', 'race-new');
    await checks(admin, await rows(id));
    const both = await twice(changed(file('race-new'), 2));
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await unique(id)).toBe(16);
  });
  it('while the institution is made by hand', async () => {
    const f = file('race-hand');
    const r = await between(() => does(admin)('POST', '/data/institutions', { slug: f.slug, name: 'By hand', country: 'KR', city: 'Busan', type: 'college', website: 'https://hand.example/' }), () => staff('POST', '/data/import', { file: f, by: 'ai' }));
    expect(r.body).toMatchObject({ added: 8, problems: [] });
    expect((await detailOf(staff, r.body.id)).place).toMatchObject({ name: 'By hand', city: 'Busan', type: 'college' });
  });
  it('while a country\'s rules are confirmed', async () => {
    const visa = (amount: number) => ({ country: 'CN', sources: { visa: { url: 'https://ministry.example/visa', title: 'Visa', kind: 'official', language: 'en', seen_at: TODAY } }, country_visa_rules: [{ kind: 'funds', amount, currency: 'CNY', source: 'visa', quote: String(amount) }] });
    await does(staff)('POST', '/data/import', { file: visa(1), by: 'ai' });
    const rules = async () => (await does(staff)<DataCountryDetail>('GET', '/data/countries/CN')).visa;
    const r = await between(async () => checks(admin, await rules()), () => staff('POST', '/data/import', { file: visa(2), by: 'ai' }));
    expect(r.body).toMatchObject({ added: 1, changed: 1 });
    const [a, b] = await rules();
    expect([a.state, a.row.amount, b.state, b.row.amount, b.replaces_id]).toEqual(['confirmed', 1, 'draft', 2, a.id]);
  });
});

describe('a country\'s file', () => {
  const file = (rules: object[], list?: object) => ({
    country: 'DE', ...(list ? { list } : {}), sources: { visa: { url: 'https://ministry.example/visum', title: 'Visa', kind: 'official', language: 'en', seen_at: TODAY } }, country_visa_rules: rules.map((r) => ({ source: 'visa', quote: 'x', ...r })),
  });
  const funds = (amount: number, over = {}) => ({ kind: 'funds', levels: ['bachelor'], amount, currency: 'EUR', ...over });
  const load = async (f: object, c = staff) => { const { added, changed, same, kept, problems } = await does(c)<DataImport>('POST', '/data/import', { file: f, by: 'ai' }); return [added, changed, same, kept, ...problems]; };
  const rules = async () => (await does(staff)<DataCountryDetail>('GET', '/data/countries/DE')).visa;

  it('the same rules for its visa: beside what is confirmed, never over it, and not again what was corrected or deleted', async () => {
    const first = file([funds(11_208), funds(934, { levels: ['language'] }), { kind: 'interview', said: false, quote: undefined }, { kind: 'other', note: { en: 'A letter' } }]);
    expect(await load(first)).toEqual([4, 0, 0, 0]);
    expect(await load(first)).toEqual([0, 0, 4, 0]);
    await put(staff, (await rules())[1], { amount: 999 });
    await checks(staff, (await rules()).slice(0, 3));
    await drop(staff, (await rules())[3]);
    expect(await load(first)).toEqual([0, 0, 2, 2]);
    const newer = file([funds(11_904), funds(934, { levels: ['language'] })]);
    expect(await load(newer)).toEqual([1, 1, 0, 1]);
    expect(await load(newer)).toEqual([0, 0, 1, 1]);
    expect(await load(file([funds(12_000)]))).toEqual([0, 1, 0, 0]);
    expect((await rules()).map((r) => [r.row.amount, r.state, !!r.replaces_id])).toEqual([[11_208, 'confirmed', false], [999, 'confirmed', false], [null, 'unknown', false], [12_000, 'draft', true]]);
    const { lines } = await does(admin)<{ lines: DataLine[] }>('GET', '/data/log?country=DE');
    expect(JSON.parse(lines.find((l) => l.action === 'import')!.note)).toEqual({ by: 'ai', added: 0, changed: 1, same: 0, kept: 0 });
  });
  it('its list is filled in until an administrator has saved it', async () => {
    const list = (count: number) => ({ name: 'The list', url: 'https://ministry.example/list', count });
    const count = async () => (await one('SELECT list_count, list_checked_at FROM countries WHERE code = ?', 'DE'));
    await load(file([], list(400)), admin);
    expect(await count()).toEqual({ list_count: 400, list_checked_at: null });
    await does(admin)('PATCH', '/data/countries/DE', { was: (await one('SELECT updated_at FROM countries WHERE code = ?', 'DE')).updated_at, list_count: 401 });
    await load(file([], list(402)), admin);
    expect(await count()).toEqual({ list_count: 401, list_checked_at: TODAY });
  });
  it('nobody confirms a rule by the page of an institution', async () => {
    expect(await many(`SELECT v.id FROM country_visa_rules v JOIN sources s ON s.id = v.source_id WHERE s.institution_id IS NOT NULL OR s.country <> v.country`)).toEqual([]);
    const [r] = await rules();
    expect((await confirm(admin, [r])).refused).toMatchObject([{ why: 'not_opened' }]);
  });
});
