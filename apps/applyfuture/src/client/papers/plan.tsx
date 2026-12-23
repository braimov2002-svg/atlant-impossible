// From «what each application needs» to the order in which the page says it.
import type { Route } from '../../shared/catalog';
import { ABOUT, matchNeeds, needsOf, PARTS, placeOf, SEVERAL, type ItemState } from '../../shared/checklist';
import { daysBetween } from '../../shared/dates';
import { DOC_TYPES, uzText, type DocType } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { senderOf } from '../../shared/status';
import type { AppRow, DocInfo, Needed, UniBrief } from '../../shared/types';
import { named } from '../say';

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
  /** One for each application still to be sent or lacking something, the most urgent first; without an application the papers stand in `loose`. */
  stops: Stop[];
  loose: Needed[];
  later: Needed[];
  extra: Needed[];
  /** The university's own forms: our staff fill them in for our partners, the student everywhere else. */
  staff: Needed[];
  /** Somebody else sends them to the university. */
  direct: Needed[];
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
/** Not here, or not good enough: one that nobody insists on too. */
export const isWanted = (i: { state: ItemState }) => isOpen(i) || i.state === 'optional';

/** The remark on «another document» says what it is. */
export const split = named;
/** What its file is called; the server keeps 120 letters. */
export const titleOf = (note: string) => uzText(split(note)[0] || note.trim()).slice(0, 120);
/** Tells one line of the list from another: each application has a paper once, but not all of them want the same letter, exam or language. */
export const keyOf = (i: Needed) => `${i.key} ${i.for[0]?.from.id ?? ''}`;

/** Of these there may be more than one at a time. */
export const canRepeat = (type: DocType) => SEVERAL.includes(type) || ABOUT.includes(type);
/** The line of the list this paper stands at. */
export const needFor = (d: DocInfo, items: Needed[]) => items.find((i) => i.doc_id === d.id);
/** The application a letter or an «other» paper was brought for. */
export const appOf = (d: DocInfo, apps: AppRow[]) => (d.type === 'language_cert' ? undefined : apps.find((a) => d.about?.startsWith(`${placeOf(a.university.id, a.program.code)}:`)));

const ORDER = Object.keys(DOC_TYPES);
const twin = (i: Needed) => i.key.split(':')[0];
const byKind = (a: Needed, b: Needed) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || twin(a).localeCompare(twin(b)) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part);

/** The application that wants the paper first; those that can wait for it do not count while another cannot. */
export const soonest = (i: Needed) => (i.for.find((x) => !x.wait) ?? i.for[0]).from;

/** A draft whose university has closed its doors needs nothing any more. */
export const isShut = (a: AppRow) => !!a.shut;
const wasSent = (a: AppRow) => a.line.some((s) => s.key === 'sent' && s.state === 'done');
/** Still with the student, to be sent to us. */
export const isUnsent = (a: AppRow) => a.status === 'draft' || (a.status === 'fix' && !(wasSent(a) && senderOf(a.university.submit) === 'student'));
/** Sent already, or back from the university: our own last day means nothing any more, what is missing is missing now. */
export const isRush = (a: AppRow) => !isUnsent(a) || wasSent(a);

/** Our own last day has passed, but whoever submits it themselves may still do so until the university's. */
export const isTight = (a: AppRow, today: string) => !isRush(a) && senderOf(a.university.submit) === 'student' && !!a.send_by && a.send_by < today && !!a.close_on && a.close_on >= today;

/** An uploaded paper in the same words as one on a list. */
export const stateOf = (d: DocInfo, today: string): ItemState => (d.status !== 'rejected' && d.expires_on && d.expires_on < today ? 'expired' : d.status);
/** The last day is less than two months away: time to get a new one. */
export const endsSoon = (d: DocInfo, today: string) => !!d.expires_on && d.expires_on >= today && daysBetween(today, d.expires_on) <= 60;

/** What they want to study, or else what comes after what they have. */
const levelOf = ({ goals, uni }: Profile) => goals.level || (uni?.degree === 'master' ? 'phd' : uni?.degree === 'bachelor' ? 'master' : 'bachelor');
/** Some certificate, of whichever exam. */
const CERTIFICATE: Route = { kind: 'certificate', proof: { state: 'unknown', src: -1, at: '' } };
/** Whoever has a certificate shows it everywhere. Without one there are other ways in: nobody has to get one before choosing a university. */
const basicsOf = (profile: Profile, docs: DocInfo[], today: string): Needed[] => {
  const some = profile.certs.length > 0 || docs.some((d) => d.type === 'language_cert');
  return matchNeeds(needsOf({ docs: [], level: levelOf(profile), routes: some ? [CERTIFICATE] : [] }, profile), docs, today).map((i) => ({ ...i, usual: false, for: [] }));
};

export interface Known {
  needed: Needed[];
  apps: AppRow[];
  docs: DocInfo[];
  profile: Profile;
}
export function planOf({ needed, apps, docs, profile }: Known, today: string, done: ReadonlyMap<string, Place>): Plan {
  const ids = (is: (a: AppRow) => boolean) => new Set(apps.filter(is).map((a) => a.id));
  const [shut, unsent, rush] = [ids(isShut), ids(isUnsent), ids(isRush)];
  const when = (x: { id: number; send_by: string | null }) => (rush.has(x.id) ? '' : x.send_by ?? '9');
  const byDay = (a: Parameters<typeof when>[0], b: Parameters<typeof when>[0]) => when(a).localeCompare(when(b)) || a.id - b.id;
  const basic = !apps.some((a) => !shut.has(a.id) && (a.turn !== 'nobody' || a.status === 'enrolled'));
  const items = (basic ? basicsOf(profile, docs, today) : needed
    // The university keeps the copy it was sent, also when it has run out and a newer one is here.
    .filter((n) => !isBroken(n) || docs.some((d) => d.id === n.doc_id))
    .map((n) => ({ ...n, for: n.for.filter((x) => !shut.has(x.from.id)).sort((a, b) => byDay(a.from, b.from)) }))
    .filter((n) => n.for.length)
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
    basic, items, fix, stops: stops.filter((s) => s.left || unsent.has(s.id)), loose, later: at('later'), extra: at('extra'), staff: items.filter((i) => i.staff && !i.direct), direct: items.filter((i) => i.direct),
    open: [...fix, ...loose, ...stops.flatMap((s) => s.items)].filter((i) => isMust(i) && isOpen(i)), total: must.length,
  };
}
/** In the order of the page: broken ones, then the line. */
export const lineOf = (p: Plan) => [...p.fix, ...p.loose, ...p.stops.flatMap((s) => s.items)];
