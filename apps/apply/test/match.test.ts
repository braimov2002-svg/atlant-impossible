import { describe, expect, it } from 'vitest';
import { cleanProfile } from '../src/shared/profile';
import { DEFAULT_RULES, evaluate, openIntakes, yearlyUsd, type CheckKey } from '../src/shared/match';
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

  it('closing day passed', () => {
    const e = run({ today: '2027-05-29' });
    expect(state(e, 'deadline').state).toBe('fail');
    expect(e.verdict).toBe('no');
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
    // Eleven, as in Uzbekistan: hard, not impossible.
    expect(state(run({ program: it12 }), 'years').state).toBe('near');
    const nine = student();
    expect(state(run({ program: it12, profile: { ...nine, school: { ...nine.school, years: 9 } } }), 'years').state).toBe('fail');
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    expect(state(run({ program: it12, profile: student({ uni }) }), 'years').state).toBe('ok');
  });

  it('yearly price in dollars', () => {
    expect(yearlyUsd({ min: 1400, max: 2800, currency: 'KRW', per: 'semester' }, null, RATES)).toEqual({ min: 2, max: 4 });
    expect(yearlyUsd({ min: 1400, max: 1400, currency: 'KRW', per: 'term' }, null, RATES)).toEqual({ min: 4, max: 4 });
    expect(yearlyUsd({ min: 9000, max: 9000, currency: 'EUR', per: 'total' }, 24, RATES)).toEqual({ min: 5000, max: 5000 });
    expect(yearlyUsd({ min: 1, max: 1, currency: 'GBP', per: 'year' }, null, RATES)).toBeNull();
    expect(yearlyUsd(null, null, RATES)).toBeNull();
  });
});
