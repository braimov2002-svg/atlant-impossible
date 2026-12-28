// The sentences on the screens: for everybody and every programme they are whole, in three languages.
import { describe, expect, it } from 'vitest';
import type { Intake, Program, Route } from '../src/shared/catalog';
import { findAll } from '../src/shared/find';
import type { FactState } from '../src/shared/publish';
import { judge, judgeAll, sealOf, type Judged, type StepKind, type Why } from '../src/shared/judge';
import { LANGS } from '../src/shared/names';
import type { Profile } from '../src/shared/profile';
import { DEFAULT_RULES } from '../src/shared/rounds';
import { makeSay, small, type Say } from '../src/client/say';
import { demoCatalog, type Fate } from './demo';
import { NOW, PEOPLE, person } from './people';
import { cert, intake, program, RATES, student, sure, TODAY, university } from './sample';

const setting = { rates: RATES, rules: DEFAULT_RULES, today: TODAY };
const one = (p: Partial<Program>, who: Profile) => judge(program(p), university(), who, setting);
const at = (state: FactState, day = '') => ({ state: state === 'draft' ? ('unknown' as const) : state, src: 0, at: day });

const TERMS = [
  { uz: 'Faqat eshituvchilar uchun', ru: 'Только для слушателей', en: 'For listeners only' },
  { uz: 'Boshqa universitetdan avval chiqiladi. Aks holda qabul bekor bo‘ladi.', ru: 'Из другого вуза сначала уходят. Иначе приём отменят.', en: 'Any other university has to be left first. Otherwise the place is lost.' },
].map((note) => ({ kind: 'other' as const, value: null, note, proof: sure() }));
/** What the invented institutions do not lead to by themselves. */
const REST: Judged[] = [
  // what is only possible, a start nobody has compared yet, and years elsewhere that a transfer asks for
  ...(['interview', 'exam'] as const).map((form) => one({ needs: [{ kind: 'interview', value: { form }, soft: true, proof: sure() }] }, student())),
  one({ intakes: [intake({ open: null, close: null, result: null, start: null, sure: false, proof: { state: 'unknown', src: -1, at: '' } })] }, student()),
  one({ needs: [{ kind: 'other', group: 'transfer', value: null, note: { uz: 'Ikki yil o‘qigan bo‘lish.', ru: 'Два года учёбы.', en: 'Two years of study.' }, proof: sure() }] }, student()),
  // the calendar
  one({ intakes: [intake({ rolling: true, open: null, close: null })] }, student()),
  one({ intakes: [intake({ open: null, close: '2027-03-01' })] }, student()),
  one({ intakes: [intake({ open: '2026-12-01', close: null })] }, student()),
  one({ intakes: [intake({ open: '2026-10-01', close: '2026-12-01', soft: true })] }, student()),
  one({ intakes: [intake({ open: '2026-10-01', close: '2026-12-01' })] }, student()),
  one({ intakes: [intake({ open: '2027-02-01', close: '2027-03-01' })] }, student()),
  one({ intakes: [] }, student()),
  one({ intakes: [intake({ open: '2026-12-01', close: '2026-12-28' })] }, student({ extra: { ready: [] } })),
  // the exam
  ...[{ score: 5.5 }, { score: 6.5, date: '' }, { score: 6.5, date: '2024-01-10' }, { score: 6.5, date: '2025-02-01' }, { score: 6.5, sections: { writing: 5 } }, { score: 6.5 }].map((c) =>
    one({ routes: [cert('ielts', 6, { sections: { listening: 6, reading: 6, writing: 6, speaking: 6 } })], intakes: [intake({ open: '2026-12-01', close: '2027-03-01' })] }, student({ certs: [{ test: 'ielts', date: '2026-09-12', ...c }] }))),
  one({ routes: [cert('ielts', 6)], intakes: [intake({ open: '2026-12-01', close: '2027-03-01' })] }, student({ certs: [{ test: 'ielts', score: 6.5, date: '2025-02-01' }] })),
  one({ routes: [cert('ielts', 6)] }, student({ certs: [{ test: 'duolingo', score: 130, date: '2026-09-12' }] })),
  one({ routes: [cert('ielts', 6)] }, student({ certs: [{ test: 'ielts', score: 6.5, date: '' }] })),
  // finished courses, and exams of which any score will do
  ...[{ test: 'sejong', score: 3 }, { test: 'sejong', score: 1 }, { test: 'ko_course', score: 3 }].flatMap((c) => [undefined, { uz: 'Faqat shu universitetning kursi', en: 'Only a course of this university' }].map((note) =>
    one({ routes: [cert('sejong', 2, { note }), cert('ko_course', 3, { note })] }, student({ certs: [c] })))),
  one({ routes: [cert('ko_course', 3)] }, student({ certs: [], no_certs: true })),
  ...[true, false].map((no_certs) => one({ routes: [cert('ielts', 0), cert('toefl6', 1)], needs: [{ kind: 'exam', value: { test: 'sat', min: 400 }, proof: sure() }] }, student({ certs: [], no_certs }))),
  // people
  ...[true, false].flatMap((parents) => [{ citizenship: 'KR' }, { citizenship: '' }, { parents: '' }, { parents: 'other' }, {}].map((extra) => one({ needs: [{ kind: 'foreign', value: { parents }, proof: sure() }] }, student({ extra })))),
  ...[{ min: 18, max: 25 }, { min: 18 }, { max: 25 }].flatMap((value) => ['2010-01-01', '1990-01-01', '2006-01-01', ''].map((birth_date) => one({ needs: [{ kind: 'age', value, proof: sure() }] }, student({ person: { birth_date } })))),
  ...[0, 2, 5, null].flatMap((n) => [
    one({ needs: [{ kind: 'work', value: { years: 2 }, proof: sure() }] }, student({ extra: { work_years: n } })),
    one({ needs: [{ kind: 'gap', value: { max: 3 }, proof: sure() }] }, student({ extra: { gap_years: n } })),
    // … with the bank's paper after admission, and with the application
    ...[true, undefined].map((later) => one({ needs: [{ kind: 'funds', value: { amount: 20_000_000, currency: 'KRW' }, proof: sure() }], docs: [{ type: 'bank_statement', required: true, ...(later && { later }), proof: sure() }] }, student({ extra: { savings: n === null ? null : n * 5000 } }))),
  ]),
  ...[3, 4.4, null].flatMap((grade) => [{ '5': 4 }, { '100': 70 }, { '4.5': 3 }, {}].flatMap((on) => [true, false].map((finished) => one({ needs: [{ kind: 'grade', value: { on }, proof: sure() }] }, student({ school: { grade, finished, end_year: finished ? 2026 : 2027 } }))))),
  ...[12, 13].map((min) => one({ needs: [{ kind: 'years', value: { min }, proof: sure() }] }, student())),
  one({ needs: [{ kind: 'exam', value: { test: 'sat', min: 1200 }, proof: sure() }] }, student()),
  // conditions in words: not answered, answered, and several at once
  ...[undefined, true, false].map((fits) => one({ needs: [TERMS[0]] }, student({ extra: { conditions: fits === undefined ? {} : { [sealOf('sample', TERMS[0].note)]: fits } } }))),
  one({ needs: TERMS }, student()),
  // schools
  ...(['foundation', 'lyceum'] as const).flatMap((rule) => [null, { degree: 'bachelor', finished: false, end_year: 2028 }].map((uni) => one({ needs: [{ kind: 'education', value: { need: 'school', rule }, proof: sure() }] }, student({ uni })))),
  ...[true, false, undefined].flatMap((expected) => [2027, 2029, null].map((end_year) =>
    one({ needs: [{ kind: 'education', value: { need: 'school', ...(expected === undefined ? {} : { expected }) }, proof: sure() }], intakes: [intake({ open: '2026-12-01', close: '2027-03-01', term: '2027-09' })] }, student({ school: { finished: false, end_year } })))),
  ...['school', 'extern', ''].flatMap((kind) => [true, false, null].map((finished) => one({ needs: [{ kind: 'ordinary', value: {}, proof: sure() }] }, student({ school: { kind: kind as 'extern', finished, end_year: 2026 } })))),
  one({ needs: [{ kind: 'ordinary', value: null, proof: at('unknown', TODAY) }] }, student()),
  one({ level: 'phd' }, student()),
  // every way with every doubt
  ...([['unknown', TODAY], ['draft', ''], ['confirmed', '2026-01-10'], ['confirmed', TODAY]] as [FactState, string][]).flatMap(([state, day]) => (['own_exam', 'interview', 'moi', 'conditional', 'none', 'any'] as const).flatMap((kind) =>
    [{ levels: { en: 3 }, interview: ['en'], studied_in: 'en' }, { levels: { en: 0 }, interview: [], studied_in: 'uz' }, { levels: {}, interview: null, studied_in: '' }].map((extra) =>
      one({ routes: [{ kind, lang: 'en', place: kind === 'interview' ? 'online' : undefined, proof: at(state, day) }] }, student({ extra }))))),
];

