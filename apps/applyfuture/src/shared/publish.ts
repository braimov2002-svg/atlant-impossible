// From the rows of the database to what students read (catalog.ts). A draft never gets out: where
// one waits, the document says that this is not determined yet, not what the draft says.
import {
  FRESH_MONTHS, mergeRows,
  type Accreditation, type DocNeed, type Fee, type Grant, type Intake, type Program, type Proof, type Requirement, type RequirementKind, type Route, type Source, type Terms, type University, type VisaRule,
} from './catalog.ts';
import { addMonths } from './dates.ts';
import type { FactRow, FactTable } from './facts.ts';
import { TESTS, type Country, type Currency, type DocType, type Field, type Level, type Section, type TeachLang, type TestKey, type Text3 } from './names.ts';

export type FactState = 'draft' | 'confirmed' | 'unknown' | 'outdated';
/** A fact as it lies in the database, read by `fromColumns`. */
export interface Stored {
  id: number;
  row: FactRow;
  state: FactState;
  source_id: number | null;
  checked_at: string | null;
  replaces_id: number | null;
}
/** The state as it is today: what was compared more than half a year ago, or holds for a start that is over, is out of date whatever the column says. */
export const stateNow = (x: Pick<Stored, 'state' | 'checked_at' | 'row'>, today: string): FactState =>
  x.state !== 'draft' && ((x.checked_at && addMonths(x.checked_at, FRESH_MONTHS) < today) || (x.row.term && (x.row.term as string) < today.slice(0, 7))) ? 'outdated' : x.state;
export interface StoredSource extends Source {
  id: number;
}
export type ProgramFacts = { [K in Exclude<FactTable, 'accreditations' | 'programs' | 'country_visa_rules'>]: Stored[] };
export interface CatalogRecord {
  institution: Pick<University, 'slug' | 'name' | 'country' | 'city' | 'kind' | 'type' | 'website' | 'aliases' | 'submit'> & Partial<Pick<University, 'name_local' | 'qs_rank' | 'qs_url' | 'about'>> & { demo?: boolean };
  sources: StoredSource[];
  accreditations: Stored[];
  programs: (Stored & { facts: ProgramFacts })[];
}

/** Collects the sources that are really used, in the order they first are. */
function sourcing(all: StoredSource[]) {
  const used: StoredSource[] = [];
  const proof = (x: Pick<Stored, 'state' | 'source_id' | 'checked_at'>): Proof => {
    const source = all.find((s) => s.id === x.source_id);
    if (source && !used.includes(source)) used.push(source);
    const state = x.state === 'draft' ? 'unknown' : x.state;
    return { state, src: source ? used.indexOf(source) : -1, at: x.state === 'draft' ? '' : (x.checked_at ?? '') };
  };
  return { proof, list: (): Source[] => used.map(({ url, title, kind }) => ({ url, title, kind })) };
}
const note = (r: FactRow) => (r.note ? { note: r.note as Text3 } : {});
const term = (r: FactRow) => (r.term ? { term: r.term as string } : {});
const day = (v: unknown) => (v as string | null) ?? null;
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== false)) as T;

/** Has a moderator found it on the page? Then its values may be told; else only that they are not known. */
const isTold = (x: Stored) => (x.state === 'confirmed' || x.state === 'outdated') && x.row.said !== false;
/** What a moderator let pass as a note; the page may say something useful without saying the thing itself. */
const seenNote = (x: Stored) => (x.state === 'draft' ? {} : note(x.row));

