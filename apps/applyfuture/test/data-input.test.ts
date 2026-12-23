// What somebody sends who wants to break the desk: wrong types, huge strings, signs nobody sees, files nobody would write.
// Everything is either taken as it will stand there, or refused with the field that is wrong; never an error of the server.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cleanFact, cleanInstitution, cleanSource, columnsOf, COMMON_FIELDS, FACT_TABLES, fieldsOf, fromColumns, INSTITUTION_FIELDS, readDraft, SOURCE_FIELDS, toColumns, type FactRow, type FactTable, type Raw,
} from '../src/shared/facts';
import { CITIZENSHIPS } from '../src/shared/names';
import type { CatalogCountry, CatalogOne, DataFact } from '../src/shared/types';
import { brings, checks, day, detailOf, does, draft, enters, programme, ref, rowsOf, TERM, TODAY } from './desk';
import { client, env, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: Client, staff: Client, student: Client;
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  student = (await person({ email: 'student@example.com' })).c;
}, 60_000);
afterAll(stopDb);

const LONG = '한국어 😀 '.repeat(5000);
const HTML = '<img src=x onerror=alert(1)><script>alert(1)</script>';
/** By name, what may come where something else is expected. */
const NASTY: Record<string, unknown> = {
  'null': null, 'nothing': '', 'spaces': ' \n\t ', 'yes': true, 'no': false, 'the word true': 'true', 'one': 1, 'less than nothing': -1, 'half': 0.5, 'far too much': 1e300, 'a number as a text': '12', 'a list': [], 'a list of lists': [[1], [null], {}],
  'an object': {}, 'a strange object': JSON.parse('{"__proto__": {"en": "x"}, "constructor": 1, "toString": "x"}'), 'three wrong languages': { uz: 5, ru: [], en: {} }, 'the prototype': '__proto__', 'a function of objects': 'toString',
  'a day that is none': '2027-02-30', 'a month that is none': '2027-13', 'a long text': LONG, 'long in three': { uz: LONG, ru: LONG, en: LONG }, 'many words': Array(5000).fill('word').map((w, n) => `${w} ${n} 😀`), 'markup': HTML,
  'markup in three': { uz: HTML, ru: HTML, en: HTML }, 'half an emoji': 'a\ud83d', 'half in three': { uz: '\ude00b', en: 'a\ud83d' }, 'a null byte': 'a\u0000b\u0007c\u007f', 'null bytes in three': { uz: '\u0000', ru: 'б\u0000', en: 'b\u0000' },
  'a script': 'javascript:alert(1)', 'a hidden script': 'java\u0000script:alert(1)', 'data': 'data:text/html,<script>alert(1)</script>', 'no address': 'https://a.kr:99999/', 'spaces in an address': 'https://a b.kr/ c', 'an endless address': `https://a.kr/${'x'.repeat(600)}`,
  'a foreign currency': 'XXX', 'a small currency': 'krw', 'no country': 'UK', 'a small country': 'uz', 'no such scale': { 7: 3 }, 'too good a mark': { 5: 5.1 }, 'a mark as a text': { 5: '4' }, 'no such part': { wrting: 5 }, 'an emoji': '😀'.repeat(1000),
};
/** One of each sort. */
const SOME = Object.entries(NASTY).filter(([what]) => ['null', 'nothing', 'yes', 'less than nothing', 'far too much', 'a list', 'a list of lists', 'an object', 'a strange object', 'the prototype', 'a long text', 'half an emoji', 'a null byte'].includes(what));
const GOOD: Record<FactTable, Raw> = {
  accreditations: { body: 'Ministry', number: '12', valid_from: day(-100), valid_until: day(100) },
  programs: { code: 'nasty', level: 'bachelor', name: { en: 'A programme' }, teach: ['en'], fields: ['it'], majors: ['Robots'], months: 48, method: 'portal', apply_url: 'https://desk.example/apply' },
  intakes: { term: TERM, opens: day(-20), closes: day(60), docs_by: day(61), result_on: day(80) },
  admission_requirements: { kind: 'grade', on: { 5: 4 } }, language_routes: { kind: 'certificate', test: 'ielts', min_total: 6, sections: { writing: 5.5 } },
  tuition_fees: { kind: 'tuition', amount_min: 1, amount_max: 2, currency: 'KRW', per: 'year', year: 2027 }, scholarships: { name: { en: 'Half' }, covers: 'part' },
  required_documents: { type: 'passport', apostille: 'yes', translate: ['en'], original: 'after' }, country_visa_rules: { kind: 'funds', levels: ['bachelor'], amount: 20_000, currency: 'USD' },
};
const PLACE: Raw = { slug: 'nasty', name: 'Nasty', name_local: '나쁜', country: 'KR', city: 'Seoul', kind: 'private', type: 'university', website: 'https://nasty.example/', aliases: ['N'], qs_rank: 5, qs_url: 'https://qs.example/', about: { en: 'x' }, submit: 'portal', demo: true };
/** A row the way the database gives it back. */
const stored = (t: FactTable, row: FactRow) => {
  const values = toColumns(t, row);
  return fromColumns(t, Object.fromEntries(columnsOf(t).map((k, n) => [k, values[n]])));
};
const PAGE: Raw = { url: 'https://nasty.example/guide', title: 'Guide', kind: 'official', language: 'ko', seen_at: TODAY };

