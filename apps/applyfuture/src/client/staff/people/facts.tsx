// The profile as our staff need it: read at a glance, copied letter by letter into a university's
// form, put right where the student could not.
import type { ReactNode } from 'react';
import { tashkentToday } from '../../../shared/dates';
import { certEnds } from '../../../shared/rounds';
import { TESTS, levelName, testLabel, type DocType, type TeachLang, type TestKey } from '../../../shared/names';
import { dayText } from '../../../shared/notify';
import { gradePercent, SCALES, type Profile, type Question, type School, type SelfLevel, type Uni } from '../../../shared/profile';
import type { DocInfo, StudentDetail } from '../../../shared/types';
import { useApp, useFmt, useT } from '../../context';
import { answers } from '../../i18n/answers';
import { fields, problems, sections, type FieldPath } from '../../i18n/fields';
import { people } from '../../i18n/people';
import { places, profile } from '../../i18n/profile';
import { nextOnEnter } from '../../profile/ask';
import { drop, DraftBox, save, useDraft } from '../../profile/draft';
import { FORMS } from '../../profile/forms';
import { Saved, Trouble } from '../../profile/sign';
import { setQuery } from '../../router';
import { sectionOf, SECTIONS, type Section } from '../../sections';
import { mayLose, Sheet } from '../../ui/float';
import { Btn, CopyBtn, Icon } from '../../ui/kit';
import '../../css/profile.css';

/** A university's form begins with the person, not with their wishes. */
const ORDER: Section[] = ['person', 'study', 'certs', 'family', 'goals'];
const PATHS: Record<Section, FieldPath[]> = {
  person: ['person.surname', 'person.given', 'person.native_name', 'person.birth_date', 'person.gender', 'person.birth_place', 'extra.citizenship', 'person.passport_no', 'person.passport_issued', 'person.passport_expires', 'person.region', 'person.address'],
  study: ['school.kind', 'school.name', 'school.city', 'school.end_year', 'school.years', 'school.grade', 'uni.name', 'uni.degree', 'uni.major', 'uni.end_year', 'uni.grade', 'extra.studied_in', 'extra.work_years', 'extra.gap_years', 'extra.ready'],
  certs: ['extra.levels', 'extra.interview'],
  family: ['family.father_name', 'family.father_job', 'family.father_phone', 'family.mother_name', 'family.mother_job', 'family.mother_phone', 'extra.parents', 'family.sponsor'],
  goals: ['goals.level', 'goals.countries', 'goals.fields', 'goals.teach', 'goals.term', 'goals.budget', 'extra.grant', 'extra.savings'],
};
/** The question behind an answer, where the two are called differently. */
const ASKED: Partial<Record<FieldPath, Question>> = { 'person.birth_date': 'birth', 'school.kind': 'education', 'extra.work_years': 'work', 'extra.gap_years': 'gap' };

/** A date as it goes into a form: always with its year. */
export function useDay() {
  const { lang } = useApp();
  return (d: string | null) => dayText(d, lang);
}

/** The questions speak to the student («otangiz»); among ourselves they are called otherwise. */
export function useFieldName() {
  const t = useT(people);
  const name = useT(fields);
  return (path: string) => (path in people ? t(path as keyof typeof people) : name((path.startsWith('certs.') ? 'certs' : path) as FieldPath));
}

interface Said { label: string; value: ReactNode; /** What goes into a form: a date as 2007-05-21. */ copy?: string; wrong?: string; /** The student still has to answer it. */ open?: boolean; /** Too long for a cell. */ long?: boolean }