/** Something of theirs is held on the spot; one of several; a certificate that has to be new, or one of some. */
const THERE = { uz: 'Seulda, 20-fevralda.', ru: 'В Сеуле, 20 февраля.', en: 'In Seoul, on 20 February.' };
const doors = [intake({ open: '2026-12-01', close: '2027-03-01' })];
const NEWER: Judged[] = [
  one({ intakes: [intake({ open: '2026-12-01', close: TODAY })] }, student()),
  ...[undefined, '2026-12-24'].flatMap((docs_by) => [undefined, true as const].map((postmark) => one({ method: 'post', intakes: [intake({ open: '2026-12-01', close: '2026-12-24', ...(docs_by ? { docs_by } : {}), postmark })] }, student()))),
  one({ method: 'post', intakes: [intake({ open: '2026-12-01', close: '2027-01-24', docs_by: '2026-12-20', postmark: true })] }, student()),
  ...[{ issued_from: '2026-11-01' }, { max_months: 1 }, { max_months: 1, issued_from: '2026-11-01' }, { max_months: 3 }, { only: true as const, note: THERE }].flatMap((x) =>
    (['certificate', 'conditional'] as const).map((kind) => one({ intakes: doors, routes: [cert('ielts', 6, { ...x, kind, lang: 'en' })] }, student()))),
  ...[student(), student({ certs: [], no_certs: true })].map((who) => one({ intakes: doors, routes: [cert('cefr_en', 4)] }, who)),
  ...([undefined, 'online', 'onsite'] as const).flatMap((place) => (['interview', 'exam'] as const).flatMap((form) => [null, true, false].flatMap((fits) => [undefined, THERE].map((note) =>
    one({ intakes: doors, needs: [{ kind: 'interview', value: { form, place }, note, proof: sure() }] }, student({ extra: { conditions: fits === null || !note ? {} : { [sealOf('sample', note)]: fits } } })))))),
  ...(['unknown', 'outdated', 'confirmed'] as const).map((state) => one({ intakes: doors, needs: [{ kind: 'interview', value: state === 'unknown' ? null : {}, proof: { state, src: 0, at: state === 'confirmed' ? '2026-01-10' : TODAY } }] }, student())),
  ...(['own_exam', 'interview'] as const).flatMap((kind) => [undefined, THERE].flatMap((note) => [{}, { [sealOf('sample', THERE)]: true }, { [sealOf('sample', THERE)]: false }].map((conditions) =>
    one({ intakes: doors, routes: [{ kind, lang: 'ko', place: 'onsite', note, proof: sure() }] }, student({ certs: [], no_certs: true, extra: { levels: { ko: 2 }, interview: ['ko'], conditions } }))))),
  ...[{ certs: [] }, { certs: [{ test: 'sat', score: 1300, date: '2026-06-01' }] }, { certs: [{ test: 'sat', score: 1300, date: '2023-06-01' }] }].map((x) =>
    one({ intakes: doors, needs: [{ kind: 'exam', value: { test: 'sat', min: 1240, issued_from: '2024-01-01' }, group: 'aptitude', proof: sure() }, { ...TERMS[0], group: 'aptitude' }] }, student({ ...x, no_certs: true }))),
  ...[null, { degree: 'bachelor', finished: false, end_year: 2029 }].map((uni) => one({ intakes: doors, needs: [{ kind: 'years', value: { min: 12, foundation: true }, proof: sure() }] }, student({ uni }))),
  ...[undefined, THERE].map((note) => one({ intakes: doors, unlisted: [{ type: 'cv', required: true, unlisted: true, note, proof: at('unknown', TODAY) }] }, student())),
  ...[[cert('cefr_ko', 3)], [{ kind: 'any' as const, proof: at('unknown', TODAY) }]].flatMap((routes) => judgeAll(university({ programs: [
    program({ code: 'ba', intakes: doors, routes: [{ kind: 'conditional', lang: 'ko', course: 'ko', proof: sure() }] }), program({ code: 'ko', level: 'language', teach: ['ko'], routes }),
  ] }), student(), setting).slice(0, 1)),
  ...judgeAll(university({ programs: [program({ intakes: doors, needs: [{ kind: 'years', value: { min: 12, foundation: true }, proof: sure() }] }), program({ code: 'year', level: 'foundation', intakes: doors })] }), student(), setting),
];

