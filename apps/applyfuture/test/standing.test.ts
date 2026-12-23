// The answer by country and by university: what is counted, and under which state.
import { describe, expect, it } from 'vitest';
import { hrefOf, universitiesIn, viewOf } from '../src/client/study/address';
import { conditional, findAll, NO_FILTER, results, wishesOf, type Filter, type Found } from '../src/shared/find';
import { cleanProfile, emptyProfile } from '../src/shared/profile';
import { countriesOf, coursesOf, firstDay, hiddenOf, othersOf, STANDINGS, standingOf, tallyOf, universitiesFor, universitiesOf, unpricedOf } from '../src/shared/standing';
import { demoCatalog } from './demo';

const NOW = new Date('2026-12-22T06:00:00Z');
const catalog = demoCatalog();
const p = cleanProfile({
  school: { kind: 'school', end_year: 2026, finished: true, grade: 4.4, scale: '5' }, certs: [{ test: 'ielts', score: 6, date: '2026-10-10' }],
  goals: { level: 'bachelor' }, extra: { citizenship: 'UZ', parents: 'same', interview: [], levels: { en: 4 }, ready: ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert'] },
});
const all = findAll(catalog, p, NOW);
const look = (f: Partial<Filter>, from = all) => universitiesFor(from, { ...NO_FILTER, ...f });
const slugs = (list: { university: { slug: string } }[]) => list.map((u) => u.university.slug).sort();
/** A programme that stands as told, at institution `id`. */
const made = (id: number, group: Found['group'], steps: { kind: string; day?: string }[] = [], level = 'bachelor'): Found =>
  ({ group, steps, checks: [], program: { level, fields: ['it'] }, university: { id, country: id > 10 ? 'IT' : 'KR', name: `U${id}` } }) as unknown as Found;

describe('how an institution stands', () => {
  it('has five honest states: only A can be applied to now, and only the days make somebody wait', () => {
    expect(standingOf(made(1, 'a', [{ kind: 'apply' }]))).toBe('now');
    expect(standingOf(made(1, 'b', [{ kind: 'apply' }]))).toBe('condition');
    expect(standingOf(made(1, 'c', [{ kind: 'wait', day: '2027-04-13' }]))).toBe('waiting');
    expect(standingOf(made(1, 'c', [{ kind: 'next_round' }]))).toBe('waiting');
    // One more thing that is missing, or that nobody has told, and it is no longer only the days.
    for (const kind of ['tell', 'certificate', 'ask_them', 'read']) expect(standingOf(made(1, 'c', [{ kind }, { kind: 'wait' }])), kind).toBe('missing');
    // What is not possible never waits for anything, whatever its steps say.
    expect(standingOf(made(1, 'no', []))).toBe('no');
    // What the next intake asks for is not published: that this person met the last one is not «fits».
    const last = { ...made(1, 'c', [{ kind: 'next_round' }]), checks: [{ key: 'grade', state: 'ask', why: 'last', proof: { term: '2026-09' } }, { key: 'window', state: 'ask', why: 'no_dates' }] } as unknown as Found;
    expect(standingOf(last)).toBe('missing');
    for (const x of all) if (standingOf(x) === 'now') expect(x.checks.every((c) => c.soft || c.state === 'met')).toBe(true);
  });
  it('counts once, under its best state, with the other programmes beside it', () => {
    const list = [made(1, 'c', [{ kind: 'tell' }]), made(1, 'b'), made(2, 'no'), made(2, 'c', [{ kind: 'tell' }]), made(1, 'a'), made(3, 'c', [{ kind: 'next_round' }]), made(4, 'c', [{ kind: 'wait', day: '2027-03-01' }])];
    const got = universitiesOf(list);
    expect(got.map((u) => [u.university.id, u.standing, u.more.length])).toEqual([[1, 'now', 2], [4, 'waiting', 0], [3, 'waiting', 0], [2, 'missing', 1]]);
    expect(got[0].more.map((x) => x.group)).toEqual(['b', 'c']);
    expect(got[3].best.group).toBe('c');
    expect(tallyOf(got)).toEqual({ now: 1, condition: 0, waiting: 2, missing: 1, no: 0 });
    expect(firstDay(got)).toBe('2027-03-01');
  });
  it('and nothing is lost or counted twice in the whole catalog', () => {
    const list = look({});
    expect(new Set(slugs(list)).size).toBe(list.length);
    expect(list.reduce((n, u) => n + 1 + u.more.length, 0)).toBe(all.length);
    for (const u of list) for (const x of u.more) expect(STANDINGS.indexOf(standingOf(x))).toBeGreaterThanOrEqual(STANDINGS.indexOf(u.standing));
  });
});

describe('by country', () => {
  it('every country has its number, also one with nothing; the states add up', () => {
    const list = look(wishesOf(p));
    const by = countriesOf(list, ['DE', 'IT', 'KR', 'JP']);
    expect(by.reduce((n, k) => n + k.n, 0)).toBe(list.length);
    for (const k of by) expect(STANDINGS.reduce((n, s) => n + k.by[s], 0)).toBe(k.n);
    expect(by.at(-1)).toEqual({ code: 'JP', n: 0, by: { now: 0, condition: 0, waiting: 0, missing: 0, no: 0 } });
    expect(by.map((k) => k.by.now)).toEqual(by.map((k) => k.by.now).sort((a, b) => b - a));
    expect(by[0].by.now).toBeGreaterThan(0);
  });
  it('counts only those with a programme for the field and the level', () => {
    const f = { ...NO_FILTER, levels: ['bachelor' as const], fields: ['it' as const] };
    const list = look(f);
    expect(list.length).toBeGreaterThan(0);
    expect(slugs(list)).toEqual([...new Set(all.filter((x) => x.program.level === 'bachelor' && x.program.fields.includes('it')).map((x) => x.university.slug))].sort());
  });
  it('a language course and a foundation year are found for every field, when that is the level', () => {
    for (const level of ['language', 'foundation'] as const) {
      const without = look({ levels: [level] });
      expect(without.length, level).toBeGreaterThan(0);
      expect(slugs(look({ levels: [level], fields: ['law'] })), level).toEqual(slugs(without));
    }
  });
  it('but without a level they do not answer the question where one can study a field', () => {
    const course = [made(1, 'a', [], 'language'), made(1, 'c', [{ kind: 'tell' }]), made(2, 'a', [], 'foundation')];
    const it_ = { levels: [], fields: ['it' as const] };
    expect(universitiesOf(course, it_).map((u) => [u.university.id, u.standing, u.more.length])).toEqual([[1, 'missing', 1]]);
    expect(universitiesOf(course).map((u) => u.standing)).toEqual(['now', 'now']);
    // The same with a course among several levels; whoever looks for nothing but courses gets them.
    expect(universitiesOf(course, { ...it_, levels: ['bachelor', 'language'] }).map((u) => u.standing)).toEqual(['missing']);
    expect(universitiesOf(course, { ...it_, levels: ['language', 'foundation'] }).map((u) => u.standing)).toEqual(['now', 'now']);
    // Who has only such a course is not lost: it stands apart.
    expect(coursesOf(course, it_).map((u) => [u.university.id, u.more.length])).toEqual([[2, 0]]);
    expect(coursesOf(course, { levels: [], fields: [] })).toEqual([]);
  });
  it('what only the budget keeps away is told apart from what there is not', () => {
    const f: Filter = { ...NO_FILTER, levels: ['bachelor'], fields: ['it'] };
    expect(othersOf(f)).toEqual([]);
    expect(hiddenOf(all, f)).toEqual([]);
    const poor = { ...f, price: 1 };
    const hidden = hiddenOf(all, poor);
    expect(slugs([...universitiesFor(all, poor), ...hidden])).toEqual(slugs(look(f)));
    expect(hidden.length).toBeGreaterThan(0);
    const unknown = hidden.filter((u) => [u.best, ...u.more].every((x) => !x.price)).length;
    expect(unpricedOf(all, poor, hidden)).toBe(unknown);
    const none = all.map((x) => ({ ...x, price: null }));
    expect(unpricedOf(none, poor, hiddenOf(none, poor))).toBe(look(f).length);
  });
  it('a condition that only they can answer is found, the nearest first', () => {
    const list = conditional(all);
    expect(list.every((x) => x.checks.some((c) => c.why === 'note'))).toBe(true);
    expect(list.map((x) => x.steps.length)).toEqual(list.map((x) => x.steps.length).sort((a, b) => a - b));
  });
  it('somebody who has answered nothing can apply nowhere yet', () => {
    const list = look({}, findAll(catalog, emptyProfile(), NOW));
    expect(list.length).toBe(catalog.universities.length);
    expect(tallyOf(list)).toEqual({ now: 0, condition: 0, waiting: 0, missing: list.length, no: 0 });
  });
  it('one letter shows the institutions that have such a programme', () => {
    const { groups } = results(all, NO_FILTER);
    const list = universitiesOf(groups.c);
    expect(list.reduce((n, u) => n + 1 + u.more.length, 0)).toBe(groups.c.length);
    expect(list.every((u) => u.best.group === 'c')).toBe(true);
  });
});

describe('the list of institutions', () => {
  it('in another order goes by what stands in each line, and what has no such value comes last', () => {
    const list = look({});
    expect(universitiesIn(list, '')).toBe(list);
    const prices = universitiesIn(list, 'price').map((u) => u.best.price?.min ?? Infinity);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    // «Closing soonest»: what only opens later closes for nobody yet.
    const open = universitiesIn(list, 'date').map((u) => u.best.checks.some((c) => c.why === 'open') && u.best.days !== null);
    expect(open.indexOf(false)).toBe(open.filter(Boolean).length);
  });
  it('a country has an address of its own, with everything else that is chosen', () => {
    const wishes: Filter = { ...NO_FILTER, levels: ['bachelor'], fields: ['it'] };
    const to = (countries: Filter['countries'], from = wishes) => hrefOf({ f: { ...from, countries }, saved: false, unlock: null }, wishes);
    expect(to(['KR'])).toBe('/study?countries=KR&levels=bachelor&fields=it');
    expect(to([])).toBe('/study');
    expect(viewOf(new URL(to(['KR']), 'http://app').searchParams, wishes).f).toEqual({ ...wishes, countries: ['KR'] });
    expect(hrefOf({ f: { ...wishes, countries: ['IT'] }, saved: false, unlock: null }, wishes, 'price')).toBe('/study?countries=IT&levels=bachelor&fields=it&sort=price');
    // All countries are a wish taken off, if there was one.
    expect(hrefOf({ f: NO_FILTER, saved: false, unlock: null }, { ...NO_FILTER, countries: ['KR'] })).toBe('/study?all=1');
  });
});
