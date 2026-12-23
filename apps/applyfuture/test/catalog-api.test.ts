// The catalog as everybody reads it: what there is, one country, and what people tell us there. How facts get
// into it, and which of them may be seen at all, is tested in data*.test.ts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toBase64Url } from '../src/server/crypto';
import { renewLate } from '../src/server/catalog';
import { dailyJobs } from '../src/server/daily';
import { DEFAULTS, putSetting } from '../src/server/settings';
import { programFor, type University } from '../src/shared/catalog';
import { addDays, addMonths, tashkentToday } from '../src/shared/dates';
import type { CatalogCountry, CatalogHead, CatalogOne } from '../src/shared/types';
import { checks, day, detailOf, does, draft, enters, looks, ofTable, programme, ref, TERM } from './desk';
import { addUniversity, client, env, many, meanwhile, one, person, startDb, stopDb, withDb, type Client } from './helpers';
import { university } from './sample';

const guest = client();
let admin: { id: number; c: Client };
let staff: { id: number; c: Client };
beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  await startDb({
    VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
  });
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
  // Else the daily run asks the bank for them.
  await putSetting(env.DB, 'rates_auto', false);
}, 60_000);
afterAll(() => stopDb());

const OK = { status: 200, body: { ok: true } };
const no = (status: number, error: string) => ({ status, body: { error } });
const today = tashkentToday();
const morning = () => dailyJobs(env, today, new Date());
let n = 0;
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const student = (over: { lang?: string } = {}) => person({ email: `s${++n}@example.com`, name: 'Malika Karimova', ...over });
/** A document with a slug of its own. */
const doc = (over: Partial<University> = {}) => university({ slug: `u${++n}`, name: `University ${n}`, ...over });
const uni = (over: Partial<University> = {}) => addUniversity(doc(over));
const hide = (id: number) => sql('UPDATE institutions SET active = 0 WHERE id = ?', id);
/** An admin looks at it and changes it. */
const change = async (path: string, table: 'countries' | 'institutions', key: string | number, body: object) =>
  does(admin.c)('PATCH', `${path}/${key}`, { was: (await one(`SELECT updated_at FROM ${table} WHERE ${table === 'countries' ? 'code' : 'id'} = ?`, key)).updated_at, ...body });
const patch = (code: string, body: object) => change('/data/countries', 'countries', code, body);
const edit = (id: number, body: object) => change('/data/institutions', 'institutions', id, body);
/** A round as a draft file has it. */
const round = (term: string, closes: string, over = {}) => ({ term, opens: day(-20), closes, source: 'guide', quote: `Until ${closes}`, ...over });
const NEXT = addMonths(TERM + '-01', 6).slice(0, 7);

const head = async () => (await guest('GET', '/catalog')).body as CatalogHead;
const info = async (code: string) => (await head()).countries.find((k) => k.code === code);
const country = async (code: string) => (await guest('GET', `/catalog/${code}`)).body as CatalogCountry;
const notices = async (to: number, kind: string) =>
  (await many('SELECT params, link, mail FROM notifications WHERE user_id = ? AND kind = ? ORDER BY id', to, kind)).map((r) => ({ ...r, params: JSON.parse(r.params) }));

let clock = 0;
/** Lets a second go by: until then every answer counts as new, as another change may follow. */
const settle = () => {
  const at = `datetime('2026-01-01', '+${++clock} seconds')`;
  return env.DB.batch(['institutions', 'countries', 'country_visa_rules'].map((t) => env.DB.prepare(`UPDATE ${t} SET updated_at = ${at} WHERE updated_at > '2026-06-01'`)));
};
/** The SQL that `work` sends to the database. */
async function sqlOf(work: () => Promise<unknown>) {
  const seen: string[] = [];
  await withDb((db) => ({ prepare: (q: string) => (seen.push(q), db.prepare(q)) }), work);
  return seen;
}
/** Whose phone `work` wakes, when everybody has one. */
async function woken(work: () => Promise<unknown>) {
  await sql(`INSERT INTO push_subs (endpoint, user_id) SELECT 'https://fcm.googleapis.com/' || id, id FROM users`);
  const ids: number[] = [];
  vi.stubGlobal('fetch', async (url: string) => (ids.push(Number(url.split('/').pop())), new Response(null, { status: 201 })));
  try {
    await work();
  } finally {
    vi.unstubAllGlobals();
    await sql('DELETE FROM push_subs');
  }
  return ids.sort((a, b) => a - b);
}

