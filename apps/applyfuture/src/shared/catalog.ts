// What students read of the catalog: one document for each institution. The truth stands in the
// tables of the database (shared/facts.ts); whenever a row is confirmed or changed there,
// the document is put together anew (shared/publish.ts). Drafts never get in: where one is still
// waiting to be checked, the document says "not determined", never the drafted value.
import { addMonths } from './dates.ts';
import type { Country, Currency, DocType, Field, Level, Section, TeachLang, TestKey, Text3 } from './names.ts';
import { gradePercent, type Scale } from './profile.ts';

/**
 * official – the institution's own page; register – the list of a ministry or an accreditation body;
 * portal – a national portal for students; other – somebody else's words: good enough to look
 * further, never to confirm anything with.
 */
export const SOURCE_KINDS = ['official', 'register', 'portal', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export interface Source {
  url: string;
  title: string;
  kind: SourceKind;
}

/** How far a fact can be trusted, and where it comes from. */
export interface Proof {
  /** `unknown`: the page was looked at and does not say, or (`at` is empty) nobody has looked yet. */
  state: 'confirmed' | 'unknown' | 'outdated';
  /** Which of the institution's `sources` it is from; -1: none is named. */
  src: number;
  /** The day it was compared with that page. */
  at: string;
  /** A program compared it, no person: whoever shows the day has to say so. */
  auto?: true;
  /** Said of another start than the one it is shown for, which has nothing of its own yet (`forTerm`): that other one. */
  term?: string;
}
export interface Fact {
  proof: Proof;
  /** Holds for this start only, 'YYYY-MM'. Left out: for every start. */
  term?: string;
  note?: Text3;
}

/** One round of applications for one start; there may be several for the same. */
export interface Intake extends Fact {
  /** The start of studies, 'YYYY-MM'. */
  term: string;
  open: string | null;
  close: string | null;
  /** The papers themselves have to be there by this day. */
  docs_by?: string | null;
  result?: string | null;
  start?: string | null;
  /** Applications are taken all the time, or for as long as there are places. */
  rolling?: true;
  /** `close` is the day the institution recommends; it looks at later applications too. */
  soft?: true;
  /** `docs_by` is the last day to post the papers, not the one they have to be there by. */
  postmark?: true;
  /** The days are confirmed and not outdated. */
  sure: boolean;
}

interface Values {
  /**
   * `rule`: 'foundation' – the ordinary school certificate is not enough by itself; 'lyceum' – only that of a lyceum or college is.
   * `expected`: may those apply who finish before studies begin? Left out: the page does not say.
   */
  education: { need: 'school' | 'bachelor' | 'master'; rule?: 'foundation' | 'lyceum'; expected?: boolean };
  /** The lowest average, on each scale the page names it on. Empty: the page asks for none. */
  grade: { on: Partial<Record<Scale, number>> };
  /** Only an ordinary school, lyceum or college counts: none finished by an exam for externs, at home or online. */
  ordinary: object;
  /** Years of schooling behind them. `foundation`: a preparatory year, or a finished first year at a university, makes up for one that is missing. */
  years: { min: number; foundation?: true };
  /** Only for people who are not citizens of the country; `parents`: nor may either of their parents be. */
  foreign: { parents?: boolean };
  /** Money to show in a bank account. */
  funds: { amount: number; currency: Currency };
  age: { min?: number; max?: number };
  /** Years since they last studied, at most. */
  gap: { max: number };
  work: { years: number };
  /** Another exam, besides the language. `issued_from`: taken on that day or later. */
  exam: { test: TestKey; min: number; issued_from?: string };
  /** The choice is made after an interview or, `form`, an entrance exam of the institution's own. */
  interview: { form?: 'interview' | 'exam'; place?: 'online' | 'onsite' };
  /** Whoever meets the requirements is not yet in: the places are won. */
  contest: object;
  /** Admits women only. Told on the card; it decides nothing here. */
  women: object;
  /** Anything else; `note` says what. */
  other: object;
}
export type RequirementKind = keyof Values;
export type RequirementValue<K extends RequirementKind> = Values[K];
/**
 * Words of `group` that mean the same in every programme, for what other parts of the catalogue have to know:
 * transfer – it takes only those who have studied some years elsewhere already; direct, indirect – the kind of school certificate
 * it is for, by the German word for it; foundation – a preparatory year at another university of the country counts too;
 * language – of a preparatory year: whoever finishes it needs no further proof of the language at this institution;
 * short – a language course of a few weeks: it stands for no semester of one.
 */
export const MARKS = ['transfer', 'direct', 'indirect', 'foundation', 'language', 'short'] as const;
export type Mark = (typeof MARKS)[number];
export const isMarked = (p: Pick<Program, 'needs'>, mark: Mark) => p.needs.some((n) => n.kind === 'other' && n.group === mark && n.proof.state === 'confirmed');
/** `value` is null while it is not determined. `soft`: recommended, not a must. */
/** `group`: of the requirements that share this word one is enough. */
export type Requirement = { [K in RequirementKind]: Fact & { kind: K; value: Values[K] | null; soft?: true; group?: string } }[RequirementKind];

/**
 * The ways to show that one knows the language; any one is enough.
 * certificate – IELTS, TOPIK and the like, one entry for each exam; own_exam – the institution tests it itself;
 * interview – it hears it in an interview; moi – a letter that earlier studies were in that language;
 * conditional – admitted now, a language course comes first; none – no proof is asked for.
 * any – nothing is determined yet.
 */
export const ROUTE_KINDS = ['certificate', 'own_exam', 'interview', 'moi', 'conditional', 'none'] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];
export interface Route extends Fact {
  kind: RouteKind | 'any';
  test?: TestKey;
  min?: number;
  /** Lowest scores of single parts. */
  sections?: Partial<Record<Section, number>>;
  /** The certificate must still hold on the day studies begin. */
  to_start?: true;
  /** Taken on that day or later. */
  issued_from?: string;
  /** Not older than so many months on the day one applies. */
  max_months?: number;
  /** Not every certificate of this kind counts: the note says which do. */
  only?: true;
  lang?: TeachLang;
  /** The language course or preparatory year of the same institution that comes first, by its code. */
  course?: string;
  place?: 'online' | 'onsite';
}

