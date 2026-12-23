// One component for every question. The questionnaire and the profile ask with the same ones, so
// there is one way to say something, wherever it is said. All of them read and write the draft.
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { Program } from '../../shared/catalog';
import { tashkentToday } from '../../shared/dates';
import { papersFor } from '../../shared/judge';
import { CITIZENSHIPS, COUNTRIES, DOC_TYPES, FIELDS, LEVELS, TEACH_LANGS, TESTS, type Country, type DocType, type Field, type Level, type TeachLang } from '../../shared/names';
import type { Extra, Question, SelfLevel, Uni } from '../../shared/profile';
import { useFmt, useT } from '../context';
import { answers } from '../i18n/answers';
import type { FieldPath } from '../i18n/fields';
import { profile } from '../i18n/profile';
import { useCatalog, useHead } from '../matches';
import { Amount, BLANK_UNI, Day, Grade as Mark, Year } from '../profile/ask';
import { Certs } from '../profile/certs';
import { tell, useDraft, type Changes } from '../profile/draft';
import { confirm } from '../ui/float';
import { Btn, Choice, Flag, Select, Skeleton, Tick } from '../ui/kit';
import { answered, dunno, instead, lastOf, marksOf, NOTHING, type Asked } from './steps';
import '../css/answers.css';

type At = FieldPath | `${FieldPath} ${FieldPath}`;
/** What the programmes still want to know. */
export const AskedBox = createContext<Asked>(NOTHING);

/** The place of a question on the page: links lead to it by its name, or by the path of an answer it holds. */
const Place = ({ q, at, children }: { q: Question; at?: At; children: ReactNode }) => <div className="an-q" data-q={q} data-at={at}>{children}</div>;
/** Only some programmes ask this: a word on why, and how many they are. */
function Why({ q, text, children }: { q: Question; text: ReactNode; children: ReactNode }) {
  const t = useT(answers);
  const n = useContext(AskedBox).open.get(q);
  return <>{children}<small className="an-why">{text}{n ? ` ${t('why_n', { n })}` : ''}</small></>;
}

const UNSURE = '?';
const NONE = '-';
interface Opt<K extends string> { value: K; label: ReactNode }
interface Head { q: Question; at?: At; label: ReactNode; hint?: ReactNode; /** Other words for «I don't know». */ unsure?: string }