describe('the head', () => {
  it('names the countries: the open ones first, the others in the order they will come', async () => {
    await uni({ country: 'PL' });
    await patch('US', { state: 'hidden' });
    const { countries } = await head();
    expect(countries).toHaveLength(24);
    expect(countries.slice(0, 6).map((k) => `${k.code} ${k.state}`)).toEqual(['KR open', 'PL open', 'DE soon', 'IT soon', 'CN soon', 'HU soon']);
    expect(countries[3]).toEqual({
      code: 'IT', name: { uz: 'Italiya', ru: 'Италия', en: 'Italy' }, currency: 'EUR', zone: 'Europe/Rome', state: 'soon', list: null, entered: 0, visa: [], sources: [],
    });
    expect((await guest('GET', '/catalog/US')).status).toBe(404);
  });

  it('and every institution one can find there, by country and name', async () => {
    const [zeta, alfa] = [doc({ country: 'HU', name: 'Zeta', aliases: ['зета'], city: 'Pécs' }), doc({ country: 'HU', name: 'alfa', name_local: 'Álfa', type: 'college', kind: 'public', aliases: [] })];
    const ids = [await addUniversity(zeta), await addUniversity(alfa), await uni({ country: 'HU', name: 'Hidden' })];
    await hide(ids[2]);
    const { places, countries } = await head();
    expect(places.filter((p) => p.country === 'HU')).toEqual([
      { id: ids[1], slug: alfa.slug, name: 'alfa', name_local: 'Álfa', aliases: [], city: 'Seoul', country: 'HU', kind: 'public', type: 'college' },
      { id: ids[0], slug: zeta.slug, name: 'Zeta', name_local: '견본대학교', aliases: ['зета'], city: 'Pécs', country: 'HU', kind: 'private', type: 'university' },
    ]);
    const order = places.map((p) => p.country);
    expect(order).toEqual([...order].sort());
    expect(countries.find((k) => k.code === 'HU')).toMatchObject({ state: 'open', entered: 2 });
  });

  it('«M of N are entered» is said only once somebody has counted the official list', async () => {
    const list = async () => (await info('IT'))!.list;
    await patch('IT', { list_name: 'Register of the ministry', list_url: 'https://register.example/it' });
    expect(await list()).toBeNull();
    await patch('IT', { list_count: 97 });
    expect(await list()).toEqual({ name: 'Register of the ministry', url: 'https://register.example/it', count: 97, at: today });
    // A number nobody can look up is none.
    await patch('IT', { list_url: '' });
    expect(await list()).toBeNull();
  });

  it('a new country is added by an admin, not by a new version of the app', async () => {
    const riga = { code: 'LV', name_en: 'Latvia', name_uz: 'Latviya', name_ru: 'Латвия', currency: 'EUR', zone: 'Europe/Riga' };
    const add = (over = {}) => admin.c('POST', '/data/countries', { ...riga, ...over });
    for (const [over, error] of [[{ code: 'XX' }, 'invalid:code'], [{ name_ru: ' ' }, 'required:name_ru'], [{ currency: 'LVL' }, 'invalid:currency'], [{ zone: 'Europe/Atlantis' }, 'invalid:zone']] as const) {
      expect(await add(over)).toEqual(no(400, error));
    }
    expect(await info('LV')).toBeUndefined();
    // Two of us do it at the same time.
    expect(await meanwhile(add, add)).toEqual(no(409, 'country_twice'));
    expect(await add()).toEqual(no(409, 'country_twice'));
    expect(await info('LV')).toEqual({ code: 'LV', name: { uz: 'Latviya', ru: 'Латвия', en: 'Latvia' }, currency: 'EUR', zone: 'Europe/Riga', state: 'soon', list: null, entered: 0, visa: [], sources: [] });
    expect(await (await student()).c('PUT', '/catalog/notify/LV')).toEqual(OK);
  });
});