export const FEE_KINDS = ['tuition', 'application', 'admission', 'insurance', 'dormitory', 'other'] as const;
export type FeeKind = (typeof FEE_KINDS)[number];
/** term: the ten weeks a language course is paid by, four of them a year. */
export const FEE_PER = ['semester', 'year', 'term', 'total', 'month', 'once'] as const;
export interface Fee extends Fact {
  kind: FeeKind;
  /** null: not determined. */
  min: number | null;
  max: number | null;
  currency: Currency;
  per: (typeof FEE_PER)[number];
  /** The study year the price is of. */
  year?: number;
}
export interface Grant extends Fact {
  name: Text3;
  covers: 'full' | 'part' | '';
}
export interface DocNeed extends Partial<Fact> {
  type: DocType;
  required: boolean;
  /** The scan must carry an apostille (or consular legalisation): true – to apply; 'after' – only once they are admitted. */
  apostille?: boolean | 'after';
  /** A translation into any ONE of these languages is needed. */
  translate?: TeachLang[];
  /** The paper itself goes to the institution by post: true – with the application; 'after' – once they are admitted, a scan is enough until then. */
  original?: boolean | 'after';
  /** Not needed to apply; asked for later. */
  later?: boolean;
  /** Whoever writes it sends it to the institution themselves: there is nothing to upload, and the note says who and how. */
  direct?: true;
  /** The page says that papers are needed and not which: it stands in `Program.unlisted`. */
  unlisted?: true;
}

/** What may differ from one citizenship to another. */
export interface Terms {
  intakes: Intake[];
  needs: Requirement[];
  routes: Route[];
  fees: Fee[];
  grants: Grant[];
  docs: DocNeed[];
}
export const METHODS = ['portal', 'national', 'email', 'post', ''] as const;
export interface Program extends Terms {
  code: string;
  level: Level;
  name: Text3;
  teach: TeachLang[];
  fields: Field[];
  majors?: string[];
  months?: number | null;
  /** How one applies there. */
  method: (typeof METHODS)[number];
  apply_url?: string | null;
  /** Is there an interview? Worked out from the requirements and the ways to show the language. */
  interview: 'yes' | 'maybe' | 'no' | '';
  notes?: Text3 | null;
  /** Papers it needs, but the page does not say more of them; nobody can tell then that the list is complete. */
  unlisted?: DocNeed[];
  /** The whole programme was compared with the official page: nothing it asks for is missing here. */
  checked: Proof;
  /** For citizens of these countries, whatever differs from the above: whole lists. */
  only?: Partial<Record<Country, Partial<Terms> & Pick<Program, 'unlisted'>>>;
}

