// What follows from the universities somebody has chosen: the round to aim for at each of them, one list of papers for all
// together, the applications still to be begun, and which of them can go at once. Only counting: nothing here asks a server,
// so that a guest gets the same answer as a student. (The screens are in client/choose.)
import { isSolid, programFor, type Intake, type Program } from './catalog.ts';
import { blockers, matchNeeds, mergeItems, needsOf, placeOf, type DocLike, type Item, type ItemState } from './checklist.ts';
import { daysBetween } from './dates.ts';
import type { Found } from './find.ts';
import type { Country, DocType, Level, TeachLang, Text3 } from './names.ts';
import type { Profile } from './profile.ts';
import { closeOf, isOpen, isSilent, isSure, openIntakes, postBy, readyFrom, sendByOf, type Rules } from './rounds.ts';
import { senderOf, type Sender } from './status.ts';
import type { AppDetail, AppRow, CatalogUniversity, NewApplication } from './types.ts';
import { readingOf, universityWays, type Reading } from './ways.ts';

// --- what is kept -----------------------------------------------------------------

/** One university somebody has chosen. Without `program` it is the one that suits them best, without `term` the round we would take. */
export interface Choice {
  id: number;
  program?: string;
  term?: string;
}
/** The server keeps 40 drafts at once; nobody can look after so many papers either. */
export const MOST = 30;

const isTerm = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
/** Whatever lay in the memory of the device, as a list one can count with. */
export function cleanChoice(v: unknown): Choice[] {
  const out = new Map<number, Choice>();
  for (const x of Array.isArray(v) ? v : []) {
    const { id, program, term } = (x ?? {}) as Record<string, unknown>;
    if (!Number.isInteger(id) || (id as number) < 1 || out.has(id as number)) continue;
    out.set(id as number, { id: id as number, ...(typeof program === 'string' && program && program.length <= 80 ? { program } : {}), ...(isTerm(term) ? { term } : {}) });
  }
  return [...out.values()].slice(0, MOST);
}
/** Chosen or not any more; what was chosen first stays first. */
export const toggled = (list: Choice[], one: Choice): Choice[] => (list.some((x) => x.id === one.id) ? list.filter((x) => x.id !== one.id) : cleanChoice([...list, one]));
/** Another programme has rounds of its own: the one picked before means nothing there. */
export const changed = (list: Choice[], id: number, change: { program: string } | { term: string }): Choice[] =>
  list.map((x) => (x.id !== id ? x : 'program' in change ? { id, program: change.program } : { ...x, ...change }));
/** Without the universities the catalogue does not have any more. Only to be asked of a catalogue that was read to the end. */
export function still(list: Choice[], universities: Pick<CatalogUniversity, 'id' | 'programs'>[]): Choice[] {
  const there = new Set(universities.filter((u) => u.programs.length).map((u) => u.id));
  return list.every((x) => there.has(x.id)) ? list : list.filter((x) => there.has(x.id));
}

// --- the rounds ---------------------------------------------------------------------

/**
 * `open`: applications are taken today; `soon`: from a day that is known; `unsaid`: not over yet, but nobody has said from which
 * day they are taken (judge.ts: opens_unknown); `silent`: the university has named the month and no day yet; `expected`: only the
 * round before it is known, this one is our guess; `over`: too late.
 */