describe('one country', () => {
  it('gives its institutions word for word, by name', async () => {
    const sent = [doc({ country: 'CZ', name: 'alfa' }), doc({ country: 'CZ', name: 'Ochiq "Universitet"', about: { uz: "O'zbekcha\nikki qator", ru: 'Две строки', en: '두 줄 🎓' } })];
    const ids = [await addUniversity(sent[0]), await addUniversity(sent[1])];
    await hide(await uni({ country: 'CZ' }));
    expect((await country('CZ')).universities).toEqual(sent.map((u, i) => ({ id: ids[i], ...u })));
  });

  it('gives all of them, each once, however many there are and whatever they share', async () => {
    const ids: number[] = [];
    for (let i = 0; i < 45; i++) ids.push(await uni({ country: 'NZ', name: i < 30 ? 'Polytechnic' : `college ${i}` }));
    expect((await country('NZ')).universities.map((u) => u.id)).toEqual([...ids.slice(30), ...ids.slice(0, 30)]);
  });

  it('that is not open yet has nothing to show, and one we do not have is not found', async () => {
    await uni({ country: 'FI' });
    await patch('FI', { state: 'soon' });
    expect((await country('FI')).universities).toEqual([]);
    expect((await head()).places.some((p) => p.country === 'FI')).toBe(false);
    for (const code of ['XX', 'kr', 'KOR']) expect(await guest('GET', `/catalog/${code}`)).toEqual(no(404, 'not_found'));
  });

  it('a round for the citizens of one country takes the place of the general one for the same start, for them alone', async () => {
    const intakes = [round(TERM, day(60)), round(NEXT, day(240)), round(TERM, day(40), { citizenship: 'UZ' })];
    const id = await enters(admin.c, draft('citizens', { programs: [programme('it', { intakes })] }));
    const [p] = (await country('KR')).universities.find((u) => u.id === id)!.programs;
    const days = (citizenship: string) => programFor(p, citizenship).intakes.map((i) => [i.term, i.close]).sort();
    expect(days('KZ')).toEqual([[TERM, day(60)], [NEXT, day(240)]]);
    expect(days('')).toEqual(days('KZ'));
    expect(days('UZ')).toEqual([[TERM, day(40)], [NEXT, day(240)]]);
  });

  it('an institution whose recognition has run out is gone with the next morning', async () => {
    const id = await uni({ country: 'TR' });
    const until = (day: string) => sql('UPDATE accreditations SET valid_until = ? WHERE institution_id = ?', day, id);
    const seen = async () => [(await info('TR'))!.entered, (await head()).places.some((p) => p.id === id), (await country('TR')).universities.length];
    await until(today);
    await morning();
    expect(await seen()).toEqual([1, true, 1]);
    await until(addDays(today, -1));
    await morning();
    expect(await seen()).toEqual([0, false, 0]);
    await until(addDays(today, 365));
    await morning();
    expect(await seen()).toEqual([1, true, 1]);
  });

  it('what grows old is marked for the desk; nobody has to fetch the catalog again for that', async () => {
    const id = await uni({ country: 'SE' });
    await sql(`UPDATE programs SET checked_at = date('now', '+5 hours', '-6 months', '-3 days') WHERE institution_id = ?`, id);
    await settle();
    const before = [(await head()).version, (await country('SE')).version];
    await morning();
    expect(await one('SELECT state FROM programs WHERE institution_id = ?', id)).toEqual({ state: 'outdated' });
    // The day of the last look goes with every fact: whoever reads it sees for themselves that it is old.
    expect([(await head()).version, (await country('SE')).version]).toEqual(before);
  });
});