/** One answer out of a few. «I don't know» is one of them. */
function One<K extends string>({ q, at, label, hint, unsure, options, value, onChange, loses, children }: Head & {
  options: Opt<K>[]; value: K | ''; onChange: (v: K) => Changes; /** An answer that deletes others: what to ask before it is taken. */ loses?: (v: string) => string | false; children?: ReactNode;
}) {
  const { p } = useDraft();
  const t = useT(answers);
  const give = (v: string) => tell(v === UNSURE ? dunno(p, q) : instead(p, q, onChange(v as K)));
  return (
    <Place q={q} at={at}>
      <Choice<string>
        label={label} hint={hint} options={[...options, { value: UNSURE, label: unsure ?? t('dunno') }]}
        value={value || (p.extra.unsure.includes(q) ? UNSURE : '')}
        onChange={(v) => {
          const title = loses?.(v);
          if (title) void confirm({ title, yes: t('remove'), danger: true }).then((yes) => yes && give(v));
          else give(v);
        }}
      />
      {children}
    </Place>
  );
}
/** Any number of answers; «none of them» and «I don't know» stand alone. What is less likely waits behind a press. */
function Several<K extends string>({ q, at, label, hint, unsure, first, rest = [], more, none, show, value, onChange, children }: Head & {
  first: K[]; rest?: K[]; more?: string; /** «None» is an answer here: an empty list, and not null. */ none?: string; show: (k: K) => ReactNode;
  value: K[] | null; onChange: (v: K[] | null) => Changes; children?: ReactNode;
}) {
  const { p } = useDraft();
  const t = useT(answers);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const list = [...first, ...(open ? rest : rest.filter((k) => value?.includes(k)))];
  const on: string[] = value?.length ? value : none && value ? [NONE] : p.extra.unsure.includes(q) ? [UNSURE] : [];
  const from = first.length;
  useEffect(() => {
    // The button has gone, and the focus with it.
    if (open) box.current?.querySelectorAll('input')[from]?.focus({ preventScroll: true });
  }, [open, from]);
  return (
    <Place q={q} at={at}>
      <div ref={box}>
        <Choice<string>
          many label={label} hint={hint} value={on}
          options={[...list.map((k) => ({ value: k as string, label: show(k) })), ...(none ? [{ value: NONE, label: none }] : []), { value: UNSURE, label: unsure ?? t('dunno') }]}
          onChange={(v) => {
            const pressed = v.find((x) => !on.includes(x));
            const picked = v.filter((x) => x !== NONE && x !== UNSURE) as K[];
            if (pressed === UNSURE) tell(dunno(p, q));
            else tell(instead(p, q, onChange(pressed === NONE ? [] : picked.length ? picked : null)));
          }}
        />
        {more && !open && list.length < first.length + rest.length && <Btn kind="quiet" size="s" icon="plus" className="an-more" onClick={() => setOpen(true)}>{more}</Btn>}
      </div>
      {children}
    </Place>
  );
}
/** A question with several fields of its own: whoever enters one of them hears the question too. */
function Group({ title, hint, className = 'stack g12', children }: { title: string; hint: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} aria-describedby={`${id}-hint`} className={className}>
      <div className="stack g4"><p id={id} className="field-label an-label">{title}</p><p id={`${id}-hint`} className="field-hint">{hint}</p></div>
      {children}
    </div>
  );
}
/** «I don't know» beside something that is typed. */
function Dunno({ q }: { q: Question }) {
  const { p } = useDraft();
  const t = useT(answers);
  return <Tick checked={p.extra.unsure.includes(q) && !answered(p, q)} onChange={(on) => tell(on ? dunno(p, q) : instead(p, q, {}))}>{t('dunno')}</Tick>;
}
/** Those that occur, the most frequent first. */
export function frequent<K extends string>(all: K[], found: readonly K[]) {
  const n = new Map<K, number>();
  for (const x of found) n.set(x, (n.get(x) ?? 0) + 1);
  return all.filter((k) => n.has(k)).sort((a, b) => n.get(b)! - n.get(a)!);
}
/** All programmes; none while the catalog is being read, or empty. */
const usePrograms = (): Program[] => useCatalog().data?.universities.flatMap((u) => u.programs) ?? [];
/** The choices of these come out of the catalog. Until it is here nothing is offered that would then move away from under a thumb. */
const awaits = (Ask: ComponentType) => function Awaited() {
  return useCatalog().loading ? <div className="an-q"><Skeleton lines={3} /></div> : <Ask />;
};
/** The button that shows the rest goes with its press: the keys go on at the first answer it has brought. */
const onward = (place: string, n: number) => void setTimeout(() => document.querySelectorAll<HTMLElement>(`${place} input`)[n]?.focus({ preventScroll: true }));
/** Of the wanted level, if there are any. */
const wanted = (programs: Program[], level: Level | '') => {
  const at = programs.filter((x) => x.level === level);
  return at.length ? at : programs;
};

// --- you and your studies ----------------------------------------------------

