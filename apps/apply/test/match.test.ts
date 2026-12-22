import { describe, expect, it } from 'vitest';
import { cleanProfile } from '../src/shared/profile';
import type { Program } from '../src/shared/catalog';
import { closeOf, DEFAULT_RULES, evaluate, openIntakes, yearlyUsd, type CheckKey } from '../src/shared/match';
import { program, RATES, student, TODAY, university } from './sample';

const run = (o: Partial<Parameters<typeof evaluate>[0]> = {}) =>
  evaluate({ profile: student(), program: program(), university: university(), rates: RATES, rules: DEFAULT_RULES, today: TODAY, ...o });
const state = (e: ReturnType<typeof run>, key: CheckKey) => e.checks.find((c) => c.key === key)!;

describe('can this student get in?', () => {
  it('missing facts never count as met', () => {
    const e = run({ profile: cleanProfile({}) });
    expect(e.verdict).toBe('info');
    expect(state(e, 'language').state).toBe('info');
    expect(state(e, 'education').state).toBe('info');
    // Only the open deadline is a fact here.
    expect(e.met).toBe(1);
    expect(e.total).toBe(3);
  });

  it('IELTS 5.5 needed, 6.5 held', () => {
    const e = run();
    expect(state(e, 'language')).toMatchObject({ state: 'ok', strong: true, have: { test: 'ielts', score: 6.5 } });
    expect(e.verdict).toBe('good');
    expect([e.met, e.total]).toEqual([3, 3]);
  });

  it('a score below the minimum says what to get', () => {
    const e = run({ profile: student({ certs: [{ test: 'ielts', score: 5, date: '2026-10-10' }] }) });
    expect(state(e, 'language').state).toBe('fail');
    expect(e.verdict).toBe('no');
    expect(e.fix).toEqual({ test: 'ielts', min: 5.5 });
  });

  it('no certificate yet: not now, but the way in is shown', () => {
    const e = run({ profile: student({ certs: [], no_certs: true }) });
    expect(e.verdict).toBe('no');
    expect(e.fix).toEqual({ test: 'ielts', min: 5.5 });
  });

  it('any one test is enough', () => {
    const p = program({ tests: [{ test: 'ielts', min: 5.5 }, { test: 'topik', min: 3 }] });
    const e = run({ program: p, profile: student({ certs: [{ test: 'topik', score: 3, date: '2026-10-10' }] }) });
    expect(state(e, 'language')).toMatchObject({ state: 'ok', strong: false });
  });

  it('an expired certificate does not count', () => {
    const e = run({ profile: student({ certs: [{ test: 'ielts', score: 7, date: '2024-05-01' }] }) });
    expect(state(e, 'language').state).toBe('fail');
  });

  it('a course that asks for no certificate', () => {
    const e = run({ program: program({ level: 'language', tests: [], tests_required: false }), profile: student({ certs: [], no_certs: true }) });
    expect(state(e, 'language').state).toBe('ok');
    expect(e.verdict).toBe('good');
  });

  it('an unknown language rule is neither met nor missed', () => {
    const e = run({ program: program({ tests: [], tests_required: null }) });
    expect(state(e, 'language').state).toBe('none');
    expect(e.total).toBe(2);
  });

  it('grade within 5 % above the minimum is hard, below it is no', () => {
    // 4.5 of 5 is 87.5 %
    expect(run({ program: program({ min_grade: 85 }) }).verdict).toBe('hard');
    expect(run({ program: program({ min_grade: 80 }) }).verdict).toBe('good');
    expect(run({ program: program({ min_grade: 90 }) }).verdict).toBe('no');
  });

  it('no published minimum is not a failure', () => {
    expect(state(run(), 'grade').state).toBe('none');
  });

  it('over budget is hard', () => {
    // 3 000 000 KRW a semester = 4 286 USD a year
    expect(run({ profile: student({ goals: { level: 'bachelor', budget: 4000 } }) }).verdict).toBe('hard');
    expect(run({ profile: student({ goals: { level: 'bachelor', budget: 4300 } }) }).verdict).toBe('good');
    expect(run({ profile: student({ goals: { level: 'bachelor', budget: 4000 } }) }).total).toBe(3); // the budget is ours, not the university's rule
  });

  it('safe only with a high admission rate', () => {
    expect(run({ university: university({ accept: { high: true } }) }).verdict).toBe('safe');
    expect(run({ stats: { answers: 5, accepted: 4 } }).verdict).toBe('safe');
    expect(run({ stats: { answers: 4, accepted: 4 } }).verdict).toBe('good');
    expect(run({ stats: { answers: 10, accepted: 7 } }).verdict).toBe('good');
  });

  it('safe needs a clear margin too', () => {
    const e = run({ university: university({ accept: { high: true } }), profile: student({ certs: [{ test: 'ielts', score: 5.5, date: '2026-10-10' }] }) });
    expect(e.verdict).toBe('good');
  });

  it('closing day passed: the next intake, unless something else is missing', () => {
    const e = run({ today: '2027-05-29' });
    expect(state(e, 'deadline').state).toBe('fail');
    expect(e.verdict).toBe('wait');
    expect([e.met, e.total]).toEqual([2, 3]);
    const weak = run({ today: '2027-05-29', profile: student({ certs: [{ test: 'ielts', score: 5, date: '2026-10-10' }] }) });
    expect(weak.verdict).toBe('no');
    // By the time the certificate is there, the doors are open again: it is still what to work on.
    expect(weak.fix).toEqual({ test: 'ielts', min: 5.5 });
    expect(run({ today: '2027-05-29', profile: cleanProfile({}) }).verdict).toBe('info');
  });

  it('a recommended day is not a closing day', () => {
    const p = program({ intakes: [{ term: '2027-09', close: '2027-01-15', sure: false, soft: true }] });
    expect(state(run({ program: p, today: '2026-12-22' }), 'deadline')).toMatchObject({ state: 'ok', soft: true, sendBy: '2027-01-08' });
    const after = run({ program: p, today: '2027-02-01' });
    expect(state(after, 'deadline')).toMatchObject({ state: 'ask', close: '2027-01-15' });
    expect(after).toMatchObject({ verdict: 'hard', sendBy: null });
    expect(run({ program: p, today: '2027-09-02' }).verdict).toBe('wait');
    expect(closeOf(p.intakes[0], '2027-01-15')).toBe('2027-01-15');
    expect(closeOf(p.intakes[0], '2027-01-16')).toBeNull();
  });

  it('send-by day passed, closing day not', () => {
    // 2027-05-28 is a Friday; five working days earlier is 2027-05-21
    expect(run().sendBy).toBe('2027-05-21');
    expect(run({ today: '2027-05-21' }).verdict).toBe('good');
    const e = run({ today: '2027-05-24' });
    expect(state(e, 'deadline').state).toBe('near');
    expect(e.verdict).toBe('hard');
  });

  it('takes the next open intake, or the one the student wants', () => {
    const p = program({
      intakes: [
        { term: '2027-03', close: '2026-11-01', sure: true },
        { term: '2027-09', close: '2027-05-28', sure: true },
        { term: '2028-03', close: '2027-11-10', sure: false },
      ],
    });
    expect(run({ program: p }).intake?.term).toBe('2027-09');
    expect(run({ program: p, profile: student({ goals: { level: 'bachelor', term: '2028-03' } }) }).intake?.term).toBe('2028-03');
    expect(run({ program: p, profile: student({ goals: { level: 'bachelor', term: '2027-03' } }) }).intake?.term).toBe('2027-09');
  });

  it('a university may take applications several times for one start', () => {
    const p = program({
      intakes: [
        { term: '2027-03', close: '2027-01-29', sure: true },
        { term: '2027-03', close: '2026-10-23', sure: true },
        { term: '2027-03', close: '2026-12-23', sure: true },
      ],
    });
    // The second round closes before our staff could manage it; the third is the one to aim for.
    expect(run({ program: p, today: '2026-12-20' })).toMatchObject({ intake: { close: '2027-01-29' }, sendBy: '2027-01-22' });
    expect(run({ program: p, today: '2026-10-10' }).intake?.close).toBe('2026-10-23');
    // Only the last one is left, and it is late: still better than nothing.
    expect(state(run({ program: p, today: '2027-01-28' }), 'deadline')).toMatchObject({ close: '2027-01-29', state: 'near' });
    expect(state(run({ program: p, today: '2027-02-01' }), 'deadline')).toMatchObject({ close: '2027-01-29', state: 'fail' });
    expect(openIntakes(p, '2026-10-10', DEFAULT_RULES)).toHaveLength(1);
  });

  it('aims for a start after school is finished', () => {
    const p = program({
      intakes: [
        { term: '2027-04', close: '2027-02-01', sure: true },
        { term: '2027-07', close: '2027-05-01', sure: true },
        { term: '2027-10', close: '2027-08-01', sure: true },
      ],
    });
    const last = { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' };
    const goals = { level: 'bachelor', term: '' };
    expect(run({ program: p, profile: student({ goals }) }).intake?.term).toBe('2027-04');
    const e = run({ program: p, profile: student({ goals, school: last }) });
    expect(e.intake?.term).toBe('2027-07');
    expect(state(e, 'education').state).toBe('ok');
    // The wished start is not offered: the closest one to it.
    expect(run({ program: p, profile: student({ goals: { level: 'bachelor', term: '2027-09' } }) }).intake?.term).toBe('2027-10');
    expect(run({ program: p, profile: student({ goals: { level: 'bachelor', term: '2027-05' } }) }).intake?.term).toBe('2027-04');
    // … but never one before the school is finished.
    expect(run({ program: p, profile: student({ school: last, goals: { level: 'bachelor', term: '2027-04' } }) }).intake?.term).toBe('2027-07');
    // Nothing after school yet: the nearest there is, and it says why not.
    const early = run({ program: { ...p, intakes: p.intakes.slice(0, 1) }, profile: student({ goals, school: last }) });
    expect(state(early, 'education').state).toBe('fail');
  });

  it('unknown dates are neither met nor missed', () => {
    expect(state(run({ program: program({ intakes: [] }) }), 'deadline').state).toBe('none');
    expect(state(run({ program: program({ intakes: [{ term: '2027-09', sure: false }] }) }), 'deadline').state).toBe('none');
  });

  it("a master's needs a bachelor's degree", () => {
    const master = program({ level: 'master' });
    expect(state(run({ program: master }), 'education').state).toBe('fail');
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    expect(state(run({ program: master, profile: student({ uni }) }), 'education').state).toBe('ok');
    expect(run({ program: { ...master, min_grade: 85 }, profile: student({ uni }) }).verdict).toBe('no'); // the university grade counts, not the school one
  });

  it('school must be finished before studies start', () => {
    const last = { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' };
    expect(state(run({ profile: student({ school: last }) }), 'education').state).toBe('ok');
    const march = program({ intakes: [{ term: '2027-03', close: '2027-01-15', sure: true }] });
    expect(state(run({ program: march, profile: student({ school: last }) }), 'education').state).toBe('fail');
  });

  it('12 years of schooling', () => {
    const it12 = program({ school_years: 12 });
    // Eleven, as in Uzbekistan: hard, not impossible, and not counted as met.
    const eleven = run({ program: it12 });
    expect(state(eleven, 'years').state).toBe('ask');
    expect(eleven.verdict).toBe('hard');
    expect([eleven.met, eleven.total]).toEqual([3, 4]);
    const nine = student();
    expect(state(run({ program: it12, profile: { ...nine, school: { ...nine.school, years: 9 } } }), 'years').state).toBe('fail');
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    expect(state(run({ program: it12, profile: student({ uni }) }), 'years').state).toBe('ok');
  });

  it('where the school certificate alone opens nothing', () => {
    const p = program({ school_rule: 'foundation' });
    const e = run({ program: p });
    expect(state(e, 'education')).toMatchObject({ state: 'fail', rule: 'foundation' });
    expect(e.verdict).toBe('no');
    expect(e.fix).toBeNull();
    // Some time at a university may count; a finished degree does.
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2028, finished: false, grade: 80, scale: '100' };
    expect(run({ program: p, profile: student({ uni }) }).verdict).toBe('hard');
    expect(state(run({ program: p, profile: student({ uni: { ...uni, finished: true, end_year: 2026 } }) }), 'education').state).toBe('ok');
    // Nobody is refused before saying a word.
    expect(run({ program: p, profile: cleanProfile({}) }).verdict).toBe('info');
    // The rule is about the certificate, not about degrees.
    expect(state(run({ program: { ...p, level: 'master' }, profile: student({ uni: { ...uni, finished: true } }) }), 'education').state).toBe('ok');
    expect(state(run({ program: program({ school_rule: 'lyceum' }) }), 'education')).toMatchObject({ state: 'ask', rule: 'lyceum' });
  });

  it('another exam of the same language is a question, not a refusal', () => {
    const held = (test: string, score: number, tests: Program['tests']) => state(run({ program: program({ tests }), profile: student({ certs: [{ test, score, date: '2026-10-10' }] }) }), 'language');
    expect(held('toefl', 100, [{ test: 'ielts', min: 6 }])).toMatchObject({ state: 'ask', other: true, have: { test: 'toefl' }, strong: false });
    expect(held('toefl', 60, [{ test: 'ielts', min: 6 }])).toMatchObject({ state: 'fail', have: null });
    // A list that says only «English B2»: C1 proves it, B2 in another exam is for the university to say.
    expect(held('ielts', 7, [{ test: 'cefr_en', min: 4 }]).state).toBe('ok');
    expect(held('ielts', 6, [{ test: 'cefr_en', min: 4 }]).state).toBe('ask');
    expect(held('ielts', 5, [{ test: 'cefr_en', min: 4 }]).state).toBe('fail');
    expect(held('testdaf', 4, [{ test: 'cefr_de', min: 4 }]).state).toBe('ask');
    // Another language proves nothing, and SAT is not a language.
    expect(held('topik', 6, [{ test: 'ielts', min: 5.5 }]).state).toBe('fail');
    expect(held('ielts', 8, [{ test: 'sat', min: 1000 }]).state).toBe('fail');
    // What the list does name decides, whether it is enough or not.
    expect(held('ielts', 5, [{ test: 'ielts', min: 5.5 }, { test: 'toefl', min: 71 }])).toMatchObject({ state: 'fail', other: false });
    expect(held('ielts', 6, [{ test: 'ielts', min: 6 }, { test: 'toefl', min: 80 }])).toMatchObject({ state: 'ok', other: false });
  });

  it('applying without a certificate does not make a degree course safe', () => {
    const none = student({ certs: [], no_certs: true });
    const sure = university({ accept: { high: true } });
    expect(run({ program: program({ tests_required: false }), profile: none, university: sure }).verdict).toBe('good');
    expect(run({ program: program({ level: 'language', tests: [], tests_required: false }), profile: none, university: sure }).verdict).toBe('safe');
  });

  it('yearly price in dollars', () => {
    expect(yearlyUsd({ min: 1400, max: 2800, currency: 'KRW', per: 'semester' }, null, RATES)).toEqual({ min: 2, max: 4 });
    expect(yearlyUsd({ min: 1400, max: 1400, currency: 'KRW', per: 'term' }, null, RATES)).toEqual({ min: 4, max: 4 });
    expect(yearlyUsd({ min: 9000, max: 9000, currency: 'EUR', per: 'total' }, 24, RATES)).toEqual({ min: 5000, max: 5000 });
    expect(yearlyUsd({ min: 1, max: 1, currency: 'GBP', per: 'year' }, null, RATES)).toBeNull();
    expect(yearlyUsd(null, null, RATES)).toBeNull();
  });
});
