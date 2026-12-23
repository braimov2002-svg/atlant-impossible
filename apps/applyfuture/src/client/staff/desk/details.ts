// What the student has changed since, and what of their details has to stand in a paper.
import type { DocType } from '../../../shared/names';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { useDetails, type Group, type Line } from '../../applications/details';
import { useFmt, useT } from '../../context';
import { fields, type FieldPath } from '../../i18n/fields';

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
