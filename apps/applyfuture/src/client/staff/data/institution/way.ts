// Addresses inside the desk of one institution, and what its parts work out of the same data.
import { FRESH_MONTHS, type Program, type Proof } from '../../../../shared/catalog';
import { addMonths } from '../../../../shared/dates';
import { doubtOf } from '../../../../shared/judge';
import type { DataFact, DataInstitution } from '../../../../shared/types';
import { qs } from '../../../api';
import { keyOf } from '../facts/desk';

export const VIEWS = ['pages', 'programs', 'general', 'reports'] as const;
export type View = (typeof VIEWS)[number];
/** The desk of an institution, opened at one of its parts: at an official page, at a programme, at one fact beside its page. */
export const deskOf = (id: number, at: { view?: View; source?: string; program?: string; fact?: string } = {}) =>
  `/staff/data/u/${id}${qs({ ...at, view: at.view === 'pages' ? '' : at.view })}`;
/** What `source` is in the address of facts for which nobody has said where they are from. */
export const NOWHERE = 'none';
/** What `program` is in the address of what holds for the whole institution. */
export const WHOLE = 'all';
/** The address names a page, a programme or a fact, and it is there: a colleague may have deleted it since. */
export function isThere(x: Pick<DataInstitution, 'sources' | 'accreditations' | 'programs'>, view: View, query: URLSearchParams): boolean {
  const [source, program, fact] = ['source', 'program', 'fact'].map((k) => query.get(k));
  const facts = [...x.accreditations, ...x.programs, ...x.programs.flatMap((p) => p.facts)];
  if (view !== 'pages' && view !== 'programs') return false;
  if (fact && facts.some((y) => keyOf(y) === fact)) return true;
  return view === 'programs'
    ? program === WHOLE || x.programs.some((p) => String(p.id) === program)
    : source === NOWHERE ? facts.some((y) => !y.source_id) : x.sources.some((s) => String(s.id) === source);
}

// --- what still keeps students from seeing it ---------------------------------------

export interface Need {
  key: DataInstitution['blocks'][number];
  /** `none`: nothing is entered. `draft`: it waits to be compared. `old`: compared too long ago. `marked`: somebody marked it as out of date. `over`: its term has run out. `unsaid`: the page does not say it. */
  why: 'none' | 'draft' | 'old' | 'marked' | 'over' | 'unsaid' | 'closed';
  /** Where one goes on: the row to compare. */
  fact?: DataFact;
  n: number;
}
/** What the server says is missing (`blocks`), with the reason and the row that would settle it. */
export function needsOf(x: Pick<DataInstitution, 'blocks' | 'accreditations' | 'programs'>, today: string): Need[] {
  return x.blocks.map((key): Need => {
    if (key === 'country') return { key, why: 'closed', n: 0 };
    const rows = key === 'programs' ? x.programs.filter((p) => p.replaces_id === null) : x.accreditations;
    const drafts = rows.filter((y) => y.state === 'draft');
    if (drafts.length) return { key, why: 'draft', fact: drafts[0], n: drafts.length };
    const told = rows.find((y) => y.row.said !== false);
    if (!told) return { key, why: rows.length ? 'unsaid' : 'none', n: 0 };
    const until = told.row.valid_until as string | null | undefined;
    return { key, why: until && until < today ? 'over' : told.checked_at && addMonths(told.checked_at, FRESH_MONTHS) < today ? 'old' : 'marked', fact: told, n: 1 };
  });
}

// --- what students are left without ---------------------------------------------------

export const GAPS = ['education', 'others', 'language', 'papers', 'price', 'fee', 'dates', 'address'] as const;
export type Gap = (typeof GAPS)[number];
/** The points of a programme nobody can rely on yet. While one is open, no student is told that they can apply. */
export function gapsOf(p: Program, today: string): Gap[] {
  const sure = (x: { proof?: Proof }) => !!x.proof && !doubtOf(x.proof, today);
  const priced = (kind: 'tuition' | 'application') => p.fees.some((x) => x.kind === kind && x.min !== null && sure(x));
  const told: Record<Gap, boolean> = {
    education: p.needs.some((n) => n.kind === 'education' && !!n.value && sure(n)),
    others: p.needs.every((n) => n.kind === 'education' || (!!n.value && sure(n))),
    language: p.routes.some((r) => r.kind !== 'any' && sure(r)),
    papers: p.docs.some(sure),
    price: priced('tuition'),
    fee: priced('application'),
    dates: p.intakes.some((i) => i.sure && sure(i)),
    address: !!p.apply_url,
  };
  return GAPS.filter((k) => !told[k]);
}
