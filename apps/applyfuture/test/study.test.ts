// The results page: what its address says, the orders, the search over programmes, and who hears that a country has opened.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addressOf, facetsOf, inOrder, opensWith, PART, viewOf } from '../src/client/study/address';
import { activeKeys, findAll, NO_FILTER, relax, results, unlocks, wishesOf, type Filter, type Found } from '../src/shared/find';
import { emptyProfile } from '../src/shared/profile';
import { demoCatalog } from './demo';
import { does, draft, enters } from './desk';
import { many, one, person, startDb, stopDb, type Client } from './helpers';
import { NOW, PEOPLE } from './people';

const wishes: Filter = { ...NO_FILTER, countries: ['KR'], levels: ['bachelor'], fields: ['it', 'business'], price: 6000 };
const view = (query: string, w = wishes) => viewOf(new URLSearchParams(query), w);
/** The address after these changes, as `setQuery` leaves it. */
const after = (query: string, changes: Record<string, string | null>) => {
  const q = new URLSearchParams(query);
  for (const [k, v] of Object.entries(changes)) v ? q.set(k, v) : q.delete(k);
  return q.toString();
};
const to = (some: Partial<Filter>, more: { saved?: boolean; unlock?: ReturnType<typeof view>['unlock'] } = {}, w = wishes, from = '') =>
  after(from, addressOf({ f: { ...w, ...some }, saved: false, unlock: null, ...more }, w));

describe('the address of the results', () => {
  it('without anything in it the wishes are the filters', () => {
    expect(view('')).toEqual({ f: wishes, saved: false, unlock: null, wishes: true, group: '', sort: '', n: PART });
    // How it is shown is no filter.
    expect(view('group=c&sort=price&n=60')).toMatchObject({ f: wishes, wishes: true, group: 'c', sort: 'price', n: 60 });
  });
  it('says everything after the first change, in words one can read', () => {
    expect(to({ price: null })).toBe('countries=KR&levels=bachelor&fields=it+business');
    expect(to({ countries: ['KR', 'IT'], open: 'now' })).toBe('countries=KR+IT&levels=bachelor&fields=it+business&price=6000&open=now');
    expect(view(to({ price: null }))).toMatchObject({ f: { ...wishes, price: null }, wishes: false });
  });
  it('gives back every filter there is', () => {
    const f: Filter = {
      q: 'ханган & co', countries: ['KR', 'IT'], city: 'Ōsaka Bay', kind: 'public', levels: ['foundation', 'master'], fields: ['it'], teach: ['en', 'ko'], ways: ['own_exam', 'none'], ielts: 5.5,
      no_ielts: true, interview: true, price: 4000, grant: true, open: 'month', term: '2027-09', fee: 0, rank: 300,
    };
    expect(activeKeys(f)).toHaveLength(Object.keys(NO_FILTER).length);
    const address = to(f, { saved: true, unlock: { test: 'ielts', min: 6 } });
    expect(view(address)).toMatchObject({ f, saved: true, unlock: { test: 'ielts', min: 6 }, wishes: false });
    expect(to(NO_FILTER, {}, NO_FILTER, address)).toBe('');
  });
  it('remembers that all wishes were taken off, and forgets it when they are back', () => {
    const bare = to(NO_FILTER);
    expect(bare).toBe('all=1');
    expect(view(bare)).toMatchObject({ f: NO_FILTER, wishes: false });
    expect(to({}, {}, wishes, bare)).toBe('');
    // Whoever has no wishes needs no such mark.
    expect(to(NO_FILTER, {}, NO_FILTER)).toBe('');
  });
  it('a link from another page is taken at its word', () => {
    expect(view('levels=foundation&countries=KR').f).toEqual({ ...NO_FILTER, levels: ['foundation'], countries: ['KR'] });
    expect(view('country=IT').f).toEqual({ ...NO_FILTER, countries: ['IT'] });
    expect(view('unlock=ielts')).toMatchObject({ f: NO_FILTER, unlock: { test: 'ielts', min: null }, wishes: false });
    expect(view('saved=1')).toMatchObject({ f: NO_FILTER, saved: true, wishes: false });
    expect(view('open=1').f.open).toBe('now');
    // `country` becomes `countries` with the first change.
    expect(after('country=IT', addressOf({ ...view('country=IT'), f: { ...view('country=IT').f, grant: true } }, wishes))).toBe('countries=IT&grant=1');
  });
  it('leaves out what nobody understands', () => {
    const odd = 'countries=korea,kr,,IT&levels=phd+doctor&fields=__proto__&teach=xx&ways=any&ielts=99&price=-5&term=2027-13&fee=cheap&rank=0&open=always&kind=church&no_ielts=yes&unlock=constructor&group=z&sort=toString&n=1e9';
    expect(view(odd)).toEqual({ f: { ...NO_FILTER, countries: ['KR', 'IT'], levels: ['phd'] }, saved: false, unlock: null, wishes: false, group: '', sort: '', n: PART });
  });
  it('a change begins the list anew', () => expect(to({ price: 4000 }, {}, wishes, 'n=90&group=c')).toBe('group=c&countries=KR&levels=bachelor&fields=it+business&price=4000'));
});