export type RoundState = 'open' | 'soon' | 'unsaid' | 'silent' | 'expected' | 'over';
export interface Round {
  /** The month studies begin. */
  term: string;
  state: RoundState;
  /** The day from which it takes applications, while that is still to come. */
  opens: string | null;
  /** The last day at the university; null: none is told. */
  close: string | null;
  /** That day is confirmed by the page, and lately. */
  sure: boolean;
  /** Days until `close`. */
  left: number | null;
  /** The last day to hand it in here, so that there is time for our check. */
  by: string | null;
  /** It begins before this person has finished what the programme builds on. */
  early: boolean;
  /** There is time enough for the papers that are still missing. */
  makes: boolean;
  /** An application can be begun for it. */
  can: boolean;
  /** The day until which it was best to apply. It has gone by, and whether they still take applications has to be asked. */
  passed?: string;
}
/**
 * Why this round: `mine`: they picked it; `wanted`: the start they told us; `nearest`: the first there is; `late`: an earlier
 * one leaves too little time for the papers; `early`: an earlier one begins before they finish; `tight`: there is no other,
 * and little time; `unsaid`: the nearest, though the day it opens is not known; `silent`: no days are known yet.
 */
export type RoundWhy = 'mine' | 'wanted' | 'nearest' | 'late' | 'early' | 'tight' | 'unsaid' | 'silent';

const yearOn = (term: string) => `${Number(term.slice(0, 4)) + 1}${term.slice(4)}`;

/** All that one should know of the rounds of a programme, in order. `missing`: papers still to be got. */
export function roundsFor(program: Program, profile: Profile, today: string, rules: Rules, missing: boolean): Round[] {
  const from = readyFrom(program, profile);
  const open = openIntakes(program, today, rules).map((i): Round => {
    const close = closeOf(i, today);
    const by = sendByOf(program, i, today, rules);
    const early = i.term < from;
    // Who submits it themselves can do so until the university's own day, but not without the papers.
    const time = by === null || daysBetween(today, by) >= (missing ? rules.prep_days : 0);
    const opens = i.open && i.open > today ? i.open : null;
    const passed = i.soft && i.close && i.close < today ? i.close : undefined;
    return {
      term: i.term, state: isSilent(i) ? 'silent' : opens ? 'soon' : !i.open && !i.rolling && !passed ? 'unsaid' : 'open', opens, close, sure: isSure(i, today) && isSolid(i.proof, today), left: close ? daysBetween(today, close) : null,
      by, early, makes: !early && time, can: !early, ...(passed ? { passed } : {}),
    };
  });
  const has = new Set(open.map((r) => r.term));
  const past = [...new Set(program.intakes.filter((i) => !has.has(i.term)).map((i) => i.term))].sort();
  const gone = (term: string): Round => ({ term, state: 'over', opens: null, close: lastDay(program.intakes, term), sure: false, left: null, by: null, early: false, makes: false, can: false });
  // Studies that have not begun yet, though it is too late to apply; what lies further back helps nobody.
  const over = past.filter((term) => term >= today.slice(0, 7)).map(gone);
  if (open.length) return [...over, ...open].sort((a, b) => a.term.localeCompare(b.term));
  const last = past.at(-1);
  if (!last) return [];
  // Universities take applications at the same time every year. It is a guess, and is told as one.
  const next = past.map((term) => { let t = term; while (t <= today.slice(0, 7) || past.includes(t)) t = yearOn(t); return t; }).sort()[0];
  return [...(over.length ? over : [gone(last)]), { term: next, state: 'expected', opens: null, close: null, sure: false, left: null, by: null, early: next < from, makes: false, can: false }];
}
const lastDay = (intakes: Intake[], term: string) => intakes.filter((i) => i.term === term && i.close).map((i) => i.close!).sort().at(-1) ?? null;

/** The round we put forward: the nearest one they can really make. */
export function pickRound(rounds: Round[], picked = '', wanted = ''): { round: Round; why: RoundWhy } | null {
  const can = rounds.filter((r) => r.can);
  const mine = can.find((r) => r.term === picked);
  if (mine) return { round: mine, why: 'mine' };
  const wish = can.find((r) => r.term === wanted && r.makes);
  if (wish) return { round: wish, why: 'wanted' };
  // Of a round without any day nobody can say that there is time enough: those with days come first.
  const real = can.find((r) => r.makes && r.state !== 'silent');
  if (real) {
    const before = rounds.filter((r) => r.term < real.term && r.state !== 'over' && r.state !== 'silent');
    return { round: real, why: before.some((r) => r.can) ? 'late' : before.length ? 'early' : real.state === 'unsaid' ? 'unsaid' : 'nearest' };
  }
  const silent = can.find((r) => r.state === 'silent');
  if (silent) return { round: silent, why: 'silent' };
  const most = [...can].sort((a, b) => (b.by ?? '9').localeCompare(a.by ?? '9'))[0];
  return most ? { round: most, why: 'tight' } : null;
}