export const INSTITUTION_TYPES = ['university', 'institute', 'college', 'language_school'] as const;
/** Who submits: portal – the student, on the institution's site; cabinet – our team hands it over to a partner; api – straight into a partner's system, which comes later and is refused until then. */
export const SUBMITS = ['api', 'cabinet', 'portal'] as const;
export interface Accreditation extends Fact {
  body: string;
  number?: string;
  from?: string | null;
  until?: string | null;
}
export interface University {
  slug: string;
  name: string;
  name_local?: string;
  country: Country;
  city: string;
  kind: 'public' | 'private' | '';
  type: (typeof INSTITUTION_TYPES)[number];
  website: string;
  /** Other spellings people type: 'vusong', 'сеул', 'snu'. */
  aliases: string[];
  qs_rank?: number | null;
  /** The page of the ranking where one can look it up. */
  qs_url?: string | null;
  about?: Text3 | null;
  submit: (typeof SUBMITS)[number];
  /** Invented or old data for trying things out; every page says so. */
  demo?: true;
  sources: Source[];
  accreditations: Accreditation[];
  programs: Program[];
  /** As the lists have it, without the notes (publish.ts `briefOf`). The whole of it is read when somebody opens its page. */
  brief?: true;
}

export const VISA_KINDS = ['funds', 'language', 'interview', 'document', 'fee', 'work', 'other'] as const;
/** What the country asks for to let a student in. It is no requirement of an institution and is never mixed up with those. */
export interface VisaRule extends Fact {
  /** For citizens of this country only; '' – for everybody. */
  citizenship: Country | '';
  /** Of these studies only; empty: of all. */
  levels: Level[];
  kind: (typeof VISA_KINDS)[number];
  amount?: number | null;
  currency?: Currency | null;
}
export interface CountryInfo {
  code: Country;
  name: { uz: string; ru: string; en: string };
  currency: Currency;
  /** 'Asia/Seoul': a closing day ends when it ends there. */
  zone: string;
  /** open – searched; soon – announced, one can ask to be told. */
  state: 'open' | 'soon';
  /** The official list of recognised institutions: "M of N have been entered". */
  list: { name: string; url: string; count: number; at: string } | null;
  /** How many institutions of it students can see here. */
  entered: number;
  visa: VisaRule[];
  /** Of the visa rules. */
  sources: Source[];
}

// --- reading it ------------------------------------------------------------

/** Half a year after the last look nobody knows any more whether a fact still holds. */
export const FRESH_MONTHS = 6;
export const isStale = (p: Proof, today: string) => p.state === 'outdated' || (!!p.at && addMonths(p.at, FRESH_MONTHS) < today);
/** Confirmed, and lately enough to rely on. */
export const isSolid = (p: Proof, today: string) => p.state === 'confirmed' && !isStale(p, today);

/** Checked by a program only. */
export const isAuto = (p: Proof) => p.auto === true;
/** Every proof behind what students see of an institution. */
export function proofsOf(u: Pick<University, 'accreditations' | 'programs'>): Proof[] {
  const of = (list: { proof?: Proof }[]) => list.flatMap((x) => x.proof ?? []);
  const terms = (t: Partial<Terms> & Pick<Program, 'unlisted'>) => [t.intakes, t.needs, t.routes, t.fees, t.grants, t.docs, t.unlisted].flatMap((list) => of(list ?? []));
  return [...of(u.accreditations), ...u.programs.flatMap((p) => [p.checked, ...terms(p), ...Object.values(p.only ?? {}).flatMap((t) => terms(t ?? {}))])];
}
/** Has a program alone checked any of what students see of it? */
export const autoChecked = (u: University): boolean => proofsOf(u).some(isAuto);

/** The rows of the same thing: a more special one takes the place of the general one. `null`: each stands for itself. Alternatives are replaced all together. */
const topic = {
  intakes: (x: Intake) => x.term,
  needs: (x: Requirement) => (x.group ? `group:${x.group}` : x.kind === 'other' || x.kind === 'exam' ? null : x.kind === 'interview' && x.value?.form === 'exam' ? 'entrance' : x.kind),
  routes: (x: Route) => `${x.kind}:${x.test ?? ''}:${x.lang ?? ''}`,
  fees: (x: Fee) => x.kind,
  grants: () => null,
  docs: (x: DocNeed) => (x.type === 'other' || x.type === 'recommendation' ? null : x.type),
} satisfies { [K in keyof Terms]: (x: Terms[K][number]) => string | null };
const topicOf = (key: keyof Terms) => topic[key] as (x: unknown) => string | null;

/** The general rows without those a special one speaks for, then the special ones. */
export function mergeRows<K extends keyof Terms>(key: K, general: Terms[K], special: Terms[K]): Terms[K] {
  const of = topicOf(key);
  const taken = new Set((special as unknown[]).map(of));
  return [...(general as unknown[]).filter((x) => of(x) === null || !taken.has(of(x))), ...special] as Terms[K];
}

/**
 * Of facts that hold for one start only: those of this one. What the page has named only for other
 * starts comes from the last of these; its proof names that start, and nobody relies on it for this one.
 */