/** Everything that stands in a value, however deep. */
const texts = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...texts(x)]) : []);
/** Nothing in it that a person could not have written, that cannot be stored as it is, or that is far too long. */
const sound = (row: unknown) => {
  for (const s of texts(row)) {
    // eslint-disable-next-line no-control-regex
    expect(JSON.stringify(/[\ud800-\udfff\0-\x08\x0b-\x1f\x7f]/u.exec(s))).toBe('null');
    expect(s.length).toBeLessThanOrEqual(1500);
  }
};

describe('each field, whatever comes in it', () => {
  const kinds: [string, (raw: Raw) => { row: Raw; problems: string[] }, Raw, string[]][] = [
    ...FACT_TABLES.map((t): (typeof kinds)[number] => [t, (raw) => cleanFact(t, raw), GOOD[t], Object.keys({ ...fieldsOf(t, GOOD[t].kind), ...COMMON_FIELDS })]),
    ['an institution', (raw) => cleanInstitution(raw), PLACE, Object.keys(INSTITUTION_FIELDS)], ['a source', cleanSource, PAGE, Object.keys(SOURCE_FIELDS)],
  ];
  it.each(kinds)('%s', (table, clean, good, fields) => {
    expect(clean(good).problems).toEqual([]);
    for (const k of fields) {
      for (const [what, v] of Object.entries(NASTY)) {
        const { row, problems } = clean({ ...good, [k]: v });
        sound(row);
        if (problems.length) continue;
        // What was taken is a value like any other: looked at once more, or read from the database, it is the same.
        expect(clean(row), `${k}: ${what}`).toEqual({ row, problems: [] });
        if (table in GOOD) expect(stored(table as FactTable, row as FactRow), `${k}: ${what}`).toEqual(row);
      }
    }
  });

  it('what is something else is refused by its name, and not turned into something', () => {
    const wrong = (table: FactTable, row: Raw) => cleanFact(table, { ...GOOD[table], ...row }).problems;
    // "The page says so" and "you must" are what decides who gets in.
    for (const v of ['true', 'false', 'no', 'yes', 2, -1, [], {}, [false]]) {
      expect(wrong('language_routes', { said: v }), JSON.stringify(v)).toContain('said:invalid');
      expect(wrong('admission_requirements', { mandatory: v }), JSON.stringify(v)).toEqual(['mandatory:invalid']);
    }
    for (const url of ['https://a.kr:99999/', 'https://a b.kr/', `https://a.kr/${'x'.repeat(490)}`, 'javascript:alert(1)//https://a.kr/', 'https:a.kr', '//a.kr/', 'ftp://a.kr/', 'https://localhost/', 5]) {
      expect(wrong('programs', { apply_url: url }), String(url).slice(0, 40)).toEqual(['apply_url:invalid']);
    }
    for (const d of ['2027-02-30', '2027-2-3', '30.02.2027', '2027-02-03T00:00', 20270203]) expect(wrong('intakes', { docs_by: d }), String(d)).toEqual(['docs_by:invalid']);
    for (const c of ['krw', 'XXX', 'BTC', 5, ['KRW']]) expect(wrong('tuition_fees', { currency: c }), String(c)).toEqual(['currency:invalid']);
    for (const n of ['3000000', -1, 1e11, [5], true]) expect(wrong('tuition_fees', { amount_min: n }), String(n)).toContain('amount_min:invalid');
  });
});