function requirement(x: Stored, proof: Proof): Requirement {
  const r = x.row;
  const kind = r.kind as RequirementKind;
  const { need, rule, expected, on, min, max, parents, amount, currency, years, test, foundation, issued_from, group, form, place } = r as Record<string, never>;
  const values: { [K in RequirementKind]: object } = {
    education: drop({ need, rule }), grade: { on: on ?? {} }, years: drop({ min, foundation }), foreign: drop({ parents }), funds: { amount, currency }, age: drop({ min, max }), gap: { max }, work: { years }, exam: drop({ test, min, issued_from }),
    ordinary: {}, interview: drop({ form, place }), contest: {}, women: {}, other: {},
  };
  const value = kind === 'education' && typeof expected === 'boolean' ? { ...values.education, expected } : values[kind];
  return { kind, value: isTold(x) ? value : null, proof, ...term(r), ...seenNote(x), ...(x.state !== 'draft' && r.mandatory === false ? { soft: true } : {}), ...(x.state !== 'draft' && group ? { group } : {}) } as Requirement;
}
function route(x: Stored, proof: Proof): Route {
  const r = x.row;
  if (!isTold(x)) return { kind: 'any', proof, ...term(r), ...seenNote(x) };
  return drop({
    kind: r.kind as Route['kind'], test: r.test as TestKey, min: (r.min_total ?? undefined) as number | undefined, sections: (r.sections ?? undefined) as Partial<Record<Section, number>> | undefined,
    to_start: (r.to_start || undefined) as true | undefined, issued_from: r.issued_from as string, max_months: r.max_months as number, only: (r.only || undefined) as true | undefined, lang: r.language as TeachLang, course: r.course as string, place: r.place as Route['place'], proof, ...term(r), ...note(r),
  });
}
const fee = (x: Stored, proof: Proof): Fee => {
  // Of a price that nobody has confirmed not even the currency.
  const r: FactRow = isTold(x) ? x.row : { kind: x.row.kind, term: x.row.term };
  return {
    kind: r.kind as Fee['kind'], min: (r.amount_min ?? null) as number | null, max: (r.amount_max ?? null) as number | null, currency: (r.currency ?? 'USD') as Currency, per: (r.per ?? 'year') as Fee['per'],
    ...(r.year ? { year: r.year as number } : {}), proof, ...term(r), ...seenNote(x),
  };
};
const intake = (x: Stored, proof: Proof): Intake => {
  const r: FactRow = isTold(x) ? x.row : { term: x.row.term, note: x.row.note };
  return {
    term: r.term as string, open: day(r.opens), close: day(r.closes), docs_by: day(r.docs_by), result: day(r.result_on), start: day(r.starts_on),
    ...(r.rolling ? { rolling: true } : {}), ...(r.soft ? { soft: true } : {}), ...(r.postmark ? { postmark: true } : {}), sure: x.state === 'confirmed', proof, ...note(r),
  };
};
const grant = (x: Stored, proof: Proof): Grant => ({ name: x.row.name as unknown as Text3, covers: (x.row.covers ?? '') as Grant['covers'], proof, ...term(x.row), ...note(x.row) });
const doc = (x: Stored, proof: Proof): DocNeed => {
  const r = x.row;
  const when = (v: unknown) => (v === 'yes' ? true : v === 'after' ? ('after' as const) : undefined);
  return drop({
    type: r.type as DocType, required: r.required as boolean, apostille: when(r.apostille), translate: (r.translate ?? undefined) as unknown as TeachLang[] | undefined, original: when(r.original),
    later: (r.later || undefined) as boolean | undefined, direct: (r.direct || undefined) as true | undefined, proof, ...term(r), ...note(r),
  }) as DocNeed;
};

/** A moderator has looked for what is needed here, and the page does not say it. */
const isUnlisted = (x: Stored) => x.state !== 'draft' && !isTold(x) && x.row.required !== false && !x.row.later;
const unlisted = (x: Stored, proof: Proof): DocNeed => ({ type: x.row.type as DocType, required: true, unlisted: true, proof, ...term(x.row), ...note(x.row) });
/** What is not known of the papers stands apart from those that are listed: nobody can prepare it. `clear`: there may be some of it for everybody else. */
function apart(t: Partial<Terms>, clear = false): Partial<Terms> & Pick<Program, 'unlisted'> {
  if (!t.docs) return t;
  const vague = t.docs.filter((d) => d.unlisted);
  return { ...t, docs: t.docs.filter((d) => !d.unlisted), ...(vague.length || clear ? { unlisted: vague } : {}) };
}

