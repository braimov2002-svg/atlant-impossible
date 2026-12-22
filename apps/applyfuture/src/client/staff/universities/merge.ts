// Two people have changed the same university: what each of them has touched, line by line.
import type { DocNeed, Intake, Program, Source, TestNeed, University } from '../../../shared/catalog';
import { same, tidy } from './draft';

/** 'photo', and 'photo 2' for another one of the kind. */
const numbered = (names: string[]) => names.map((x, i) => (names.indexOf(x) === i ? x : `${x} ${names.slice(0, i).filter((y) => y === x).length + 1}`));

/** One start of studies may have several rounds: each of `list` is the one of `was` that it resembles most, or a new one. */
function rounds(list: Intake[], was: Intake[]) {
  const names = numbered(was.map((n) => n.term));
  const free = new Set(was.keys());
  const out: string[] = [];
  const day = (k: 'close' | 'open') => (a: Intake, b: Intake) => a.term === b.term && !!a[k] && a[k] === b[k];
  for (const fits of [same, day('close'), day('open'), (a: Intake, b: Intake) => a.term === b.term]) {
    list.forEach((n, j) => {
      const i = out[j] === undefined ? [...free].find((k) => fits(was[k], n)) : undefined;
      if (i === undefined) return;
      out[j] = names[i];
      free.delete(i);
    });
  }
  const more = numbered(list.filter((_, j) => out[j] === undefined).map((n) => `+${n.term}`));
  return list.map((_, j) => out[j] ?? more.shift()!);
}

/** What the lines of a list are called: by its name a line is found again in another version of the list. */
export const NAMES = {
  programs: (list: Program[]) => list.map((p) => p.code),
  sources: (list: Source[]) => numbered(list.map((s) => s.url)),
  tests: (list: TestNeed[]) => list.map((x): string => x.test),
  docs: (list: DocNeed[]) => numbered(list.map((d) => d.type)),
  intakes: rounds,
};

/** Makes sense only whole. */
const WHOLE = ['tuition', 'fee', 'funds'];
/** Said in one breath (see `values` in say.ts), so it also changes in one: a mark and its scale, a paper and all that is asked of it. */
const TOGETHER = [['min_grade', 'min_scale'], ['sure', 'soft'], ['required', 'later', 'direct', 'apostille', 'translate', 'original']];

/** In the order of whoever has moved something; a new line stays behind the one it was put after. `twins`: two new ones may have the same name by chance. */
function joinLists(names: (list: any[], was: any[]) => string[], twins: boolean, was: any[], ...both: [mine: any[], theirs: any[]]) {
  const [a, b, c] = [was, ...both].map((list) => new Map(names(list, was).map((x, i) => [x, list[i]])));
  const moved = (x: Map<string, unknown>) => !same([...a.keys()].filter((k) => x.has(k)), [...x.keys()].filter((k) => a.has(k)));
  const [order, other] = (moved(c) && !moved(b) ? [c, b] : [b, c]).map((x) => [...x.keys()]);
  other.forEach((k, i) => void (order.includes(k) || order.splice(order.indexOf(other[i - 1]) + 1, 0, k)));
  return order.flatMap((k) => {
    const [x, y, z] = [a.get(k), b.get(k), c.get(k)];
    if (!x) return y && z && twins && !same(y, z) ? [z, { ...y, code: '' }] : [y ?? z];
    // Whoever took it out is right, unless I have changed what they took out.
    if (!y || !z) return !y || same(x, y) ? [] : [y];
    return [join(x, y, z)];
  });
}
function join(was: any, mine: any, theirs: any, key = ''): any {
  if (same(was, mine)) return theirs;
  if (same(was, theirs)) return mine;
  if (Object.hasOwn(NAMES, key)) return joinLists(NAMES[key as keyof typeof NAMES], key === 'programs', was, mine, theirs);
  if (WHOLE.includes(key) || [was, mine, theirs].some((x) => x && (typeof x !== 'object' || Array.isArray(x)))) return mine;
  const value = (k: string) => {
    const all = TOGETHER.find((x) => x.includes(k));
    return all ? (all.every((x) => same(was[x], mine[x])) ? theirs : mine)[k] : join(was?.[k], mine?.[k], theirs?.[k], k);
  };
  return Object.fromEntries(Object.keys({ ...theirs, ...mine }).map((k) => [k, value(k)]));
}

/** All that only one of the two has touched is kept, and `mine` where both did. All three are tidy. */
export const merge = (was: University, mine: University, theirs: University) => tidy(join(was, mine, theirs));