it('nobody can say that applications go straight into the system of a university: that comes later', async () => {
  const later = { status: 400, body: { error: 'invalid_fact', problems: ['submit:later'] } };
  const file = draft('straight', { submit: 'api' });
  expect((await staff('POST', '/data/import', { file, by: 'staff' })).body).toMatchObject({ id: null, problems: ['submit:later'], added: 0 });
  expect(await admin('POST', '/data/institutions', { ...PLACE, slug: 'straight', submit: 'api' })).toEqual(later);
  expect(await one('SELECT count(*) AS n FROM institutions WHERE slug = ?', 'straight')).toEqual({ n: 0 });
  const { id } = await does(admin)('POST', '/data/institutions', { ...PLACE, slug: 'partner', submit: 'cabinet' });
  const now = async () => { const { updated_at, submit } = await detailOf(admin, id); return { was: updated_at, submit }; };
  const { was } = await now();
  expect(await admin('PATCH', `/data/institutions/${id}`, { was, submit: 'api' })).toEqual(later);
  expect(await now()).toEqual({ was, submit: 'cabinet' });
});

it('signs nobody sees, that come along when something is copied from a page, are left behind: the name is found and the link leads there', () => {
  for (const sign of ['\u200b', '\ufeff', '\u00ad', '\u200e', '\u202e']) {
    const { name, website, city } = cleanInstitution({ ...PLACE, name: `Sang${sign}myung${sign}`, website: `https://nasty.example/${sign}`, city: `${sign}Seoul` }).row;
    expect({ name, website, city }, JSON.stringify(sign)).toEqual({ name: 'Sangmyung', website: 'https://nasty.example/', city: 'Seoul' });
    expect(cleanFact('tuition_fees', { ...GOOD.tuition_fees, quote: `3,100,000${sign}\nKRW` }).row.quote).toBe('3,100,000\nKRW');
  }
});

describe('at the door of the desk', () => {
  let id: number, guide: number, program: number;
  beforeAll(async () => {
    ({ id } = await brings(staff, draft('nasty-input')));
    const d = await detailOf(staff, id);
    [guide, program] = [d.sources.find((s) => s.kind === 'official')!.id, d.programs[0].id];
  });
  const parentOf = (t: FactTable) => ({ accreditations: id, programs: id, country_visa_rules: 'KR' } as Record<string, unknown>)[t] ?? program;

  it('every table: refused with the fields that are wrong, or there as it was taken', async () => {
    const visa = (await does(staff)('POST', '/data/sources', { country: 'KR', url: 'https://visa.example/', title: 'Visa', kind: 'official' })).id;
    for (const table of FACT_TABLES) {
      const source_id = table === 'country_visa_rules' ? visa : guide;
      const fields = Object.keys({ ...fieldsOf(table, GOOD[table].kind), ...COMMON_FIELDS });
      const { id: row } = await does(staff)('POST', `/data/facts/${table}`, { parent: parentOf(table), source_id, row: GOOD[table] });
      const now = () => one(`SELECT * FROM ${table} WHERE id = ?`, row);
      const put = async (what: string, sent: Raw) => {
        const { row: clean, problems } = cleanFact(table, sent);
        const r = await staff('PUT', `/data/facts/${table}/${row}`, { was: (await now()).updated_at, source_id, row: sent });
        expect([r.status, r.body], `${table}: ${what}`).toEqual(problems.length ? [400, { error: 'invalid_fact', problems }] : [200, { id: row }]);
        if (!problems.length) expect(fromColumns(table, await now()), `${table}: ${what}`).toEqual(clean);
      };
      for (const [what, v] of Object.entries(NASTY)) await put(what, Object.fromEntries(fields.map((k) => [k, v])));
      // Whatever a field takes, all of them at once: the first each of them does, the second …
      const takes = fields.map((k) => [k, Object.values(NASTY).filter((v) => !cleanFact(table, { ...GOOD[table], [k]: v }).problems.length)] as const);
      for (let n = 0; n < Math.max(...takes.map(([, list]) => list.length)); n++) {
        await put(`mixture ${n}`, { ...GOOD[table], ...Object.fromEntries(takes.filter(([, list]) => list.length).map(([k, list]) => [k, list[n % list.length]])) });
      }
    }
    // The desk can still show all of it, and give it back as a file.
    expect(rowsOf(await detailOf(staff, id))).toHaveLength(8 + 8);
    expect((await does(staff)('GET', '/data/countries/KR')).visa).toHaveLength(1);
    expect((await does(staff)('GET', `/data/institutions/${id}/file`)).programs).toHaveLength(2);
  }, 120_000);
});

