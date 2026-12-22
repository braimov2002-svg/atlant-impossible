// Addresses inside the desk of one institution, and what its parts work out of the same data.
import type { Program, Proof } from '../../../../shared/catalog';
import { doubtOf } from '../../../../shared/judge';
import type { DataFact, DataInstitution } from '../../../../shared/types';
import { qs } from '../../../api';

export const VIEWS = ['pages', 'programs', 'general', 'reports'] as const;
export type View = (typeof VIEWS)[number];
/** The desk of an institution, opened at one of its parts: at an official page, at a programme, at one fact beside its page. */
export const deskOf = (id: number, at: { view?: View; source?: string; program?: string; fact?: string } = {}) =>
  `/staff/data/u/${id}${qs({ ...at, view: at.view === 'pages' ? '' : at.view })}`;
/** What `source` is in the address of facts for which nobody has said where they are from. */
export const NOWHERE = 'none';
/** What `program` is in the address of what holds for the whole institution. */
export const WHOLE = 'all';

// --- what still keeps students from seeing it ---------------------------------------

export interface Need {
  key: DataInstitution['blocks'][number];
  /** `none`: nothing is entered. `draft`: it waits to be compared. `old`: compared too long ago. `over`: its term has run out. `unsaid`: the page does not say it. */
  why: 'none' | 'draft' | 'old' | 'over' | 'unsaid' | 'closed';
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
    if (told) return { key, why: (told.row.valid_until as string | null) && (told.row.valid_until as string) < today ? 'over' : 'old', fact: told, n: 1 };
    return { key, why: rows.length ? 'unsaid' : 'none', n: 0 };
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