/** What the person met at the last intake, while nothing of the next one is published. */
const next = intake({ term: '2027-09', open: null, close: null, result: null, start: null, sure: false, proof: at('unknown', TODAY) });
const now = intake({ open: '2026-12-01', close: '2027-03-01' });
const before = { proof: sure(), term: '2026-09' };
const BEFORE = {
  all: one({ intakes: [next], routes: [cert('ielts', 6, { term: '2026-09' })], needs: [{ kind: 'education', value: { need: 'school' }, ...before }, { kind: 'foreign', value: { parents: true }, ...before }] }, student()),
  low: one({ intakes: [next], routes: [cert('ielts', 8, { term: '2026-09' })], needs: [{ kind: 'education', value: { need: 'school' }, ...before }] }, student()),
  open: one({ intakes: [now], routes: [cert('ielts', 6, { term: '2026-09' })] }, student()),
  /** Of this very intake, but compared too long ago. */
  stale: one({ intakes: [now], routes: [cert('ielts', 6, { proof: at('confirmed', '2026-02-01') })] }, student()),
};

const doubts: (Fate | undefined)[] = [undefined, { state: 'unknown', checked_at: '2026-12-01' }, { state: 'draft' }, { state: 'confirmed', checked_at: '2026-02-01' }];
const all = doubts.flatMap((d) => {
  const catalog = demoCatalog(d && ((table) => (table === 'accreditations' ? {} : d)));
  return Object.values(PEOPLE).flatMap((p) => findAll(catalog, p, NOW).map((j) => ({ j: j as Judged, u: j.university, p })));
});
const nobody = person({ goals: {} });
const everything = [...all, ...[...REST, ...NEWER, ...Object.values(BEFORE)].map((j) => ({ j, u: university(), p: nobody }))];

