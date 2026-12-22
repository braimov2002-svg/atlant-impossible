// The documents one application needs, and which of them the student already has.
import { certNeeded, certsFor, type DocNeed, type Program } from './catalog.ts';
import { DOC_TYPES, isUpper, TESTS, type DocType, type TeachLang, type TestKey, type Text3 } from './names.ts';
import type { Profile } from './profile.ts';
import { hasBachelor } from './rounds.ts';

/** A paper has up to three parts, each its own file: the scan, its apostille, its translation. */
export const PARTS = ['main', 'apostille', 'translation'] as const;
export type Part = (typeof PARTS)[number];

/** A student may have several of these side by side; of everything else there is one, the newest. */
export const SEVERAL: DocType[] = ['recommendation', 'other', 'experience', 'portfolio'];
/**
 * Of these there is one for each thing they are about (`DocLike.about`): a certificate for each
 * exam, a letter or an "other" paper for each place it was written for.
 */
export const ABOUT: DocType[] = ['language_cert', 'motivation', 'other'];

export interface Need {
  /** 'school_diploma:translation' */
  key: string;
  type: DocType;
  part: Part;
  /** For a translation: any one of these languages will do. */
  langs?: TeachLang[];
  required: boolean;
  /** Can be handed in after sending. */
  later: boolean;
  /** The paper itself goes to the university by post, with the application. */
  original: boolean;
  /** The paper itself is asked for once they are admitted; until then the scan is enough. */
  after?: true;
  /** Nothing the student uploads: our staff fill it in, or (`direct`) somebody else sends it. */
  staff: boolean;
  /** Whoever writes it sends it to the university themselves. */
  direct?: true;
  /** Not on the list we have from the university, but everybody asks for it; our staff will make sure. */
  usual?: boolean;
  note?: Text3;
  /** Of a language certificate: the exams that count here; those the student has passed, once there are any. */
  tests?: TestKey[];
  /** Asked for anew: the documents (their ids) that were there already and do not answer it. */
  not?: number[];
}

export type DocStatus = 'uploaded' | 'verified' | 'rejected';
export interface DocLike {
  id: number;
  type: DocType;
  part: Part;
  lang: string;
  status: DocStatus;
  reason: string;
  expires_on: string | null;
  /** The exam of a language certificate; the line (`Item.about`) a letter or an "other" paper was brought for. Empty: not told, for any. */
  about?: string;
}

export type ItemState = 'verified' | 'uploaded' | 'missing' | 'rejected' | 'expired' | 'optional' | 'staff';
export interface Item extends Need {
  state: ItemState;
  doc_id: number | null;
  reason: string;
  /** What to send with a paper uploaded for this line, so that it counts here and nowhere else. */
  about?: string;
  /** The passport runs out on this day, before studies begin. */
  ends?: string;
}

const BASICS = {
  school: ['passport', 'school_diploma', 'school_transcript'],
  uni: ['passport', 'uni_diploma', 'uni_transcript'],
} satisfies Record<string, DocType[]>;

/** The papers for one application. `program` is as it is for this person (`programFor`). */
export function needsOf(program: Pick<Program, 'docs' | 'level' | 'routes'>, profile: Profile): Need[] {
  const upper = isUpper(program.level);
  // Where the published list is short or missing, nobody gets by without the basics; staff will add the rest.
  const basics = BASICS[upper ? 'uni' : 'school'].filter((type) => !program.docs.some((d) => d.type === type));
  const usual = new Set<DocType>([...basics, ...(program.docs.length ? [] : (['photo'] as const))]);
  const docs: DocNeed[] = [...[...usual].map((type) => ({ type, required: true })), ...program.docs];

  const exams = certsFor(program);
  const must = certNeeded(program);
  const passed = exams.filter((t) => profile.certs.some((c) => c.test === t.test && c.score >= t.min));
  const tests = (passed.length ? passed : exams).map((t) => t.test);
  const cert = docs.findIndex((d) => d.type === 'language_cert');
  // Whoever gets in by a certificate has to show it; the others can do without where there are other ways.
  const shows = passed.length > 0 && !program.routes.some((r) => r.kind === 'none');
  if (cert >= 0) docs[cert] = { ...docs[cert], required: shows || (docs[cert].required && must !== false) };
  else if (must || shows) {
    docs.push({ type: 'language_cert', required: true });
    usual.add('language_cert');
  }
  // Whoever goes by the language of their last studies brings the letter that says so.
  const { studied_in } = profile.extra;
  if (!passed.length && studied_in && !docs.some((d) => d.type === 'moi') && program.routes.some((r) => r.kind === 'moi' && r.lang === studied_in)) docs.push({ type: 'moi', required: true });

  // Someone still studying has no diploma: a certificate from the school now, the diploma after graduation.
  const study = upper ? profile.uni : profile.school;
  const pending: DocType[] = study?.finished !== false || (program.level === 'master' && hasBachelor(profile)) ? [] : upper ? ['uni_diploma'] : ['school_diploma'];
  if (pending.length && !docs.some((d) => d.type === 'enrollment')) {
    const at = docs.findIndex((d) => d.type === pending[0]);
    docs.splice(at < 0 ? docs.length : at, 0, { type: 'enrollment', required: true });
  }

  return docs.flatMap((d, i) => {
    // Several recommendation letters or "other" papers each get their own line.
    const twin = docs.slice(0, i).filter((x) => x.type === d.type).length;
    const base = {
      type: d.type, required: d.required, later: !!d.later || pending.includes(d.type),
      original: d.original === true, ...(d.original === 'after' ? { after: true as const } : {}), staff: !!d.direct || DOC_TYPES[d.type].by === 'staff', ...(d.direct ? { direct: true as const } : {}), note: d.note, ...(usual.has(d.type) ? { usual: true } : {}),
    };
    const need = (part: Part, langs?: TeachLang[]): Need => ({
      ...base, key: `${d.type}${twin ? twin + 1 : ''}:${part}`, part, ...(langs ? { langs } : {}), ...(part === 'main' ? {} : { note: undefined, original: false, after: undefined }),
      ...(d.type === 'language_cert' && tests.length ? { tests } : {}),
    });
    return [need('main'), ...(d.apostille ? [{ ...need('apostille'), ...(d.apostille === 'after' ? { later: true } : {}) }] : []), ...(d.translate ? [need('translation', d.translate)] : [])];
  });
}