/** One answer, as it is said and as it is copied. */
function useSaid({ profile: p, problems: found, missing }: StudentDetail) {
  const t = useT(people);
  const w = useT(profile);
  const said = useT(answers);
  const place = useT(places);
  const wrong = useT(problems);
  const name = useFieldName();
  const day = useDay();
  const f = useFmt();
  const { person, family, school, uni, goals, extra } = p;
  const year = (x: School | Uni | null) => x?.end_year && (x.finished === false ? t('studying', { year: x.end_year }) : String(x.end_year));
  const grade = (x: School | Uni | null) => {
    if (x?.grade == null) return null;
    const n = gradePercent(x.grade, x.scale);
    return `${f.num(x.grade, 2)} (${f.name(SCALES[x.scale].names)})${n === null ? '' : `, ${t('grade_percent', { n: f.num(n) })}`}`;
  };
  const region = Object.entries(places).find(([, [uz]]) => uz === person.region)?.[0];
  const years = (n: number | null, none: string) => n !== null && (n ? w('years_n', { n }) : none);
  const several = (list: string[]) => f.upper(list.join(', '));
  /** Those that are chosen or counted: said in words, and nothing to copy. */
  const inWords: Partial<Record<FieldPath, ReactNode>> = {
    'person.gender': person.gender && w(person.gender === 'm' ? 'male' : 'female'),
    'person.region': region ? place(region as keyof typeof places) : person.region,
    'family.sponsor': family.sponsor && t(`sponsor_${family.sponsor}`),
    'school.end_year': year(school), 'uni.end_year': year(uni), 'school.grade': grade(school), 'uni.grade': grade(uni),
    'school.years': school.years && w('years_n', { n: school.years }), 'school.kind': school.kind && said(`k_${school.kind}`),
    'uni.degree': uni?.degree && f.level(uni.degree),
    'goals.level': goals.level && f.level(goals.level), 'goals.countries': goals.countries.map(f.country).join(', '), 'goals.fields': goals.fields.map(f.field).join(', '),
    'goals.teach': several(goals.teach.map(f.teach)), 'goals.term': goals.term && f.term(goals.term), 'goals.budget': goals.budget !== null && t('budget_year', { money: f.money(goals.budget, 'USD') }),
    'extra.citizenship': extra.citizenship && f.country(extra.citizenship), 'extra.parents': extra.parents && t(`parents_${extra.parents}`),
    'extra.levels': several((Object.entries(extra.levels) as [TeachLang, SelfLevel][]).map(([l, n]) => (n ? `${f.teach(l)} ${levelName(n)}` : t('level_none', { lang: f.teach(l) })))),
    'extra.interview': extra.interview && (several(extra.interview.map(f.teach)) || t('interview_none')), 'extra.studied_in': extra.studied_in && f.upper(f.teach(extra.studied_in)),
    'extra.savings': extra.savings !== null && f.money(extra.savings, 'USD'), 'extra.grant': extra.grant && t(`grant_${extra.grant}`),
    'extra.ready': extra.ready && (extra.ready.map(f.doc).join(', ') || t('ready_none')),
    'extra.work_years': years(extra.work_years, t('work_none')), 'extra.gap_years': years(extra.gap_years, t('gap_none')),
  };
  const dunno = (path: FieldPath) => {
    const q = ASKED[path] ?? (path.split('.')[1] as Question);
    return extra.unsure.includes(q) && <span className="muted">{t(q === 'countries' || q === 'term' ? 'any' : 'dunno')}</span>;
  };
  return (path: FieldPath): Said => {
    const [part, key] = path.split('.') as ['person', 'surname'];
    const about = { label: name(path), wrong: found[path] && wrong(found[path]), open: missing.includes(path) };
    if (path in inWords) return { ...about, value: inWords[path] || dunno(path), long: path === 'extra.ready' };
    const raw = p[part]?.[key] ?? '';
    return { ...about, copy: raw, value: (/^\d{4}-\d\d-\d\d$/.test(raw) ? day(raw) : key.endsWith('phone') ? f.phone(raw) : raw) || dunno(path) };
  };
}