// --- one chosen university ------------------------------------------------------------

export interface Chosen {
  university: CatalogUniversity;
  /** What day it is there: its last day ends by its own clock, in Seoul four hours before Tashkent. */
  today: string;
  /** The programme, and what stands between it and this person. */
  reading: Reading;
  /** All programmes of the same level here, the most fitting first; `reading` is one of them. */
  options: Reading[];
  rounds: Round[];
  /** Null: there is none to apply for now. */
  round: Round | null;
  why: RoundWhy | null;
  /** The programme as it is for this person and that start. */
  program: Program;
  items: Item[];
  sender: Sender;
}
export interface Person {
  profile: Profile;
  /** The papers they have here already. */
  docs: DocLike[];
}

/** The programme they picked, or the best one of the level they are after. */
function readingFor(list: Reading[], choice: Choice, level: Level | ''): { reading: Reading; options: Reading[] } | null {
  if (!list.length) return null;
  const mine = list.find((r) => r.found.base.code === choice.program);
  const best = (some: Reading[]) => { const [u] = universityWays(some); return u && [u.best, ...u.more]; };
  const at = (l: Level) => list.filter((r) => r.found.program.level === l);
  const options = mine ? best(at(mine.found.program.level)) : (level && best(at(level))) || best(at(best(list)[0].found.program.level));
  return { options, reading: mine ?? options[0] };
}

/**
 * `found`: what the judge says of every programme (find.ts). `whole`: the universities with the remarks of their pages,
 * as far as they have been read; the lists come without them. `todayAt`: the day in a country, as find.ts counts it.
 */
export function chosenOf(choice: Choice[], found: Found[], { profile, docs }: Person, todayAt: (country: Country) => string, rules: Rules, whole: CatalogUniversity[] = []): Chosen[] {
  return choice.flatMap((c): Chosen[] => {
    const all = found.filter((x) => x.university.id === c.id).map(readingOf);
    const at = readingFor(all, c, profile.goals.level);
    if (!at) return [];
    const { university, base } = at.reading.found;
    const today = todayAt(university.country);
    const full = whole.find((u) => u.id === c.id)?.programs.find((p) => p.code === base.code) ?? base;
    const itemsFor = (term: string) => {
      const program = programFor(full, profile.extra.citizenship, term);
      return { program, items: matchNeeds(needsOf(program, profile), docs, today, { place: placeOf(university.id, base.code), ...(term ? { term } : {}) }) };
    };
    const first = itemsFor(c.term ?? '');
    const lacks = blockers(first.items).some((i) => i.state !== 'missing' || !profile.extra.ready?.includes(i.type) || i.part !== 'main');
    const rounds = roundsFor(first.program, profile, today, rules, lacks);
    const pick = pickRound(rounds, c.term, profile.goals.term);
    // Where none is open, the papers of the one we expect are what to get ready.
    const term = pick?.round.term ?? rounds.find((r) => r.state === 'expected')?.term ?? '';
    return [{ university, today, ...at, rounds, round: pick?.round ?? null, why: pick?.why ?? null, ...(term === (c.term ?? '') ? first : itemsFor(term)), sender: senderOf(university.submit) }];
  });
}

// --- one list of papers -----------------------------------------------------------------

