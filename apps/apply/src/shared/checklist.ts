// The documents one application needs, and which of them the student already has.
import type { DocNeed, Program } from './catalog.ts';
import { DOC_TYPES, type DocType, type TeachLang, type Text3 } from './names.ts';
import type { Profile } from './profile.ts';

/** A paper has up to three parts, each its own file: the scan, its apostille, its translation. */
export const PARTS = ['main', 'apostille', 'translation'] as const;
export type Part = (typeof PARTS)[number];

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
  /** The paper itself goes to the university by post. */
  original: boolean;
  /** Our staff fill this one in. */
  staff: boolean;
  /** Not on the list we have from the university, but everybody asks for it; our staff will make sure. */
  usual?: boolean;
  note?: Text3;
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
}

export type ItemState = 'verified' | 'uploaded' | 'missing' | 'rejected' | 'expired' | 'optional' | 'staff';
export interface Item extends Need {
  state: ItemState;
  doc_id: number | null;
  reason: string;
}

const BASICS = {
  school: ['passport', 'school_diploma', 'school_transcript'],
  uni: ['passport', 'uni_diploma', 'uni_transcript'],
} satisfies Record<string, DocType[]>;

export function needsOf(program: Pick<Program, 'docs' | 'level' | 'tests' | 'tests_required'>, profile: Profile): Need[] {
  const upper = program.level === 'master' || program.level === 'phd';
  // Where the published list is short or missing, nobody gets by without the basics; staff will add the rest.
  const basics = BASICS[upper ? 'uni' : 'school'].filter((type) => !program.docs.some((d) => d.type === type));
  const usual = new Set<DocType>([...basics, ...(program.docs.length ? [] : (['photo'] as const))]);
  const docs: DocNeed[] = [...[...usual].map((type) => ({ type, required: true })), ...program.docs];

  const cert = docs.findIndex((d) => d.type === 'language_cert');
  if (cert >= 0) docs[cert] = { ...docs[cert], required: docs[cert].required && program.tests_required !== false };
  else if (program.tests_required) docs.push({ type: 'language_cert', required: true });

  // Someone still studying has no diploma: a certificate from the school now, the diploma after graduation.
  const study = upper ? profile.uni : profile.school;
  const pending: DocType[] = study?.finished === false ? (upper ? ['uni_diploma'] : ['school_diploma']) : [];
  if (pending.length && !docs.some((d) => d.type === 'enrollment')) {
    const at = docs.findIndex((d) => d.type === pending[0]);
    docs.splice(at < 0 ? docs.length : at, 0, { type: 'enrollment', required: true });
  }

  return docs.flatMap((d, i) => {
    // Several recommendation letters or "other" papers each get their own line.
    const twin = docs.slice(0, i).filter((x) => x.type === d.type).length;
    const base = {
      type: d.type, required: d.required, later: !!d.later || pending.includes(d.type),
      original: !!d.original, staff: DOC_TYPES[d.type].by === 'staff', note: d.note, ...(usual.has(d.type) ? { usual: true } : {}),
    };
    const need = (part: Part, langs?: TeachLang[]): Need => ({
      ...base, key: `${d.type}${twin ? twin + 1 : ''}:${part}`, part, ...(langs ? { langs } : {}), ...(part === 'main' ? {} : { note: undefined, original: false }),
    });
    return [need('main'), ...(d.apostille ? [need('apostille')] : []), ...(d.translate ? [need('translation', d.translate)] : [])];
  });
}

/** Our staff ask for more: a new line, or an optional one that is now a must. */
export function askFor(needs: Need[], asks: { type: DocType; note?: string }[]): Need[] {
  const out = needs.map((n) => ({ ...n }));
  for (const a of asks) {
    const note = a.note ? { uz: a.note } : undefined;
    const known = out.find((n) => n.type === a.type && n.part === 'main' && (!n.required || n.later));
    if (known) Object.assign(known, { required: true, later: false, staff: false }, note ? { note } : {});
    else {
      const twin = out.filter((n) => n.type === a.type && n.part === 'main').length;
      out.push({ key: `${a.type}${twin ? twin + 1 : ''}:main`, type: a.type, part: 'main', required: true, later: false, original: false, staff: false, ...(note ? { note } : {}) });
    }
  }
  return out;
}

/** Puts the student's current documents next to the list. */
export function matchNeeds(needs: Need[], docs: DocLike[], today: string): Item[] {
  const used = new Set<number>();
  return needs.map((n) => {
    const doc = docs.find((d) => !used.has(d.id) && d.type === n.type && d.part === n.part && (!n.langs || n.langs.includes(d.lang as TeachLang)));
    // Two letters of recommendation need two different files.
    if (doc && (n.type === 'recommendation' || n.type === 'other')) used.add(doc.id);
    const state: ItemState = !doc
      ? n.staff ? 'staff' : n.required ? 'missing' : 'optional'
      : doc.status === 'rejected' ? 'rejected'
      : doc.expires_on && doc.expires_on < today ? 'expired'
      : doc.status;
    return { ...n, state, doc_id: doc?.id ?? null, reason: doc?.status === 'rejected' ? doc.reason : '' };
  });
}

const OPEN: ItemState[] = ['missing', 'rejected', 'expired'];
const STRONG: ItemState[] = ['rejected', 'expired', 'missing', 'uploaded', 'verified', 'optional', 'staff'];

/**
 * The papers of several applications as one list, each paper once. An English translation
 * does for a university that takes English or Korean, so the narrower wish stays.
 */
export function mergeItems<A>(lists: { from: A; items: Item[] }[]): (Item & { for: { from: A; note?: Text3; wait?: true }[] })[] {
  const all = lists.flatMap(({ from, items }) =>
    items.map((item) => ({ ...item, for: [{ from, ...(item.note ? { note: item.note } : {}), ...(item.required && !item.later ? {} : { wait: true as const }) }] })));
  const out: typeof all = [];
  for (const one of [...all].sort((a, b) => (a.langs?.length ?? 0) - (b.langs?.length ?? 0))) {
    const same = out.find((x) => x.key === one.key && (x.state === one.state || x.doc_id === one.doc_id) && (x.langs ?? []).every((l) => one.langs?.includes(l)));
    if (!same) {
      out.push(one);
      continue;
    }
    // Who can do without it, or can wait, does not decide for the one who cannot.
    const musts = [same, one].filter((x) => x.required);
    Object.assign(same, {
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
