// The papers a visitor keeps before there is an account: on this device only, in the browser's own database. They leave it in one
// way, when a student says so (bring.tsx), and go with the answers and with signing out. Once somebody has signed in they belong to
// that account: when its session ends nobody else sees them, and they are there again when the same person comes back.
import { useEffect, useSyncExternalStore } from 'react';
import { SEVERAL, type Part } from '../../shared/checklist';
import { paperOf, type Kind } from '../../shared/kind';
import { DOCS_BYTES, DOCS_MAX } from '../../shared/limits';
import type { DocType } from '../../shared/names';
import type { Role } from '../../shared/types';
import { ApiError } from '../api';

/** What is known of a paper; the file itself lies beside it and is read only when it is needed. */
export interface Held {
  /** Below 0, so that none is taken for one of the server's; a later one is greater, as there. */
  id: number;
  type: DocType;
  part: Part;
  lang: string;
  about: string;
  title: string;
  name: string;
  mime: string;
  size: number;
  /** The account it belongs to; none while it is a visitor's. */
  of?: number;
  /** They have said that it is theirs, or have signed up right after keeping it. */
  mine?: boolean;
}

/** Another one of the same kind takes the place of the first, by the server's own rule (routes/documents.ts). */
export const sameKind = (a: Pick<Held, 'type' | 'part' | 'lang' | 'about'>, b: Pick<Held, 'type' | 'part' | 'lang' | 'about'>) =>
  a.type === b.type && a.part === b.part && a.lang === b.lang && a.about === b.about && !(SEVERAL.includes(a.type) && !a.about);
type Known = Pick<Held, 'type' | 'part' | 'lang' | 'about'>;
/** Those that would push each other out stand together: two photos of one diploma are its pages, not two diplomas. */
export function packsOf<T extends { paper: Known }>(list: T[]): T[][] {
  const packs: T[][] = [];
  for (const x of list) {
    const pack = packs.find(([y]) => sameKind(y.paper, x.paper));
    pack ? pack.push(x) : packs.push([x]);
  }
  return packs;
}
/** Would this paper do for that line? Letters and «other» papers are each for one university: of those only the person knows. */
export const doesFor = (h: Known, i: { type: DocType; part: Part; langs?: string[]; tests?: string[] }) =>
  h.type === i.type && h.part === i.part && !['other', 'recommendation'].includes(h.type) && (h.part !== 'translation' || !i.langs?.length || i.langs.includes(h.lang)) && (h.type !== 'language_cert' || !i.tests?.length || i.tests.includes(h.about));
/** The papers with this one among them, those that went for it, or why there is no room. */
export function added(list: Held[], one: Held): { list: Held[]; gone: number[] } {
  const old = list.filter((x) => sameKind(x, one));
  const rest = list.filter((x) => !old.includes(x));
  if (rest.length >= DOCS_MAX || rest.reduce((sum, x) => sum + x.size, one.size) > DOCS_BYTES) throw new ApiError('storage_full', 409);
  return { list: [...rest, one], gone: old.map((x) => x.id) };
}
/** The number of a paper tells when it was kept. */
const LATER = 1e14;
/** Whoever makes an account so soon after a paper was kept is the one who kept it. */
const SOON = 12 * 3_600_000;
/**
 * What is to be changed when a student has signed in: a visitor's papers become theirs, those of another account go. `joined`: the
 * account was made just now, on this device; anybody else has to be asked whether the papers are theirs.
 */
export const settled = (list: Held[], id: number, joined: boolean, at = Date.now()): { put: Held[]; gone: number[] } => ({
  put: list.filter((x) => x.of === undefined).map((x) => ({ ...x, of: id, mine: joined && at - (x.id + LATER) < SOON })),
  gone: list.filter((x) => x.of !== undefined && x.of !== id).map((x) => x.id),
});

// --- the database of the browser ----------------------------------------------------

const NAME = 'apply_papers';
/** Some browsers never answer when they are not allowed to keep anything. */
const PATIENCE = 4000;
let opened: Promise<IDBDatabase> | undefined;
const database = () =>
  (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const ask = indexedDB.open(NAME, 1);
    const late = setTimeout(() => reject(new Error('indexedDB')), PATIENCE);
    ask.onupgradeneeded = () => {
      ask.result.createObjectStore('papers', { keyPath: 'id' });
      ask.result.createObjectStore('files');
    };
    ask.onsuccess = () => {
      clearTimeout(late);
      const db = ask.result;
      db.onversionchange = () => (db.close(), void (opened = undefined));
      db.onclose = () => void (opened = undefined);
      resolve(db);
    };
    ask.onerror = () => (clearTimeout(late), reject(ask.error));
  }).catch((e) => {
    opened = undefined;
    throw e;
  }));
