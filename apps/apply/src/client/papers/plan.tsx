// From «what each application needs» to the order in which the page says it.
import { matchNeeds, needsOf, PARTS, type ItemState } from '../../shared/checklist';
import { daysBetween } from '../../shared/dates';
import { DOC_TYPES, uzText, type Text3 } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { levelOf } from '../../shared/suggest';
import type { AppRow, DocInfo, Needed, UniBrief } from '../../shared/types';

/** Where a paper stood when it was uploaded: it stays there, ticked, until the page is left. */
export type Place = 'fix' | 'line' | 'later' | 'extra';
export interface Stop {
  id: number;
  university: UniBrief;
  send_by: string | null;
  /** What no application further up the line wants now. */
  items: Needed[];
  /** How many it still waits for, those further up too. */
  left: number;
}
export interface Plan {
  /** No application yet: the papers are those that universities usually ask for. */
  basic: boolean;
  /** Came back or ran out. */
  fix: Needed[];
  /** One for each open application, the nearest day first; without an application the papers stand in `loose`. */
  stops: Stop[];
  loose: Needed[];
  later: Needed[];
  extra: Needed[];
  staff: Needed[];
  /** All of them, those already here too. */
  items: Needed[];
  /** What must be uploaded now, in the order of the page. */
  open: Needed[];
  /** How many papers are a must now, those already here too. */
  total: number;
}

export const isBroken = (i: { state: ItemState }) => i.state === 'rejected' || i.state === 'expired';
export const isOpen = (i: { state: ItemState }) => i.state === 'missing' || isBroken(i);
export const isMust = (i: Needed) => i.required && !i.later && !i.staff;

/** The remark on «another document» says what it is: the first sentence is its name, the rest explains. */
export function split(note: string): [name: string, rest: string] {
  const m = /^(.+?)[.!](?:\s+(.+))?$/s.exec(note.trim());
  return m ? [m[1], m[2] ?? ''] : [note.trim(), ''];
}
/** What its file is called; the server keeps 120 letters. */
export const titleOf = (note: string) => uzText(split(note)[0]).slice(0, 120);
const says = (x: { note?: Text3 }) => x.note?.uz ?? '';
/** Tells one line of the list from another: a paper may be wanted in two languages, «another document» may be two papers. */
export const keyOf = (i: Needed) => [i.key, i.langs?.join() ?? '', i.type === 'other' ? says(i.for[0] ?? {}) : ''].join(' ');

const ORDER = Object.keys(DOC_TYPES);
const twin = (i: Needed) => i.key.split(':')[0];
const byKind = (a: Needed, b: Needed) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || twin(a).localeCompare(twin(b)) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part);
const byDay = (a: { send_by: string | null; id: number }, b: { send_by: string | null; id: number }) => (a.send_by ?? '9').localeCompare(b.send_by ?? '9') || a.id - b.id;

/** The application that wants the paper first; those that can wait for it do not count while another cannot. */
export const soonest = (i: Needed) => (i.for.find((x) => !x.wait) ?? i.for[0]).from;

/** A draft whose university has closed its doors needs nothing any more. */
export const isShut = (a: AppRow) => !!a.shut;

/** An uploaded paper in the same words as one on a list. */
export const stateOf = (d: DocInfo, today: string): ItemState => (d.status !== 'rejected' && d.expires_on && d.expires_on < today ? 'expired' : d.status);
/** The last day is less than two months away: time to get a new one. */
export const endsSoon = (d: DocInfo, today: string) => !!d.expires_on && d.expires_on >= today && daysBetween(today, d.expires_on) <= 60;

/**
 * Two universities that ask for «another document» mean two different ones, but the server
 * counts any one file for both. Here each keeps its own line and wants its own file: the one
 * that bears its name, or else the next in turn.
 */
function apart(i: Needed, docs: DocInfo[], today: string): Needed[] {
  const wishes = new Map<string, Needed['for']>();
  for (const x of i.for) wishes.set(says(x), [...(wishes.get(says(x)) ?? []), x]);
  if (i.type !== 'other' || wishes.size < 2) return [i];
  const free = docs.filter((d) => d.type === 'other' && d.part === i.part);
  const named = [...wishes.values()].map((list) => {
    const names = Object.values(list[0].note ?? {}).map(titleOf);
    const at = free.findIndex((d) => names.includes(uzText(d.title)));
    return { list, doc: at < 0 ? undefined : free.splice(at, 1)[0] };
  });
  return named.map(({ list, doc = free.shift() }) => ({
    ...i, for: list, note: list[0].note, doc_id: doc?.id ?? null, reason: doc?.status === 'rejected' ? doc.reason : '',
    state: doc ? stateOf(doc, today) : i.required ? 'missing' : 'optional',
  }));
}

const basicsOf = (profile: Profile, docs: DocInfo[], today: string): Needed[] =>
  matchNeeds(needsOf({ docs: [], level: levelOf(profile), tests: [], tests_required: true }, profile), docs, today).map((i) => ({ ...i, usual: false, for: [] }));

export interface Known {
  needed: Needed[];
  apps: AppRow[];
  docs: DocInfo[];
  profile: Profile;
}
export function planOf({ needed, apps, docs, profile }: Known, today: string, done: ReadonlyMap<string, Place>): Plan {
  const shut = new Set(apps.filter(isShut).map((a) => a.id));
  const basic = !apps.some((a) => !shut.has(a.id) && (a.turn !== 'nobody' || a.status === 'enrolled'));
  const items = (basic ? basicsOf(profile, docs, today) : needed
    .map((n) => ({ ...n, for: n.for.filter((x) => !shut.has(x.from.id)).sort((a, b) => byDay(a.from, b.from)) }))
    .filter((n) => n.for.length)
    .flatMap((n) => apart(n, docs, today))
    // Those that are left can wait for it: only another one could not.
    .map((n) => ({ ...n, later: n.later || n.for.every((x) => x.wait) }))).sort(byKind);
  const placeOf = (i: Needed): Place | '' => {
    if (i.staff) return '';
    if (isBroken(i)) return 'fix';
    if (i.state === 'missing') return i.later ? 'later' : 'line';
    return done.get(keyOf(i)) ?? (i.state === 'optional' ? 'extra' : basic ? 'line' : '');
  };
  const at = (p: Place) => items.filter((i) => placeOf(i) === p);
  const must = items.filter(isMust);
  const stops: Stop[] = [...new Map(items.flatMap((i) => i.for).map(({ from }) => [from.id, { ...from, items: [] as Needed[], left: 0 }] as const)).values()].sort(byDay);
  for (const s of stops) {
    s.items = at('line').filter((i) => soonest(i).id === s.id);
    s.left = must.filter((i) => isOpen(i) && i.for.some((x) => x.from.id === s.id && !x.wait)).length;
  }
  const fix = basic ? at('fix') : at('fix').sort((a, b) => byDay(soonest(a), soonest(b)));
  const loose = basic ? at('line') : [];
  return {
    basic, items, fix, stops, loose, later: at('later'), extra: at('extra'), staff: items.filter((i) => i.state === 'staff'),
    open: [...fix, ...loose, ...stops.flatMap((s) => s.items)].filter((i) => isMust(i) && isOpen(i)), total: must.length,
  };
}
/** In the order of the page: broken ones, then the line. */
export const lineOf = (p: Plan) => [...p.fix, ...p.loose, ...p.stops.flatMap((s) => s.items)];
