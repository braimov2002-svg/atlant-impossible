import type { Intake, Program, Proof, Route, University } from '../src/shared/catalog';
import type { TestKey } from '../src/shared/names';
import { cleanProfile, type Profile } from '../src/shared/profile';

export const RATES = { USD: 1, KRW: 1400, EUR: 0.9 } as const;
export const TODAY = '2026-12-22';
/** Compared with the page today, by a moderator. */
export const sure = (src = 0, at = TODAY): Proof => ({ state: 'confirmed', src, at });

/** A program and a university with sensible values; tests change what they need. */
export const program = (over: Partial<Program> = {}): Program => ({
  code: 'bachelor-en',
  level: 'bachelor',
  name: { uz: 'Bakalavr, ingliz tilida', ru: 'Бакалавриат на английском', en: "Bachelor's in English" },
  teach: ['en'],
  fields: ['business', 'it'],
  needs: [{ kind: 'education', value: { need: 'school', expected: true }, proof: sure() }],
  routes: [cert('ielts', 5.5), cert('toefl', 71)],
  fees: [{ kind: 'tuition', min: 3_000_000, max: 4_000_000, currency: 'KRW', per: 'semester', year: 2027, proof: sure() }],
  grants: [],
  docs: [
    { type: 'passport', required: true },
    { type: 'photo', required: true },
    { type: 'school_diploma', required: true, apostille: true, translate: ['en', 'ko'] },
    { type: 'school_transcript', required: true },
    { type: 'language_cert', required: true },
    { type: 'bank_statement', required: true, later: true },
    { type: 'recommendation', required: false },
    { type: 'application_form', required: true },
  ],
  intakes: [intake()],
  method: 'portal',
  interview: 'no',
  checked: sure(),
  ...over,
});
/** One start; by default the applications for it have not begun yet. */
export function intake(over: Partial<Intake> = {}): Intake {
  return { term: '2027-09', open: '2027-03-01', close: '2027-05-28', result: '2027-06-30', start: '2027-09-01', sure: true, proof: sure(), ...over };
}
export function cert(test: TestKey, min: number, over: Partial<Route> = {}): Route {
  return { kind: 'certificate', test, min, proof: sure(), ...over };
}

export const university = (over: Partial<University> = {}): University => ({
  slug: 'sample', name: 'Sample University', name_local: '견본대학교', country: 'KR', city: 'Seoul', kind: 'private', type: 'university',
  website: 'https://example.edu', aliases: ['sempl'], about: { uz: 'Seulda.', ru: 'В Сеуле.', en: 'In Seoul.' }, submit: 'portal',
  sources: [{ url: 'https://example.edu/guide', title: 'Guide', kind: 'official' }, { url: 'https://register.example/list', title: 'Register', kind: 'register' }],
  accreditations: [{ body: 'Ministry of Education', until: '2028-02-29', proof: sure(1) }], programs: [program()], ...over,
});

/** A school leaver with IELTS 6.5 and an average of 4.5 out of 5. */
export const student = (over: Record<string, unknown> = {}): Profile =>
  cleanProfile({
    person: {
      surname: 'KARIMOVA', given: 'MALIKA', birth_date: '2008-04-12', gender: 'f', passport_no: 'FA1234567',
      passport_issued: '2024-02-01', passport_expires: '2034-01-31', phone: '+998901234567', address: 'Tashkent, Chilonzor 5',
    },
    family: { father_name: 'KARIMOV ALISHER', mother_name: 'KARIMOVA NODIRA', sponsor: 'parents' },
    school: { kind: 'school', name: 'School No. 17', city: 'Tashkent', end_year: 2026, years: 11, finished: true, grade: 4.5, scale: '5' },
    certs: [{ test: 'ielts', score: 6.5, date: '2026-10-10' }],
    goals: { level: 'bachelor', countries: ['KR'], fields: ['it'], budget: 8000, term: '2027-09' },
    extra: { citizenship: 'UZ', parents: 'same' },
    ...over,
  });