const WHYS: Record<Why, true> = {
  fine: true, doubt: true, last: true, untold: true, open: true, rolling: true, opens: true, opens_unknown: true, closes_unknown: true, soft_passed: true, closed: true, no_dates: true, after_course: true, to_prepare: true, too_late: true,
  expected: true, expected_no: true, finish_first: true, degree_first: true, foundation: true, lyceum: true, extern: true, below: true, near: true, above: true,
  cert: true, cert_low: true, cert_part_low: true, cert_parts_untold: true, cert_day_untold: true, cert_ended: true, cert_ends: true, cert_other: true, cert_course: true, cert_none: true,
  own_exam: true, interview: true, interview_no: true, moi: true, moi_no: true, conditional: true, not_asked: true, lang_none: true, course: true, citizen: true, parents: true, note: true, agreed: true, refused: true,
  last_day: true, post_late: true, cert_old: true, level_only: true, course_first: true, onsite: true, onsite_no: true,
};
const KINDS: Record<StepKind, true> = {
  apply: true, papers: true, tell: true, certificate: true, learn: true, practise: true, letter: true, finish: true, foundation: true, grade: true, funds: true, work: true, ask_them: true, read: true, course: true, wait: true, next_round: true,
};
const broken = /[{}]|undefined|null|NaN|\bobject\b|Infinity|\.\.|(^|\s),|\s\s|^\s|\s$|: *\.$|\(\)|\s\)|\b[a-z]_[a-z]+/;

