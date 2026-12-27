// The whole way for one person, asked of the facts in catalog/drafts as they would be if every row of them were confirmed.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { readDraft } from '../src/shared/facts';
import { findAll } from '../src/shared/find';
import { sealOf, type Check } from '../src/shared/judge';
import type { Level } from '../src/shared/names';
import { placeOf } from '../src/shared/ranking.ts';
import { cleanProfile, type Profile } from '../src/shared/profile';
import { briefOf, compile } from '../src/shared/publish';
import type { Catalog, CatalogUniversity } from '../src/shared/types';
import { decisive, onCondition, readingOf, WAY_GROUPS, waysFor, type LevelWays, type Reading, type UniversityWay, type Way, type WayStep } from '../src/shared/ways';
import { demoCatalog, recordOf } from './demo';
import { NOW } from './people';
import { sure } from './sample';

// The whole catalogue is judged again for every result a way names: that takes seconds on a slow computer.
vi.setConfig({ testTimeout: 60_000 });

const folder = (code: string) => new URL(`../catalog/drafts/${code}/`, import.meta.url);
const universities = ['de', 'it', 'kr'].flatMap((code) =>
  readdirSync(folder(code)).filter((f) => f !== 'country.json').map((f) => compile(recordOf(readDraft(JSON.parse(readFileSync(new URL(f, folder(code)), 'utf8'))).draft))),
  // As the preview of our staff does it: the recognition is entered last, and no draft of Germany names it yet.
).map((u, n): CatalogUniversity => ({ ...u, id: n + 1, accreditations: u.accreditations.some((a) => a.proof.state === 'confirmed') ? u.accreditations : [{ body: '', proof: sure(-1) }] }));
const real: Catalog = { ...demoCatalog(), universities };

const ask = (p: unknown, c = real) => waysFor(c, cleanProfile(p), NOW);
const at = (list: LevelWays[], level: Level) => list.find((l) => l.level === level)!;
const flat = (list: UniversityWay[]): Reading[] => list.flatMap((u) => [u.best, ...u.more]);
const readings = (l: LevelWays) => WAY_GROUPS.flatMap((g) => flat(l.groups[g]));
const exam = (w: Way): Check | undefined => w.steps.find((s): s is WayStep & { kind: 'certificate' } => s.kind === 'certificate')?.check;
const end = (w: Way) => w.steps.at(-1) as WayStep & { kind: 'enter' };
const kinds = (w: Way) => w.steps.map((s) => s.kind);

const bachelor = { degree: 'bachelor', finished: true };
const PEOPLE = {
  'IELTS 5, a finished bachelor': { uni: bachelor, certs: [{ test: 'ielts', score: 5 }] },
  'a school leaver with IELTS 6': { school: { kind: 'school', finished: true }, certs: [{ test: 'ielts', score: 6 }] },
  'no certificate at all': { school: { finished: true }, no_certs: true },
  'TOPIK 3': { school: { finished: true }, certs: [{ test: 'topik', score: 3 }] },
  'a doctoral applicant with IELTS 7.5': { uni: { degree: 'master', finished: true }, certs: [{ test: 'ielts', score: 7.5 }], goals: { level: 'phd' } },
  'nothing told': {},
  'a school leaver who has told a lot, with little money': {
    person: { birth_date: '2008-03-01' }, school: { kind: 'school', finished: true, end_year: 2026, grade: 4.4 }, certs: [{ test: 'ielts', score: 5, date: '2026-09-12' }],
    extra: { citizenship: 'UZ', parents: 'same', levels: { en: 3 }, interview: [], studied_in: 'uz', savings: 3000, ready: ['passport', 'photo', 'school_diploma', 'school_transcript'] },
  },
};
const NAMES = Object.keys(PEOPLE) as (keyof typeof PEOPLE)[];

