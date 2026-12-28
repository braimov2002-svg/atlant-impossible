import { describe, expect, it } from 'vitest';
import { activeKeys, findAll, NO_FILTER, openQuestions, relax, results, ripe, unlocks, wishesOf, type Filter, type Found } from '../src/shared/find';
import { cleanProfile, emptyProfile } from '../src/shared/profile';
import { demoCatalog } from './demo';

const NOW = new Date('2026-12-22T06:00:00Z');
const catalog = demoCatalog();
const p = cleanProfile({
  school: { kind: 'school', end_year: 2026, finished: true, grade: 4.4, scale: '5' }, certs: [{ test: 'ielts', score: 6, date: '2026-10-10' }],
  goals: { level: 'bachelor', countries: ['KR'], budget: 6000 }, extra: { citizenship: 'UZ', parents: 'same', interview: [], levels: { en: 4 }, ready: ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert'] },
});
const all = findAll(catalog, p, NOW);
const seen = (f: Partial<Filter>) => Object.values(results(all, { ...NO_FILTER, ...f }).groups).flat().map((x) => x.program.code).sort();

describe('the filters', () => {
  it('each does what it says', () => {
    expect(seen({})).toHaveLength(11);
    expect(seen({ countries: ['IT'] })).toEqual(['bachelor-economia', 'master-data']);
    expect(seen({ city: 'Busan' })).toEqual(['bachelor-hospitality', 'college-culinary']);
    expect(seen({ kind: 'public', levels: ['foundation'] })).toEqual(['foundation-t']);
    // What prepares for studies goes with every subject.
    expect(seen({ fields: ['engineering'] })).toEqual(['bachelor-maschinenbau', 'foundation-t', 'language-ko', 'master-en']);
    expect(seen({ teach: ['it'] })).toEqual(['bachelor-economia']);
    expect(seen({ ways: ['interview'] })).toEqual(['bachelor-hospitality', 'master-data']);
    expect(seen({ interview: true })).toEqual(['bachelor-hospitality', 'master-data']);
    expect(seen({ ielts: 5.5 })).toEqual(['bachelor-en', 'bachelor-hospitality', 'language-ko', 'master-data']);
    expect(seen({ ielts: 5 })).toEqual(['bachelor-hospitality', 'language-ko']);
    expect(seen({ rank: 500 })).toEqual(['bachelor-en', 'bachelor-ko', 'language-ko', 'master-en']);
    expect(seen({ fee: 0 })).toEqual(['bachelor-economia', 'bachelor-hospitality', 'college-culinary', 'foundation-t']);
    expect(seen({ fee: 50 })).toEqual(['bachelor-economia', 'bachelor-hospitality', 'college-culinary', 'foundation-t', 'language-ko', 'master-data']);
    // The other three cost nothing: whoever cannot pay needs no grant there.
    expect(seen({ grant: true })).toEqual(['bachelor-business', 'bachelor-hospitality', 'bachelor-ko', 'bachelor-maschinenbau', 'foundation-t', 'master-data']);
    expect(seen({ q: 'hanganskiy' })).toEqual([]);
    expect(seen({ q: 'ханган' })).toEqual(['bachelor-en', 'bachelor-ko', 'language-ko', 'master-en']);
    expect(seen({ term: '2027-09', countries: ['KR'] })).toEqual(['bachelor-en', 'bachelor-hospitality', 'bachelor-ko', 'master-en']);
  });
  it('"without IELTS" means that there is another way, and not that nothing is said', () => {
    const codes = seen({ no_ielts: true });
    expect(codes).toContain('bachelor-hospitality');
    expect(codes).not.toContain('bachelor-en');
    expect(codes).not.toContain('bachelor-business');
  });
  it('open now, and closing within a month', () => {
    expect(seen({ open: 'now', countries: ['KR'] })).toEqual(['bachelor-en', 'bachelor-hospitality', 'bachelor-ko', 'college-culinary', 'language-ko']);
    expect(seen({ open: 'month', countries: ['KR'] })).toEqual(['bachelor-en', 'bachelor-ko']);
  });
  it('the days left are those of the start they aim for, not of another that is open today', () => {
    const later = findAll(catalog, cleanProfile({ goals: { term: '2027-09' } }, p), NOW).filter((x) => x.open && x.checks.some((c) => c.why === 'opens'));
    expect(later.map((x) => [x.intake!.term, x.days! > 60])).toEqual(later.map(() => ['2027-09', true]));
    expect(later.length).toBeGreaterThan(0);
  });
  it('a price nobody has confirmed is not a low price', () => {
    const none = demoCatalog((t, r) => (t === 'tuition_fees' && r.kind === 'tuition' ? { state: 'draft' } : {}));
    expect(results(findAll(none, p, NOW), { ...NO_FILTER, price: 100_000 }).total).toBe(0);
    expect(seen({ price: 5000, countries: ['KR'] })).toEqual(['bachelor-hospitality', 'college-culinary', 'language-ko']);
  });
  it('the answers are the first filters', () => {
    expect(wishesOf(p)).toEqual({ ...NO_FILTER, countries: ['KR'], levels: ['bachelor'], price: 6000 });
    expect(activeKeys(wishesOf(p))).toEqual(['countries', 'levels', 'price']);
    expect(activeKeys(wishesOf(emptyProfile()))).toEqual([]);
  });
});

describe('nobody comes back with nothing', () => {
  it('says which filter keeps how many away, the most helpful first', () => {
    const wish = { ...wishesOf(p), price: 3000 };
    const { groups } = results(all, wish);
    expect([groups.a.length, groups.b.length]).toEqual([0, 0]);
    const list = relax(all, wish);
    // The third asks for Korean, of which nothing was said: a question, not something missing.
    expect(list[0]).toMatchObject({ key: 'price', a: 2, b: 0, c: 1 });
    // The numbers are those one gets when the filter is really taken off.
    for (const r of list) {
      const off = results(all, { ...wish, [r.key]: NO_FILTER[r.key] }).groups;
      expect([off.a.length - groups.a.length, off.b.length - groups.b.length, off.c.length - groups.c.length]).toEqual([r.a, r.b, r.c]);
    }
  });
  it('and what one certificate would open; the count is what really happens', () => {
    const none = cleanProfile({ certs: [], no_certs: true, extra: { levels: { en: 0, ko: 0, de: 0, it: 0 } }, goals: { level: '', countries: [] } }, p);
    const before = findAll(catalog, none, NOW);
    const list = unlocks(before);
    expect(list.length).toBeGreaterThan(0);
    for (const u of list) {
      const after = findAll(catalog, cleanProfile({ certs: [{ test: u.test, score: u.min, date: '2026-12-01' }] }, none), NOW);
      const opened = after.filter((x, n) => (x.group === 'a' || x.group === 'b') && before[n].group === 'c').length;
      expect(opened, `${u.test} ${u.min}`).toBeGreaterThanOrEqual(u.count);
    }
  });
  it('and how many fit where only their intake is not open, and when the first of them opens', () => {
    const on = (day: string) => findAll(catalog, p, new Date(`${day}T06:00:00Z`));
    const before = on('2027-03-01');
    const takes = (x: Found) => x.checks.some((c) => c.key === 'window' && c.state === 'met');
    const shut = before.filter((x) => x.group === 'c' && !takes(x));
    const { n, day } = ripe(shut)!;
    const then = on(day!);
    const opened = then.filter((x, i) => (x.group === 'a' || x.group === 'b') && shut.includes(before[i])).length;
    expect(opened).toBeGreaterThan(0);
    expect(opened).toBeLessThanOrEqual(n);
    // Beside one that is open, or where something is still to be done or answered, that comes first.
    expect(ripe([...shut, before.find(takes)!])).toBeNull();
    expect(ripe(findAll(catalog, emptyProfile(), NOW))).toBeNull();
  });
  it('and which answers are still missing', () => {
    const nobody = findAll(catalog, emptyProfile(), NOW);
    expect(nobody.every((x) => x.group === 'c')).toBe(true);
    const asked = openQuestions(nobody).map((q) => q.question);
    expect(asked).toEqual(expect.arrayContaining(['education', 'certs', 'citizenship']));
  });
});