/** Without the drafts that would only take the place of a row students see already. */
const own = (list: Stored[]) => list.filter((x) => x.replaces_id === null);

function program(x: CatalogRecord['programs'][number], proof: (x: Stored) => Proof): Program {
  const f = x.facts;
  /** The rows of one table for one citizenship; '' – for everybody. */
  const pick = (citizenship: string): Terms => {
    const of = (table: keyof ProgramFacts) => own(f[table]).filter((r) => (r.row.citizenship ?? '') === citizenship);
    const routes = of('language_routes');
    const drafts = routes.filter((r) => !isTold(r));
    return {
      // Days nobody has confirmed are not told at all: one would plan by them. That a start has none yet is told, with the page to look at.
      intakes: of('intakes').filter((r) => isTold(r) || r.state === 'unknown').map((r) => intake(r, proof(r))),
      needs: of('admission_requirements').map((r) => requirement(r, proof(r))),
      // Several ways that wait for a moderator make one «not determined yet».
      routes: [...routes.filter(isTold), ...drafts.slice(0, 1)].map((r) => route(r, proof(r))),
      fees: of('tuition_fees').map((r) => fee(r, proof(r))),
      grants: of('scholarships').filter(isTold).map((r) => grant(r, proof(r))),
      docs: of('required_documents').filter((r) => isTold(r) || isUnlisted(r)).map((r) => (isTold(r) ? doc(r, proof(r)) : unlisted(r, proof(r)))),
    };
  };
  const every = pick('');
  const special = [...new Set(Object.values(f).flat().map((r) => (r.row.citizenship ?? '') as Country).filter(Boolean))].sort();
  const only = Object.fromEntries(special.map((code) => {
    const theirs = pick(code);
    return [code, Object.fromEntries((Object.keys(theirs) as (keyof Terms)[]).filter((k) => theirs[k].length).map((k) => [k, mergeRows(k, every[k] as never, theirs[k] as never)]))];
  }).filter(([, v]) => Object.keys(v as object).length).map(([code, v]) => [code, apart(v as Partial<Terms>, true)]));
  const all = apart(every) as Terms;

  const r = x.row;
  // "Nothing is missing here" cannot be said while anything still waits for a moderator.
  const waiting = [...own(f.admission_requirements), ...own(f.language_routes), ...own(f.required_documents)].some((y) => y.state === 'draft');
  const checked = waiting ? { ...proof(x), state: 'unknown' as const, at: '' } : proof(x);
  const asked = all.needs.find((n) => n.kind === 'interview' && n.value && n.value.form !== 'exam');
  const interview = asked ? (asked.soft ? 'maybe' : 'yes') : all.routes.some((y) => y.kind === 'interview') ? 'maybe' : checked.state === 'confirmed' ? 'no' : '';
  return {
    code: r.code as string, level: r.level as Level, name: r.name as unknown as Text3, teach: r.teach as TeachLang[], fields: r.fields as Field[], ...(r.majors ? { majors: r.majors as string[] } : {}),
    months: (r.months ?? null) as number | null, method: (r.method ?? '') as Program['method'], apply_url: (r.apply_url ?? null) as string | null, interview, notes: (r.note ?? null) as Text3 | null, checked, ...all,
    ...(Object.keys(only).length ? { only } : {}),
  };
}

