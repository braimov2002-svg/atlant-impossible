import { describe, expect, it } from 'vitest';
import { addWorkDays, daysBetween, tashkentToday } from '../src/shared/dates';
import { CONDITIONS_MAX, passwordProblem } from '../src/shared/limits';
import { LANGS, testLabel, testName } from '../src/shared/names';
import { cleanProfile, completeness, gradePercent, missingFor, profileProblems } from '../src/shared/profile';
import { student } from './sample';

describe('grades', () => {
  it('become percent', () => {
    expect(gradePercent(4.5, '5')).toBe(87.5);
    expect(gradePercent(80, '100')).toBe(80);
    expect(gradePercent(3.6, '4.5')).toBe(80);
    expect(gradePercent(null, '5')).toBeNull();
  });
});

describe('profile', () => {
  it('keeps what it knows and drops the rest', () => {
    const p = cleanProfile({
      person: { surname: ' karimova ', phone: '90 123-45-67', passport_no: 'fa 1234567', evil: 1 },
      goals: { level: 'king', countries: ['KR', 'Korea', 7], budget: '8 000' },
      certs: [{ test: 'ielts', score: '6,5', date: '2026-10-10' }, { test: 'nope', score: 1 }],
      nonsense: true,
    });
    expect(p.person.surname).toBe('KARIMOVA');
    expect(p.person.phone).toBe('+998901234567');
    expect(p.person.passport_no).toBe('FA1234567');
    expect(p.goals).toMatchObject({ level: '', countries: ['KR'], budget: 8000 });
    expect(p.certs).toEqual([{ test: 'ielts', score: 6.5, date: '2026-10-10', number: '' }]);
    expect('nonsense' in p || 'evil' in p.person).toBe(false);
  });

  it('takes a plain yes or no to a condition, and no end of them', () => {
    const of = (conditions: unknown) => cleanProfile({ extra: { conditions } }).extra.conditions;
    expect(of({ k3jd9x1ab2: true, zz00: false, 'NOT A SEAL': true, aaaa1: 'yes', bbbb2: 1, cccc3: null })).toEqual({ k3jd9x1ab2: true, zz00: false });
    for (const bad of [null, [], 'yes', 7, undefined]) expect(of(bad)).toEqual({});
    // The latest are kept, and the whole list is given each time: that is how an answer is taken back.
    const many = Object.fromEntries(Array.from({ length: CONDITIONS_MAX + 5 }, (_, i) => [`seal${i}`, true]));
    expect(Object.keys(of(many))).toHaveLength(CONDITIONS_MAX);
    expect([`seal0` in of(many), `seal${CONDITIONS_MAX + 4}` in of(many)]).toEqual([false, true]);
    const one = cleanProfile({ extra: { conditions: { aaaa1: true, bbbb2: false } } });
    expect(cleanProfile({ extra: { conditions: { bbbb2: false } } }, one).extra.conditions).toEqual({ bbbb2: false });
    expect(cleanProfile({ extra: { grant: 'no' } }, one).extra.conditions).toEqual({ aaaa1: true, bbbb2: false });
  });

  it('changes only the sections it is given', () => {
    const next = cleanProfile({ goals: { budget: 5000 } }, student());
    expect(next.person.surname).toBe('KARIMOVA');
    expect(next.goals.budget).toBe(5000);
    expect(next.goals.level).toBe('bachelor');
    expect(cleanProfile({ uni: null }, student()).uni).toBeNull();
  });

  it('says what is wrong', () => {
    expect(profileProblems(student(), '2026-12-22')).toEqual({});
    const p = cleanProfile({
      person: { surname: 'КАРИМОВА', passport_no: '123', birth_date: '2020-01-01', phone: '12' },
      school: { grade: 6, scale: '5' },
      certs: [{ test: 'ielts', score: 6.3, date: '2030-01-01' }],
    });
    expect(profileProblems(p, '2026-12-22')).toEqual({
      'person.surname': 'latin', 'person.passport_no': 'passport', 'person.birth_date': 'birth', 'person.phone': 'phone',
      'school.grade': 'grade', 'certs.0.score': 'score', 'certs.0.date': 'future',
    });
  });

  it('a TOEFL on the scale from 1 to 6 is not five points out of 120', () => {
    const said = (score: number) => profileProblems(student({ certs: [{ test: 'toefl', score, date: '2026-10-10' }] }), '2026-12-22')['certs.0.score'];
    expect([1, 4.5, 5, 6].map(said)).toEqual(['toefl', 'toefl', 'toefl', 'toefl']);
    expect([0, 7, 80, 120, 80.5, 121].map(said)).toEqual([undefined, undefined, undefined, undefined, 'score', 'score']);
    // Only the points are wrong: nothing is sent with it, and no other exam is meant.
    expect(missingFor(student({ certs: [{ test: 'toefl', score: 5, date: '' }] }), { level: 'bachelor', country: 'IT' }, '2026-12-22')).toEqual(['certs']);
    expect(profileProblems(student({ certs: [{ test: 'topik', score: 5, date: '' }, { test: 'ielts', score: 5.5, date: '' }] }), '2026-12-22')).toEqual({});
  });

  it('notices a year that contradicts «finished», and parents in Cyrillic', () => {
    const school = { name: 'School No. 17', years: 11, grade: 4.5, scale: '5' };
    const year = (end_year: number, finished: boolean | null) => profileProblems(student({ school: { ...school, end_year, finished } }), '2026-12-22')['school.end_year'];
    expect([year(2026, true), year(2027, false), year(2026, false), year(2030, null)]).toEqual([undefined, undefined, undefined, undefined]);
    expect([year(2027, true), year(2025, false), year(1960, true), year(2040, null)]).toEqual(['year', 'year', 'year', 'year']);

    const parents = student({ family: { father_name: 'Каримов Алишер', mother_name: '-' } });
    expect(profileProblems(parents, '2026-12-22')).toEqual({ 'family.father_name': 'latin' });
    expect(missingFor(parents, { level: 'bachelor', country: 'KR' }, '2026-12-22')).toEqual(['family.father_name']);
    // Where nobody asks for the parents, their names hold nothing up.
    expect(missingFor(parents, { level: 'bachelor', country: 'IT' }, '2026-12-22')).toEqual([]);
  });

  it('counts how full it is', () => {
    expect(completeness(cleanProfile({})).percent).toBe(0);
    const full = completeness(student());
    expect(full.missing).toEqual([]);
    expect(full.percent).toBe(100);
    expect(completeness(student({ certs: [], no_certs: true })).percent).toBe(100);
    expect(completeness(student({ certs: [] })).missing).toEqual(['certs']);
  });

  it('counts what the wish itself makes necessary', () => {
    // Korea asks for both parents, a master's for the university before it.
    expect(completeness(student({ family: {} })).missing).toEqual(['family.father_name', 'family.mother_name']);
    expect(completeness(student({ family: {}, goals: { level: 'bachelor', countries: ['IT'] } })).percent).toBe(100);
    expect(completeness(student({ goals: { level: 'master', countries: ['IT'] } })).missing).toEqual(['uni.name', 'uni.degree', 'uni.end_year', 'uni.grade']);
  });

  it('knows what one application needs', () => {
    expect(missingFor(student(), { level: 'bachelor', country: 'KR' })).toEqual([]);
    expect(missingFor(student({ family: {} }), { level: 'bachelor', country: 'KR' })).toEqual(['family.father_name', 'family.mother_name']);
    expect(missingFor(student({ family: {} }), { level: 'bachelor', country: 'IT' })).toEqual([]);
    expect(missingFor(student(), { level: 'master', country: 'IT' })).toEqual(['uni.name', 'uni.degree', 'uni.end_year', 'uni.grade']);
  });
});

