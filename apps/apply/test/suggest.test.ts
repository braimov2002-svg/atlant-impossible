import { describe, expect, it } from 'vitest';
import type { University } from '../src/shared/catalog';
import { DEFAULT_RULES } from '../src/shared/match';
import { cleanProfile } from '../src/shared/profile';
import { levelOf, matchAll, tally, unlocks } from '../src/shared/suggest';
import type { Catalog } from '../src/shared/types';
import { program, RATES, student, TODAY, university } from './sample';

const catalog = (...list: Partial<University>[]): Catalog => ({
  version: '1', universities: list.map((u, i) => ({ ...university({ slug: `u${i + 1}`, name: `U${i + 1}`, ...u }), id: i + 1 })),
  rates: RATES, rates_on: TODAY, rules: DEFAULT_RULES, stats: {},
});
const slugs = (c: Catalog, p = student(), want = {}) => matchAll(c, p, TODAY, want).map((m) => m.university.slug);

describe('where can this student go?', () => {
  it('the surest first, the impossible last', () => {
    const c = catalog(
      { slug: 'no', programs: [program({ tests: [{ test: 'ielts', min: 7.5 }] })] },
      { slug: 'hard', programs: [program({ min_grade: 85 })] },
      { slug: 'good' },
      { slug: 'safe', accept: { high: true } },
    );
    expect(slugs(c)).toEqual(['safe', 'good', 'hard', 'no']);
    expect(tally(matchAll(c, student(), TODAY))).toEqual({ safe: 1, good: 1, hard: 1, info: 0, no: 1 });
  });

  it('among equals: the wanted country, then the wanted field, then the price', () => {
    const c = catalog(
      { slug: 'poland', country: 'PL' },
      { slug: 'dear', programs: [program({ tuition: { min: 5_000_000, max: 5_000_000, currency: 'KRW', per: 'semester' } })] },
      { slug: 'cheap' },
      { slug: 'law', programs: [program({ fields: ['law'], tuition: { min: 1, max: 1, currency: 'KRW', per: 'semester' } })] },
    );
    expect(slugs(c)).toEqual(['cheap', 'dear', 'law', 'poland']);
  });

  it('each university shows its best programme of the wanted level', () => {
    const c = catalog({
      programs: [
        program({ code: 'ko', teach: ['ko'], tests: [{ test: 'topik', min: 3 }] }),
        program({ code: 'en' }),
        program({ code: 'ma', level: 'master' }),
        program({ code: 'course', level: 'language', fields: [], tests: [], tests_required: false }),
      ],
    });
    const [m] = matchAll(c, student(), TODAY);
    expect(m.options.map((o) => o.program.code)).toEqual(['en', 'ko']);
    expect(m.best.usd).toBe(Math.round(6_000_000 / 1400));
    expect(matchAll(c, student(), TODAY, { level: 'all' })[0].options).toHaveLength(4);
    expect(matchAll(c, student(), TODAY, { level: 'phd' })).toEqual([]);
  });

  it('narrows by country and field; a course without fields fits any field', () => {
    const c = catalog({ slug: 'kr' }, { slug: 'pl', country: 'PL', programs: [program({ fields: ['law'] })] });
    expect(slugs(c, student(), { countries: ['PL'] })).toEqual(['pl']);
    expect(slugs(c, student(), { field: 'law' })).toEqual(['pl']);
  });

  it('knows the level without being told', () => {
    expect(levelOf(cleanProfile({}))).toBe('bachelor');
    expect(levelOf(cleanProfile({ uni: { degree: 'bachelor' } }))).toBe('master');
    expect(levelOf(cleanProfile({ uni: { degree: 'master' } }))).toBe('phd');
    expect(levelOf(cleanProfile({ uni: { degree: 'bachelor' }, goals: { level: 'language' } }))).toBe('language');
  });

  it('works for someone who has told nothing yet', () => {
    const list = matchAll(catalog({}, {}), cleanProfile({}), TODAY);
    expect(list.map((m) => m.best.ev.verdict)).toEqual(['info', 'info']);
    expect(unlocks(list)).toEqual([]);
  });
});

describe('what one certificate would open', () => {
  const none = student({ certs: [], no_certs: true });
  it('names the score that opens most, not the highest one', () => {
    const c = catalog(
      { programs: [program({ tests: [{ test: 'ielts', min: 5.5 }, { test: 'topik', min: 3 }] })] },
      { programs: [program({ tests: [{ test: 'ielts', min: 5.5 }] })] },
      { programs: [program({ tests: [{ test: 'ielts', min: 7 }] })] },
      // A certificate alone does not help here: the grade is too low as well.
      { programs: [program({ tests: [{ test: 'ielts', min: 5 }], min_grade: 99 })] },
    );
    const list = matchAll(c, none, TODAY);
    expect(unlocks(list)).toEqual([{ test: 'ielts', min: 5.5, count: 2 }, { test: 'topik', min: 3, count: 1 }]);
    // The hopeless one is behind those that lack only the certificate.
    expect(list.at(-1)!.university.slug).toBe('u4');
  });
  it('says nothing about universities that are open already', () => {
    expect(unlocks(matchAll(catalog({}), student(), TODAY))).toEqual([]);
  });
});