describe('whatever somebody has told', () => {
  it.each(NAMES)('every programme stands in one place, and no group says more than the judge: %s', (name) => {
    const p = cleanProfile(PEOPLE[name]);
    const all = findAll(real, p, NOW);
    const levels = waysFor(real, p, NOW);
    expect(levels.map((l) => l.level).sort()).toEqual([...new Set(all.map((x) => x.program.level))].sort());
    for (const l of levels) {
      const list = readings(l);
      expect(list).toHaveLength(all.filter((x) => x.program.level === l.level).length);
      expect(new Set(list.map((r) => r.found.base)).size).toBe(list.length);
      expect(l.universities).toBe(new Set(list.map((r) => r.found.university.id)).size);
      expect(l.open).toBe(list.some((r) => r.found.group !== 'no'));
      for (const g of WAY_GROUPS) for (const u of l.groups[g]) expect(u.best.group).toBe(g);
      for (const r of list) {
        const open = r.found.checks.filter((c) => !c.soft && c.state !== 'met' && c.state !== 'way');
        expect(r.group === 'no').toBe(r.found.group === 'no');
        if (r.group === 'now') expect([r.found.group, open]).toEqual([expect.stringMatching(/^[ab]$/), []]);
        if (r.group === 'answers') expect(open.length > 0 && open.every((c) => c.state === 'ask' && (!!c.question || ['note', 'cert_course', 'onsite'].includes(c.why)))).toBe(true);
        if (r.group === 'waiting') expect(open.some((c) => c.state === 'lack' && c.key !== 'window')).toBe(false);
        if (r.group === 'step') expect(r.lacks).toHaveLength(1);
        if (r.group === 'more') expect(r.lacks.length).toBeGreaterThan(1);
        if (r.group === 'no') expect(r.never.length).toBeGreaterThan(0);
        // What is missing by the judge is named here.
        const missing = open.filter((c) => c.state === 'lack' && c.key !== 'window');
        if (r.found.group === 'c') expect(new Set(r.lacks.flatMap((s) => s.checks))).toEqual(new Set(missing));
      }
    }
  });

  it.each(NAMES)('each step of a way is carried by a programme or an exam of the catalogue: %s', (name) => {
    for (const l of ask(PEOPLE[name])) for (const w of l.ways) {
      expect(end(w)).toMatchObject({ kind: 'enter', level: l.level });
      expect(w.steps.length).toBeGreaterThan(1);
      expect(flat(end(w).at)).toHaveLength(w.programs);
      expect(w.programs).toBeGreaterThan(0);
      expect(w.last).toBeLessThanOrEqual(w.programs);
      for (const s of w.steps) {
        if (s.kind === 'certificate') { expect(s.check.need! > (s.check.have ?? -1) || s.check.why !== 'cert_low').toBe(true); continue; }
        expect(s.at.length).toBeGreaterThan(0);
        for (const r of flat(s.at)) {
          expect(r.group).not.toBe('no');
          expect(r.found.program.level).toBe(s.kind === 'course' ? 'language' : s.kind === 'foundation' ? 'foundation' : s.level);
          if (s.kind === 'course') expect(r.found.program.teach).toContain(s.lang);
          if (s.kind === 'course' || s.kind === 'foundation') expect(r.lacks).toEqual([]);
        }
      }
      // A course that stands for the certificate does so only at its own institution.
      const own = w.steps.find((s) => (s.kind === 'course' && !s.optional) || s.kind === 'foundation');
      if (own && 'at' in own) expect(new Set([...own.at, ...end(w).at].map((u) => u.university.slug)).size).toBe(1);
    }
  });

  it.each(NAMES)('with the certificate a way names the judge finds nothing missing at its end: %s', (name) => {
    const p = cleanProfile(PEOPLE[name]);
    const ways = waysFor(real, p, NOW).flatMap((l) => l.ways).filter((w) => exam(w) && !kinds(w).includes('degree'));
    /** Several levels name the same result: the judge is asked once for each. */
    const asked = new Map<string, Map<unknown, Reading>>();
    const missing = ways.flatMap((w) => {
      const { test, need, parts } = exam(w)!;
      const key = JSON.stringify([test, need, parts]);
      if (!asked.has(key)) {
        const better: Profile = { ...p, no_certs: false, certs: [...p.certs.filter((c) => c.test !== test), { test: test!, score: need!, ...(parts ? { sections: parts } : {}), date: '2026-12-01', number: '' }] };
        asked.set(key, new Map(findAll(real, better, NOW).map((x) => [x.base, readingOf(x)])));
      }
      return flat(end(w).at).flatMap((r) => asked.get(key)!.get(r.found.base)!.lacks.map((l) => [key, r.found.university.slug, r.found.program.code, l.kind]));
    });
    expect(missing).toEqual([]);
  });
});