describe('exams', () => {
  it('are named in the language of the reader', () => {
    expect(LANGS.map((l) => testLabel('cefr_de', 4, l))).toEqual(['CEFR B2 (nemis tili)', 'CEFR B2 (немецкий)', 'CEFR B2 (German)']);
    expect(LANGS.map((l) => testName('cefr_en', l))).toEqual(['CEFR (ingliz tili)', 'CEFR (английский)', 'CEFR (English)']);
    expect(LANGS.map((l) => testLabel('sejong', 3, l))).toEqual(['Qirol Sejong instituti (o‘rta 1)', 'Институт короля Седжона (средний 1)', 'King Sejong Institute (Intermediate 1)']);
    expect(LANGS.map((l) => testLabel('ko_course', 4, l))).toEqual(['Koreya universitetidagi koreys tili kursi (4-daraja)', 'Курс корейского при корейском университете (уровень 4)', 'Korean course at a Korean university (level 4)']);
    expect([testLabel('ielts', 6, 'uz'), testLabel('topik', 4, 'ru'), testLabel('toefl', 71, 'en'), testName('sat', 'uz')]).toEqual(['IELTS 6.0', 'TOPIK 4', 'TOEFL iBT 71', 'SAT']);
  });
});

describe('a password', () => {
  it('has to be long enough and more than digits or one thing repeated', () => {
    expect(['1234567', 'x'.repeat(201)].map(passwordProblem)).toEqual(['password_short', 'password_short']);
    expect(['12345678', 'aaaaaaaa', 'abcabcabc'].map(passwordProblem)).toEqual(['password_common', 'password_common', 'password_common']);
    expect(passwordProblem('olma-daraxt')).toBeNull();
  });
});

describe('dates', () => {
  it('today is the day in Tashkent', () => {
    expect(tashkentToday(new Date('2026-12-22T18:59:59Z'))).toBe('2026-12-22');
    expect(tashkentToday(new Date('2026-12-22T19:00:00Z'))).toBe('2026-12-23');
  });
  it('working days skip the weekend', () => {
    expect(addWorkDays('2026-12-18', 1)).toBe('2026-12-21'); // Friday -> Monday
    expect(addWorkDays('2026-12-19', 2)).toBe('2026-12-22'); // Saturday
    expect(addWorkDays('2026-12-22', -2)).toBe('2026-12-18');
    expect(addWorkDays('2026-12-22', 0)).toBe('2026-12-22');
  });
  it('counts days', () => expect(daysBetween('2026-12-22', '2027-01-15')).toBe(24));
});
