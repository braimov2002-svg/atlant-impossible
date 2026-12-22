import { describe, expect, it } from 'vitest';
import { addWorkDays, daysBetween, tashkentToday } from '../src/shared/dates';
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
      goals: { level: 'king', countries: ['KR', 'XX'], budget: '8 000' },
      certs: [{ test: 'ielts', score: '6,5', date: '2026-10-10' }, { test: 'nope', score: 1 }],
      extra: true,
    });
    expect(p.person.surname).toBe('KARIMOVA');
    expect(p.person.phone).toBe('+998901234567');
    expect(p.person.passport_no).toBe('FA1234567');
    expect(p.goals).toMatchObject({ level: '', countries: ['KR'], budget: 8000 });
    expect(p.certs).toEqual([{ test: 'ielts', score: 6.5, date: '2026-10-10', number: '' }]);
    expect('extra' in p || 'evil' in p.person).toBe(false);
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

  it('counts how full it is', () => {
    expect(completeness(cleanProfile({})).percent).toBe(0);
    const full = completeness(student());
    expect(full.missing).toEqual([]);
    expect(full.percent).toBe(100);
    expect(completeness(student({ certs: [], no_certs: true })).percent).toBe(100);
    expect(completeness(student({ certs: [] })).missing).toEqual(['certs']);
  });

  it('knows what one application needs', () => {
    expect(missingFor(student(), { level: 'bachelor', country: 'KR' })).toEqual([]);
    expect(missingFor(student({ family: {} }), { level: 'bachelor', country: 'KR' })).toEqual(['family.father_name', 'family.mother_name']);
    expect(missingFor(student({ family: {} }), { level: 'bachelor', country: 'IT' })).toEqual([]);
    expect(missingFor(student(), { level: 'master', country: 'IT' })).toEqual(['uni.name', 'uni.end_year', 'uni.grade']);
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
