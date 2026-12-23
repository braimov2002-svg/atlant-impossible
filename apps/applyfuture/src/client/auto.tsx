// What only a program has compared with its official page is never told as if a person had looked: the sentence that says
// so once for a page, and what it rests on.
import { isAuto, type Program, type Proof } from '../shared/catalog';
import type { Found } from '../shared/find';
import { useSay } from './say';
import { Icon } from './ui/kit';

/** Everything a card says of a programme, with where it is from. */
export const proofsOf = (p: Program): Proof[] => [
  p.checked, ...[...p.intakes, ...p.needs, ...p.routes, ...p.fees, ...p.grants].map((x) => x.proof), ...p.docs.flatMap((d) => d.proof ?? []),
];
/** What a list of results rests on. */
export const proofsIn = (list: Found[]): Proof[] =>
  [...list.flatMap((x) => proofsOf(x.program)), ...[...new Set(list.map((x) => x.university))].flatMap((u) => u.accreditations.map((a) => a.proof))];

/** Once on a page, and nothing where people have checked it all. */
export function AutoNote({ proofs }: { proofs: Proof[] }) {
  const { t } = useSay();
  const looked = proofs.filter((p) => p.at);
  if (!looked.some(isAuto)) return null;
  return <p className="auto-note"><Icon name="gear" size={20} />{t(looked.every(isAuto) ? 'auto_note_all' : 'auto_note_some')}</p>;
}