const catalog = demoCatalog();
const strangers = findAll(catalog, emptyProfile(), NOW);
const nobody = Object.values(PEOPLE)[3];
const all = findAll(catalog, nobody, NOW);
const flat = (list: Found[], f: Partial<Filter>) => Object.values(results(list, { ...NO_FILTER, ...f }).groups).flat();

describe('the list', () => {
  it('is put in order, and what has no such value comes last', () => {
    const numbers = { price: (x: Found) => x.price?.min, date: (x: Found) => x.days, rank: (x: Found) => x.university.qs_rank };
    for (const sort of ['price', 'date', 'rank'] as const) {
      const got = inOrder(all, sort).map(numbers[sort]);
      const known = got.filter((n) => n !== null && n !== undefined) as number[];
      expect(got.slice(0, known.length), sort).toEqual([...known].sort((a, b) => a - b));
    }
    expect(inOrder(all, '')).toBe(all);
    expect(inOrder(all, 'price')).toHaveLength(all.length);
  });
  it('one certificate shows as many as were promised', () => {
    const promised = unlocks(all);
    expect(promised.length).toBeGreaterThan(0);
    for (const { test, min, count } of promised) expect(opensWith(all, { test, min }), `${test} ${min}`).toHaveLength(count);
    const most = Math.max(...promised.filter((u) => u.test === promised[0].test).map((u) => u.count));
    expect(opensWith(all, { test: promised[0].test, min: null })).toHaveLength(most);
  });
  it('offers to choose what there is, and what is chosen already', () => {
    const f = facetsOf(strangers, { ...NO_FILTER, countries: ['IT'], levels: ['phd'], term: '2030-03' });
    expect(f.countries).toEqual(expect.arrayContaining(['KR', 'IT', 'DE']));
    expect(f.cities.length).toBeGreaterThan(0);
    for (const city of f.cities) expect(strangers.some((x) => x.university.city === city && x.university.country === 'IT'), city).toBe(true);
    expect(f.levels).toContain('phd');
    expect(f.terms.at(-1)).toBe('2030-03');
    expect(f.ways).not.toContain('any');
  });
});

describe('the search', () => {
  const names = (q: string) => flat(strangers, { q });
  it('finds programmes by what they are called, in three languages', () => {
    const masters = strangers.filter((x) => x.program.level === 'master' && /master/i.test(x.program.name.en ?? ''));
    expect(masters.length).toBeGreaterThan(0);
    for (const q of ['magistratura', 'магистратура', "master's"]) expect(names(q), q).toEqual(expect.arrayContaining(masters));
    expect(names('magistratura').length).toBeLessThan(strangers.length);
  });
  it('finds subjects, and one programme of one institution', () => {
    const it = strangers.filter((x) => x.program.fields.includes('it'));
    for (const q of ['dasturlash', 'программирование', 'computer science']) expect(new Set(names(q)), q).toEqual(new Set(it));
    const few = names('ханган магистратура');
    expect(few.length).toBeGreaterThan(0);
    expect(few.every((x) => /hangang/i.test(x.university.name) && x.program.level === 'master')).toBe(true);
  });
  it('is counted by the filters like every other one', () => {
    const f = { ...NO_FILTER, q: 'hangang', countries: ['IT' as const] };
    expect(flat(strangers, f)).toEqual([]);
    expect(relax(strangers, f).map((r) => r.key).sort()).toEqual(['countries', 'q']);
  });
});