/** What one university wants of a paper. */
export interface Ask {
  university: CatalogUniversity;
  /** The paper itself goes there by post: with the application, or once they are admitted. */
  original?: 'now' | 'after';
  apostille?: 'now' | 'later';
  /** A translation into any one of these. */
  langs?: TeachLang[];
  /** It can be done without. */
  free?: true;
  /** It is handed in after applying. */
  later?: true;
  note?: Text3;
  /** The last day to hand it in here. */
  by: string | null;
  sure: boolean;
  /** The last day to post it. */
  post: string | null;
}
/** How it gets there: `upload`: as a file, here; `post`: as a file, and the paper itself by post; `direct`: whoever writes it sends it; `form`: the university's own form, filled in on the way. */
export type PaperWay = 'upload' | 'post' | 'direct' | 'form';
/** `now`: to apply with; `later`: after applying; `free`: only if they want to. */
export type PaperWhen = 'now' | 'later' | 'free';
/** `here`: all of it; `some`: a part of it is; `told`: they said that they have it, and it has not been given yet; `bad`: sent back or out of date. */
export type PaperState = 'here' | 'some' | 'told' | 'missing' | 'bad';
export interface Paper {
  key: string;
  type: DocType;
  /** The line it stands for, and beside it its apostille and its translations. */
  item: Item;
  parts: Item[];
  way: PaperWay;
  when: PaperWhen;
  state: PaperState;
  /** Each university wants one of its own: so many are needed. */
  copies: number;
  for: Ask[];
  /** The earliest of all last days, where it is needed to apply. */
  by: string | null;
  sure: boolean;
  post: string | null;
}

const BAD: ItemState[] = ['rejected', 'expired'];
const HERE: ItemState[] = ['uploaded', 'verified'];
const earliest = (days: (string | null)[]) => days.filter((d): d is string => !!d).sort()[0] ?? null;