/**
 * Our staff ask for more. `has`: the documents that stand in the application already; they do not
 * answer a new wish. A line one could do without becomes a must; a paper of which there is only
 * one is asked for anew at its own line; of the others there will be one more.
 */
export function askFor(needs: Need[], asks: { type: DocType; note?: string }[], has: { id: number; type: DocType; key?: string }[] = []): Need[] {
  const out = needs.map((n) => ({ ...n }));
  for (const a of asks) {
    const lines = out.filter((n) => n.type === a.type && n.part === 'main');
    const not = has.filter((d) => d.type === a.type).map((d) => d.id);
    const wish = { required: true, later: false, staff: false, direct: undefined, ...(a.note ? { note: { uz: a.note } } : {}), ...(not.length ? { not } : {}) };
    const many = SEVERAL.includes(a.type) || ABOUT.includes(a.type);
    const known = lines.find((n) => (!n.required || n.later) && !(many && n.direct) && !(many && has.some((d) => d.key === n.key))) ?? (many ? undefined : lines[0]);
    if (known) Object.assign(known, wish);
    else out.push({ key: `${a.type}${lines.length ? lines.length + 1 : ''}:main`, type: a.type, part: 'main', original: false, ...wish });
  }
  return out;
}

/** What the caller knows of the application: its programme, `placeOf`, and its start, 'YYYY-MM'. */
export interface Around {
  place?: string;
  term?: string;
}
export const placeOf = (university: number, program: string) => `${university}:${program}`;

/** How well a paper answers a line: 0 – it is what is asked for, 1 or 2 – it will do; null – it is not. */
function fit(n: Need, d: DocLike, place = ''): number | null {
  if (n.direct || d.type !== n.type || d.part !== n.part || n.not?.includes(d.id) || (n.langs && !n.langs.includes(d.lang as TeachLang))) return null;
  if (!ABOUT.includes(n.type)) return 0;
  // Nobody has told what it is for: a certificate or a letter may be the one, of an "other" paper one cannot say.
  if (!d.about) return n.type === 'other' ? null : 2;
  if (n.type !== 'language_cert') return d.about === `${place}:${n.key}` ? 0 : null;
  if (!n.tests || n.tests.includes(d.about as TestKey)) return 0;
  // Lists are seldom complete: another exam of the same language may do.
  const lang = TESTS[d.about as TestKey]?.lang;
  return lang && n.tests.some((t) => TESTS[t].lang === lang) ? 1 : null;
}
/** Does this paper answer this line? */
export const answers = (n: Need, d: DocLike, place?: string) => fit(n, d, place) !== null;

function itemOf(n: Need, doc: DocLike | undefined, today: string, o: Around): Item {
  const state: ItemState = !doc
    ? n.staff ? 'staff' : n.required ? 'missing' : 'optional'
    : doc.status === 'rejected' ? 'rejected'
    : doc.expires_on && doc.expires_on < today ? 'expired'
    : doc.status;
  return {
    ...n, state, doc_id: doc?.id ?? null, reason: doc?.status === 'rejected' ? doc.reason : '',
    ...(o.place && ABOUT.includes(n.type) && n.type !== 'language_cert' ? { about: `${o.place}:${n.key}` } : {}),
    ...(n.type === 'passport' && doc?.expires_on && o.term && doc.expires_on >= today && doc.expires_on < `${o.term}-01` ? { ends: doc.expires_on } : {}),
  };
}