/** Names and what stands there, each with a press to copy it. */
function Pairs({ items }: { items: Said[] }) {
  const t = useT(people);
  return (
    <div className="pp-pairs-box">
      <dl className="pp-pairs">
        {items.map((x) => (
          <div key={x.label} className={x.long ? 'pp-long' : undefined}>
            <dt>{x.label}</dt>
            <dd>
              <span>{x.value || <span className={x.open ? 'pp-over' : 'muted'}>{t('blank')}</span>}{x.wrong && <em><Icon name="warning-circle/fill" size={16} />{x.wrong}</em>}</span>
              {x.copy && <CopyBtn text={x.copy} label={t('copy_of', { what: x.label })} />}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function useCerts(p: Profile) {
  const t = useT(people);
  const { lang } = useApp();
  const day = useDay();
  const today = tashkentToday();
  return (test?: TestKey): Said[][] => p.certs.filter((c) => !test || c.test === test).map((c) => {
    const end = certEnds(c);
    return [
      { label: t('exam'), value: testLabel(c.test, c.score, lang) },
      { label: t('cert_day'), value: day(c.date), copy: c.date },
      { label: t('cert_until'), value: end && (end < today ? <span className="pp-over">{t('cert_over', { day: day(end) })}</span> : day(end)) },
      { label: t('cert_no'), value: c.number, copy: c.number },
    ].filter((x) => x.value);
  });
}

export function ProfileFacts({ s }: { s: StudentDetail }) {
  const t = useT(people);
  const part = useT(sections);
  const said = useSaid(s);
  const certs = useCerts(s.profile)();
  return (
    <div className="pp-parts">
      {ORDER.map((x) => {
        const list = [...(x === 'certs' ? certs : []), PATHS[x].map(said).filter((i) => i.value || i.wrong || i.open)].filter((items) => items.length);
        const bare = !list.some((items) => items.some((i) => i.value));
        const without = x === 'certs' && s.profile.no_certs && !certs.length;
        return (
          <section key={x} className="pp-part">
            <div className="pp-part-head">
              <h3 className="h3">{part(x)}</h3>
              <Btn kind="quiet" size="s" icon="pencil-simple" aria-label={t('edit_of', { part: part(x) })} onClick={() => setQuery({ edit: x })}>{t('edit')}</Btn>
            </div>
            <div className="stack g12">
              {without ? <p className="muted">{t('no_cert')}</p> : bare && <p className="muted">{t('nothing_in')}</p>}
              {!bare && list.map((items, i) => <Pairs key={i} items={items} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const NAME: FieldPath[] = ['person.surname', 'person.given'];
const PARENTS: FieldPath[] = ['family.father_name', 'family.mother_name'];
/** What a paper says that the profile says too. */
const COMPARE: Partial<Record<DocType, FieldPath[]>> = {
  passport: PATHS.person.filter((x) => !['person.native_name', 'person.region', 'person.address'].includes(x)),
  school_diploma: [...NAME, 'school.name', 'school.end_year', 'school.grade'], school_transcript: [...NAME, 'school.name', 'school.end_year', 'school.grade'],
  uni_diploma: [...NAME, 'uni.name', 'uni.degree', 'uni.major', 'uni.end_year', 'uni.grade'], uni_transcript: [...NAME, 'uni.name', 'uni.major', 'uni.end_year', 'uni.grade'],
  enrollment: [...NAME, 'person.birth_date'], recommendation: NAME, cv: NAME, experience: NAME, medical: [...NAME, 'person.birth_date'], criminal_record: [...NAME, 'person.birth_date', 'person.passport_no'],
  bank_statement: [...PARENTS, 'family.sponsor', 'extra.savings'], sponsor_letter: [...PARENTS, 'family.sponsor'], parents_income: [...PARENTS, 'family.father_job', 'family.mother_job'],
  birth_certificate: [...NAME, 'person.birth_date', 'person.birth_place', ...PARENTS], family_certificate: [...NAME, ...PARENTS], parents_passport: PARENTS,
};
export const isCompared = ({ type, part }: DocInfo) => part !== 'apostille' && (type === 'language_cert' || !!COMPARE[type]);

/** Beside a paper: the answers it must agree with. */
export function Compare({ s, d: { type, about } }: { s: StudentDetail; d: DocInfo }) {
  const t = useT(people);
  const part = useT(sections);
  const said = useSaid(s);
  const certs = useCerts(s.profile)(about && about in TESTS ? (about as TestKey) : undefined);
  const at: Section = type === 'language_cert' ? 'certs' : sectionOf(COMPARE[type]!.find((x) => !NAME.includes(x)) ?? NAME[0]);
  return (
    <section>
      <div className="pp-part-head">
        <h3 className="h3">{t('compare')}</h3>
        <Btn kind="quiet" size="s" icon="pencil-simple" aria-label={t('edit_of', { part: part(at) })} onClick={() => setQuery({ edit: at })}>{t('edit')}</Btn>
      </div>
      {type !== 'language_cert' ? <Pairs items={COMPARE[type]!.map(said)} />
        : certs.length ? <div className="stack g12">{certs.map((items, i) => <Pairs key={i} items={items} />)}</div>
        : <p className="muted">{t('cert_unknown')}</p>}
    </section>
  );
}

/** The student's own questions, answered by one of us. */
export function EditSheet({ s, part, onClose }: { s: StudentDetail; part: Section; onClose: () => void }) {
  return <DraftBox info={s} student={s.id}><Edit part={part} onClose={onClose} /></DraftBox>;
}
function Edit({ part, onClose }: { part: Section; onClose: () => void }) {
  const t = useT(people);
  const w = useT(profile);
  const name = useT(sections);
  const { error } = useDraft();
  const Questions = FORMS[part];
  const close = async () => {
    if (!(await save())) {
      if (!(await mayLose())) return;
      drop();
    }
    onClose();
  };
  return (
    <Sheet
      wide title={name(part)} onClose={() => void close()}
      foot={<div className="pp-edit-foot"><Saved calm={w('by_itself')} /><Btn onClick={() => void close()}>{t('done')}</Btn></div>}
    >
      <div className="pf-box stack g20">
        <p className="muted">{t('edit_note')}</p>
        {!!error && <Trouble />}
        {part === 'certs' ? <Questions /> : <form noValidate onSubmit={(e) => e.preventDefault()} onKeyDown={nextOnEnter}><div className="pf-form"><Questions /></div></form>}
      </div>
    </Sheet>
  );
}
export const isSection = (x: string | null): x is Section => SECTIONS.includes(x as Section);
