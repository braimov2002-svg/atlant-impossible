import { describe, expect, it } from 'vitest';
import { cleanProfile } from '../src/shared/profile';
import type { Program } from '../src/shared/catalog';
import { addWorkDays } from '../src/shared/dates';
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
    expect(run({ program: program({ min_grade: 90, min_scale: '5' }) }).verdict).toBe('no');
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

  it('days on which nobody works in Uzbekistan do not count', () => {
    expect(addWorkDays('2027-03-09', -1)).toBe('2027-03-05'); // the 8th, a Monday
    expect(addWorkDays('2026-12-31', 1)).toBe('2027-01-04'); // New Year on a Friday
  });

  it('papers that go by post leave earlier', () => {
    const at = (over: object, more = {}) => {
      const e = run({ program: program({ intakes: [{ term: '2027-09', close: '2027-05-28', sure: true, ...over }], ...more }) });
      return [e.sendBy, (state(e, 'deadline') as { docsBy: string | null }).docsBy];
    };
    // Closing on a Friday, a week on the way, five working days with us.
    expect(at({}, { method: 'post' })).toEqual(['2027-05-14', null]);
    // The papers may come a week after the closing day: then that one decides.
    expect(at({ docs_by: '2027-06-04' }, { method: 'post' })).toEqual(['2027-05-21', '2027-06-04']);
    expect(at({ docs_by: '2027-06-01' }, { method: 'post' })).toEqual(['2027-05-18', '2027-06-01']);
    // The form is filled in online, but a paper has to come as it is.
    const docs = [{ type: 'school_diploma', required: true, original: true }] as Program['docs'];
    expect(at({ docs_by: '2027-06-01' }, { docs })).toEqual(['2027-05-18', '2027-06-01']);
    // Handed in after the arrival: nothing goes by post.
    expect(at({ docs_by: '2027-06-01' }, { docs: [{ ...docs[0], later: true }] })).toEqual(['2027-05-21', null]);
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

  it('without a wish it is the first start our staff can still make', () => {
    const p = program({ intakes: [{ term: '2027-03', close: '2026-12-24', sure: true }, { term: '2027-09', close: '2027-05-28', sure: true }] });
    const none = student({ goals: { level: 'bachelor', term: '' } });
    expect(run({ program: p, profile: none }).intake?.term).toBe('2027-09');
    expect(run({ program: p, profile: none, today: '2026-12-10' }).intake?.term).toBe('2027-03');
    expect(run({ program: { ...p, intakes: p.intakes.slice(0, 1) }, profile: none })).toMatchObject({ intake: { term: '2027-03' }, verdict: 'hard' });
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

  it('a start that has passed is closed, also without a closing day', () => {
    const e = run({ program: program({ intakes: [{ term: '2026-09', sure: true }] }) });
    expect(state(e, 'deadline')).toMatchObject({ state: 'fail', close: null, days: null });
    expect(e.verdict).toBe('wait');
  });

  it('unknown dates are neither met nor missed', () => {
    expect(state(run({ program: program({ intakes: [] }) }), 'deadline').state).toBe('none');
    expect(state(run({ program: program({ intakes: [{ term: '2027-09', sure: false }] }) }), 'deadline').state).toBe('none');
  });

  it('a start without a closing day is a question four months before studies begin, and over four weeks before', () => {
    const at = (today: string, over: object = {}, more: Partial<Program> = {}) => run({ program: program({ intakes: [{ term: '2027-09', sure: true, ...over }], ...more }), today });
    const door = (...o: Parameters<typeof at>) => state(at(...o), 'deadline').state;
    expect(door('2027-05-04')).toBe('none');
    expect(at('2027-05-05')).toMatchObject({ verdict: 'hard', sendBy: null });
    expect(['2027-05-05', '2027-08-04', '2027-08-05'].map((day) => door(day))).toEqual(['ask', 'ask', 'fail']);
    // Lessons begin on the 20th.
    expect(door('2027-08-23', { start: '2027-09-20' })).toBe('ask');
    // The papers have to be there, or the answers are out: nobody can apply any more.
    expect([door('2027-04-24', { docs_by: '2027-04-24' }), door('2027-04-25', { docs_by: '2027-04-24' })]).toEqual(['none', 'fail']);
    expect(door('2027-07-01', { result: '2027-06-30' })).toBe('fail');
    // Language courses close later.
    expect([door('2027-07-03', {}, { level: 'language' }), door('2027-07-04', {}, { level: 'language' })]).toEqual(['none', 'ask']);
  });

  it("a master's needs a bachelor's degree", () => {
    const master = program({ level: 'master' });
    expect(state(run({ program: master }), 'education').state).toBe('fail');
    // Whoever wants a master's and has not said where they studied gets a question, no refusal.
    const heading = run({ program: master, profile: student({ goals: { level: 'master', countries: ['KR'] } }) });
    expect(state(heading, 'education').state).toBe('info');
    expect(heading.verdict).toBe('info');
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    expect(state(run({ program: master, profile: student({ uni }) }), 'education').state).toBe('ok');
    expect(run({ program: { ...master, min_grade: 85, min_scale: '100' }, profile: student({ uni }) }).verdict).toBe('no'); // the university grade counts, not the school one
    // Whoever studies for a master's has a bachelor's, but no master's yet.
    const further = student({ uni: { ...uni, degree: 'master', end_year: 2029, finished: false } });
    expect(state(run({ program: master, profile: further }), 'education').state).toBe('ok');
    expect(run({ program: master, profile: further }).intake?.term).toBe('2027-09');
    expect(state(run({ program: program({ level: 'phd' }), profile: further }), 'education').state).toBe('fail');
  });

  it('school must be finished before studies start', () => {
    const last = { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' };
    expect(state(run({ profile: student({ school: last }) }), 'education').state).toBe('ok');
    const from = (term: string, end_year = 2027) => run({ program: program({ intakes: [{ term, close: '2027-01-15', sure: true }] }), profile: student({ school: { ...last, end_year } }) });
    // School ends in June. It is only a matter of time: the next start, not a refusal.
    for (const term of ['2027-03', '2027-06']) {
      expect(state(from(term), 'education')).toMatchObject({ state: 'fail', early: true });
      expect(from(term).verdict).toBe('wait');
    }
    expect(state(from('2027-07'), 'education').state).toBe('ok');
    // The year after the next summer too, on New Year's Eve as on the morning after; two more years are no matter of the next start.
    for (const today of ['2026-12-31', '2027-01-01']) {
      const at = (end_year: number) => run({ program: program({ intakes: [{ term: '2027-03', close: '2027-01-15', sure: true }] }), profile: student({ school: { ...last, end_year } }), today });
      expect([at(2028).verdict, at(2029).verdict]).toEqual(['wait', 'no']);
      expect(state(at(2029), 'education')).not.toHaveProperty('early');
    }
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
    // Whoever tells of their school but not how long it took went for eleven years, as everybody did; of somebody silent nothing is known.
    const asked = (school: object) => state(run({ program: it12, profile: cleanProfile({ school }) }), 'years');
    expect(asked({ finished: true })).toMatchObject({ state: 'ask', have: 11 });
    expect(asked({ finished: false, end_year: 2027 })).toMatchObject({ state: 'ask', have: 11 });
    expect(asked({})).toMatchObject({ state: 'info', have: null });
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    expect(state(run({ program: it12, profile: student({ uni }) }), 'years').state).toBe('ok');
    // In the middle of a master's: the four years before it count.
    const further = student({ uni: { ...uni, degree: 'master', finished: false, end_year: 2028 } });
    expect(state(run({ program: program({ school_years: 15 }), profile: further }), 'years')).toMatchObject({ state: 'ok', have: 15 });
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

  it('no exam on the list: nothing is refused and nothing is promised', () => {
    const p = program({ tests: [], tests_required: null });
    const with_ = (program: Program, date: string, ...certs: [string, number][]) => run({ program, profile: student({ certs: certs.map(([test, score]) => ({ test, score, date })), no_certs: !certs.length }) });
    const held = (...certs: [string, number][]) => with_(p, '2026-10-10', ...certs);
    // B2 in the language of the course is all one can have: how much of it is wanted, nobody says.
    expect(state(held(['ielts', 6]), 'language').state).toBe('none');
    // With less, with another language or without any, only the university can say.
    for (const e of [held(), held(['ielts', 3]), held(['ielts', 5]), held(['topik', 5])]) {
      expect(state(e, 'language').state).toBe('ask');
      expect(e.verdict).toBe('hard');
    }
    const korean = { ...p, teach: ['ko'] } as Program;
    expect(['ask', 'ask', 'none']).toEqual([1, 3, 4].map((level) => state(with_(korean, '2026-10-10', ['topik', level]), 'language').state));
    expect(state(run({ program: p, profile: student({ certs: [] }) }), 'language').state).toBe('info');
    expect(state(run({ program: { ...p, level: 'language' }, profile: student({ certs: [], no_certs: true }) }), 'language').state).toBe('none');
    // A certificate is a must, only the score is not known: without one nothing can be sent.
    const must = { ...p, tests_required: true };
    expect(with_(must, '')).toMatchObject({ verdict: 'no', fix: null });
    expect(state(with_(must, '2024-05-01', ['ielts', 7]), 'language')).toMatchObject({ state: 'fail', have: { score: 7 }, until: '2026-05-01' });
    expect(['ask', 'none', 'ask']).toEqual((['ielts', 'ielts', 'topik'] as const).map((test, i) => state(with_(must, '2026-10-10', [test, [5, 6, 5][i]]), 'language').state));
  });

  it('a certificate has to last until the application is there', () => {
    // IELTS holds for two years.
    const held = (date: string, over = {}, today = TODAY) => state(run({ program: program(over), profile: student({ certs: [{ test: 'ielts', score: 6.5, date }] }), today }), 'language');
    expect(held('2026-10-10')).toMatchObject({ state: 'ok', until: null });
    // It runs out before the closing day: good only for whoever hurries.
    expect(held('2025-04-20', {}, '2027-03-15')).toMatchObject({ state: 'near', until: '2027-04-20' });
    expect(held('2025-06-01', {}, '2027-03-15')).toMatchObject({ state: 'ok', until: null });
    // Without a closing day it only has to outlast our own work; that it ends before studies begin is told.
    expect(held('2025-04-20', { intakes: [{ term: '2027-09', sure: true }] }, '2027-03-15')).toMatchObject({ state: 'ok', until: '2027-04-20' });
    // It runs out while the application is with us.
    expect(held('2025-04-20', {}, '2027-04-16')).toMatchObject({ state: 'near', until: '2027-04-20' });
    // Over before the doors open on 1 March.
    expect(held('2025-02-10')).toMatchObject({ state: 'fail', have: { score: 6.5 }, until: '2027-02-10' });
    // Some want it to hold until studies begin.
    expect(held('2025-07-01').state).toBe('ok');
    expect(held('2025-07-01', { tests_to_start: true })).toMatchObject({ state: 'fail', until: '2027-07-01' });
    expect(held('2025-09-05', { tests_to_start: true }).state).toBe('ok');
  });

  it('what no exam gives tells us nothing', () => {
    // The last one is a TOEFL on the new scale, a good result: no reason to refuse anybody.
    for (const c of [{ test: 'ielts', score: 65, date: '2026-10-10' }, { test: 'ielts', score: 6.5, date: '2027-10-10' }, { test: 'toefl', score: 5, date: '2026-10-10' }]) {
      const p = student();
      expect(state(run({ profile: { ...p, certs: [c as never] } }), 'language').state).toBe('info');
    }
  });

  it('between two scales a near miss is a question, on the same one it is a miss', () => {
    const grade = (n: number, scale: string, min_grade: number, min_scale?: Program['min_scale']) =>
      state(run({ program: program({ min_grade, min_scale }), profile: student({ school: { name: 'S', end_year: 2026, finished: true, years: 11, grade: n, scale } }) }), 'grade').state;
    // An American 3.0 of 4 is 75 %.
    expect(grade(72, '100', 75, '4')).toBe('ask');
    expect(grade(69, '100', 75, '4')).toBe('fail');
    expect(grade(75, '100', 75, '4')).toBe('near');
    // 3.6 of 5 is 65 % one way and 72 % another.
    expect(grade(3.6, '5', 75, '4')).toBe('ask');
    expect(grade(3.4, '5', 75, '4')).toBe('fail');
    expect(grade(2.9, '4', 75, '4')).toBe('fail');
    // The university itself says 75 of 100, or 4.5 of 5.
    expect(grade(72, '100', 75, '100')).toBe('fail');
    expect(grade(4.4, '5', 87.5, '5')).toBe('fail');
    expect(grade(4.5, '5', 87.5, '5')).toBe('near');
  });

  it('what a university says of its admissions is about bachelors', () => {
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 95, scale: '100' };
    const e = (level: Program['level']) => run({ program: program({ level }), profile: student({ uni }), university: university({ accept: { high: true } }) }).verdict;
    expect([e('bachelor'), e('master')]).toEqual(['safe', 'good']);
  });

  it('applying without a certificate is not yet beginning a degree course', () => {
    const none = student({ certs: [], no_certs: true });
    const sure = university({ accept: { high: true } });
    // The university tests the language itself, or wants a language course first.
    const free = program({ tests_required: false });
    const e = run({ program: free, profile: none, university: sure });
    expect(state(e, 'language')).toMatchObject({ state: 'ask', free: true });
    expect(e.verdict).toBe('hard');
    expect(run({ program: free, university: sure }).verdict).toBe('safe');
    // A certificate about to run out is no worse than none.
    const ending = student({ certs: [{ test: 'ielts', score: 6.5, date: '2025-04-20' }] });
    expect(run({ program: free, profile: ending, today: '2027-04-16' })).toMatchObject({ verdict: 'hard', met: 3 });
    expect(run({ program: program({ level: 'language', tests: [], tests_required: false }), profile: none, university: sure }).verdict).toBe('safe');
    // Not even a list of exams: a preparatory year that takes everybody.
    expect(state(run({ program: program({ level: 'foundation', tests: [], tests_required: false }), profile: none }), 'language').state).toBe('ok');
  });

  it('a university for women', () => {
    const ewha = university({ flags: ['women_only'] });
    const who = (gender: string) => run({ university: ewha, profile: student({ person: { gender } }) });
    expect([who('f').verdict, who('m').verdict]).toEqual(['good', 'no']);
    // Said before all that could still be put right.
    expect(who('m').checks[0]).toEqual({ key: 'women', state: 'fail' });
    expect(who('').checks.some((c) => c.key === 'women')).toBe(false);
  });

  it('where the places are won in a contest nobody is told that all is well', () => {
    const e = run({ program: program({ contest: true }), university: university({ accept: { high: true } }) });
    expect(state(e, 'contest').state).toBe('near');
    expect(e).toMatchObject({ verdict: 'hard', met: 4, total: 4 });
  });

  it('an exam that is wanted besides the language is named in the answer, not only among the papers', () => {
    const note = { uz: 'SAT natijasi. Kamida 1200.', ru: 'Результат SAT. Не ниже 1200.', en: 'SAT result. 1200 or more.' };
    const e = run({ program: program({ docs: [{ type: 'other', required: true, earned: true, note }] }), university: university({ accept: { high: true } }) });
    expect(state(e, 'earned')).toEqual({ key: 'earned', state: 'ask', note });
    expect(e).toMatchObject({ verdict: 'hard', met: 3, total: 4 });
    // Any other paper is only a paper.
    expect(run({ program: program({ docs: [{ type: 'other', required: true, note }] }) }).checks.some((c) => c.key === 'earned')).toBe(false);
  });

  it('yearly price in dollars', () => {
    expect(yearlyUsd({ min: 1400, max: 2800, currency: 'KRW', per: 'semester' }, null, RATES)).toEqual({ min: 2, max: 4 });
    expect(yearlyUsd({ min: 1400, max: 1400, currency: 'KRW', per: 'term' }, null, RATES)).toEqual({ min: 4, max: 4 });
    expect(yearlyUsd({ min: 9000, max: 9000, currency: 'EUR', per: 'total' }, 24, RATES)).toEqual({ min: 5000, max: 5000 });
    // Half a year is paid for once.
    expect(yearlyUsd({ min: 9000, max: 9000, currency: 'EUR', per: 'total' }, 6, RATES)).toEqual({ min: 10000, max: 10000 });
    expect(yearlyUsd({ min: 1, max: 1, currency: 'GBP', per: 'year' }, null, RATES)).toBeNull();
    expect(yearlyUsd(null, null, RATES)).toBeNull();
  });
});