/** The papers for all of them together, each once: what is needed first stands first. `ready`: those they said they have. */
export function papersFor(chosen: Chosen[], rules: Rules, ready: DocType[] = []): Paper[] {
  const merged = mergeItems(chosen.map((c) => ({ from: c, items: c.items })));
  // «Another document» is a different one at every university; of everything else each needs its own copy at most.
  const kind = (i: Item) => (i.staff && !i.direct ? 'form' : i.direct ? 'direct' : 'upload');
  const groups = new Map<string, typeof merged>();
  for (const i of merged) {
    const base = i.key.split(':')[0];
    const key = i.type === 'other' ? `${base}@${i.for.map((x) => x.from.university.id).join()}` : `${base}:${kind(i)}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups].flatMap(([key, lines]): Paper[] => {
    const mains = lines.filter((i) => i.part === 'main');
    const [item] = mains;
    if (!item) return [];
    const base = item.key.split(':')[0];
    const asks = chosen.flatMap((c): Ask[] => {
      if (!lines.some((i) => i.for.some((x) => x.from === c))) return [];
      const own = c.items.filter((i) => i.key.split(':')[0] === base);
      const main = own.find((i) => i.part === 'main')!;
      const [seal, words] = [own.find((i) => i.part === 'apostille'), own.find((i) => i.part === 'translation')];
      const now = main.required && !main.later;
      return [{
        university: c.university,
        ...(main.original ? { original: 'now' as const } : main.after ? { original: 'after' as const } : {}),
        ...(seal ? { apostille: seal.later ? 'later' as const : 'now' as const } : {}), ...(words?.langs ? { langs: words.langs } : {}),
        ...(main.required ? {} : { free: true as const }), ...(main.required && main.later ? { later: true as const } : {}), ...(main.note ? { note: main.note } : {}),
        by: now ? c.round?.by ?? null : null, sure: !!c.round?.sure,
        post: now && main.original ? postBy(c.program, c.program.intakes.find((i) => i.term === c.round?.term && isOpen(i, c.today)), c.today, rules) : null,
      }];
    });
    const parts = lines.filter((i) => i.part !== 'main');
    const when: PaperWhen = mains.some((i) => i.required && !i.later) ? 'now' : mains.some((i) => i.required) ? 'later' : 'free';
    // What can wait does not make a paper incomplete.
    const due = lines.filter((i) => (when === 'now' ? i.required && !i.later : i.part === 'main'));
    const state: PaperState =
      due.some((i) => BAD.includes(i.state)) ? 'bad'
      : due.every((i) => HERE.includes(i.state)) ? 'here'
      : due.some((i) => HERE.includes(i.state)) ? 'some'
      : ready.includes(item.type) ? 'told' : 'missing';
    const by = earliest(asks.map((a) => a.by));
    return [{
      key, type: item.type, item, parts, when, state, for: asks, by, sure: asks.every((a) => a.by !== by || a.sure), post: earliest(asks.map((a) => a.post)), copies: mains.length,
      way: kind(item) === 'upload' ? (asks.some((a) => a.original === 'now') ? 'post' : 'upload') : (kind(item) as PaperWay),
    }];
  });
}
/** Do all of them want the same of it? Then it is said once. */
export function alike(asks: Ask[]): boolean {
  const said = (a: Ask) => JSON.stringify([a.original, a.apostille, a.langs, !!a.free, !!a.later, a.note]);
  return asks.every((a) => said(a) === said(asks[0]));
}
/** Those to apply with that they have to bring themselves, and how many of them are here. */
export function countOf(papers: Paper[]): { need: number; here: number } {
  const now = papers.filter((p) => p.when === 'now' && (p.way === 'upload' || p.way === 'post'));
  return { need: now.length, here: now.filter((p) => p.state === 'here').length };
}

// --- the applications ---------------------------------------------------------------------

/** Over for good: for the same start one may begin anew. (The server's own rule, routes/applications.ts.) */
const ENDED = ['withdrawn', 'rejected', 'declined'];
/** `have`: it is there already; `make`: to be begun; `wait`: no round can be applied for now. */
export type Start =
  | { kind: 'have'; chosen: Chosen; app: AppRow }
  | { kind: 'make'; chosen: Chosen; body: NewApplication }
  | { kind: 'wait'; chosen: Chosen };
export function startsOf(chosen: Chosen[], apps: AppRow[]): Start[] {
  return chosen.map((c): Start => {
    if (!c.round) return { kind: 'wait', chosen: c };
    const { code } = c.reading.found.base;
    const { term } = c.round;
    const app = apps.find((a) => a.university.id === c.university.id && a.program.code === code && a.term === term && !ENDED.includes(a.status));
    return app ? { kind: 'have', chosen: c, app } : { kind: 'make', chosen: c, body: { university_id: c.university.id, program_code: code, term } };
  });
}

/** Still in the student's hands: they can hand it in to us. */
export const isMine = (a: Pick<AppRow, 'status' | 'line' | 'university'>) =>
  a.status === 'draft' || (a.status === 'fix' && !(a.line.some((s) => s.key === 'sent' && s.state === 'done') && senderOf(a.university.submit) === 'student'));

/** It has been handed in: our staff have it, or somebody after them. Taken back or ended before that, it never was. */
export const wentIn = (a: Pick<AppRow, 'status'>) => !['draft', 'fix', ...ENDED].includes(a.status);

export interface Sending {
  /** Nothing stands in their way: these go. */
  ready: AppDetail[];
  /** What each of these lacks is in `blocks`, `missing` and `items`. */
  waiting: AppDetail[];
}
/** By the last day of each; those without one come last. */
export function sendingOf(list: AppDetail[]): Sending {
  const mine = list.filter(isMine).sort((a, b) => (a.send_by ?? '9').localeCompare(b.send_by ?? '9') || a.id - b.id);
  return { ready: mine.filter((a) => !a.blocks.length), waiting: mine.filter((a) => a.blocks.length) };
}