describe('whatever is sent to a route', () => {
  let id: number, source: number, report: number, fact: DataFact;
  const COUNTRY = { code: 'VN', name_en: 'Viet Nam', name_uz: 'Vyetnam', name_ru: 'Вьетнам', currency: 'USD', zone: 'Asia/Ho_Chi_Minh', wave: 9, state: 'hidden', list_name: 'List', list_url: 'https://list.example/', list_count: 5 };
  /** Every request that brings something, as it should be; `was` is always how it stands now. */
  const routes = async (): Promise<[string, string, Raw][]> => {
    const [f, i, k] = [await one('SELECT updated_at FROM accreditations WHERE id = ?', fact.id), await one('SELECT updated_at FROM institutions WHERE id = ?', id), await one(`SELECT updated_at FROM countries WHERE code = 'KR'`)].map((x) => x?.updated_at);
    const own = `/data/facts/accreditations/${fact.id}`;
    const page = await one('SELECT url, title, kind, language FROM sources WHERE id = ?', source);
    return [
      ['POST', '/data/countries', COUNTRY], ['PATCH', '/data/countries/KR', { was: k, wave: 1, list_name: 'List' }], ['PATCH', `/data/institutions/${id}`, { was: i, city: 'Busan' }], ['POST', `/data/institutions/${id}/state`, { state: 'published' }],
      ['POST', '/data/import', { file: draft('routes'), by: 'ai' }], ['POST', '/data/sources', { institution: id, country: 'KR', ...PAGE }], ['PATCH', `/data/sources/${source}`, { was: page, title: 'Guide' }], ['POST', '/data/facts/programs', { parent: id, source_id: source, row: { ...GOOD.programs, code: 'bachelor-en' } }],
      ['PUT', own, { was: f, source_id: source, row: GOOD.accreditations }], ['POST', '/data/confirm', { facts: [ref({ ...fact, updated_at: f })] }], ['POST', '/data/outdate', { facts: [ref({ ...fact, updated_at: f })] }], ['DELETE', own, { was: f }],
      ['POST', `/data/reports/${report}`, { state: 'right', answer: 'Thank you.' }], ['POST', '/catalog/reports', { university: 'routes', program: 'bachelor-en', part: 'price', text: 'Wrong.' }],
    ];
  };
  const again = () => env.DB.batch([`DELETE FROM countries WHERE code = 'VN'`, `UPDATE reports SET state = 'open'`, 'DELETE FROM attempts'].map((q) => env.DB.prepare(q)));
  beforeAll(async () => {
    id = await enters(admin, draft('routes'));
    const d = await detailOf(admin, id);
    [fact, source] = [d.accreditations[0], d.sources.find((s) => s.kind === 'official')!.id];
    await does(student)('POST', '/catalog/reports', { university: 'routes', part: 'other', text: 'Wrong.' });
    report = (await one('SELECT id FROM reports')).id;
  });

  it('that is no JSON, or another kind of it', async () => {
    for (const [method, path] of await routes()) {
      for (const text of ['', '{', '{}}', 'null', '[]', '"x"', '5', '\u0000', '['.repeat(100_000), '{"a":'.repeat(100_000)]) {
        const r = await admin(method, path, Buffer.from(text));
        expect([r.status, r.body], `${method} ${path} ${text.slice(0, 10)}`).toEqual([400, { error: 'bad_json' }]);
      }
    }
  });

  it('with something else in one of its fields: an answer, and nothing half done', async () => {
    let sent = 0;
    for (const n of (await routes()).keys()) {
      const fields = Object.keys((await routes())[n][2]).filter((k) => !(k in PAGE));
      for (const k of fields) {
        for (const [what, v] of SOME) {
          const [method, path, good] = (await routes())[n];
          const r = await admin(method, path, { ...good, [k]: v });
          expect(r.status, `${method} ${path} ${k}: ${what} → ${JSON.stringify(r.body).slice(0, 200)}`).toBeLessThan(500);
          sent++;
          if (r.status === 200) await again();
        }
      }
    }
    expect(sent).toBeGreaterThan(300);
    // What was there is there, and the desk can show it.
    expect((await detailOf(admin, id)).programs).toHaveLength(1);
    await does(admin)('GET', '/data/countries/KR');
    await does(admin)('GET', '/data/log');
  }, 240_000);

  it('a row to be confirmed that is none', async () => {
    const f = ref(fact);
    for (const [what, v] of SOME) {
      for (const facts of [[v], [{ ...f, table: v }], [{ ...f, id: v }], [{ ...f, was: v }], [f, v], Array(51).fill(f)]) {
        for (const path of ['/data/confirm', '/data/outdate']) {
          const r = await admin('POST', path, { facts });
          expect(r.status, `${path} ${what} ${JSON.stringify(facts).slice(0, 80)}`).toBeLessThan(500);
          if (r.status === 200) expect(r.body.done, what).toBe(0);
        }
      }
    }
    // Fifty-one are too many, however often they are the same.
    expect(await admin('POST', '/data/confirm', { facts: Array(51).fill(f) })).toMatchObject({ status: 400, body: { error: 'invalid:facts' } });
  });

  it('addresses and questions that lead nowhere', async () => {
    const strange = ['0', '-1', '1.5', '1e99', 'abc', '99999999999999999999', '%00', '%ED%A0%80', '__proto__', 'toString', `'%20OR%201=1`, 'x'.repeat(2000), encodeURIComponent('한국😀')];
    for (const x of strange) {
      for (const path of [`/data/institutions/${x}`, `/data/institutions/${x}/file`, `/data/countries/${x}`, `/catalog/${x}`]) expect((await admin('GET', path)).status, path.slice(0, 60)).toBe(404);
      for (const [method, path] of [['PUT', `/data/facts/${x}/1`], ['POST', `/data/facts/${x}`], ['PUT', `/data/facts/programs/${x}`], ['DELETE', `/data/sources/${x}`], ['POST', `/data/sources/${x}/open`], ['POST', `/data/reports/${x}`]]) {
        expect((await admin(method, path, { was: 'x', parent: id, row: {}, state: 'right', answer: 'x' })).status, `${method} ${path.slice(0, 60)}`).toBe(404);
      }
      for (const path of [`/data/log?institution=${x}`, `/data/log?before=${x}`, `/data/log?country=${x}`, `/data/institutions?country=${x}`, `/data/queue?kind=${x}&country=${x}`, `/data/reports?state=${x}&page=${x}`]) {
        expect((await admin('GET', path)).status, path.slice(0, 60)).toBeLessThan(500);
      }
      expect((await student('PUT', `/catalog/notify/${x}`)).status, x.slice(0, 60)).toBe(404);
    }
  });

  it('more than anybody could mean is not even read', async () => {
    const huge = Buffer.from(JSON.stringify({ text: 'x'.repeat(11 * 1024 * 1024) }));
    for (const c of [client(), student, admin]) expect(await c('POST', '/catalog/reports', huge)).toEqual({ status: 413, body: { error: 'file_big' } });
    expect(await admin('POST', '/data/import', huge, { 'content-length': String(huge.length) })).toEqual({ status: 413, body: { error: 'file_big' } });
  });
});