/** All of it or nothing: a paper without its file would only look as if it were here. */
async function work<T>(mode: IDBTransactionMode, act: (papers: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T> | void, wanted = () => true): Promise<T | undefined> {
  const db = await database();
  if (!wanted()) return undefined;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['papers', 'files'], mode);
    const out = act(tx.objectStore('papers'), tx.objectStore('files'));
    tx.oncomplete = () => resolve(out ? out.result : undefined);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

// --- what the screens see -------------------------------------------------------------

const NONE: Held[] = [];
/** All there are, whoever they belong to. Undefined: not read yet. */
let all: Held[] | undefined;
/** Those of whoever is here. */
let now: Held[] | undefined;
/** Whose page this is: an account, or a visitor. */
let viewer: number | undefined;
/** Grows with another person, and when everything is forgotten: what is still on its way in must not come after that. */
let person = 0;
const watchers = new Set<() => void>();
const show = (next: Held[] | undefined) => {
  all = next;
  const seen = next?.filter((x) => x.of === viewer);
  now = seen && (seen.length ? seen : NONE);
  watchers.forEach((fn) => fn());
};
/** Tells the other windows of this browser: only the change of a value reaches them. */
const tell = () => {
  try {
    localStorage.setItem(NAME, String(Date.now()));
  } catch {
    // They find out when they are opened again.
  }
};
async function read() {
  const me = person;
  const list = await work('readonly', (papers) => papers.getAll() as IDBRequest<Held[]>).catch(() => NONE);
  if (me === person) show(list ?? NONE);
}
let first: Promise<void> | undefined;
const once = () => (first ??= globalThis.indexedDB ? read() : Promise.resolve(show(NONE)));
globalThis.window?.addEventListener?.('storage', (e) => (e.key === NAME || e.key === null) && void read());

let joined = false;
/** An account is being made here: what lies on this device was kept by the same person. */
export const joining = () => void (joined = true);
/** Somebody has signed in, or the session is over (null). Answers how many papers of an account are put out of sight by it. */
export function hereIs(user: { id: number; role: Role } | null): number {
  const fresh = joined;
  joined = false;
  if (user?.id === viewer) return 0;
  const had = viewer === undefined ? 0 : now?.length ?? 0;
  viewer = user?.id;
  person++;
  show(undefined);
  first = undefined;
  // Our staff keep no papers here, and take nobody's.
  if (user?.role === 'student' && globalThis.indexedDB) first = claim(user.id, fresh);
  else void once();
  return had;
}
async function claim(id: number, fresh: boolean) {
  const list = (await work('readonly', (papers) => papers.getAll() as IDBRequest<Held[]>).catch(() => NONE)) ?? NONE;
  const { put, gone } = settled(list, id, fresh);
  if ((put.length || gone.length) && viewer === id) {
    await work('readwrite', (papers, files) => {
      for (const x of put) papers.put(x);
      for (const x of gone) papers.delete(x), files.delete(x);
    }, () => viewer === id).catch(() => {});
    tell();
  }
  await read();
}
/** «Yes, they are mine.» */
export async function own() {
  const mine = (now ?? NONE).map((x) => ({ ...x, mine: true }));
  await work('readwrite', (papers) => { for (const x of mine) papers.put(x); });
  show([...(all ?? NONE).filter((x) => !mine.some((y) => y.id === x.id)), ...mine]);
  tell();
}

/** The papers on this device; undefined while they are being read. */
export function useHeld(): Held[] | undefined {
  useEffect(() => void once(), []);
  return useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);
}

/** Keeps a paper here. `made`: as it would be sent (papers/make.ts), so that nothing is refused later that was taken now. */
export async function hold(made: File, kind: Kind): Promise<Held | undefined> {
  const me = person;
  await once();
  const paper = paperOf(kind, made.name);
  const bytes = await made.arrayBuffer();
  if (me !== person) return undefined;
  const one: Held = { id: Math.max(Date.now() - LATER, ...(all ?? NONE).map((x) => x.id + 1)), ...paper, name: made.name, mime: made.type, size: made.size };
  const { gone } = added(now ?? NONE, one);
  try {
    await work('readwrite', (papers, files) => {
      for (const id of gone) papers.delete(id), files.delete(id);
      papers.put(one);
      files.put(bytes, one.id);
    }, () => me === person);
  } catch (e) {
    throw new ApiError((e as Error | null)?.name === 'QuotaExceededError' ? 'device_full' : 'device_closed', 0);
  }
  if (me !== person) return undefined;
  show([...(all ?? NONE).filter((x) => !gone.includes(x.id)), one]);
  tell();
  return one;
}

/** The file of a paper, to be sent. */
export async function fileOfHeld(one: Held): Promise<File | null> {
  const bytes = await work('readonly', (_, files) => files.get(one.id) as IDBRequest<ArrayBuffer | undefined>);
  return bytes ? new File([bytes], one.name, { type: one.mime }) : null;
}
export async function drop(id: number) {
  await work('readwrite', (papers, files) => (papers.delete(id), void files.delete(id)));
  show((all ?? NONE).filter((x) => x.id !== id));
  tell();
}
/** «Delete my answers», and signing out: nothing of it stays for the next person at this device. */
export async function forgetHeld() {
  person++;
  show(NONE);
  if (!globalThis.indexedDB) return;
  await work('readwrite', (papers, files) => (papers.clear(), void files.clear())).catch(() => void indexedDB.deleteDatabase(NAME));
  tell();
}