it('stays quick with three thousand programmes', () => {
  const many = Array.from({ length: Math.ceil(3000 / strangers.length) }, (_, n) => catalog.universities.map((u) => ({ ...structuredClone(u), id: u.id + n * 1000, name: `${u.name} ${n}` }))).flat();
  const lots = findAll({ ...catalog, universities: many }, nobody, NOW);
  expect(lots.length).toBeGreaterThanOrEqual(3000);
  const f = { ...wishesOf(nobody), q: 'hangang' };
  results(lots, f); // the words of the names are taken apart once
  const from = performance.now();
  for (const q of ['b', 'ba', 'bak', 'баk', 'vusong universiteti', 'qwertyuiop']) {
    results(lots, { ...f, q });
    relax(lots, { ...f, q });
  }
  // About 200 ms here: the limit is for a busy machine.
  expect(performance.now() - from).toBeLessThan(3000);
}, 20_000);

describe('«tell me» about a country', () => {
  let admin: Client;
  const opens = async (code: string) => does(admin)('PATCH', `/data/countries/${code}`, { was: (await one('SELECT updated_at FROM countries WHERE code = ?', code)).updated_at, state: 'open' });
  const heard = async (id: number) => (await many<{ kind: string; link: string; params: string }>(`SELECT kind, link, params FROM notifications WHERE user_id = ? AND kind = 'country_open'`, id)).map((r) => ({ ...r, params: JSON.parse(r.params) }));
  beforeAll(async () => {
    await startDb();
    admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  });
  afterAll(stopDb);

  it('works for one that is open and has nobody to show yet, and the first institution sends the news once', async () => {
    const s = await person({ email: 'waits@example.com', lang: 'en' });
    await opens('KR');
    expect((await s.c('PUT', '/catalog/notify/KR')).status).toBe(200);
    expect((await s.c('GET', '/catalog/notify')).body).toEqual({ countries: ['KR'] });
    expect(await heard(s.id)).toEqual([]);

    await enters(admin, draft('first'));
    expect(await heard(s.id)).toEqual([{ kind: 'country_open', link: '/study?country=KR', params: { name: 'South Korea' } }]);
    await enters(admin, draft('second'));
    expect(await heard(s.id)).toHaveLength(1);
    // Now there is something to see, and nothing to wait for.
    const late = await person({ email: 'late@example.com' });
    expect(await late.c('PUT', '/catalog/notify/KR')).toMatchObject({ status: 404, body: { error: 'not_found' } });
  });
  it('says nothing while a country that opens is empty', async () => {
    const s = await person({ email: 'patient@example.com', lang: 'en' });
    expect((await s.c('PUT', '/catalog/notify/DE')).status).toBe(200);
    await opens('DE');
    expect(await heard(s.id)).toEqual([]);
    await enters(admin, draft('german', { country: 'DE', city: 'Berlin' }));
    expect(await heard(s.id)).toMatchObject([{ link: '/study?country=DE' }]);
  });
  it('sends the news with the opening where an institution is ready', async () => {
    const s = await person({ email: 'ready@example.com', lang: 'en' });
    await s.c('PUT', '/catalog/notify/IT');
    await enters(admin, draft('italian', { country: 'IT', city: 'Rome' }));
    expect(await heard(s.id)).toEqual([]);
    await opens('IT');
    expect(await heard(s.id)).toMatchObject([{ link: '/study?country=IT' }]);
  });
  it('is not for a country nobody has announced', async () => {
    const s = await person({ email: 'odd@example.com' });
    expect((await s.c('PUT', '/catalog/notify/XX')).status).toBe(404);
  });
});
