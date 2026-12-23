import { describe, expect, it } from 'vitest';
import type { Intake, Program } from '../src/shared/catalog';
import { addDays, addMonths, addWorkDays, setClock, tashkentToday, todayIn } from '../src/shared/dates';
import { aimFor, certEnds, certValid, closeOf, DEFAULT_RULES, isOpen, openIntakes, outBy, postBy, sendByOf, yearlyUsd } from '../src/shared/rounds';
import { intake, program, RATES, student, sure, TODAY } from './sample';

const R = DEFAULT_RULES;
const round = (term: string, close: string | null, over: Partial<Intake> = {}) => intake({ term, open: null, close, result: null, start: null, ...over });
const aim = (intakes: Intake[], o: { goals?: object; school?: object; today?: string; more?: Partial<Program> } = {}) =>
  aimFor(program({ intakes, ...o.more }), student({ goals: { level: 'bachelor', term: '', ...o.goals }, ...(o.school ? { school: o.school } : {}) }), o.today ?? TODAY, R);

describe('the calendar of an institution', () => {
  it('a recommended day is not a closing day', () => {
    const i = round('2027-09', '2027-01-15', { soft: true });
    const p = program({ intakes: [i] });
    expect(sendByOf(p, i, '2026-12-22', R)).toBe('2027-01-08');
    expect([isOpen(i, '2027-02-01'), sendByOf(p, i, '2027-02-01', R), isOpen(i, '2027-09-02')]).toEqual([true, null, false]);
    expect([closeOf(i, '2027-01-15'), closeOf(i, '2027-01-16')]).toEqual(['2027-01-15', null]);
  });

  it('on a device a day ahead or behind it is the day of the server', () => {
    const now = tashkentToday();
    for (const days of [1, -1]) {
      setClock(-days * 864e5);
      expect([tashkentToday(), todayIn('Asia/Tashkent')]).toEqual([addDays(now, -days), addDays(now, -days)]);
    }
    setClock(-20_000); // only the way of the answer, no reason to correct anything
    expect(tashkentToday()).toBe(now);
  });

  it('days on which nobody works in Uzbekistan do not count', () => {
    // 2027-05-28 is a Friday; five working days earlier is 2027-05-21.
    expect(sendByOf(program(), program().intakes[0], TODAY, R)).toBe('2027-05-21');
    expect(addWorkDays('2027-03-09', -1)).toBe('2027-03-05'); // the 8th, a Monday
    expect(addWorkDays('2026-12-31', 1)).toBe('2027-01-04'); // New Year on a Friday
  });

  it('papers that go by post leave earlier', () => {
    const at = (over: Partial<Intake>, more: Partial<Program> = {}) => {
      const p = program({ intakes: [round('2027-09', '2027-05-28', over)], ...more });
      return [sendByOf(p, p.intakes[0], TODAY, R), outBy(p, p.intakes[0], TODAY, R)];
    };
    // Closing on a Friday, a week on the way, five working days with us.
    expect(at({}, { method: 'post' })).toEqual(['2027-05-14', '2027-05-21']);
    // The papers may come a week after the closing day: then that one decides.
    expect(at({ docs_by: '2027-06-04' }, { method: 'post' })).toEqual(['2027-05-21', '2027-05-28']);
    expect(at({ docs_by: '2027-06-01' }, { method: 'post' })).toEqual(['2027-05-18', '2027-05-25']);
    // The form is filled in online, but a paper has to come as it is.
    const docs: Program['docs'] = [{ type: 'school_diploma', required: true, original: true }];
    expect(at({ docs_by: '2027-06-01' }, { docs })).toEqual(['2027-05-18', '2027-05-25']);
    // One that only some have to bring sends nobody to the post.
    expect(at({ docs_by: '2027-06-01' }, { docs: [{ ...docs[0], required: false }] })).toEqual(['2027-05-21', '2027-05-28']);
    // Handed in after the arrival: nothing goes by post.
    expect(at({ docs_by: '2027-06-01' }, { docs: [{ ...docs[0], later: true }] })).toEqual(['2027-05-21', '2027-05-28']);
  });

  it('where the postmark counts, they may leave on that very day', () => {
    const p = (over: Partial<Intake>) => program({ method: 'post', intakes: [round('2027-09', '2027-05-28', over)] });
    const by = (over: Partial<Intake>) => { const x = p(over); return postBy(x, x.intakes[0], TODAY, R); };
    expect([by({}), by({ docs_by: '2027-06-04' }), by({ docs_by: '2027-06-04', postmark: true })]).toEqual(['2027-05-21', '2027-05-28', '2027-06-04']);
    // Where nothing goes by post there is no such day.
    expect(postBy(program(), p({}).intakes[0], TODAY, R)).toBeNull();
    // Our own calendar: the closing day comes first here.
    const posted = p({ docs_by: '2027-05-20', postmark: true });
    expect(outBy(posted, posted.intakes[0], TODAY, R)).toBe('2027-05-20');
  });

  it('a round that is open today and can be made goes before one that opens later', () => {
    const list = [round('2027-03', '2027-02-26', { open: '2027-01-10' }), round('2027-03', '2027-01-29', { open: '2026-12-01' })];
    for (const intakes of [list, [...list].reverse()]) {
      expect(aim(intakes)?.close).toBe('2027-01-29');
      // Our staff cannot make the open one any more.
      expect(aim(intakes, { today: '2027-01-28' })?.close).toBe('2027-02-26');
    }
  });

  it('takes the next open start, or the one the student wants', () => {
    const list = [round('2027-03', '2026-11-01'), round('2027-09', '2027-05-28'), round('2028-03', '2027-11-10')];
    expect(aim(list)?.term).toBe('2027-09');
    expect(aim(list, { goals: { term: '2028-03' } })?.term).toBe('2028-03');
    expect(aim(list, { goals: { term: '2027-03' } })?.term).toBe('2027-09');
  });

  it('without a wish it is the first start our staff can still make', () => {
    const list = [round('2027-03', '2026-12-24'), round('2027-09', '2027-05-28')];
    expect(aim(list)?.term).toBe('2027-09');
    expect(aim(list, { today: '2026-12-10' })?.term).toBe('2027-03');
    expect(aim(list.slice(0, 1))?.term).toBe('2027-03');
  });

  it('there may be several rounds for one start', () => {
    const list = [round('2027-03', '2027-01-29'), round('2027-03', '2026-10-23'), round('2027-03', '2026-12-23')];
    // The second round closes before our staff could manage it; the third is the one to aim for.
    expect(aim(list, { today: '2026-12-20' })?.close).toBe('2027-01-29');
    expect(aim(list, { today: '2026-10-10' })?.close).toBe('2026-10-23');
    expect(aim(list, { today: '2027-02-01' })?.close).toBe('2027-01-29');
    expect(openIntakes(program({ intakes: list }), '2026-10-10', R)).toHaveLength(1);
  });

  it('aims for a start after school is finished', () => {
    const list = [round('2027-04', '2027-02-01'), round('2027-07', '2027-05-01'), round('2027-10', '2027-08-01')];
    const school = { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' };
    expect(aim(list)?.term).toBe('2027-04');
    expect(aim(list, { school })?.term).toBe('2027-07');
    // The wished start is not offered: the closest one to it …
    expect(aim(list, { goals: { term: '2027-09' } })?.term).toBe('2027-10');
    expect(aim(list, { goals: { term: '2027-05' } })?.term).toBe('2027-04');
    // … but never one before the school is finished.
    expect(aim(list, { school, goals: { term: '2027-04' } })?.term).toBe('2027-07');
  });

  it('a start without a closing day is over four weeks before studies begin, or when the papers or the answers are due', () => {
    const open = (today: string, over: Partial<Intake> = {}) => isOpen(round('2027-09', null, over), today);
    expect([open('2027-08-04'), open('2027-08-05')]).toEqual([true, false]);
    expect(open('2027-08-23', { start: '2027-09-20' })).toBe(true);
    expect([open('2027-04-24', { docs_by: '2027-04-24' }), open('2027-04-25', { docs_by: '2027-04-24' })]).toEqual([true, false]);
    expect(open('2027-07-01', { result: '2027-06-30' })).toBe(false);
    expect(isOpen(round('2026-09', null), TODAY)).toBe(false);
  });

  it('yearly price in dollars', () => {
    const at = (min: number, max: number | null, currency: 'KRW' | 'EUR' | 'GBP', per: 'semester' | 'term' | 'total' | 'year' | 'month', months: number | null = null) =>
      yearlyUsd({ months, fees: [{ kind: 'tuition', min, max, currency, per, proof: sure() }] }, RATES);
    expect(at(1400, 2800, 'KRW', 'semester')).toEqual({ min: 2, max: 4 });
    expect(at(1400, null, 'KRW', 'term')).toEqual({ min: 4, max: 4 });
    expect(at(1400, null, 'KRW', 'month')).toEqual({ min: 12, max: 12 });
    expect(at(9000, 9000, 'EUR', 'total', 24)).toEqual({ min: 5000, max: 5000 });
    // Half a year is paid for once.
    expect(at(9000, 9000, 'EUR', 'total', 6)).toEqual({ min: 10000, max: 10000 });
    expect(at(1, 1, 'GBP', 'year')).toBeNull();
    expect(yearlyUsd({ months: 12, fees: [{ kind: 'tuition', min: null, max: null, currency: 'KRW', per: 'year', proof: sure() }] }, RATES)).toBeNull();
    expect(yearlyUsd({ months: 12, fees: [] }, RATES)).toBeNull();
  });

  it('a day ends when it ends there', () => {
    const night = new Date('2027-01-15T16:30:00Z');
    expect([todayIn('Asia/Seoul', night), todayIn('Asia/Tashkent', night), todayIn('America/New_York', night)]).toEqual(['2027-01-16', '2027-01-15', '2027-01-15']);
    expect(todayIn('Nowhere/Land', night)).toBe('2027-01-15');
    expect([addMonths('2026-08-31', 6), addMonths('2026-12-22', 6), addMonths('2027-12-31', 2)]).toEqual(['2027-02-28', '2027-06-22', '2028-02-29']);
  });

  it('a certificate holds for as long as its makers say', () => {
    expect(certEnds({ test: 'ielts', date: '2025-01-10' })).toBe('2027-01-10');
    expect(certEnds({ test: 'cefr_de', date: '2015-01-10' })).toBeNull();
    expect([certValid({ test: 'topik', date: '2025-01-10' }, '2027-01-10'), certValid({ test: 'topik', date: '2025-01-10' }, '2027-01-11')]).toEqual([true, false]);
  });
});
