// The seven people of the module's description, against invented institutions (/demo). For each of
// them: nothing stands in group a that they cannot apply for today, there is at least one clear next
// step, and every requirement leads to an official page.
import { describe, expect, it } from 'vitest';
import type { RouteKind } from '../src/shared/catalog';
import { findAll, relax, results, unlocks, wishesOf, type Found } from '../src/shared/find';
import type { Check, Step } from '../src/shared/judge';
import { TESTS } from '../src/shared/names';
import { cleanProfile, type Profile } from '../src/shared/profile';
import { demoCatalog } from './demo';

const NOW = new Date('2026-12-22T06:00:00Z');
const catalog = demoCatalog();
const pupil = { kind: 'school', end_year: 2026, finished: true, grade: 4.4, scale: '5' };
const graduate = { degree: 'bachelor', end_year: 2025, finished: true, grade: 82, scale: '100' };
const PAPERS = ['passport', 'photo', 'school_diploma', 'school_transcript', 'uni_diploma', 'uni_transcript', 'cv', 'motivation', 'language_cert'];
const person = (o: { school?: object; uni?: object; certs?: object[]; goals: object; extra?: object }): Profile =>
  cleanProfile({
    school: { ...pupil, ...o.school }, ...(o.uni ? { uni: o.uni } : {}), certs: o.certs ?? [], no_certs: !o.certs?.length, goals: o.goals,
    extra: { citizenship: 'UZ', parents: 'same', interview: [], ready: PAPERS, ...o.extra },
  });

const PEOPLE: Record<string, Profile> = {
  '1. IELTS 6.5, bachelor, Korea': person({ certs: [{ test: 'ielts', score: 6.5, date: '2026-09-12' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 4 } } }),
  '2. IELTS 5.0, bachelor, Korea': person({ certs: [{ test: 'ielts', score: 5, date: '2026-09-12' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 3 } } }),
  "3. IELTS 4.5, master's, Italy": person({ uni: graduate, certs: [{ test: 'ielts', score: 4.5, date: '2026-09-12' }], goals: { level: 'master', countries: ['IT'] }, extra: { levels: { en: 3 }, studied_in: 'uz', interview: ['en'] } }),
  '4. no certificate, says B1, ready for an interview': person({ goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 3 }, interview: ['en'] } }),
  '5. no English, TOPIK 3': person({ certs: [{ test: 'topik', score: 3, date: '2026-10-18' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { ko: 3, en: 0 } } }),
  '6. no language papers at all, little money': person({ goals: { level: '', countries: ['KR'], budget: 1500 }, extra: { levels: { en: 0, ko: 0 } } }),
  '7. IELTS run out': person({ certs: [{ test: 'ielts', score: 7, date: '2024-06-01' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 5 } } }),
};
const look = (name: string) => {
  const p = PEOPLE[name];
  const all = findAll(catalog, p, NOW);
  return { p, all, wish: wishesOf(p), ...results(all, wishesOf(p)) };
};
const names = Object.keys(PEOPLE);
const at = (list: Found[]) => list.map((x) => `${x.university.slug}/${x.program.code}`).sort();
const step = (x: Found): Step => x.steps[0];

/** Written apart from the rules and in another way: what the rows of the page and the answers say together. */
function cannot(x: Found, p: Profile): string[] {
  const out: string[] = [];
  const program = x.base;
  const own = p.certs.filter((c) => c.date > '2024-12-22');
  const shows = (r: (typeof program.routes)[number]) =>
    r.kind === 'none' || (r.kind === 'moi' && p.extra.studied_in === r.lang) || (r.kind === 'certificate' && own.some((c) => c.test === r.test && c.score >= r.min!));
  if (!program.routes.some(shows)) out.push('language');
  if (!program.intakes.some((i) => i.open! <= '2026-12-22' && i.close! >= '2026-12-22')) out.push('window');
  const degree = p.uni?.finished ? 'bachelor' : 'school';
  for (const n of program.needs) {
    if (n.kind === 'education' && n.value!.need === 'bachelor' && degree !== 'bachelor') out.push('education');
    if (n.kind === 'education' && n.value!.rule === 'foundation' && degree === 'school') out.push('foundation');
    if (n.kind === 'years') out.push('years');
  }
  if (x.program.level === 'master' && degree !== 'bachelor') out.push('education');
  return out;
}