function forTerm<K extends 'needs' | 'routes' | 'fees' | 'grants' | 'docs'>(key: K, rows: Terms[K], term: string): Terms[K] {
  const list = rows as (Fact & Terms[K][number])[];
  if (!list.some((x) => x.term)) return rows;
  const of = topicOf(key);
  const here = mergeRows(key, list.filter((x) => !x.term) as Terms[K], list.filter((x) => x.term && x.term === term) as Terms[K]);
  const known = new Set((here as unknown[]).map(of));
  // Of what there may be several (grants, other conditions, other papers) those of this start are all there are, once it has some.
  const sort = (x: object) => ('kind' in x ? x.kind : 'type' in x ? x.type : '');
  const own = new Set(list.filter((x) => x.term === term).map(sort));
  const others = list.filter((x) => x.term && x.term !== term && (of(x) === null ? !own.has(sort(x)) : !known.has(of(x))));
  const last = others.map((x) => x.term!).sort().at(-1);
  return [...here, ...others.filter((x) => x.term === last).map((x) => (x.proof && x.proof.state !== 'unknown' ? { ...x, proof: { ...x.proof, state: 'outdated', term: last } } : x))] as Terms[K];
}

/** The programme as it is for one person: citizens of some countries have terms of their own, and so has a certain start. */
export function programFor(p: Program, citizenship: Country = '', term = ''): Program {
  const { only, ...rest } = p;
  const x: Program = { ...rest, ...(citizenship ? only?.[citizenship] : {}) };
  // Papers nobody could list are weighed together with those that are: either may be said of one start only.
  const docs = forTerm('docs', [...x.docs, ...(x.unlisted ?? [])], term);
  const unlisted = docs.filter((d) => d.unlisted);
  return {
    ...x, unlisted: unlisted.length ? unlisted : undefined,
    needs: forTerm('needs', x.needs, term), routes: forTerm('routes', x.routes, term), fees: forTerm('fees', x.fees, term),
    grants: forTerm('grants', x.grants, term), docs: unlisted.length ? docs.filter((d) => !d.unlisted) : docs,
  };
}

/** Both name the same page, compared on the same day and by the same (a person or a program), for the same intake. */
export const sameProof = (a?: Proof | null, b?: Proof | null) => !!a && !!b && a.state === b.state && a.src === b.src && a.at === b.at && a.term === b.term && isAuto(a) === isAuto(b);
/** What more than half of a list rests on: it can be said once for all of them. */
export const commonProof = (list: (Proof | undefined)[]): Proof | null => list.find((a) => list.filter((b) => sameProof(a, b)).length * 2 > list.length) ?? null;

type Has<K extends keyof Program> = Pick<Program, K>;
export const needOf = <K extends RequirementKind>(p: Has<'needs'>, kind: K) => p.needs.find((n): n is Extract<Requirement, { kind: K }> => n.kind === kind);
/** The price of studies, when it is known. */
export function tuitionOf(p: Has<'fees'>): (Fee & { min: number; max: number }) | null {
  const f = p.fees.find((x) => x.kind === 'tuition' && x.min !== null);
  return f ? { ...f, min: f.min!, max: f.max ?? f.min! } : null;
}
/** What applying costs; an amount of 0: nothing. null: not determined. */
export function applicationFee(p: Has<'fees'>): { amount: number; currency: Currency; proof: Proof } | null {
  const f = p.fees.find((x) => x.kind === 'application' && x.min !== null);
  return f ? { amount: f.min!, currency: f.currency, proof: f.proof } : null;
}
export interface TestNeed {
  test: TestKey;
  min: number;
}
/** The certificates that open this programme, any one of them. */
export const certsFor = (p: Has<'routes'>): TestNeed[] => p.routes.flatMap((r) => (r.kind === 'certificate' && r.test && r.min !== undefined ? [{ test: r.test, min: r.min }] : []));
/** Must there be a certificate? null: not determined. */
export function certNeeded(p: Has<'routes'>): boolean | null {
  const known = p.routes.filter((r) => r.kind !== 'any');
  return known.length ? known.every((r) => r.kind === 'certificate') : null;
}
/** The lowest average in percent, by the least friendly way to convert it; null: none is asked for. */
export function gradeNeeded(on: Partial<Record<Scale, number>>): number | null {
  const all = (Object.entries(on) as [Scale, number][]).map(([scale, min]) => gradePercent(min, scale)).filter((x): x is number => x !== null);
  return all.length ? Math.max(...all) : null;
}
/** The country's own recognition, confirmed and not run out: only such an institution is shown at all. */
export const accredited = (u: Pick<University, 'accreditations'>, today: string) => u.accreditations.find((a) => a.proof.state === 'confirmed' && (!a.until || a.until >= today)) ?? null;