function Citizenship() {
  const { p: { extra: { citizenship, unsure } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const [other, setOther] = useState(false);
  const away = citizenship ? citizenship !== 'UZ' : other && !unsure.includes('citizenship');
  return (
    <One<'UZ' | 'other'>
      q="citizenship" at="extra.citizenship" label={t('q_citizenship')} hint={t('citizenship_hint')} value={away ? 'other' : (citizenship as 'UZ' | '')}
      options={[{ value: 'UZ', label: <><Flag country="UZ" />{f.country('UZ')}</> }, { value: 'other', label: t('other_country') }]}
      onChange={(v) => { setOther(v === 'other'); return { extra: { citizenship: v === 'UZ' ? 'UZ' : citizenship === 'UZ' ? '' : citizenship } }; }}
    >
      {away && (
        <div className="an-part">
          <Select
            label={t('which_country')} value={citizenship === 'UZ' ? '' : citizenship} autoComplete="country"
            options={CITIZENSHIPS.filter((c) => c !== 'UZ').map((c) => ({ value: c, label: f.country(c) })).sort((a, b) => a.label.localeCompare(b.label))}
            onChange={(c) => tell({ extra: { citizenship: c } })}
          />
        </div>
      )}
    </One>
  );
}

function Parents() {
  const { p: { extra } } = useDraft();
  const t = useT(answers);
  return (
    <One<'same' | 'other'>
      q="parents" at="extra.parents" label={<Why q="parents" text={t('parents_why')}>{t('q_parents')}</Why>} value={extra.parents}
      options={[{ value: 'same', label: t('yes') }, { value: 'other', label: t('no') }]} onChange={(parents) => ({ extra: { parents } })}
    />
  );
}

function Birth() {
  const t = useT(answers);
  return (
    <Place q="birth">
      <div className="an-typed"><Day at="person.birth_date" label={<Why q="birth" text={t('birth_why')}>{t('q_birth')}</Why>} autoComplete="bday" /><Dunno q="birth" /></div>
    </Place>
  );
}

const KINDS = ['school', 'lyceum', 'college', 'extern'] as const;
type Kind = (typeof KINDS)[number];
type Degree = Exclude<Uni['degree'], ''>;
/** Where they study or studied last, whether that is over, and what only some rules ask about the years before. `whole`: in the profile, where the school has fields of its own. */
export function Education({ whole }: { whole?: boolean }) {
  const { p: { school, uni } } = useDraft();
  const { open, years } = useContext(AskedBox);
  const t = useT(answers);
  const w = useT(profile);
  const last = uni ?? school;
  const told = uni ? uni.degree : school.kind;
  const kinds = KINDS.map((value) => ({ value, label: t(`k_${value}`) }));
  const lengths = [...new Set([9, 10, 11, 12, 13, ...(school.years ? [school.years] : [])])].sort((a, b) => a - b);
  const isDegree = (v: string): v is Degree => v === 'bachelor' || v === 'master';
  const filled = !!uni && !!(uni.name || uni.major || uni.end_year !== null || uni.grade !== null);
  const choose = (v: Kind | Degree): Changes =>
    // Nobody gets to a university without having finished school; who only pressed the wrong button is asked again.
    isDegree(v) ? { school: { finished: true }, uni: uni ? { degree: v } : { ...BLANK_UNI, degree: v } }
    : { school: { kind: v, ...(uni && school.end_year === null ? { finished: null } : {}) }, ...(uni ? { uni: null } : {}) };
  return (
    <One<Kind | Degree>
      q="education" at="school.kind uni.degree" label={t('q_education')} hint={t('education_hint')} value={told} onChange={choose} loses={(v) => filled && !isDegree(v) && w('uni_drop')}
      options={[...kinds, { value: 'bachelor', label: t('k_bachelor') }, { value: 'master', label: t('k_master') }]}
    >
      {(told || last.finished !== null) && (
        <div className="an-part">
          <Choice
            label={t('q_finished')} options={[{ value: 'yes', label: t('finished') }, { value: 'no', label: t('studying') }]}
            value={last.finished === null ? '' : last.finished ? 'yes' : 'no'} onChange={(v) => tell({ [uni ? 'uni' : 'school']: { finished: v === 'yes' } })}
          />
        </div>
      )}
      {uni && (whole || school.kind || open.has('education')) && (
        <div className="an-part"><Choice<Kind> label={t('q_before')} options={kinds} value={school.kind} onChange={(kind) => tell({ school: { kind } })} /></div>
      )}
      {!whole && told && (years > 0 || school.years !== null) && (
        <div className="an-part">
          <Choice label={t('q_years')} hint={t('years_hint')} options={lengths.map((n) => ({ value: String(n), label: w('years_n', { n }) }))} value={String(school.years ?? '')} onChange={(v) => tell({ school: { years: Number(v) } })} />
        </div>
      )}
    </One>
  );
}

function EndYear() {
  const { p } = useDraft();
  const t = useT(answers);
  const part = lastOf(p);
  const { finished } = p[part]!;
  return (
    <Place q="end_year">
      {/* A field of its own for each: what is typed into one is not the answer of the other. */}
      <div className="an-typed" key={part}><Year at={`${part}.end_year`} label={t(finished === null ? 'year_any' : finished ? 'year_done' : 'year_will')} /><Dunno q="end_year" /></div>
    </Place>
  );
}

function Grade() {
  const { p } = useDraft();
  const t = useT(answers);
  return (
    <Place q="grade">
      <Group className="an-typed" title={t('q_grade')} hint={t('grade_hint')}>
        {marksOf(p).map((part) => <Mark key={part} part={part} />)}
        <Dunno q="grade" />
      </Group>
    </Place>
  );
}

// --- what they want ----------------------------------------------------------

function WantedLevel() {
  const { p: { goals: { level } } } = useDraft();
  const programs = usePrograms();
  const t = useT(answers);
  const f = useFmt();
  return (
    <One<Level>
      q="level" at="goals.level" label={t('q_level')} hint={t(level && programs.length && !programs.some((x) => x.level === level) ? 'level_none' : 'level_hint')} unsure={t('dunno_yet')} value={level}
      options={(Object.keys(LEVELS) as Level[]).map((value) => ({ value, label: f.upper(f.level(value)) }))} onChange={(v) => ({ goals: { level: v } })}
    />
  );
}

const BRANCHES = Object.keys(FIELDS) as Field[];
function Fields() {
  const { p: { goals: { fields } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const found = frequent(BRANCHES, usePrograms().flatMap((x) => x.fields));
  const first = (found.length ? found : BRANCHES).slice(0, 8);
  return (
    <Several
      q="fields" at="goals.fields" label={t('q_fields')} hint={t('fields_hint')} unsure={t('dunno_yet')} more={t('more_fields')} show={(x) => f.upper(f.field(x))}
      first={first} rest={BRANCHES.filter((x) => !first.includes(x))} value={fields} onChange={(v) => ({ goals: { fields: v ?? [] } })}
    />
  );
}

function Countries() {
  const { p, p: { goals: { countries } } } = useDraft();
  const { data, error } = useHead();
  const t = useT(answers);
  const f = useFmt();
  const box = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (all) box.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [all]);
  if (!data && !error) return <Place q="countries" at="goals.countries"><Skeleton lines={3} /></Place>;
  const known = data?.countries ?? [];
  // Without the list of the open ones every country is still an answer.
  const open: Country[] = data ? known.filter((k) => k.state === 'open').map((k) => k.code) : Object.keys(COUNTRIES);
  const soon = [...new Set([...known.filter((k) => k.state === 'soon').map((k) => k.code), ...countries])].filter((c) => !open.includes(c)).sort((a, b) => f.country(a).localeCompare(f.country(b)));
  const shown = all ? soon : soon.filter((c) => countries.includes(c));
  const show = (c: Country) => <><Flag country={c} />{f.country(c)}</>;
  return (
    <Several
      q="countries" at="goals.countries" label={t('q_countries')} hint={t('fields_hint')} unsure={t('any')} first={open} show={show}
      value={countries.filter((c) => open.includes(c))} onChange={(v) => ({ goals: { countries: [...(v ?? []), ...countries.filter((c) => !open.includes(c))] } })}
    >
      {shown.length > 0 && (
        <div className="an-part" ref={box}>
          <Choice<Country>
            many label={f.upper(t('soon'))} hint={t('soon_hint')} options={shown.map((c) => ({ value: c, label: show(c) }))} value={shown.filter((c) => countries.includes(c))}
            onChange={(v) => tell(instead(p, 'countries', { goals: { countries: [...countries.filter((c) => open.includes(c)), ...v] } }))}
          />
        </div>
      )}
      {!all && shown.length < soon.length && <Btn kind="quiet" size="s" icon="plus" className="an-more" onClick={() => setAll(true)}>{t('soon_countries', { n: soon.length - shown.length })}</Btn>}
    </Several>
  );
}

/** The starts there are at the wanted level; without a catalog the two usual ones of the next two years. */
export function starts(programs: Program[], level: Level | '', chosen: string, today = tashkentToday()) {
  const month = today.slice(0, 7);
  const next = Number(today.slice(0, 4));
  const known = wanted(programs, level).flatMap((x) => x.intakes.map((i) => i.term));
  const list = (known.length ? known : [next, next + 1, next + 2].flatMap((y) => [`${y}-03`, `${y}-09`])).filter((x) => x > month);
  return [...new Set([...list, ...(chosen ? [chosen] : [])])].sort().slice(0, 12);
}
function Term() {
  const { p: { goals: { level, term } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const [all, setAll] = useState(false);
  const list = starts(usePrograms(), level, term);
  const shown = all ? list : list.filter((x, i) => i < 5 || x === term);
  return (
    <One q="term" at="goals.term" label={t('q_term')} unsure={t('any')} value={term} options={shown.map((value) => ({ value, label: f.upper(f.term(value)) }))} onChange={(v) => ({ goals: { term: v } })}>
      {shown.length < list.length && <Btn kind="quiet" size="s" icon="plus" className="an-more" onClick={() => { setAll(true); onward("[data-q='term']", shown.length); }}>{t('more_terms')}</Btn>}
    </One>
  );
}

const LANGS = Object.keys(TEACH_LANGS) as TeachLang[];
/** The languages somebody may study in, the usual ones first. Only the profile asks this. */
export const Teach = awaits(function Teach() {
  const { p: { goals: { teach } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const [all, setAll] = useState(false);
  const found = useLangs((x) => x.teach);
  const list = [...found, ...LANGS.filter((l) => !found.includes(l) && (all || teach.includes(l)))];
  return (
    <div className="an-q" data-at="goals.teach">
      <Choice many optional label={t('q_teach')} options={list.map((value) => ({ value, label: f.upper(f.teach(value)) }))} value={teach} onChange={(v) => tell({ goals: { teach: v } })} />
      {!all && <Btn kind="quiet" size="s" icon="plus" className="an-more" onClick={() => { setAll(true); onward("[data-at='goals.teach']", list.length); }}>{t('more_langs')}</Btn>}
    </div>
  );
});
/** English comes first everywhere; Korean is what the first country asks for besides. */
function useLangs(of: (p: Program) => TeachLang[]): TeachLang[] {
  const found = frequent(LANGS, usePrograms().flatMap(of)).slice(0, 5);
  return [...new Set<TeachLang>(['en', ...(found.length ? found : (['ko'] as const))])];
}

// --- languages ---------------------------------------------------------------

/** `whole`: in the profile, with the number that stands on the certificate. */
export function Certificates({ whole }: { whole?: boolean }) {
  const t = useT(answers);
  return (
    <Place q="certs" at="certs">
      <Group title={t('q_certs')} hint={t('certs_hint')}><Certs parts={useContext(AskedBox).parts} brief={!whole} /></Group>
    </Place>
  );
}

const SELF: SelfLevel[] = [0, 1, 2, 3, 4, 5, 6];
function OwnLevels() {
  const { p, p: { certs, extra: { levels } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const [added, setAdded] = useState<TeachLang[]>([]);
  // What a certificate says needs no estimate.
  const proven = new Set(certs.map((c) => TESTS[c.test].lang));
  const usual = useLangs((x) => x.teach).slice(0, 3).filter((l) => !proven.has(l));
  const list = [...new Set([...usual, ...(Object.keys(levels) as TeachLang[]), ...added])];
  const say = (l: TeachLang, v: string) => {
    const { [l]: _, ...rest } = levels;
    tell(instead(p, 'levels', { extra: { levels: v ? { ...rest, [l]: Number(v) as SelfLevel } : (rest as Extra['levels']) } }));
  };
  return (
    <Place q="levels" at="extra.levels">
      <Group title={t('q_levels')} hint={t('levels_note')}>
        <div className="an-pair">
          {list.map((l) => (
            <Select key={l} label={f.upper(f.teach(l))} empty={t('not_said')} options={SELF.map((n) => ({ value: String(n), label: t(`lv_${n}`) }))} value={String(levels[l] ?? '')} onChange={(v) => say(l, v)} />
          ))}
          <Select label={t('add_lang')} options={LANGS.filter((l) => !list.includes(l)).map((l) => ({ value: l, label: f.upper(f.teach(l)) })).sort((a, b) => a.label.localeCompare(b.label))} value="" onChange={(l) => l && setAdded([...added, l as TeachLang])} />
        </div>
        <Dunno q="levels" />
      </Group>
    </Place>
  );
}

function Interview() {
  const { p: { extra: { interview, levels } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const usual = useLangs((x) => x.routes.flatMap((r) => (r.kind === 'interview' && r.lang ? [r.lang] : [])));
  const first = [...new Set([...usual, ...(Object.keys(levels) as TeachLang[]).filter((l) => levels[l]), ...(interview ?? [])])];
  return (
    <Several
      q="interview" at="extra.interview" label={t('q_interview')} hint={t('interview_hint')} none={t('interview_none')} show={(l) => f.upper(f.teach(l))}
      first={first} value={interview} onChange={(v) => ({ extra: { interview: v } })}
    />
  );
}

const USUAL: TeachLang[] = ['uz', 'ru', 'en'];
function StudiedIn() {
  const { p: { extra: { studied_in: lang, unsure } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const [other, setOther] = useState(false);
  const away = lang ? !USUAL.includes(lang) : other && !unsure.includes('studied_in');
  return (
    <One<TeachLang | 'other'>
      q="studied_in" at="extra.studied_in" label={t('q_studied')} hint={t('studied_hint')} value={away ? 'other' : lang}
      options={[...USUAL.map((value) => ({ value, label: f.upper(f.teach(value)) })), { value: 'other' as const, label: t('other_lang') }]}
      onChange={(v) => { setOther(v === 'other'); return { extra: { studied_in: v !== 'other' ? v : lang && !USUAL.includes(lang) ? lang : '' } }; }}
    >
      {away && (
        <div className="an-part">
          <Select
            label={t('which_lang')} value={lang && !USUAL.includes(lang) ? lang : ''} onChange={(v) => tell({ extra: { studied_in: v as TeachLang | '' } })}
            options={LANGS.filter((l) => !USUAL.includes(l)).map((l) => ({ value: l, label: f.upper(f.teach(l)) })).sort((a, b) => a.label.localeCompare(b.label))}
          />
        </div>
      )}
    </One>
  );
}

// --- money -------------------------------------------------------------------

function Budget() {
  const { sure: { goals: { budget } } } = useDraft();
  const { data } = useHead();
  const t = useT(answers);
  const f = useFmt();
  const rate = data?.rates.UZS;
  const sum = budget && rate ? t('budget_uzs', { usd: f.num(budget), sum: f.num(Math.round((budget * rate) / 1e5) * 1e5), day: f.day(data!.rates_on) }) : '';
  return (
    <Place q="budget">
      <div className="an-typed"><Amount at="goals.budget" unit="$" label={t('q_budget')} hint={`${t('budget_hint')} ${sum}`.trim()} /><Dunno q="budget" /></div>
    </Place>
  );
}

function Grant() {
  const { p: { extra: { grant } } } = useDraft();
  const t = useT(answers);
  return (
    <One<'must' | 'nice' | 'no'>
      q="grant" at="extra.grant" label={t('q_grant')} hint={grant === 'must' && t('grant_hint')} value={grant}
      options={(['must', 'nice', 'no'] as const).map((value) => ({ value, label: t(`grant_${value}`) }))} onChange={(v) => ({ extra: { grant: v } })}
    />
  );
}

function Savings() {
  const t = useT(answers);
  return (
    <Place q="savings">
      <div className="an-typed"><Amount at="extra.savings" unit="$" label={<Why q="savings" text={t('savings_why')}>{t('q_savings')}</Why>} /><Dunno q="savings" /></div>
    </Place>
  );
}

// --- papers and experience ---------------------------------------------------

const PAPERS = (Object.keys(DOC_TYPES) as DocType[]).filter((d) => DOC_TYPES[d].by === 'student' && d !== 'other');
const BASIC: DocType[] = ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert', 'motivation', 'recommendation', 'cv'];
function Ready() {
  const { p: { uni, goals: { level }, extra: { ready } } } = useDraft();
  const t = useT(answers);
  const f = useFmt();
  const found = frequent(PAPERS, wanted(usePrograms(), level).flatMap(papersFor));
  const first = [...new Set([...(found.length ? found : [...BASIC, ...(uni ? (['uni_diploma', 'uni_transcript'] as const) : [])]), ...(ready ?? [])])];
  return (
    <Several
      q="ready" at="extra.ready" label={t('q_ready')} hint={t('ready_hint')} none={t('ready_none')} show={(d) => f.upper(f.doc(d))}
      first={first} value={ready} onChange={(v) => ({ extra: { ready: v } })}
    />
  );
}

/** «No», a few years, or a number: «more» never stands for one, or a limit could look kept that is not. */
function Years({ q, at, label, hint, none, value }: { q: Question; at: 'extra.work_years' | 'extra.gap_years'; label: string; hint: string; none: string; value: number | null }) {
  const t = useT(answers);
  const w = useT(profile);
  const box = useRef<HTMLDivElement>(null);
  const key = at.slice(6) as 'work_years' | 'gap_years';
  const { p: { extra: { unsure } } } = useDraft();
  const [open, setMore] = useState(value !== null && value > 3);
  const [pressed, setPressed] = useState(false);
  const more = open && !unsure.includes(q);
  useEffect(() => {
    if (pressed && more) box.current?.querySelector('input')?.focus();
  }, [pressed, more]);
  return (
    <One
      q={q} at={at} label={label} hint={hint} value={more ? 'more' : value === null ? '' : String(value)}
      options={[{ value: '0', label: none }, ...[1, 2, 3].map((n) => ({ value: String(n), label: w('years_n', { n }) })), { value: 'more', label: t('more_years') }]}
      onChange={(v) => { setPressed(true); setMore(v === 'more'); return { extra: { [key]: v === 'more' ? null : Number(v) } }; }}
    >
      {more && <div className="an-part an-short" ref={box}><Amount at={at} label={t('how_many')} /></div>}
    </One>
  );
}
function Work() {
  const { p } = useDraft();
  const t = useT(answers);
  return <Years q="work" at="extra.work_years" label={t('q_work')} hint={t('work_hint')} none={t('work_none')} value={p.extra.work_years} />;
}
function Gap() {
  const { p } = useDraft();
  const t = useT(answers);
  return <Years q="gap" at="extra.gap_years" label={t('q_gap')} hint={t('gap_hint')} none={t('gap_none')} value={p.extra.gap_years} />;
}

export const ASK: Record<Question, ComponentType> = {
  citizenship: Citizenship, parents: Parents, birth: Birth, education: Education, end_year: EndYear, grade: Grade,
  level: WantedLevel, fields: awaits(Fields), countries: Countries, term: awaits(Term),
  certs: Certificates, levels: awaits(OwnLevels), interview: awaits(Interview), studied_in: StudiedIn,
  budget: Budget, grant: Grant, savings: Savings,
  ready: awaits(Ready), work: Work, gap: Gap,
};

/** To this question: into view, and the focus on what answers it. */
export function lead(q: Question, root: ParentNode = document) {
  const at = root.querySelector<HTMLElement>(`[data-q='${q}']`);
  const field = at?.querySelector<HTMLElement>('input:checked') ?? at?.querySelector<HTMLElement>('input:not(:disabled), select, button');
  if (!at || !field) return false;
  field.focus({ preventScroll: true });
  at.scrollIntoView({ block: at.offsetHeight > innerHeight / 2 ? 'start' : 'center' });
  return true;
}