describe('one institution', () => {
  const one_ = async (path: string) => (await guest('GET', path)).body as CatalogOne;
  const said = { uz: 'Faqat shu dasturga', ru: 'Только для этой программы', en: 'For this programme only' };
  /** Everything of it has something to say beside its value. */
  const talks = () => {
    const file = draft(`talks-${++n}`, { about: said }) as Record<string, any>;
    const p = file.programs[0];
    p.note = said;
    for (const list of Object.values(p)) if (Array.isArray(list)) for (const x of list) if (x && typeof x === 'object') x.note = said;
    p.admission_requirements.push({ kind: 'other', note: { uz: 'Ikki yil ish', en: 'Two years of work' }, source: 'guide', quote: 'x' });
    p.language_routes.push({ kind: 'certificate', test: 'ko_course', min_total: 3, note: { uz: "O'z kursimiz", en: 'Only our own course' }, source: 'guide', quote: 'x' });
    return file;
  };

  it('is told with its notes; the list of its country leaves them out', async () => {
    const file = talks();
    const id = await enters(admin.c, file);
    const { university: whole, version } = await one_(`/catalog/KR/${file.slug}`);
    const short = (await country('KR')).universities.find((u) => u.id === id)!;
    expect(version).toMatch(/^\w{16}$/);
    expect(whole).toMatchObject({ id, slug: file.slug, about: said });
    expect(whole.brief).toBeUndefined();
    const [p] = whole.programs;
    for (const list of [p.intakes, p.needs, p.routes, p.fees, p.grants, p.docs]) for (const x of list) expect(x.note).toBeTruthy();
    // What is left is itself what is asked for, or decides about the answer.
    expect(short).toMatchObject({ brief: true, about: null });
    expect(JSON.stringify(short).match(/"note":\{[^}]*\}/g)).toEqual(['"note":{"uz":"Ikki yil ish","en":"Two years of work"}', `"note":{"uz":"O'z kursimiz","en":"Only our own course"}`]);
    const bare = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (['note', 'notes', 'about', 'brief'].includes(k) ? undefined : v)));
    expect(bare(short)).toEqual(bare(whole));
  });

  it('follows every change, in the list as well', async () => {
    const file = talks();
    const id = await enters(admin.c, file);
    await edit(id, { city: 'Busan' });
    expect((await one_(`/catalog/KR/${file.slug}`)).university.city).toBe('Busan');
    expect((await country('KR')).universities.find((u) => u.id === id)!.city).toBe('Busan');
    // What waits beside a fact is seen in neither.
    const [fee] = ofTable(await detailOf(admin.c, id), 'tuition_fees');
    await does(staff.c)('PUT', `/data/facts/tuition_fees/${fee.id}`, { was: fee.updated_at, source_id: fee.source_id, row: { ...fee.row, note: { en: 'Not confirmed by anybody' } } });
    for (const path of ['/catalog/KR', `/catalog/KR/${file.slug}`]) expect(JSON.stringify(await one_(path))).not.toContain('Not confirmed');
    await checks(staff.c, ofTable(await detailOf(admin.c, id), 'tuition_fees').filter((f) => f.replaces_id));
    expect((await one_(`/catalog/KR/${file.slug}`)).university.programs[0].fees[0].note).toMatchObject({ en: 'Not confirmed by anybody' });
    // Without its short form the list tells the whole of it, until the hourly job has made one.
    await sql('DELETE FROM briefs WHERE institution_id = ?', id);
    await sql('UPDATE institutions SET data_rev = 0 WHERE id = ?', id);
    expect((await country('KR')).universities.find((u) => u.id === id)!.about).toEqual(said);
    await renewLate(env.DB, 100);
    expect((await country('KR')).universities.find((u) => u.id === id)).toMatchObject({ brief: true, about: null });
  });

  it('is not there under another country, hidden, or when it is gone', async () => {
    const file = talks();
    const id = await enters(admin.c, file);
    const path = `/catalog/KR/${file.slug}`;
    for (const other of [`/catalog/DE/${file.slug}`, `/catalog/kr/${file.slug}`, '/catalog/KR/nobody']) expect((await guest('GET', other)).status, other).toBe(404);
    expect((await guest('GET', path)).status).toBe(200);
    await hide(id);
    expect(await guest('GET', path)).toEqual(no(404, 'not_found'));
    await does(admin.c)('DELETE', `/data/institutions/${id}`);
    expect(await guest('GET', path)).toEqual(no(404, 'not_found'));
    expect(await one('SELECT 1 AS n FROM briefs WHERE institution_id = ?', id)).toBeNull();
  });
});