describe('a file nobody would write', () => {
  const load = async (file: unknown, by: unknown = 'ai') => staff('POST', '/data/import', { file, by });
  const rows = async () => (await one(`SELECT ${['institutions', 'sources', ...FACT_TABLES].map((t) => `(SELECT count(*) FROM ${t})`).join(` || ':' || `)} AS n`)).n;
  /** Every place in a value, as a list of keys. */
  const places = (v: unknown, at: string[] = []): string[][] => [at, ...(v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => places(x, [...at, k])) : [])];
  const put = (v: object, at: string[], x: unknown) => {
    const copy = structuredClone(v);
    const last = at.slice(0, -1).reduce((o: any, k) => o[k], copy);
    last[at.at(-1)!] = x;
    return copy;
  };

  it('with something else at any place of it is read to its end, and the place is named', async () => {
    const file = draft('places');
    for (const at of places(file).slice(1)) {
      // The line to the database wants to be looked after meanwhile.
      await new Promise(setImmediate);
      for (const [what, v] of Object.entries(NASTY)) {
        const { draft: d, problems } = readDraft(put(file, at, v));
        for (const p of problems) expect(p, `${at.join('.')}: ${what}`).toMatch(/^[\w.-]+:[a-z_]+$/);
        for (const x of [d.institution, ...Object.values(d.sources), ...d.accreditations.map((f) => f.row), ...d.programs.flatMap((q) => [q.row, ...Object.values(q.facts).flat().map((f) => f.row)])]) sound(x);
      }
    }
  }, 180_000); // thousands of files, one after the other

  it('is refused as a whole, and nothing of it is there', async () => {
    const before = await rows();
    const good = draft('refused');
    for (const file of [
      undefined, null, 5, 'x', [], [good], {}, { programs: 5 }, { ...good, programs: { length: 1 } }, { ...good, programs: [null, 5, 'x', [], {}] }, { ...good, sources: [] }, { ...good, sources: { guide: null } }, { ...good, accreditations: 'x' },
      // Read the day after tomorrow: whatever our staff correct until then would count as older than the file.
      { ...good, sources: { ...good.sources, guide: { ...good.sources.guide, seen_at: day(2) } } },
      { ...good, slug: '../../etc' }, { ...good, slug: 'Straße' }, { ...good, slug: '' }, { ...good, country: 'XX' }, { ...good, country: 'kr' }, { ...good, state: 'published' }, { ...good, id: 1 }, JSON.parse(JSON.stringify(good).replace('"guide":{', '"__proto__":{')),
      { ...good, programs: [programme('a'), programme('a')] }, { ...good, programs: [programme('a', { state: 'confirmed', checked_at: TODAY })] }, { ...good, programs: [programme('a', { intakes: [{ term: TERM, opens: day(5), closes: day(4), source: 'guide', quote: 'x' }] })] },
      { country: 'KR', country_visa_rules: [null], sources: null }, { country: 'XX', country_visa_rules: [] }, { country: 'KR', country_visa_rules: 'x', list: 'x' }, { country: 'KR', country_visa_rules: [], sources: {}, list: { name: 'x', url: 'javascript:alert(1)', count: 5 } },
    ]) {
      const r = await load(file);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.problems, JSON.stringify(file)?.slice(0, 200)).not.toEqual([]);
      expect(r.body).toMatchObject({ id: null, added: 0, changed: 0, same: 0, kept: 0 });
    }
    for (const by of [null, 'institution', 'admin', 'AI', ['ai'], { toString: 'ai' }]) expect(await load(good, by)).toEqual({ status: 400, body: { error: 'invalid:by' } });
    expect(await rows()).toBe(before);
  });

  it('two hundred programmes come in at once, and out as they are', async () => {
    const file = draft('two-hundred', { programs: Array.from({ length: 200 }, (_, n) => programme(`p-${n}`)) });
    const { id, added } = await brings(staff, file);
    expect(added).toBe(1 + 200 * 7);
    expect(await brings(staff, file)).toMatchObject({ added: 0, changed: 0, same: added, kept: 0 });
    const d = await detailOf(staff, id);
    expect(d.programs.map((p) => p.row.code)).toEqual(file.programs.map((p) => p.code));
    expect(d.programs.every((p) => p.facts.length === 6)).toBe(true);
    // Of so many, one that is confirmed is one that students see.
    await checks(admin, [d.accreditations[0], d.programs[7], ...d.programs[7].facts]);
    await does(admin)('POST', `/data/institutions/${id}/state`, { state: 'published' });
    const { universities } = await does(student)<CatalogCountry>('GET', '/catalog/KR');
    expect(universities.find((u) => u.id === id)!.programs.map((p) => p.code)).toEqual(['p-7']);
  }, 60_000);

  it('more than one institution can be – what students read of it is one value of the database, 2 MB at most – is refused at once', async () => {
    const before = await rows();
    const note = { uz: 'x'.repeat(400), ru: 'ж'.repeat(400), en: 'x'.repeat(400) };
    const facts = (n: number) => programme(`p-${n}`, { required_documents: Array.from({ length: 12 }, () => ({ type: 'passport', source: 'guide', quote: 'Passport', note })) });
    const r = await load(draft('too-big', { programs: Array.from({ length: 120 }, (_, n) => facts(n)) }));
    expect(r.body).toMatchObject({ id: null, problems: ['file:too_long'] });
    // A short file can be a long story: for whoever has a paper of their own, all papers are told once more.
    const passport = { type: 'passport', source: 'guide', quote: 'Passport' };
    const own = CITIZENSHIPS.map((citizenship) => ({ ...passport, citizenship }));
    const short = draft('short-file', { programs: [programme('p', { required_documents: [...Array.from({ length: 12 }, () => ({ ...passport, type: 'other', note })), ...own] })] });
    expect(JSON.stringify(short).length).toBeLessThan(50_000);
    expect((await load(short)).body).toMatchObject({ id: null, problems: ['file:too_long'] });
    expect(await rows()).toBe(before);
    expect((await load(draft('just-fits', { programs: Array.from({ length: 80 }, (_, n) => facts(n)) }))).body.problems).toEqual([]);
  }, 60_000);

  it('Korean, emoji and markup are words like any other: they arrive as they were written, and twice they are the same', async () => {
    const name = `한국😀대학교 ${'가'.repeat(151)}😀😀`;
    const three = { uz: `O'zbek ${HTML} 👩‍💻`, ru: `Русский "текст" 'и' \\ 👩‍💻`, en: `English & <b>bold</b> \u2028 👩‍💻` };
    const file = draft('words', {
      name, name_local: '한국어 대학교', aliases: ['한국😀', HTML, 'A"B', `O'Brien`], about: three,
      programs: [programme('bachelor-ko', { name: three, majors: ['컴퓨터공학 😀', '<i>x</i>'], note: three, quote: `1. "한국어" <b>&amp;</b>\n2. ${'글😀'.repeat(490)}` })],
    });
    const id = await enters(admin, file);
    expect(await brings(staff, file)).toMatchObject({ added: 0, changed: 0, same: 8, kept: 0 });
    const text = await (await student.raw('GET', '/catalog/KR/words')).text();
    const u = (JSON.parse(text) as CatalogOne).university;
    const line = (x: Record<string, string>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.replace('\u2028', ' ').replace(/ +/g, ' ')]));
    expect(u).toMatchObject({ id, name: name.slice(0, 159), name_local: '한국어 대학교', about: line(three) });
    expect(u.programs[0]).toMatchObject({ name: line(three), majors: ['컴퓨터공학 😀', '<i>x</i>'] });
    expect(text).not.toContain('\ufffd');
    // It is told as data, never as a page.
    for (const path of ['/catalog', '/catalog/KR', '/catalog/KR/words', `/data/institutions/${id}`, `/data/institutions/${id}/file`]) {
      const { headers } = await admin.raw('GET', path);
      expect([headers.get('content-type'), headers.get('x-content-type-options')], path).toEqual(['application/json', 'nosniff']);
    }
    // And out of the file it gives back it comes in unchanged.
    const again = await does(staff)('GET', `/data/institutions/${id}/file`);
    expect(await brings(staff, again)).toMatchObject({ id, added: 0, changed: 0, same: 8, kept: 0 });
  });
});
