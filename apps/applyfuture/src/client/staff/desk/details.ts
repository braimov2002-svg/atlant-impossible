// The student's details as lines: to copy into a form, in the order forms ask for them, and to compare a paper with.
import { scoreText, type DocType } from '../../../shared/names';
import { SCALES, type Scale } from '../../../shared/profile';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { makeFmt, useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { fields, type FieldPath } from '../../i18n/fields';
import { places } from '../../i18n/profile';

export interface Line {
  /** The path in the profile, as the server names it; «to.…» is what the application is for. */
  key: string;
  label: string;
  /** The same thing in every spelling that forms want; none while the student has not filled it in, left out where there is nothing to copy. */
  values?: string[];
}
export interface Group { key: 'person' | 'passport' | 'reach' | 'study' | 'certs' | 'family' | 'place'; title: string; lines: Line[] }

/** 2008-04-12 and 12.04.2008 */
const both = (day: string) => (day ? [day, day.split('-').reverse().join('.')] : []);
const mark = (grade: number | null, scale: Scale) => (grade === null ? '' : `${grade} / ${SCALES[scale].max}`);

const SPONSOR = { parents: 'Parents', self: 'Self', other: 'Other' };
/** The profile keeps the Uzbek name of a region. */
const regionOf = (uz: string) => Object.values(places).find((names) => names[0] === uz)?.[2] ?? uz;

/** What is chosen from a list goes into the form in English. */
export function useDetails() {
  const t = useT(desk);
  const f = useFmt();
  const en = makeFmt('en');
  return (a: AppDetail, { profile, email, phone }: StudentDetail): Group[] => {
    const { person: p, family: m, school: s, uni: u, certs } = profile;
    const line = (key: string, label: string, ...values: (string | number | null | undefined)[]): Line => ({ key, label, values: values.filter(Boolean).map(String) });
    const group = (key: Group['key'], ...lines: Line[]): Group => ({ key, title: t(`g_${key}`), lines });
    return [
      group(
        'person', line('person.surname', t('d_surname'), p.surname), line('person.given', t('d_given'), p.given), line('person.native_name', t('d_native'), p.native_name),
        line('person.birth_date', t('d_birth_date'), ...both(p.birth_date)), line('person.gender', t('d_gender'), p.gender && (p.gender === 'm' ? 'Male' : 'Female')), line('person.birth_place', t('d_birth_place'), p.birth_place),
      ),
      group('passport', line('person.passport_no', t('d_passport_no'), p.passport_no), line('person.passport_issued', t('d_passport_issued'), ...both(p.passport_issued)), line('person.passport_expires', t('d_passport_expires'), ...both(p.passport_expires))),
      group('reach', line('to.email', t(a.inbox ? 'd_inbox' : 'd_email'), a.inbox || email), line('person.phone', t('d_phone'), p.phone || phone), line('person.address', t('d_address'), p.address), line('person.region', t('d_region'), regionOf(p.region))),
      group(
        'study', line('school.name', t('d_school'), s.name), line('school.city', t('d_school_city'), s.city), line('school.end_year', t('d_school_end'), s.end_year), line('school.years', t('d_school_years'), s.years), line('school.grade', t('d_school_grade'), mark(s.grade, s.scale)),
        ...(u ? [line('uni.name', t('d_uni'), u.name), line('uni.degree', t('d_uni_degree'), u.degree && en.level(u.degree)), line('uni.major', t('d_uni_major'), u.major), line('uni.end_year', t('d_uni_end'), u.end_year), line('uni.grade', t('d_uni_grade'), mark(u.grade, u.scale))] : []),
      ),
      group('certs', ...certs.flatMap((c) => {
        const test = f.test(c.test);
        return [line(`certs.${c.test}`, test, scoreText(c.test, c.score)), line(`certs.${c.test}.date`, t('d_cert_date', { test }), ...both(c.date)), line(`certs.${c.test}.number`, t('d_cert_number', { test }), c.number)];
      })),
      group(
        'family', line('family.father_name', t('d_father'), m.father_name), line('family.father_job', t('d_father_job'), m.father_job), line('family.father_phone', t('d_father_phone'), m.father_phone),
        line('family.mother_name', t('d_mother'), m.mother_name), line('family.mother_job', t('d_mother_job'), m.mother_job), line('family.mother_phone', t('d_mother_phone'), m.mother_phone), line('family.sponsor', t('d_sponsor'), m.sponsor && SPONSOR[m.sponsor]),
      ),
      group('place', line('to.uni', t('d_uni'), a.university.name), line('to.program', t('d_to_program'), en.text(a.program.name)), line('to.major', t('d_to_major'), a.major), line('to.term', t('d_to_term'), a.term)),
    ].filter((g) => g.lines.length > 0);
  };
}

/** What the student has changed since sending it, as it stands now. */
export function useChanged() {
  const f = useFmt();
  const name = useT(fields);
  const details = useDetails();
  return (a: AppDetail, who: StudentDetail): Line[] => {
    const all = details(a, who).flatMap((g) => g.lines);
    const { certs, person } = who.profile;
    const now: Record<string, string[]> = { certs: certs.map((c) => f.result(c.test, c.score)), 'person.telegram': person.telegram ? [`@${person.telegram}`] : [] };
    // A scale means nothing without its grade.
    return [...new Set(a.changed.map((path) => path.replace(/\.scale$/, '.grade')))].map((path) => ({ key: path, label: name(path as FieldPath), values: now[path] ?? all.find((l) => l.key === path)?.values }));
  };
}

const NAME = ['person.surname', 'person.given'];
const BIRTH = 'person.birth_date';
const SCHOOL = ['school.name', 'school.end_year'];
const UNI = ['uni.name', 'uni.end_year'];
const PARENTS = ['family.father_name', 'family.mother_name'];
/** What of it has to stand in a paper, letter for letter. */
const STANDS: Record<DocType, string[]> = {
  passport: [...NAME, BIRTH, 'person.gender', 'person.birth_place', 'person.passport_no', 'person.passport_issued', 'person.passport_expires'], photo: [],
  school_diploma: [...NAME, 'school.name', 'school.city', 'school.end_year'], school_transcript: [...NAME, ...SCHOOL, 'school.grade'],
  uni_diploma: [...NAME, 'uni.name', 'uni.degree', 'uni.major', 'uni.end_year'], uni_transcript: [...NAME, 'uni.name', 'uni.major', 'uni.grade'], enrollment: [...NAME, BIRTH, ...SCHOOL, ...UNI],
  language_cert: [...NAME, BIRTH], motivation: ['to.uni', 'to.program', 'to.major', ...NAME], recommendation: [...NAME, 'to.uni'], cv: [...NAME, BIRTH, ...SCHOOL, ...UNI],
  bank_statement: ['family.sponsor', ...PARENTS, ...NAME], sponsor_letter: ['family.sponsor', ...PARENTS, ...NAME], parents_income: ['family.father_name', 'family.father_job', 'family.mother_name', 'family.mother_job'],
  birth_certificate: [...NAME, BIRTH, 'person.birth_place', ...PARENTS], family_certificate: [...NAME, ...PARENTS], parents_passport: PARENTS,
  medical: [...NAME, BIRTH], criminal_record: [...NAME, BIRTH, 'person.passport_no'], portfolio: NAME, experience: NAME,
  moi: [...NAME, ...SCHOOL, ...UNI],
  application_form: [...NAME, BIRTH, 'person.passport_no', 'to.uni', 'to.program', 'to.term'], consent_form: [...NAME, BIRTH, 'school.name'], other: NAME,
};
/** `about`: the exam of a certificate. */
export function standsIn(groups: Group[], type: DocType, about = ''): Line[] {
  const all = groups.flatMap((g) => g.lines);
  const cert = type === 'language_cert' && about ? all.filter((l) => l.key === `certs.${about}` || l.key.startsWith(`certs.${about}.`)) : [];
  return [...STANDS[type].flatMap((k) => all.filter((l) => l.key === k)), ...cert];
}