/** What students see of an institution. A programme is in it once a moderator has confirmed its own row. */
export function compile(record: CatalogRecord): University {
  const { proof, list } = sourcing(record.sources);
  const i = record.institution;
  const accreditations = own(record.accreditations).filter(isTold).map((x): Accreditation => ({
    body: x.row.body as string, ...(x.row.number ? { number: x.row.number as string } : {}), from: day(x.row.valid_from), until: day(x.row.valid_until), proof: proof(x), ...note(x.row),
  }));
  const programs = record.programs.filter((x) => x.replaces_id === null && isTold(x)).map((x) => program(x, proof));
  return {
    slug: i.slug, name: i.name, ...(i.name_local ? { name_local: i.name_local } : {}), country: i.country, city: i.city, kind: i.kind, type: i.type, website: i.website, aliases: i.aliases,
    qs_rank: i.qs_rank ?? null, ...(i.qs_rank && i.qs_url ? { qs_url: i.qs_url } : {}), about: i.about ?? null, submit: i.submit, ...(i.demo ? { demo: true } : {}), sources: list(), accreditations, programs,
  };
}

/**
 * The institution as the lists need it. Notes are the long part of it: in three languages, and once more for every
 * citizenship with terms of its own. They are read on its page. A note stays where it is itself what is asked for,
 * or where the answer of the person is kept by it (judge.ts: a finished course, some certificates only, a test on the spot).
 */
export function briefOf(u: University): University {
  const bare = <T extends { note?: Text3 }>(list: T[], stays: (x: T) => boolean = () => false): T[] =>
    list.map((x) => {
      if (!x.note || stays(x)) return x;
      const { note: _, ...rest } = x;
      return rest as T;
    });
  const terms = (t: Partial<Terms> & Pick<Program, 'unlisted'>): Partial<Terms> =>
    Object.fromEntries(Object.entries({
      intakes: t.intakes && bare(t.intakes), needs: t.needs && bare(t.needs, (x) => x.kind === 'other' || (x.kind === 'interview' && !x.soft && x.value?.place === 'onsite')),
      routes: t.routes && bare(t.routes, (x) => (!!x.test && !!TESTS[x.test].course) || !!x.only || x.place === 'onsite'),
      fees: t.fees && bare(t.fees), grants: t.grants && bare(t.grants), docs: t.docs && bare(t.docs), unlisted: t.unlisted && bare(t.unlisted),
    }).filter(([, v]) => v));
  return {
    ...u, about: null, accreditations: bare(u.accreditations), brief: true,
    programs: u.programs.map((p) => ({ ...p, ...terms(p), notes: null, ...(p.only ? { only: Object.fromEntries(Object.entries(p.only).map(([code, t]) => [code, terms(t!)])) } : {}) })),
  };
}

/** The day of the oldest check among what students see: from then on half a year may pass. null: nothing is confirmed. */
export function oldestCheck(u: University): string | null {
  const of = (list: { proof?: Proof }[]) => list.flatMap((x) => (x.proof?.state === 'confirmed' && x.proof.at ? [x.proof.at] : []));
  const terms = (t: Partial<Terms>) => (Object.values(t) as unknown[]).flatMap((v) => (Array.isArray(v) ? of(v as { proof?: Proof }[]) : []));
  const all = [...of(u.accreditations), ...u.programs.flatMap((p) => [...of([{ proof: p.checked }]), ...terms(p), ...Object.values(p.only ?? {}).flatMap((x) => terms(x ?? {}))])];
  return all.sort()[0] ?? null;
}

export function compileVisa(rows: Stored[], sources: StoredSource[]): { visa: VisaRule[]; sources: Source[] } {
  const { proof, list } = sourcing(sources);
  const visa = own(rows).filter((x) => x.state !== 'draft').map((x): VisaRule => {
    const r = x.row;
    const told = isTold(x);
    return {
      kind: r.kind as VisaRule['kind'], citizenship: (r.citizenship ?? '') as string, levels: (r.levels ?? []) as Level[], amount: told ? ((r.amount ?? null) as number | null) : null, currency: (r.currency ?? null) as Currency | null,
      proof: proof(x), ...note(r),
    };
  });
  return { visa, sources: list() };
}