describe('everybody finds a way', () => {
  it.each(names)('%s: nobody is told they can apply where they cannot', (name) => {
    const { p, all } = look(name);
    for (const x of all) if (x.group === 'a') expect(cannot(x, p), `${x.university.slug}/${x.program.code}`).toEqual([]);
  });

  it.each(names)('%s: there is a clear next step', (name) => {
    const { groups, all, wish } = look(name);
    const shown = [...groups.a, ...groups.b, ...groups.c];
    // Where the own wishes leave nothing, the answer says which one keeps how many away.
    const list = shown.length ? shown : [...all].filter((x) => x.group !== 'no');
    if (!shown.length) expect(relax(all, wish).length).toBeGreaterThan(0);
    expect(list.length).toBeGreaterThan(0);
    for (const x of all) expect(x.steps.length, `${x.university.slug}/${x.program.code}`).toBeGreaterThan(0);
    const first = step(list[0]);
    // A step that asks for a result says which one and how high it has to be, one that waits says until when.
    if (first.kind === 'certificate') expect(first.checks[0]).toMatchObject({ test: expect.any(String), need: expect.any(Number) });
    if (first.kind === 'wait') expect(first.day).toMatch(/^20\d\d-/);
    if (first.kind === 'tell') expect(first.question).toBeTruthy();
    if (first.kind === 'papers') expect(first.docs!.length).toBeGreaterThan(0);
  });

  it.each(names)('%s: each requirement leads to an official page', (name) => {
    const { all } = look(name);
    const linked = (x: Found, c: Check) => {
      const s = c.proof && x.university.sources[c.proof.src];
      expect(s, `${x.university.slug}/${x.program.code}: ${c.key}`).toBeTruthy();
      expect(s!.url).toMatch(/^https:\/\//);
      expect(['official', 'register', 'portal']).toContain(s!.kind);
    };
    for (const x of all) for (const c of x.checks) for (const one of c.ways ?? [c]) linked(x, one);
  });
});

describe('who ends up where', () => {
  it('1: the English track and the college are open now, with the papers in hand', () => {
    const { groups } = look(names[0]);
    expect(at(groups.a)).toEqual(['demo-haedong/bachelor-hospitality', 'demo-hangang/bachelor-en']);
    expect(groups.a.every((x) => step(x).kind === 'apply')).toBe(true);
  });

  it('2: an IELTS of 5.0 opens what asks for 5.0; where 5.5 is asked it says so, and what the half point opens', () => {
    const { groups, all, wish } = look(names[1]);
    expect(at(groups.a)).toEqual(['demo-haedong/bachelor-hospitality']);
    const en = [...groups.b, ...groups.c].find((x) => x.program.code === 'bachelor-en')!;
    expect(en.group).toBe('c');
    expect(step(en)).toMatchObject({ kind: 'certificate', checks: [{ why: 'cert_low', test: 'ielts', need: 5.5, have: 5 }] });
    expect(unlocks(groups.c).find((u) => u.test === 'ielts')).toMatchObject({ min: 5.5, count: 1 });
    // The Korean track is open by way of the language course of the same university.
    expect(groups.b.find((x) => x.program.code === 'bachelor-ko')).toMatchObject({ via: 'course' });
    expect(relax(all, wish)).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'levels' })]));
  });

  it('3: 4.5 is not enough for the master, an interview is a way', () => {
    const { groups } = look(names[2]);
    expect(groups.a).toEqual([]);
    expect(at(groups.b)).toEqual(['demo-valfiorita/master-data']);
    expect(groups.b[0].via).toBe('interview');
    const { ways } = groups.b[0].checks.find((c) => c.key === 'language')!;
    expect(ways!.map((w) => [w.route, w.state])).toEqual([['interview', 'way'], ['certificate', 'lack'], ['moi', 'lack']]);
  });

  it('4: what somebody says of their own English is no score, but it opens the interview', () => {
    const { groups } = look(names[3]);
    expect(groups.a).toEqual([]);
    expect(groups.b.find((x) => x.program.code === 'bachelor-hospitality')).toMatchObject({ via: 'interview' });
  });

  it('5: TOPIK 3 opens the Korean track without a word of English', () => {
    const { groups } = look(names[4]);
    expect(at(groups.a)).toEqual(['demo-haedong/college-culinary', 'demo-hangang/bachelor-ko'].filter((x) => x !== 'demo-haedong/college-culinary'));
    // Any level wanted: then the two-year course, which asks for level 2, and the language course as well.
    const all = findAll(catalog, cleanProfile({ goals: { level: '', countries: ['KR'] } }, PEOPLE[names[4]]), NOW).filter((x) => x.group === 'a');
    expect(at(all)).toEqual(['demo-haedong/college-culinary', 'demo-hangang/bachelor-ko', 'demo-hangang/language-ko']);
  });

  it('6: without any language paper the language course is open, and it is said what the small budget keeps away', () => {
    const { groups, all, wish } = look(names[5]);
    expect([...groups.a, ...groups.b]).toEqual([]);
    const [first] = relax(all, wish);
    expect(first).toMatchObject({ key: 'price', a: 1 });
    const open = results(all, { ...wish, price: null }).groups;
    expect(at(open.a)).toEqual(['demo-hangang/language-ko']);
    expect(open.b.find((x) => x.program.code === 'college-culinary')).toMatchObject({ via: 'conditional' });
  });

  it('7: a certificate that has run out counts for nothing, and it says since when', () => {
    const { groups } = look(names[6]);
    expect(groups.a).toEqual([]);
    const en = groups.c.find((x) => x.program.code === 'bachelor-en')!;
    expect(step(en)).toMatchObject({ kind: 'certificate', checks: [{ why: 'cert_ended', test: 'ielts' }] });
    expect(en.checks.find((c) => c.key === 'language')!.day).toBe('2026-06-01');
  });

  it('where the page says nothing about the language, nobody is told that none is needed', () => {
    for (const name of names) {
      const x = findAll(catalog, PEOPLE[name], NOW).find((y) => y.program.code === 'bachelor-business')!;
      expect(x.group).not.toBe('a');
      expect(x.checks.find((c) => c.key === 'language')).toMatchObject({ state: 'ask', doubt: 'unsaid', route: 'any' });
    }
  });

  it('no gender, and nothing about chances, decides anything', () => {
    for (const name of names) {
      const seen = (gender: string) => findAll(catalog, cleanProfile({ person: { gender } }, PEOPLE[name]), NOW).map((x) => [x.program.code, x.group, x.steps.length]);
      expect(seen('f')).toEqual(seen('m'));
    }
  });

  it('each way there is in the invented data is one the rules know', () => {
    const kinds = new Set(catalog.universities.flatMap((u) => u.programs.flatMap((p) => p.routes.map((r) => r.kind))));
    expect([...kinds].sort()).toEqual((['any', 'certificate', 'conditional', 'interview', 'moi', 'none', 'own_exam'] satisfies (RouteKind | 'any')[]).sort());
    for (const u of catalog.universities) for (const p of u.programs) for (const r of p.routes) if (r.test) expect(TESTS[r.test]).toBeTruthy();
  });
});
