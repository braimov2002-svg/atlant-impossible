// The seven people of the module's description, for every test that needs somebody.
import { cleanProfile, type Profile } from '../src/shared/profile';

export const NOW = new Date('2026-12-22T06:00:00Z');
const pupil = { kind: 'school', end_year: 2026, finished: true, grade: 4.4, scale: '5' };
const graduate = { degree: 'bachelor', end_year: 2025, finished: true, grade: 82, scale: '100' };
const PAPERS = ['passport', 'photo', 'school_diploma', 'school_transcript', 'uni_diploma', 'uni_transcript', 'cv', 'motivation', 'language_cert'];
export const person = (o: { school?: object; uni?: object; certs?: object[]; goals: object; extra?: object }): Profile =>
  cleanProfile({
    school: { ...pupil, ...o.school }, ...(o.uni ? { uni: o.uni } : {}), certs: o.certs ?? [], no_certs: !o.certs?.length, goals: o.goals,
    extra: { citizenship: 'UZ', parents: 'same', interview: [], ready: PAPERS, ...o.extra },
  });

export const PEOPLE: Record<string, Profile> = {
  '1. IELTS 6.5, bachelor, Korea': person({ certs: [{ test: 'ielts', score: 6.5, date: '2026-09-12' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 4 } } }),
  '2. IELTS 5.0, bachelor, Korea': person({ certs: [{ test: 'ielts', score: 5, date: '2026-09-12' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 3 } } }),
  "3. IELTS 4.5, master's, Italy": person({ uni: graduate, certs: [{ test: 'ielts', score: 4.5, date: '2026-09-12' }], goals: { level: 'master', countries: ['IT'] }, extra: { levels: { en: 3 }, studied_in: 'uz', interview: ['en'] } }),
  '4. no certificate, says B1, ready for an interview': person({ goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 3 }, interview: ['en'] } }),
  '5. no English, TOPIK 3': person({ certs: [{ test: 'topik', score: 3, date: '2026-10-18' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { ko: 3, en: 0 } } }),
  '6. no language papers at all, little money': person({ goals: { level: '', countries: ['KR'], budget: 1500 }, extra: { levels: { en: 0, ko: 0 } } }),
  '7. IELTS run out': person({ certs: [{ test: 'ielts', score: 7, date: '2024-06-01' }], goals: { level: 'bachelor', countries: ['KR'] }, extra: { levels: { en: 5 } } }),
};