describe('what the screens say', () => {
  it('has met every finding and every kind of step there is', () => {
    const seen = new Set(everything.flatMap(({ j }) => j.checks.flatMap((c) => [c.why, ...(c.ways ?? []).map((w) => w.why)])));
    expect(Object.keys(WHYS).filter((w) => !seen.has(w as Why))).toEqual([]);
    const kinds = new Set(everything.flatMap(({ j }) => j.steps.map((s) => s.kind)));
    expect(Object.keys(KINDS).filter((k) => !kinds.has(k as StepKind))).toEqual([]);
  });

  it('a result that has ended and an answer about the parents are called what they are, and capital letters stay', () => {
    const say = makeSay('en');
    expect(say.lacks(one({ intakes: [now], routes: [cert('ielts', 6)] }, student({ certs: [{ test: 'ielts', score: 6.5, date: '2024-01-10' }] })))).toEqual(['IELTS 6.0 (yours has expired)']);
    expect(say.lacks(one({ intakes: [now], needs: [{ kind: 'foreign', value: { parents: true }, proof: sure() }] }, student({ extra: { citizenship: 'UZ', parents: '' } })))).toContain("your parents' citizenship (no answer yet)");
    expect(['CV', 'IELTS 6.0', 'School transcript'].map(small)).toEqual(['CV', 'IELTS 6.0', 'school transcript']);
  });

  it('says what each of the newer findings means for them', () => {
    const say = makeSay('en');
    const text = (j: Judged) => say.acts(j, university()).map((a) => `${a.title}. ${a.text}`).join(' ').replaceAll('\u00a0', ' ');
    const got = (over: Partial<Program>, who = student()) => text(one({ intakes: doors, ...over }, who));
    // Not their papers are missing: the page is silent.
    expect(got({ routes: [{ kind: 'any', proof: at('unknown', TODAY) }] })).toMatch(/whether/i);
    expect(got({ routes: [cert('cefr_en', 4)] })).toMatch(/B2/);
    expect(got({ intakes: [intake({ open: '2026-12-01', close: TODAY })] })).toMatch(/hour|time/i);
    expect(got({ method: 'post', intakes: [intake({ open: '2026-12-01', close: '2026-12-24' })] })).toMatch(/post/i);
    // A certificate that is too old here has not expired, and none but a course is called a course.
    const newer = (over: Partial<Route>, who = student()) => one({ intakes: doors, routes: [cert('ielts', 6, over)] }, who);
    const about = (j: Judged) => say.have(j.checks.find((c) => c.key === 'language')!);
    expect(about(newer({ max_months: 3 }))).toMatch(/too old/);
    expect(about(newer({}, student({ certs: [{ test: 'ielts', score: 6.5, date: '2025-01-10' }] })))).toMatch(/expires/);
    expect(say.lacks(newer({ issued_from: '2026-11-01' }))).toEqual(['IELTS 6.0 (yours is too old)']);
    expect(about(newer({ only: true, note: THERE }))).not.toMatch(/course/);
    // The next step says what has to be attended, not only where.
    const onsite = one({ intakes: doors, needs: [{ kind: 'interview', value: { form: 'exam', place: 'onsite' }, note: THERE, proof: sure() }] }, student());
    expect(say.acts(onsite, university())[0].text).toMatch(/entrance exam, on site: can you be there in person\? \S/);
    // Nobody says that the papers have to be there by a day the page does not name.
    const late = (over: Partial<Intake>) => say.have(one({ method: 'post', intakes: [intake({ open: '2026-12-01', close: '2026-12-24', ...over })] }, student()).checks.find((c) => c.key === 'papers')!);
    expect([late({}), late({ docs_by: '2026-12-24' }), late({ close: '2027-02-01', docs_by: '2026-12-20', postmark: true })].map((x) => x.replaceAll('\u00a0', ' '))).toEqual([
      expect.stringMatching(/close on 24 December/), expect.stringMatching(/reach the university by 24 December/), expect.stringMatching(/last day to post the documents was 20 December/),
    ]);
    // What comes after applying is told on the way in.
    const j = one({ intakes: doors, needs: [...program().needs, { kind: 'interview', value: { form: 'exam' }, proof: sure() }] }, student({ extra: { ready: ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert'] } }));
    expect([j.group, say.fits(j).join(' ')]).toEqual(['b', expect.stringMatching(/exam/)]);
  });

  describe('of the intake before, while nothing of the next one is published', () => {
    /** A month and its year are never torn apart on the screen; here an ordinary space reads better. */
    const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x).replaceAll('\u00a0', ' '));
    const say = Object.fromEntries(Object.entries(makeSay('en')).map(([k, f]) => [k, typeof f === 'function' ? (...x: unknown[]) => plain((f as (...x: unknown[]) => unknown)(...x)) : f])) as Say;
    const of = (j: Judged, key: string) => j.checks.find((c) => c.key === key)!;
    it('whoever met it all is told so, and that the next one is to be waited for', () => {
      expect(say.fits(BEFORE.all)).toEqual(['all requirements of the September 2026 intake are met']);
      expect(say.lacks(BEFORE.all)).toEqual(['the dates and requirements of the next intake (not published yet)']);
      expect(say.acts(BEFORE.all, university()).map((a) => a.title)).toEqual(['Wait for the next intake']);
    });
    it('with the condition on which it was met', () => {
      const met = (kind: 'interview' | 'conditional') => say.fits(one({ intakes: [next], routes: [{ kind, lang: 'en', ...before }] }, student({ certs: [], no_certs: true, extra: { levels: { en: 2 }, interview: ['en'] } })));
      expect(met('interview')).toEqual(['all requirements of the September 2026 intake are met', 'an interview in English']);
      expect(met('conditional')).toEqual(['all requirements of the September 2026 intake are met', 'a language course first']);
    });
    it('the rule itself is still told, with the intake it was for', () => {
      expect(say.need(of(BEFORE.all, 'foreign'), BEFORE.all, 'KR')).toBe(say.need({ key: 'foreign', state: 'met', why: 'parents', proof: null }, BEFORE.all, 'KR'));
      expect(say.need(of(BEFORE.all, 'language'))).toBe('IELTS 6.0 or higher');
      expect(say.have(of(BEFORE.all, 'language'))).toMatch(/^IELTS 6\.5/);
      expect(say.told(of(BEFORE.all, 'language').proof, university().sources).text).toBe('for September 2026, checked on 22 December');
      // Whoever has foreign parents has nothing to ask about them.
      expect(say.have(of(BEFORE.all, 'foreign'))).toBe('');
    });
    it('what was not enough then is named, and nobody is told that they met everything', () => {
      expect(say.fits(BEFORE.low)).toEqual([]);
      expect(say.lacks(BEFORE.low)).toEqual(['IELTS 8.0', 'the dates and requirements of the next intake (not published yet)']);
    });
    it('where the days are known already, one question to the university is enough', () => {
      expect(say.lacks(BEFORE.open)).toEqual(['the requirements (only known for September 2026)']);
      expect(say.acts(BEFORE.open, university())[0].text).toBe('Find out whether the requirements of the September 2026 intake still hold.');
    });
    it('a fact of this intake that is merely old is called old, and not «not determined»', () => {
      expect(say.lacks(BEFORE.stale)).toEqual(['proof of language (outdated)']);
      expect(say.need(of(BEFORE.stale, 'language'))).toBe('IELTS 6.0 or higher');
    });
  });

  for (const lang of LANGS)
    it(`says all of it in whole sentences: ${lang}`, () => {
      const say = makeSay(lang);
      const bad = new Set<string>();
      const look = (where: string, s: string, empty = false) => {
        if ((!s && !empty) || broken.test(s)) bad.add(`${where}: «${s}»`);
      };
      for (const { j, u } of everything) {
        look('verdict', say.verdict(j));
        for (const c of j.checks) {
          look(`need ${c.key} ${c.why}`, say.need(c, j, u.country));
          look(`have ${c.key} ${c.why}`, say.have(c), true);
          look(`brief ${c.key} ${c.why}`, say.brief(c));
          look(`told ${c.key}`, say.told(c.proof, u.sources).text);
          for (const w of c.ways ?? []) {
            look(`way ${w.route} ${w.why}`, say.way(w));
            look(`have way ${w.route} ${w.why}`, say.have(w), true);
          }
        }
        for (const a of say.acts(j, u)) {
          look(`title ${a.kind}`, a.title);
          look(`text ${a.kind}`, a.text, true);
          if (a.kind === 'ask_them') expect(a.href).toMatch(/^https:/);
        }
      }
      expect([...bad].slice(0, 40)).toEqual([]);
    });
});