describe('IELTS 5 and a finished bachelor', () => {
  const levels = ask(PEOPLE['IELTS 5, a finished bachelor']);
  const master = at(levels, 'master');
  it("the master's comes first, a bachelor's again is open too, and a doctorate mostly is not", () => {
    expect(levels[0]).toBe(master);
    expect(levels.slice(0, 2).map((l) => [l.level, l.open])).toEqual([['master', true], ['bachelor', true]]);
    expect(at(levels, 'phd').closed[0].check).toMatchObject({ key: 'education', why: 'degree_first', degree: 'master' });
  });
  it('what is missing is not in one heap with what is not told', () => {
    for (const g of ['answers', 'waiting', 'step'] as const) expect(master.groups[g].length).toBeGreaterThan(0);
    expect(master.groups.no).toEqual([]);
    // Nothing is called possible today while answers are open.
    expect(master.groups.now).toEqual([]);
    for (const r of flat(master.groups.step).filter((x) => x.lacks[0]?.kind === 'certificate' && x.exam?.test === 'ielts')) expect(r.exam!.need).toBeGreaterThan(5);
  });
  it('a better IELTS is the first way, the smallest step before the greater, each opening more', () => {
    const ielts = master.ways.filter((w) => exam(w)?.have !== undefined);
    expect(master.ways.slice(0, ielts.length)).toEqual(ielts);
    expect(exam(ielts[0])).toMatchObject({ test: 'ielts', have: 5, need: 5.5 });
    const whole = ielts.filter((w) => !exam(w)!.parts).map((w) => w.programs);
    expect(whole).toEqual([...new Set(whole)].sort((a, b) => a - b));
    // Each score stands there once.
    const scores = ielts.map((w) => JSON.stringify([exam(w)!.need, exam(w)!.parts]));
    expect(new Set(scores).size).toBe(scores.length);
  });
  it("a language course and then the master's of the same institution is one of the ways", () => {
    expect(master.ways.some((w) => kinds(w).join() === 'course,enter')).toBe(true);
  });
  it("the doctorate is reached through a master's", () => {
    const way = at(levels, 'phd').ways.find((w) => kinds(w).join() === 'degree,enter')!;
    expect(way.steps[0]).toMatchObject({ kind: 'degree', level: 'master' });
  });
  it('three questions at most, those that decide most, and none that was answered with «I do not know»', () => {
    const p = cleanProfile(PEOPLE['IELTS 5, a finished bachelor']);
    const three = decisive([master], p);
    expect(three).toHaveLength(3);
    expect(three.map((q) => q.programs)).toEqual(three.map((q) => q.programs).sort((a, b) => b - a));
    expect(three[0].programs).toBe(flat([...master.groups.answers, ...master.groups.waiting, ...master.groups.step]).filter((r) => !r.lacks.length && r.asks.includes(three[0].question)).length);
    const unsure = { ...p, extra: { ...p.extra, unsure: [three[0].question] } };
    expect(decisive([master], unsure).map((q) => q.question)).not.toContain(three[0].question);
  });
});

describe('the others', () => {
  it('a school leaver with IELTS 6: the bachelor first, and a master only through it', () => {
    const levels = ask(PEOPLE['a school leaver with IELTS 6']);
    expect([levels[0].level, levels[0].open]).toEqual(['bachelor', true]);
    expect(levels[0].groups.answers.length).toBeGreaterThan(0);
    const master = at(levels, 'master');
    expect([master.open, master.groups.no.length]).toEqual([false, master.universities]);
    expect(master.ways.length).toBeGreaterThan(0);
    for (const w of master.ways) {
      expect(w.steps[0]).toMatchObject({ kind: 'degree', level: 'bachelor' });
      // The IELTS of today will have run out by then.
      if (exam(w)) expect(exam(w)!.have).toBeUndefined();
    }
    expect(at(levels, 'phd').ways[0].steps.map((s) => ('level' in s ? s.level : s.kind)).slice(0, 2)).toEqual(['bachelor', 'master']);
  });
  it('no certificate: what needs one is a step, and the way names the exam', () => {
    const levels = ask(PEOPLE['no certificate at all']);
    const { groups, ways } = levels[0];
    expect(flat(groups.step).some((r) => r.lacks[0]?.kind === 'certificate')).toBe(true);
    expect(ways.some((w) => exam(w)?.test === 'ielts')).toBe(true);
    expect(ways.some((w) => exam(w)?.test === 'topik' && w.steps[0].kind === 'course' && w.steps[0].optional)).toBe(true);
    expect(ways.every((w) => exam(w)?.have === undefined)).toBe(true);
    expect(at(levels, 'language').groups.answers.length + at(levels, 'language').groups.waiting.length).toBeGreaterThan(0);
  });
  it('TOPIK 3: Korean programmes only wait for answers, and TOPIK 4 is the next step', () => {
    const [first] = ask(PEOPLE['TOPIK 3']);
    expect(flat(first.groups.answers).some((r) => r.found.university.country === 'KR' && r.found.program.teach.includes('ko'))).toBe(true);
    expect(exam(first.ways[0])).toMatchObject({ test: 'topik', have: 3, need: 4 });
    // What only the last intake is known to have asked for is told apart.
    expect(first.ways.some((w) => w.last > 0)).toBe(true);
  });
  it('a doctoral applicant with IELTS 7.5: nothing is closed for want of a degree, and no better IELTS is asked for', () => {
    const [phd] = ask(PEOPLE['a doctoral applicant with IELTS 7.5']);
    expect([phd.level, phd.open]).toEqual(['phd', true]);
    expect(phd.closed.some((c) => c.check.why === 'degree_first')).toBe(false);
    expect(phd.groups.answers.length).toBeGreaterThan(0);
    expect(phd.ways.some((w) => exam(w)?.test === 'ielts')).toBe(false);
  });
  it('little money and a low score are two steps, not one', () => {
    const [first] = ask(PEOPLE['a school leaver who has told a lot, with little money']);
    const two = readings(first).filter((r) => r.group === 'more');
    expect(two.some((r) => r.lacks.some((s) => s.kind === 'funds') && r.lacks.some((s) => s.kind !== 'funds'))).toBe(true);
    const later = new Set(first.ways.flatMap((w) => flat(end(w).at)).map((r) => r.found.base));
    expect(two.filter((r) => r.lacks.some((s) => s.kind === 'funds')).some((r) => later.has(r.found.base))).toBe(false);
  });
});