describe('versions', () => {
  it.each(['/catalog', '/catalog/KR', '/catalog/KR/has-a-page'])('%s: whoever has it already hears so after one question to the database', async (path) => {
    if (path.endsWith('page')) await uni({ slug: 'has-a-page' });
    await uni();
    await settle();
    const res = await guest.raw('GET', path);
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control')]).toEqual([200, 'application/json', 'public, max-age=60, stale-while-revalidate=86400']);
    const etag = res.headers.get('etag')!;
    expect(etag).toBe(`"${((await res.json()) as CatalogHead).version}"`);
    // Whoever compresses the answer on its way makes the tag a weak one.
    for (const tag of [etag, `W/${etag}`, `"another", W/${etag}`]) {
      let again!: Response;
      expect(await sqlOf(async () => (again = await guest.raw('GET', path, undefined, { 'if-none-match': tag })))).toHaveLength(1);
      expect([again.status, await again.text(), again.headers.get('etag'), again.headers.get('cache-control')]).toEqual([304, '', etag, res.headers.get('cache-control')]);
    }
    expect((await guest.raw('GET', path, undefined, { 'if-none-match': '"another"' })).status).toBe(200);
  });

  it('are put together once for everybody, until something changes', async () => {
    const id = await uni({ country: 'NL' });
    await settle();
    const reads = async () => (await sqlOf(() => guest('GET', '/catalog/NL'))).length;
    expect([await reads(), await reads(), await reads()]).toEqual([2, 1, 1]);
    await edit(id, { city: 'Leiden' });
    await settle();
    expect([await reads(), await reads()]).toEqual([2, 1]);
    expect((await country('NL')).universities).toMatchObject([{ id, city: 'Leiden' }]);
  });

  it('change with whatever shows, and with nothing else', async () => {
    const [s, id, other] = [await student(), await uni(), await uni({ country: 'PL' })];
    const { id: source_id } = (await admin.c('POST', '/data/sources', { country: 'KR', url: 'https://visa.example/kr', title: 'Visa rules', kind: 'official' })).body;
    await sql(`INSERT INTO country_visa_rules (country, kind, state, checked_at, source_id) VALUES ('KR', 'fee', 'confirmed', ?, ?)`, today, source_id);
    await settle();
    const versions = async () => ({ head: (await head()).version, KR: (await country('KR')).version });
    let last = await versions();
    /** Which of the two answers are others after `work`. */
    const after = async (work: () => Promise<unknown>) => {
      await work();
      await settle();
      const now = await versions();
      const changed = (['head', 'KR'] as const).filter((k) => now[k] !== last[k]);
      last = now;
      return changed.join();
    };
    expect(await after(async () => {})).toBe('');
    expect(await after(() => putSetting(env.DB, 'org', { phone: '+998 00 000 00 00' }))).toBe('');
    expect(await after(() => s.c('PUT', `/favorites/${id}`))).toBe('');
    expect(await after(() => s.c('PUT', '/catalog/notify/JP'))).toBe('');
    expect(await after(() => guest('POST', '/catalog/reports', { university: 'demo-haedong', part: 'price', text: 'Narx eski' }))).toBe('');

    expect(await after(() => putSetting(env.DB, 'rates', { KRW: 1399 }))).toBe('head');
    expect(await after(() => putSetting(env.DB, 'rates_on', '2026-12-21'))).toBe('head');
    expect(await after(() => putSetting(env.DB, 'rules', { prep_days: 7 }))).toBe('head');
    expect(await head()).toMatchObject({ rates: { ...DEFAULTS.rates, KRW: 1399 }, rates_on: '2026-12-21', rules: { ...DEFAULTS.rules, prep_days: 7 } });
    expect(await after(() => patch('JP', { name_uz: 'Yaponiya davlati' }))).toBe('head');
    expect(await after(() => does(admin.c)('PATCH', `/data/sources/${source_id}`, { was: { url: 'https://visa.example/kr', title: 'Visa rules', kind: 'official' }, title: 'Rules of the embassy' }))).toBe('head');
    expect((await info('KR'))!.sources).toEqual([{ url: 'https://visa.example/kr', title: 'Rules of the embassy', kind: 'official' }]);
    expect(await after(() => hide(other))).toBe('head');
    expect(await after(() => edit(id, { name: 'Another name' }))).toBe('head,KR');
    expect(await after(() => does(admin.c)('DELETE', `/data/institutions/${id}`))).toBe('head,KR');
    expect(await after(async () => {})).toBe('');
  });

  it('two changes within one second are two', async () => {
    const id = await uni();
    const seen = [];
    for (const city of ['Busan', 'Daegu', 'Ulsan', 'Jeonju']) {
      await edit(id, { city });
      seen.push((await head()).version, (await country('KR')).version);
    }
    expect(new Set(seen).size).toBe(8);
  });

  it('an answer that failed is not kept, neither by us nor by a browser', async () => {
    const id = await uni({ country: 'AT' });
    /** The version can still be asked for, and nothing after it. */
    const usedUp = (db: D1Database) => {
      let asked = 0;
      return {
        prepare(q: string) {
          if (asked++) throw new Error("Your account has exceeded D1's free tier daily row read limit.");
          return db.prepare(q);
        },
      };
    };
    const res = await withDb(usedUp, () => guest.raw('GET', '/catalog/AT'));
    expect([res.status, res.headers.get('cache-control'), res.headers.get('etag')]).toEqual([503, 'private, no-store', null]);
    expect((await country('AT')).universities.map((u) => u.id)).toEqual([id]);
  });

  it('asking for them reads few rows, however much there is to say about each institution', async () => {
    // Every visitor asks; after 5 million rows in a day the free database answers nobody.
    await sql(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < 300) INSERT INTO programs (institution_id, code) SELECT ?, 'p' || i FROM k`, await uni());
    const { most } = await one('SELECT 2 * ((SELECT count(*) FROM countries) + (SELECT count(*) FROM institutions) + (SELECT count(*) FROM country_visa_rules)) + 10 AS most');
    for (const path of ['/catalog', '/catalog/KR']) {
      const [state] = await sqlOf(() => guest('GET', path));
      const { meta } = await env.DB.prepare(state).bind(...(state.includes('?') ? ['KR'] : [])).all();
      expect(meta.rows_read, path).toBeLessThan(most);
    }
  });
});

describe('an application', () => {
  /** Somebody applies to a new institution with these rounds. */
  async function applies(slug: string, intakes: object[]) {
    const id = await enters(admin.c, draft(slug, { programs: [programme('it', { intakes })] }));
    const s = await student();
    const app = (await s.c('POST', '/applications', { university_id: id, program_code: 'it' })).body.id;
    const stored = async () => Object.values(await one('SELECT term, close_on, close_sure FROM applications WHERE id = ?', app));
    return { id, s, app, stored, intakes: async () => ofTable(await detailOf(staff.c, id), 'intakes') };
  }

  it('follows the page of the institution as soon as one of us has confirmed what it says', async () => {
    const { id, s, app, stored, intakes } = await applies('followed', [round(TERM, day(60))]);
    const types = async (closes: string) => {
      const [now] = await intakes();
      await does(staff.c)('PUT', `/data/facts/intakes/${now.id}`, { was: now.updated_at, source_id: now.source_id, row: { ...now.row, closes } });
    };
    const confirms = async () => checks(staff.c, (await intakes()).filter((f) => f.state === 'draft'));

    await types(day(40));
    expect(await stored()).toEqual([TERM, day(60), 1]);
    expect(await woken(confirms)).toEqual([]);
    expect(await stored()).toEqual([TERM, day(40), 1]);

    // Closed, and there is another start: whoever goes on to that one hears of it, once.
    await types(day(-1));
    const [now] = await intakes();
    await does(staff.c)('POST', '/data/facts/intakes', { parent: (await detailOf(staff.c, id)).programs[0].id, source_id: now.source_id, row: { ...now.row, term: NEXT, closes: day(240) } });
    expect(await woken(confirms)).toEqual([s.id]);
    expect(await stored()).toEqual([NEXT, day(240), 1]);
    expect(await notices(s.id, 'intake')).toMatchObject([{ params: { term: NEXT }, link: `/apps/${app}` }]);
  });

  it('has no days while the institution is hidden, unsure ones when the page has changed, and goes on when its start is taken away', async () => {
    const { id, s, stored, intakes } = await applies('followed-on', [round(TERM, day(60)), round(NEXT, day(240))]);
    const turns = (state: string) => does(admin.c)('POST', `/data/institutions/${id}/state`, { state });
    const start = async () => (await intakes()).find((f) => f.row.term === TERM)!;
    await turns('hidden');
    expect(await stored()).toEqual([TERM, null, 0]);
    await turns('published');
    expect(await stored()).toEqual([TERM, day(60), 1]);
    // Nor while its whole country is closed.
    await patch('KR', { state: 'soon' });
    expect(await stored()).toEqual([TERM, null, 0]);
    await patch('KR', { state: 'open' });
    expect(await stored()).toEqual([TERM, day(60), 1]);
    await does(staff.c)('POST', '/data/outdate', { facts: [ref(await start())] });
    expect(await stored()).toEqual([TERM, day(60), 0]);
    const gone = await start();
    await looks(staff.c, gone.source_id);
    expect(await woken(() => does(staff.c)('DELETE', `/data/facts/intakes/${gone.id}`, { was: gone.updated_at }))).toEqual([s.id]);
    expect(await stored()).toEqual([NEXT, day(240), 1]);
  });

  it('holds on to its institution, which can only be hidden until nobody has applied there any more', async () => {
    const { id, s, app } = await applies('held', [round(TERM, day(60))]);
    await s.c('PUT', `/favorites/${id}`);
    /** Rows of the institution, its programmes and hearts, and what the log says has been deleted. */
    const left = async () =>
      Object.values(await one(
        `SELECT (SELECT count(*) FROM institutions WHERE id = ?1) AS a, (SELECT count(*) FROM programs WHERE institution_id = ?1) AS b, (SELECT count(*) FROM favorites WHERE university_id = ?1) AS c,
                (SELECT count(*) FROM verification_log WHERE action = 'delete' AND note = 'held') AS d`,
        id,
      ));
    expect(await admin.c('DELETE', `/data/institutions/${id}`)).toEqual(no(409, 'in_use'));
    expect(await left()).toEqual([1, 1, 1, 0]);
    await does(s.c)('DELETE', `/applications/${app}`);
    expect(await admin.c('DELETE', `/data/institutions/${id}`)).toEqual(OK);
    expect(await left()).toEqual([0, 0, 0, 2]);
  });

  it('that has gone out keeps the programme it was sent for, also when we take that away', async () => {
    const { id, s, app, stored } = await applies('copied', [round(TERM, day(60))]);
    const program = async () => (await does(s.c)('GET', `/applications/${app}`)).full_program;
    const sent = await program();
    await sql(`UPDATE applications SET status = 'sent', sent_at = datetime('now') WHERE id = ?`, app);
    const [{ id: row, source_id, updated_at: was }] = (await detailOf(staff.c, id)).programs;
    await looks(admin.c, source_id);
    await does(admin.c)('DELETE', `/data/facts/programs/${row}`, { was });
    expect((await country('KR')).universities.some((u) => u.id === id)).toBe(false);
    expect(await program()).toEqual(sent);
    expect(await stored()).toEqual([TERM, day(60), 1]);
  });
});

describe('«tell me when it opens»', () => {
  const ask = (c: Client, code: string, method = 'PUT') => c(method, `/catalog/notify/${code}`);
  const asked = async (c: Client) => ((await c('GET', '/catalog/notify')).body.countries as string[]).sort();

  it('is for students who are signed in', async () => {
    for (const [c, status] of [[guest, 401], [staff.c, 403], [admin.c, 403]] as const) {
      for (const [method, path] of [['GET', ''], ['PUT', '/JP'], ['DELETE', '/JP']]) expect((await c(method, `/catalog/notify${path}`)).status).toBe(status);
    }
  });

  it('counts once, however often it is pressed, and can be taken back', async () => {
    const [s, other] = [await student(), await student()];
    for (const code of ['JP', 'JP', 'CN']) expect(await ask(s.c, code)).toEqual(OK);
    expect(await asked(s.c)).toEqual(['CN', 'JP']);
    for (const code of ['JP', 'JP', 'XX']) expect(await ask(s.c, code, 'DELETE')).toEqual(OK);
    expect(await asked(s.c)).toEqual(['CN']);
    expect(await asked(other.c)).toEqual([]);
    // One that can be searched already, one we do not tell of, and none at all.
    await uni();
    await patch('MY', { state: 'hidden' });
    for (const code of ['KR', 'MY', 'XX', 'jp']) expect(await ask(s.c, code)).toEqual(no(404, 'not_found'));
  });

  it('everybody who still wants to hear of it does, once, in their own language', async () => {
    const [uz, ru, back, gone, quiet] = [await student(), await student({ lang: 'ru' }), await student(), await student(), await student()];
    await uni({ country: 'SG' });
    await patch('SG', { state: 'soon' });
    for (const s of [uz, ru, back, gone]) await ask(s.c, 'SG');
    await sql(`UPDATE country_watch SET created_at = datetime('now', '-9 days')`);
    await ask(back.c, 'SG', 'DELETE');
    await sql('UPDATE users SET active = 0 WHERE id = ?', gone.id);
    expect(await woken(() => patch('SG', { state: 'open' }))).toEqual([uz.id, ru.id]);
    expect(await notices(uz.id, 'country_open')).toEqual([{ params: { name: 'Singapur' }, link: '/study?country=SG', mail: 1 }]);
    expect(await notices(ru.id, 'country_open')).toMatchObject([{ params: { name: 'Сингапур' } }]);
    for (const s of [back, gone, quiet]) expect(await notices(s.id, 'country_open')).toEqual([]);
    // They have heard of it and wait no longer. Should it close once more, whoever asks again is told again.
    expect([await asked(uz.c), await asked(ru.c)]).toEqual([[], []]);
    await patch('SG', { state: 'soon' });
    await ask(ru.c, 'SG');
    expect(await woken(() => patch('SG', { state: 'open' }))).toEqual([ru.id]);
  });

  it('nobody is sent to a country that is open and still empty', async () => {
    const s = await student();
    await ask(s.c, 'IT');
    expect(await woken(() => patch('IT', { state: 'open' }))).toEqual([]);
    const late = await student();
    expect(await ask(late.c, 'IT')).toEqual(OK);
    let id = 0;
    expect(await woken(async () => (id = await enters(admin.c, draft('first-in-italy', { country: 'IT' }))))).toEqual([s.id, late.id]);
    expect(await notices(s.id, 'country_open')).toMatchObject([{ params: { name: 'Italiya' }, link: '/study?country=IT' }]);
    expect(await ask(s.c, 'IT')).toEqual(no(404, 'not_found'));

    // Its recognition may not hold any more: the country is empty again, until somebody has confirmed it.
    const proof = async () => (await detailOf(staff.c, id)).accreditations;
    await does(staff.c)('POST', '/data/outdate', { facts: (await proof()).map(ref) });
    const third = await student();
    expect(await ask(third.c, 'IT')).toEqual(OK);
    expect(await woken(async () => checks(staff.c, await proof()))).toEqual([third.id]);
  });
});

describe('«something is wrong here»', () => {
  let at = 0;
  /** Somebody at an address of their own. */
  const place = () => ({ 'cf-connecting-ip': `203.0.113.${++at}` });
  const report = (c: Client, over: object, from = place()) => c('POST', '/catalog/reports', { program: '', part: 'price', text: 'Narx eski', ...over }, from);
  const kept = (id: number) => many('SELECT program_code, part, text, user_id, state FROM reports WHERE institution_id = ? ORDER BY id', id);

  it('reaches all of our staff, from a guest without a name, and nobody by mail', async () => {
    const s = await student();
    const u = doc({ name: 'Sejong University' });
    const id = await addUniversity(u);
    const words = '  Kontrakt narxi eski.\r\nYangisi:   4 500 000 ';
    let answers: unknown[] = [];
    expect(await woken(async () => (answers = [await report(s.c, { university: u.slug, program: 'bachelor-en', text: words })]))).toEqual([admin.id, staff.id]);
    // One of us is no student who waits for an answer.
    for (const c of [guest, staff.c]) answers.push(await report(c, { university: u.slug, part: 'link', text: 'Havola ochilmaydi' }));
    expect(answers).toEqual([OK, OK, OK]);
    const link = { program_code: '', part: 'link', text: 'Havola ochilmaydi', user_id: null, state: 'open' };
    expect(await kept(id)).toEqual([{ program_code: 'bachelor-en', part: 'price', text: 'Kontrakt narxi eski.\nYangisi: 4 500 000', user_id: s.id, state: 'open' }, link, link]);
    expect((await notices(staff.id, 'new_report')).slice(-3)[0]).toEqual({ params: { uni: 'Sejong University', text: 'Kontrakt narxi eski.\nYangisi: 4 500 000' }, link: '/staff/data/reports', mail: 0 });
    expect(await notices(s.id, 'new_report')).toEqual([]);
  });

  it('a long one is cut, and our staff see its beginning', async () => {
    const u = doc();
    const id = await addUniversity(u);
    expect(await report(guest, { university: u.slug, text: `!${'😀'.repeat(2000)}` })).toEqual(OK);
    // 1000 and 200 characters, and no half of one at the end.
    expect((await kept(id)).map((r) => r.text)).toEqual([`!${'😀'.repeat(499)}`]);
    expect((await notices(admin.id, 'new_report')).at(-1)!.params.text).toBe(`!${'😀'.repeat(99)}`);
  });

  it('has to say what is wrong, and where', async () => {
    const hidden = doc();
    await hide(await addUniversity(hidden));
    const u = doc();
    const id = await addUniversity(u);
    const before = (await notices(admin.id, 'new_report')).length;
    for (const [over, status, error] of [
      [{ university: u.slug, part: 'weather' }, 400, 'invalid:part'], [{ university: u.slug, part: undefined }, 400, 'invalid:part'], [{ university: u.slug, text: ' a ' }, 400, 'required:text'],
      [{ university: 'nowhere' }, 404, 'not_found'], [{ university: hidden.slug }, 404, 'not_found'], [{}, 404, 'not_found'],
    ] as const) {
      expect(await report(guest, over)).toEqual(no(status, error));
    }
    expect(await kept(id)).toEqual([]);
    expect(await notices(admin.id, 'new_report')).toHaveLength(before);
    // A programme that has gone since the page was opened: the words still tell us something.
    expect(await report(guest, { university: u.slug, program: 'gone' })).toEqual(OK);
    expect(await kept(id)).toMatchObject([{ program_code: 'gone' }]);
  });

  it('sent once more because no answer came, it is there once and nobody hears of it twice', async () => {
    const u = doc();
    const id = await addUniversity(u);
    const before = (await notices(admin.id, 'new_report')).length;
    for (const more of [{}, { tried: 12 }, { tried: 12, part: 'dates' }]) expect(await report(guest, { university: u.slug, ...more })).toEqual(OK);
    expect((await kept(id)).map((r) => r.part)).toEqual(['price', 'dates']);
    expect(await notices(admin.id, 'new_report')).toHaveLength(before + 2);
  });

  it('comes at most ten times a day from one address, whoever is signed in there', async () => {
    const s = await student();
    const u = doc();
    const id = await addUniversity(u);
    const from = place();
    const send = (c: Client) => report(c, { university: u.slug }, from);
    for (let i = 0; i < 9; i++) expect(await send(i % 2 ? s.c : guest)).toEqual(OK);
    // Two at the same time, and room for one.
    expect((await Promise.all([send(guest), send(s.c)])).map((r) => r.status).sort()).toEqual([200, 429]);
    expect(await send(guest)).toEqual(no(429, 'too_many'));
    expect(await kept(id)).toHaveLength(10);
    expect(await report(guest, { university: u.slug })).toEqual(OK);
  });
});
