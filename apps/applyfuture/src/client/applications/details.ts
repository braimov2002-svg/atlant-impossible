// The student's details as lines: to copy into a form, in the order forms ask for them, and to compare a paper with.
import { scoreText } from '../../shared/names';
import { SCALES, type Scale } from '../../shared/profile';
import { senderOf } from '../../shared/status';
import type { AppDetail, StudentDetail } from '../../shared/types';
import { makeFmt, useFmt, useT } from '../context';
import { fields, type FieldPath } from '../i18n/fields';
import { places } from '../i18n/profile';
import { typing } from '../i18n/typing';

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

/** Whose details they are. */
export type Whose = Pick<StudentDetail, 'profile' | 'email' | 'phone'>;
/** What is chosen from a list goes into the form in English. */
export function useDetails() {
  const t = useT(typing);
  const name = useT(fields);
  const f = useFmt();
  const en = makeFmt('en');
  return (a: AppDetail, { profile, email, phone }: Whose): Group[] => {
    const { person: p, family: m, school: s, uni: u, certs, extra } = profile;
    // Where the student submits it, the university writes to the student and to nobody else.
    const inbox = senderOf(a.university.submit) === 'us' && a.inbox;
    const called = (key: string, label: string, ...values: (string | number | null | undefined)[]): Line => ({ key, label, values: values.filter(Boolean).map(String) });
    const line = (key: FieldPath | (keyof typeof typing & `${string}.${string}`), ...values: (string | number | null | undefined)[]) => called(key, key in typing ? t(key as keyof typeof typing) : name(key as FieldPath), ...values);
    const group = (key: Group['key'], ...lines: Line[]): Group => ({ key, title: t(`g_${key}`), lines });
    return [
      group(
        'person', line('person.surname', p.surname), line('person.given', p.given), line('person.native_name', p.native_name), line('person.birth_date', ...both(p.birth_date)),
        line('person.gender', p.gender && (p.gender === 'm' ? 'Male' : 'Female')), line('person.birth_place', p.birth_place), line('extra.citizenship', extra.citizenship && en.country(extra.citizenship)),
      ),
      group('passport', line('person.passport_no', p.passport_no), line('person.passport_issued', ...both(p.passport_issued)), line('person.passport_expires', ...both(p.passport_expires))),
      group('reach', called('to.email', t(inbox ? 'to.inbox' : 'to.email'), inbox || email), line('person.phone', p.phone || phone), line('person.address', p.address), line('person.region', regionOf(p.region))),
      group(
        'study', line('school.name', s.name), line('school.city', s.city), line('school.end_year', s.end_year), line('school.years', s.years), line('school.grade', mark(s.grade, s.scale)),
        ...(u ? [line('uni.name', u.name), line('uni.degree', u.degree && en.level(u.degree)), line('uni.major', u.major), line('uni.end_year', u.end_year), line('uni.grade', mark(u.grade, u.scale))] : []),
      ),
      group('certs', ...certs.flatMap((c) => {
        const test = f.test(c.test);
        return [called(`certs.${c.test}`, test, scoreText(c.test, c.score)), called(`certs.${c.test}.date`, t('cert_date', { test }), ...both(c.date)), called(`certs.${c.test}.number`, t('cert_number', { test }), c.number)];
      })),
      group(
        'family', line('family.father_name', m.father_name), line('family.father_job', m.father_job), line('family.father_phone', m.father_phone),
        line('family.mother_name', m.mother_name), line('family.mother_job', m.mother_job), line('family.mother_phone', m.mother_phone), line('family.sponsor', m.sponsor && SPONSOR[m.sponsor]),
      ),
      group('place', line('to.uni', a.university.name), line('to.program', en.text(a.program.name)), ...(a.major || a.full_program.majors?.length ? [line('to.major', a.major)] : []), line('to.term', a.term)),
    ].filter((g) => g.lines.length > 0);
  };
}
