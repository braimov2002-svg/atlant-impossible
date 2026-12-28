// The whole way for one person, asked of the facts in catalog/drafts as they would be if every row of them were confirmed.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { isMarked } from '../src/shared/catalog';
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
import { cert, intake, program, sure, university } from './sample';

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
          // Before the preparatory year for those without direct entry a certificate may stand: then that is all it asks for.
          if (w.indirect && s.kind === 'foundation') expect(r.lacks.map((x) => x.kind)).toEqual(exam(w) ? ['certificate'] : []);
          else if (s.kind === 'course' || s.kind === 'foundation') expect(r.lacks).toEqual([]);
        }
      }
      // A course that stands for the certificate does so only at its own institution, and so does a preparatory year, unless the page takes that of any university of the country.
      const own = w.steps.find((s) => (s.kind === 'course' && !s.optional) || s.kind === 'foundation');
      const free = own?.kind === 'foundation' && flat(end(w).at).every((r) => isMarked(r.found.program, 'foundation'));
      if (own && 'at' in own) expect(new Set([...own.at, ...end(w).at].map((u) => (free ? u.university.country : u.university.slug))).size).toBe(1);
    }
  });

  it.each(NAMES)('with the certificate a way names the judge finds nothing missing at its end: %s', (name) => {
    const p = cleanProfile(PEOPLE[name]);
    const ways = waysFor(real, p, NOW).flatMap((l) => l.ways).filter((w) => exam(w) && !w.indirect && !kinds(w).includes('degree'));
    /** Several levels name the same result: the judge is asked once for each. */
    const asked = new Map<string, Map<unknown, Reading>>();
    const missing = ways.flatMap((w) => {
      const { test, need, parts } = exam(w)!;
      const key = JSON.stringify([test, need, parts]);
      if (!asked.has(key)) {
        const better: Profile = { ...p, no_certs: false, certs: [...p.certs.filter((c) => c.test !== test), { test: test!, score: need!, ...(parts ? { sections: parts } : {}), date: '2026-12-01', number: '' }] };
        asked.set(key, new Map(findAll(real, better, NOW).map((x) => [x.base, readingOf(x)])));
      }
      // The time for the papers of the next start may still be short: that is the calendar, no requirement.
      return flat(end(w).at).flatMap((r) => asked.get(key)!.get(r.found.base)!.lacks.filter((l) => !l.checks.every((c) => c.why === 'too_late')).map((l) => [key, r.found.university.slug, r.found.program.code, l.kind]));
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
    // One where nothing at all is still ahead: at those of the drafts there is an interview, or the page adds something.
    const plain = { ...university({ programs: [program({ needs: [{ kind: 'education', value: { need: 'school' }, proof: sure() }], intakes: [intake({ open: '2026-12-01', close: '2027-03-01' })] })] }), id: 999 } as CatalogUniversity;
    const of = (certs: unknown[]) => waysFor({ ...real, universities: [...universities, plain] }, cleanProfile({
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

describe('the ways, one by one', () => {
  const of = (slug: string, code: string, list: LevelWays[], level: Level) => readings(at(list, level)).find((r) => r.found.university.slug === slug && r.found.program.code === code)!;
  const ends = (w: Way) => flat(end(w).at).map((r) => `${r.found.university.slug}/${r.found.program.code}`);
  const through = (w: Way) => w.steps.flatMap((s) => (s.kind === 'foundation' || (s.kind === 'course' && !s.optional) ? flat(s.at).map((r) => `${r.found.university.slug}/${r.found.program.code}`) : []));
  const leaver = { school: { kind: 'school', finished: true, end_year: 2026, years: 11, grade: 5 }, certs: [{ test: 'ielts', score: 7, date: '2026-09-12' }], extra: { citizenship: 'UZ', parents: 'same' } };

  it('a preparatory year is one of the ways whatever language the studies are wanted in, at another university too where the page takes it', () => {
    const list = ask({ ...leaver, goals: { level: 'bachelor', countries: ['IT'], teach: ['en'] } });
    const ways = at(list, 'bachelor').ways.filter((w) => kinds(w).includes('foundation'));
    const polimi = ways.find((w) => ends(w).some((x) => x.startsWith('polimi/')))!;
    expect(through(polimi)).toEqual(['sapienza/foundation']);
    // The page of the Politecnico di Torino speaks of a first year at a university alone.
    expect(ways.flatMap(ends).some((x) => x.startsWith('polito/'))).toBe(false);
  });
  it('whoever finishes the year of Sapienza needs no Italian certificate for its bachelor', () => {
    const list = ask({ ...leaver, extra: { ...leaver.extra, levels: { en: 5, it: 0 } }, goals: { level: 'bachelor', countries: ['IT'] } });
    expect(of('sapienza', 'bachelor-it', list, 'bachelor').lacks.map((x) => x.kind).sort()).toEqual(['foundation', 'learn']);
    const way = at(list, 'bachelor').ways.find((w) => ends(w).includes('sapienza/bachelor-it'))!;
    expect(kinds(way)).toEqual(['foundation', 'enter']);
  });
  it('a course stands for the certificate only where the page takes it so, and never joins those who enter in different ways', () => {
    const course = program({ code: 'language', level: 'language', teach: ['de'], ...free });
    const own = (over: Partial<ReturnType<typeof program>>) => at(ask({ school: { finished: true }, no_certs: true, extra: { levels: { de: 3 } } }, alone(course, program({ teach: ['de'], ...over }))), 'bachelor').ways.map((w) => kinds(w).join());
    const only = [cert('dsh', 2)];
    // «We only accept the following certificates»: then the course may still help to get one.
    expect(own({ routes: only })).not.toContain('course,enter');
    expect(own({ routes: only })).toContain('course,certificate,enter');
    // Where a finished course of the language counts by the page, it does without one.
    const korean = alone(program({ code: 'language', level: 'language', teach: ['ko'], ...free }), program({ teach: ['ko'], routes: [cert('topik', 3), cert('ko_course', 3)] }));
    expect(at(ask({ school: { finished: true }, no_certs: true, extra: { levels: { ko: 0 } } }, korean), 'bachelor').ways.map((w) => kinds(w).join())).toContain('course,enter');
    // For one kind of school certificate the course, for the other the Studienkolleg.
    for (const w of ask({ school: { finished: true }, no_certs: true, extra: { levels: { de: 3 }, studied_in: 'uz' }, goals: { countries: ['DE'] } }).flatMap((l) => l.ways)) if (ends(w).includes('uni-leipzig/studienkolleg')) expect(w.steps.flatMap((s) => (s.kind === 'course' ? flat(s.at) : [])).map((r) => r.found.program.code)).not.toContain('fit-deutsch');
  });
  it('a course that asks for German is no way to begin German', () => {
    const list = ask({ school: { finished: true }, no_certs: true, extra: { levels: { de: 0 } }, goals: { countries: ['DE'] } });
    expect(list.flatMap((l) => l.ways).flatMap((w) => w.steps).flatMap((s) => ('at' in s && s.kind === 'course' ? flat(s.at) : [])).map((r) => r.found.program.code)).not.toContain('fit-deutsch');
  });
  it('for those whose certificate gives no direct entry there is the way through the Studienkolleg, and nothing says that it is theirs', () => {
    const p = { school: { finished: true }, no_certs: true, goals: { countries: ['DE'] } };
    const way = at(ask(p), 'bachelor').ways.find((w) => w.indirect)!;
    expect([kinds(way), exam(way)!.test, exam(way)!.need, through(way)]).toEqual([['certificate', 'foundation', 'enter'], 'cefr_de', 4, ['uni-leipzig/studienkolleg']]);
    expect(ends(way).length).toBeGreaterThan(0);
    expect(at(ask({ ...p, uni: bachelor }), 'bachelor').ways.some((w) => w.indirect)).toBe(false);
  });
  it('a transfer is no way for somebody straight from school, and the first one for whoever wants it', () => {
    const list = readings(at(ask({ school: { kind: 'school', finished: true }, goals: { countries: ['KR'] } }), 'bachelor')).filter((r) => r.transfer);
    expect(list.length).toBeGreaterThan(5);
    // Medicine at Yonsei's Mirae campus is entered after a whole degree: that is further away still.
    for (const r of list) expect([r.found.program.code, r.lacks.some((x) => x.checks.some((c) => c.transfer)) || r.never.some((c) => c.why === 'degree_first')]).toEqual([r.found.program.code, true]);
    const p = { uni: { degree: 'bachelor', finished: false }, certs: [{ test: 'topik', score: 4, date: '2026-11-01' }] };
    const best = (transfer: boolean) => WAY_GROUPS.flatMap((g) => at(ask({ ...p, goals: { level: 'bachelor', countries: ['KR'], ...(transfer && { transfer }) } }), 'bachelor').groups[g]).filter((u) => u.university.slug === 'uos').map((u) => isMarked(u.best.found.program, 'transfer'));
    expect([best(true), best(false)]).toEqual([[true], [false]]);
  });
  const alone = (...programs: ReturnType<typeof program>[]) => ({ ...real, universities: [{ ...university({ programs }), id: 1 } as CatalogUniversity] });
  const free = { routes: [{ kind: 'none' as const, proof: sure() }] };
  it('of one institution the programme whose subjects are all wanted goes before one that only touches them', () => {
    // The first by the letters of its code, and with one question less.
    const c = alone(program({ code: 'a-many', fields: ['health', 'it'], ...free }), program({ code: 'b-exact', fields: ['it'], ...free, needs: [{ kind: 'education', value: { need: 'school' }, proof: sure() }, { kind: 'grade', value: { on: { 100: 60 } }, proof: sure() }] }));
    const best = (fields: string[]) => WAY_GROUPS.flatMap((g) => at(ask({ school: { finished: true }, goals: { level: 'bachelor', fields } }, c), 'bachelor').groups[g])[0].best.found.program.code;
    expect([best(['it']), best(['it', 'health'])]).toEqual(['b-exact', 'a-many']);
  });
  it('and one taught in a language they know before one in a language they do not', () => {
    const c = alone(program({ code: 'bachelor-ko', teach: ['ko'], ...free }), program({ code: 'bachelor-en', ...free }));
    const best = (levels: object) => WAY_GROUPS.flatMap((g) => at(ask({ school: { finished: true }, extra: { levels } }, c), 'bachelor').groups[g])[0].best.found.program.code;
    expect([best({ en: 4, ko: 0 }), best({ en: 0, ko: 3 }), best({})]).toEqual(['bachelor-en', 'bachelor-ko', best({ ko: 3, en: 3 })]);
  });
  it('for somebody without an exam the ways begin with the lowest result of each, and what opens next to nothing stands last', () => {
    const { ways } = at(ask({ school: { finished: true }, no_certs: true, goals: { countries: ['KR'] } }), 'bachelor');
    const list = ways.filter((w) => exam(w));
    const first = (test: string) => list.find((w) => exam(w)!.test === test)!;
    for (const test of ['topik', 'ielts']) {
      const needs = list.filter((w) => exam(w)!.test === test && w.programs > 2).map((w) => exam(w)!.need!);
      expect(needs).toEqual([...needs].sort((a, b) => a - b));
      expect(ways.indexOf(first(test))).toBeLessThan(10);
    }
    expect([exam(first('ielts'))!.need, exam(first('topik'))!.need! <= 3]).toEqual([5.5, true]);
    const few = list.map((w) => w.programs <= 2);
    expect(few).toEqual([...few].sort((a, b) => Number(a) - Number(b)));
    // The score that opens nothing more than a lower one is no way of its own.
    for (const a of list) expect(list.some((b) => b !== a && !exam(a)!.parts && !exam(b)!.parts && exam(b)!.test === exam(a)!.test && exam(b)!.need! < exam(a)!.need! && b.programs === a.programs && b.last <= a.last)).toBe(false);
  });
  it('what can take a programme away is asked before what only adds a letter', () => {
    const p = cleanProfile({ school: { finished: true, kind: 'school' }, certs: [{ test: 'ielts', score: 6 }], extra: { citizenship: 'UZ' }, goals: { countries: ['KR'] } });
    const list = waysFor(real, p, NOW);
    const all = decisive(list, p, 99).map((q) => q.question);
    expect(all).toContain('parents');
    expect(all.at(-1)).toBe('parents');
    expect(decisive(list, p).map((q) => q.question)).not.toContain('parents');
  });
  it('a budget leaves nothing out: it is counted what costs more and what no price is known of', () => {
    const p = { uni: bachelor, goals: { level: 'master' } };
    const [without, told] = [at(ask(p), 'master'), at(ask({ ...p, goals: { ...p.goals, budget: 3000 } }), 'master')];
    expect(without.budget).toBeUndefined();
    const { within, above, unknown } = told.budget!;
    expect([within > 0, above > 0, within + above + unknown]).toEqual([true, true, readings(told).length]);
    expect(readings(told)).toHaveLength(readings(without).length);
  });
});

describe('what the drafts say', () => {
  const raw = ['de', 'it', 'kr'].flatMap((code) => readdirSync(folder(code)).filter((f) => f !== 'country.json').map((f) => JSON.parse(readFileSync(new URL(f, folder(code)), 'utf8'))));
  type Row = { kind: string; group?: string; mandatory?: boolean; only?: boolean; note?: { en: string }; language?: string; need?: string };
  const programmes = raw.flatMap((u) => u.programs.map((p: Record<string, unknown>) => ({ at: `${u.slug}/${p.code}`, ...p }))) as { at: string; code: string; level: Level; majors?: string[]; fields: string[]; admission_requirements?: Row[]; language_routes?: Row[] }[];
  it('a subject a major is named after is among the subjects of its programme', () => {
    const SUBJECTS = { architecture: /architect/i, hospitality: /touris|hotel|hospitality/i, media: /\bmedia\b|journalis/i };
    /** Named after it, and yet of another kind: ships, gardens, music. */
    const OTHER = /naval architect|landscape architect|new media composition/i;
    const missing = programmes.flatMap((p) => Object.entries(SUBJECTS).flatMap(([field, re]) => ((p.majors ?? []).some((m) => re.test(m) && !OTHER.test(m)) && !p.fields.includes(field) ? [`${p.at}: ${field}`] : [])));
    expect(missing).toEqual([]);
  });
  it('a transfer names the years it asks for in a row we can read', () => {
    const list = programmes.filter((p) => p.code.includes('transfer'));
    expect(list.length).toBeGreaterThan(10);
    expect(list.filter((p) => p.admission_requirements!.filter((r) => r.group === 'transfer').length !== 1).map((p) => p.at)).toEqual([]);
  });
  it('a waiver for so many years, for a whole school or for a degree of Korea is asked, not taken from the last studies', () => {
    const open = programmes.flatMap((p) => (p.language_routes ?? []).filter((r) => r.kind === 'moi' && !r.only && /at least 6 years|only (if|for|with)|for those who have a degree|decide in each case/i.test(r.note?.en ?? '')).map((r) => `${p.at}: ${r.note!.en}`));
    expect(open.filter((x) => !/^korea\/(master|phd):/.test(x))).toEqual([]);
    for (const at of ['hansung/master', 'chungang/master', 'dankook/master-ko', 'kyunghee/master-ko']) expect(programmes.find((p) => p.at === at)!.language_routes!.some((r) => r.kind === 'moi' && r.language === 'ko' && r.only)).toBe(true);
  });
  it('what stood only in a note, and may close the door, is a condition', () => {
    const p = cleanProfile({ school: { kind: 'school', finished: true, end_year: 2026 }, goals: { countries: ['KR'] } });
    const list = readings(at(waysFor(real, p, NOW), 'bachelor'));
    for (const slug of ['gachon', 'korea', 'sejong']) for (const r of list.filter((x) => x.found.university.slug === slug)) expect(r.reads.some((c) => /11 classes are enough/.test(c.note?.en ?? ''))).toBe(true);
    const master = readings(at(ask({ uni: bachelor }), 'master'));
    expect(master.find((r) => r.found.university.slug === 'kookmin')!.reads.some((c) => /second round/.test(c.note?.en ?? ''))).toBe(true);
    // The guide of Kwangwoon asks doctoral applicants for the certificate of a master's.
    const doctorate = readings(at(ask({ uni: bachelor }), 'phd')).filter((x) => x.found.university.slug === 'kwangwoon');
    expect(doctorate.map((r) => r.never.map((c) => [c.why, c.degree]))).toEqual([[['degree_first', 'master']], [['degree_first', 'master']]]);
  });
  const found = (p: object, id: string) => findAll(real, cleanProfile(p), new Date('2026-12-28T06:00:00Z')).find((x) => `${x.university.slug}/${x.program.code}` === id)!;
  const of = (p: object, id: string, key: string) => found(p, id).checks.find((c) => c.key === key)!;
  it('nobody is told to ask about a doctorate while the bachelor runs until years after the start', () => {
    const p = { uni: { degree: 'bachelor', finished: false, end_year: 2030 }, certs: [{ test: 'ielts', score: 7, date: '2026-06-10' }], goals: { level: 'phd', countries: ['KR'] } };
    for (const id of ['korea/phd', 'sahmyook/phd', 'sahmyook/phd-pharmacy-convergence']) expect(of(p, id, 'education'), id).toMatchObject({ state: 'lack', why: 'finish_first', year: 2030 });
  });
  it('the start that closes in January is shown to whoever has no papers yet', () => {
    const p = {
      school: { kind: 'school', finished: true, end_year: 2026 }, certs: [{ test: 'ielts', score: 7, date: '2026-06-10' }],
      extra: { citizenship: 'UZ', parents: 'same', savings: 30_000, ready: [] }, goals: { level: 'bachelor', countries: ['KR'] },
    };
    for (const id of ['sungshin/bachelor-en', 'gachon/bachelor-en']) expect([found(p, id).intake?.term, of(p, id, 'papers').why], id).toEqual(['2027-03', 'too_late']);
  });
  it('a course of three weeks is never the one step before the studies', () => {
    const ways = ask({ uni: bachelor, no_certs: true, extra: { citizenship: 'UZ', parents: 'same', levels: { ko: 1, en: 0 }, studied_in: 'uz' }, goals: { countries: ['KR'] } }).flatMap((l) => l.ways);
    const before = ways.flatMap((w) => w.steps.flatMap((s) => (s.kind === 'course' && !s.optional ? flat(s.at) : []))).map((r) => `${r.found.university.slug}/${r.found.program.code}`);
    expect(before).toContain('ewha/language');
    expect(before).not.toContain('ewha/language-short');
  });
  it('the preparatory year leads to a first degree, not to a language course', () => {
    for (const l of ask({ school: { kind: 'school', finished: true }, no_certs: true, goals: { countries: ['DE'] } })) if (l.level !== 'bachelor') expect(l.ways.filter((w) => w.indirect), l.level).toEqual([]);
  });
  it('a programme for those from another university stays one when its page has told only of the start before', () => {
    const p = { uni: { degree: 'bachelor', finished: false, end_year: 2029 }, goals: { level: 'bachelor', countries: ['KR'], term: '2027-09', transfer: true } };
    const moves = readings(at(ask(p), 'bachelor')).filter((r) => isMarked(r.found.base, 'transfer'));
    expect(moves.some((r) => r.found.university.slug === 'ewha' && !isMarked(r.found.program, 'transfer'))).toBe(true);
    expect(moves.filter((r) => r.transfer !== 'wanted')).toEqual([]);
  });
  it('a university in English is no school in English: that is asked where only the school counts', () => {
    const p = { uni: { ...bachelor, end_year: 2025 }, no_certs: true, extra: { studied_in: 'en' }, goals: { level: 'bachelor' } };
    for (const id of ['uni-stuttgart/bachelor-mpes', 'polimi/bachelor-engineering-en', 'polimi/bachelor-design-en', 'yonsei/bachelor-ko', 'yonsei/bachelor-glc']) expect(of(p, id, 'language'), id).toMatchObject({ state: 'ask', why: 'note' });
  });
  it('«I studied in Uzbek» does not take away the exemption for graduates of a Korean department', () => {
    const p = { uni: bachelor, no_certs: true, extra: { studied_in: 'uz', levels: { ko: 4 } }, goals: { level: 'master', countries: ['KR'] } };
    for (const id of ['chungang/master', 'chungang/master-science', 'kyunghee/master-ko', 'kyunghee/master-open', 'uos/master-ko']) expect(of(p, id, 'language'), id).toMatchObject({ state: 'ask', why: 'note' });
  });
});