describe('order and wishes', () => {
  it('inside a group the ranking decides where one is known, then the closing day', () => {
    const p = PEOPLE['IELTS 5, a finished bachelor'];
    const step = at(ask(p), 'master').groups.step;
    const places = step.map((u) => placeOf(u.university));
    expect(places.filter(Number.isFinite).length).toBeGreaterThan(1);
    expect(places).toEqual([...places].sort((a, b) => (a === b ? 0 : a - b)));
    const days = step.filter((u) => placeOf(u.university) === Infinity).map((u) => u.best.found.days ?? 9999);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });
  it('of one institution the programme in the field they have studied is named, where nothing is known to be missing in either', () => {
    const p = { uni: { ...bachelor, major: 'informatika', end_year: 2025 }, certs: [{ test: 'ielts', score: 6.5, date: '2026-09-12' }], extra: { citizenship: 'UZ' }, goals: { countries: ['DE'] } };
    const leipzig = (q: unknown) => WAY_GROUPS.flatMap((g) => at(ask(q), 'master').groups[g]).find((u) => u.university.slug === 'uni-leipzig')!;
    const { best, more } = leipzig(p);
    const clear = ['answers', 'waiting'];
    expect(clear).toContain(best.group);
    expect(more.some((r) => clear.includes(r.group) && !r.own)).toBe(true);
    expect([best.own, best.found.program.fields.includes('it')]).toEqual([true, true]);
    expect(leipzig({ ...p, uni: bachelor }).more.some((r) => r.own)).toBe(false);
    // Another bachelor's may be in any field.
    expect(readings(at(ask(p), 'bachelor')).some((r) => r.own)).toBe(false);
  });
  it('only the wanted countries and fields, and how many are left out for it', () => {
    const p = { ...PEOPLE['IELTS 5, a finished bachelor'], goals: { countries: ['DE'], fields: ['it'] } };
    const master = at(ask(p), 'master');
    expect(readings(master).every((r) => r.found.university.country === 'DE' && r.found.program.fields.includes('it'))).toBe(true);
    expect(master.universities + master.hidden).toBe(at(ask(PEOPLE['IELTS 5, a finished bachelor']), 'master').universities);
    for (const w of master.ways) for (const s of w.steps) if ('at' in s) expect(s.at.every((u) => u.university.country === 'DE')).toBe(true);
  });
  it('whoever has answered everything, the conditions in words too, reads where they can apply now', () => {
    const conditions = Object.fromEntries(universities.flatMap((u) => u.programs.flatMap((x) => [...x.needs, ...x.routes, ...Object.values(x.only ?? {}).flatMap((o) => [...(o?.needs ?? []), ...(o?.routes ?? [])])].flatMap((r) => (r.note ? [[sealOf(u.slug, r.note), true]] : [])))));
    const p = cleanProfile({
      person: { birth_date: '2003-03-01' }, school: { kind: 'school', finished: true, end_year: 2021, grade: 4.8 }, uni: { ...bachelor, end_year: 2025, grade: 92 },
      certs: [{ test: 'ielts', score: 7.5, sections: { listening: 7.5, reading: 7.5, writing: 7, speaking: 7 }, date: '2026-09-12' }],
      extra: { citizenship: 'UZ', parents: 'same', levels: { en: 5 }, interview: ['en'], studied_in: 'en', savings: 60000, work_years: 3, ready: ['passport', 'photo', 'school_diploma', 'school_transcript', 'uni_diploma', 'uni_transcript', 'cv', 'motivation', 'language_cert', 'recommendation'] },
    });
    const master = at(waysFor(real, { ...p, extra: { ...p.extra, conditions } }, NOW), 'master');
    expect(master.groups.now.length).toBeGreaterThan(0);
    expect(master.groups.answers.length).toBeLessThan(master.groups.now.length);
  });
  it('without a condition comes before with one, and nobody on a condition stands among those who meet everything', () => {
    const conditions = Object.fromEntries(universities.flatMap((u) => u.programs.flatMap((x) => [...x.needs, ...x.routes]).flatMap((r) => (r.note ? [[sealOf(u.slug, r.note), true]] : []))));
    const of = (certs: unknown[]) => waysFor(real, cleanProfile({
      person: { birth_date: '2006-03-01' }, school: { kind: 'school', finished: true, end_year: 2026, grade: 4.9 }, uni: { ...bachelor, end_year: 2025, grade: 92 }, certs,
      extra: { citizenship: 'UZ', parents: 'same', levels: { en: 5, ko: 4 }, interview: ['en', 'ko'], studied_in: 'en', savings: 60000, work_years: 3, conditions },
    }), NOW);
    const all = [...of([]), ...of([{ test: 'ielts', score: 7.5, sections: { listening: 7.5, reading: 7.5, writing: 7, speaking: 7 }, date: '2026-09-12' }])];
    const seen = { plain: 0, on: 0 };
    for (const { groups } of all) {
      const order = groups.now.map((u) => Number(onCondition(u.best)));
      expect(order).toEqual([...order].sort());
      for (const u of groups.now) {
        seen[onCondition(u.best) ? 'on' : 'plain']++;
        if (onCondition(u.best)) expect(u.more.every((r) => r.group !== 'now' || onCondition(r))).toBe(true);
        // «You meet all official requirements» stands over these: the judge has to say the same.
        else expect([u.best.found.group, u.best.found.checks.filter((c) => !c.soft && c.state !== 'met')]).toEqual(['a', []]);
      }
    }
    expect(seen.plain).toBeGreaterThan(0);
    expect(seen.on).toBeGreaterThan(0);
  });
  it('no certificate only if a professor confirms it: the page is quoted, and the certificate that is needed otherwise is named', () => {
    const p = { uni: bachelor, certs: [{ test: 'ielts', score: 5, date: '2026-09-12' }] };
    for (const c of [real, { ...real, universities: universities.map((u) => ({ ...briefOf(u), id: u.id })) }]) {
      const list = readings(at(ask(p, c), 'master')).filter((r) => r.found.university.slug === 'chonnam' && r.remark);
      expect(list.length).toBeGreaterThan(0);
      for (const r of list) expect([r.remark!.en, onCondition(r)]).toEqual([expect.stringMatching(/if a professor/), true]);
      expect(list.some((r) => r.exam?.test === 'ielts' && r.exam.have === 5 && r.exam.need === 5.5)).toBe(true);
    }
  });
  it('an MBA that counts work after the degree is not open to three years of any work', () => {
    const mba = (extra: object) => readings(at(ask({ uni: { ...bachelor, end_year: 2026 }, extra }), 'master')).filter((r) => r.found.university.slug === 'constructor' && r.found.program.needs.some((n) => n.kind === 'work'));
    expect(mba({ work_years: 3 }).length).toBeGreaterThan(0);
    for (const r of mba({ work_years: 3 })) expect([r.group === 'now', r.reads.some((c) => c.key === 'work')]).toEqual([false, true]);
  });
  it('the short form of the lists leads to the same', () => {
    const short = { ...real, universities: universities.map((u) => ({ ...briefOf(u), id: u.id })) };
    const look = (list: LevelWays[]) => list.map((l) => [l.level, WAY_GROUPS.map((g) => l.groups[g].map((u) => [u.university.slug, u.best.found.program.code, u.best.remark, u.best.exam?.need, u.best.reads.length])), l.questions, l.ways.map((w) => [kinds(w), w.programs, w.last])]);
    for (const name of NAMES) expect(look(ask(PEOPLE[name], short))).toEqual(look(ask(PEOPLE[name])));
  });
});
