// The card of a programme: whose visa rules it shows, which rounds, and what it takes for prepared.
import { describe, expect, it } from 'vitest';
import type { VisaRule } from '../src/shared/catalog';
import { judge } from '../src/shared/judge';
import { DEFAULT_RULES } from '../src/shared/rounds';
import { roundsOf } from '../src/client/program/dates';
import { visaRules } from '../src/client/program/needs';
import { makeSay } from '../src/client/say';
import { intake, program, RATES, student, sure, TODAY, university } from './sample';

const setting = { rates: RATES, rules: DEFAULT_RULES, today: TODAY };

describe('the visa', () => {
  const rule = (kind: VisaRule['kind'], citizenship: VisaRule['citizenship'], levels: VisaRule['levels'] = []): VisaRule => ({ kind, citizenship, levels, proof: sure() });
  const all = [rule('funds', ''), rule('language', ''), rule('funds', 'UZ'), rule('interview', 'KZ'), rule('fee', '', ['master'])];
  it('a rule for their citizenship stands in for the general one of its kind', () => {
    expect(visaRules(all, 'bachelor', 'UZ')).toEqual([all[1], all[2]]);
    expect(visaRules(all, 'bachelor', 'KZ')).toEqual([all[0], all[1], all[3]]);
    expect(visaRules(all, 'bachelor', 'TJ')).toEqual([all[0], all[1]]);
  });
  it('a rule of another level is not told', () => {
    expect(visaRules(all, 'master', 'TJ')).toEqual([all[0], all[1], all[4]]);
  });
  it('without a citizenship all of them are told', () => {
    expect(visaRules(all, 'bachelor', '')).toEqual(all.slice(0, 4));
  });
});

describe('the rounds', () => {
  it('those that are over are left out, the next one comes first', () => {
    const over = intake({ term: '2027-03', open: '2026-09-01', close: '2026-12-01' });
    const next = intake({ term: '2027-03', open: '2026-12-01', close: '2027-01-15' });
    const last = intake({ term: '2027-03', open: '2026-12-01', close: '2027-02-15' });
    const later = intake({ term: '2027-09', open: null, close: null });
    expect(roundsOf([later, last, over, next], TODAY)).toEqual([next, last, later]);
  });
  it('one without a closing day is not over', () => {
    const rolling = intake({ term: '2027-03', open: null, close: null, rolling: true });
    expect(roundsOf([rolling], TODAY)).toEqual([rolling]);
  });
});

describe('the papers', () => {
  const needs = program({ docs: [{ type: 'passport', required: true, proof: sure() }, { type: 'photo', required: true, proof: sure() }] });
  const missing = (ready: string[] | null, here?: ('passport' | 'photo')[]) =>
    judge(needs, university(), student({ extra: { ready } }), { ...setting, here }).checks.find((c) => c.key === 'papers');
  it('what is uploaded need not be prepared, whatever the questionnaire was told', () => {
    expect(missing([])?.docs).toEqual(expect.arrayContaining(['passport', 'photo']));
    expect(missing([], ['passport'])?.docs).not.toContain('passport');
    expect(missing(['photo'], ['passport'])?.docs ?? []).not.toEqual(expect.arrayContaining(['photo']));
  });
});

describe('only for foreigners', () => {
  const say = makeSay('en');
  const told = (parents: boolean, citizenship: string) => {
    const j = judge(program({ needs: [{ kind: 'foreign', value: parents ? { parents: true } : {}, proof: sure() }] }), university(), student({ extra: { citizenship, parents: '' } }), setting);
    return say.need(j.checks.find((c) => c.key === 'foreign')!, j, 'KR');
  };
  it('that it holds for the parents too is told before anybody says where they are from', () => {
    expect(told(true, '')).toBe(told(true, 'UZ'));
    expect(told(true, '')).toMatch(/parents/);
    expect(told(false, '')).not.toMatch(/parents/);
  });
});