/** Puts the student's current documents next to the list. */
export function matchNeeds(needs: Need[], docs: DocLike[], today: string, o: Around = {}): Item[] {
  const worth = (d: DocLike) => (d.status === 'rejected' ? 3 : d.expires_on && d.expires_on < today ? 2 : d.status === 'verified' ? 0 : 1);
  const used = new Set<number>();
  /** A paper that is no good comes last, then the one that fits best, the checked one, the newest. */
  const best = (n: Need, free = (d: DocLike) => !used.has(d.id)) =>
    docs.flatMap((d) => {
      const f = free(d) ? fit(n, d, o.place) : null;
      return f === null ? [] : [{ d, order: [worth(d) > 1 ? 1 : 0, f, worth(d), -d.id] }];
    }).sort((a, b) => a.order.map((x, i) => x - b.order[i]).find((x) => x) ?? 0)[0]?.d;

  // Two letters of recommendation need two different files. What was asked for anew chooses first, what can wait last.
  const turn = (n: Need) => (n.not ? 0 : n.required && !n.later ? 1 : 2);
  const found = new Map<string, DocLike>();
  for (const n of [...needs].sort((a, b) => turn(a) - turn(b))) {
    const doc = best(n);
    if (!doc) continue;
    used.add(doc.id);
    found.set(n.key, doc);
  }
  // A new certificate that took the place of the old one stands for both.
  for (const n of needs) if (!found.has(n.key) && !n.not && !SEVERAL.includes(n.type)) {
    const doc = best(n, () => true);
    if (doc) found.set(n.key, doc);
  }
  return needs.map((n) => itemOf(n, found.get(n.key), today, o));
}

/** The list of an application that has left the student: each line with the document that stands at it. */
export const standNeeds = (needs: Need[], docs: (DocLike & { key: string })[], today: string, o: Around = {}): Item[] =>
  needs.map((n) => itemOf(n, docs.find((d) => d.key === n.key), today, o));

const OPEN: ItemState[] = ['missing', 'rejected', 'expired'];
const STRONG: ItemState[] = ['rejected', 'expired', 'missing', 'uploaded', 'verified', 'optional', 'staff'];

/** Each place has its own: such lines are the same only while one paper stands at both. */
const alone = (i: Item) => !!i.not || !!i.direct || i.type === 'other' || i.type === 'motivation';
const shared = (a?: TestKey[], b?: TestKey[]) => (a && b ? a.filter((t) => b.includes(t)) : (a ?? b));

/**
 * The papers of several applications as one list, each paper once. An English translation
 * does for a university that takes English or Korean, so the narrower wish stays.
 */
export function mergeItems<A>(lists: { from: A; items: Item[] }[]): (Item & { for: { from: A; note?: Text3; wait?: true }[] })[] {
  const all = lists.flatMap(({ from, items }) =>
    items.map((item) => ({ ...item, for: [{ from, ...(item.note ? { note: item.note } : {}), ...(item.required && !item.later ? {} : { wait: true as const }) }] })));
  const out: typeof all = [];
  for (const one of [...all].sort((a, b) => (a.langs?.length ?? 0) - (b.langs?.length ?? 0))) {
    const same = out.find((x) =>
      x.key === one.key && (x.langs ?? []).every((l) => one.langs?.includes(l)) && shared(x.tests, one.tests)?.length !== 0
      && (alone(x) || alone(one) ? x.doc_id !== null && x.doc_id === one.doc_id : x.state === one.state || x.doc_id === one.doc_id));
    if (!same) {
      out.push(one);
      continue;
    }
    // Who can do without it, or can wait, does not decide for the one who cannot.
    const musts = [same, one].filter((x) => x.required);
    const tests = shared(same.tests, one.tests);
    if (same.about !== one.about) delete same.about;
    Object.assign(same, {
      ...(tests ? { tests } : {}), ...(one.ends ? { ends: one.ends } : {}),
      required: musts.length > 0, later: (musts.length ? musts : [same, one]).every((x) => x.later),
      original: same.original || one.original, staff: same.staff && one.staff, usual: same.usual && one.usual,
      state: STRONG.find((s) => s === same.state || s === one.state)!, reason: same.reason || one.reason, for: [...same.for, ...one.for],
    });
  }
  return out.sort((a, b) => all.indexOf(a) - all.indexOf(b));
}

/** What stands between the student and the «Yuborish» button. */
export const blockers = (items: Item[]) => items.filter((i) => i.required && !i.later && !i.staff && OPEN.includes(i.state));

export function progress(items: Item[]) {
  const now = items.filter((i) => i.required && !i.later && !i.staff);
  return { done: now.length - now.filter((i) => OPEN.includes(i.state)).length, total: now.length };
}
