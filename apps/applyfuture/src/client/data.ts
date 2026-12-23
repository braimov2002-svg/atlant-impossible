// Reading from the server. useGet('/applications') shows what is already known at
// once and brings it up to date: when the page opens, when something changed on the
// server (the app asks every half minute), and after invalidate('/applications').
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { api, offline, unsure } from './api';
import { phone } from './phone';

interface Snap {
  data?: any;
  error?: unknown;
}
interface Entry {
  snap: Snap;
  /** When it was last read; 0 – out of date. */
  at: number;
  /** Counts the changes made here, so that an answer already on its way does not undo them. */
  version: number;
  busy: Promise<void> | null;
  watchers: Set<() => void>;
}
const store = new Map<string, Entry>();
/** Grows when somebody signs out: answers meant for the last person are thrown away. */
let person = 0;
/** Stops asking again; there only while something could not be read for want of a connection. */
let asking: (() => void) | null = null;

const entry = (path: string) => {
  let e = store.get(path);
  if (!e) store.set(path, (e = { snap: {}, at: 0, version: 0, busy: null, watchers: new Set() }));
  return e;
};
const show = (e: Entry, snap: Snap) => {
  e.snap = snap;
  e.watchers.forEach((fn) => fn());
};

function read(path: string): Promise<void> {
  const e = entry(path);
  if (e.busy) return e.busy;
  const { version } = e;
  const me = person;
  const started = Date.now();
  e.busy = (async () => {
    let snap: Snap;
    try {
      snap = { data: await api('GET', path) };
    } catch (error) {
      snap = { data: e.snap.data, error };
    }
    e.busy = null;
    if (me !== person) return;
    if (version !== e.version) return void (e.at = 0);
    e.at = started;
    show(e, snap);
    if (offline(snap.error)) asking ??= keepAsking(mend);
  })();
  return e.busy;
}

/**
 * Calls it again and again, in growing pauses, until it is told to stop; at once when the phone finds a connection or somebody
 * looks at the window again. That only the server was out of reach, and is not any more, no phone says.
 */
export function keepAsking(fn: () => unknown): () => void {
  let pause = 2000;
  let timer: ReturnType<typeof setTimeout>;
  const next = () => {
    clearTimeout(timer);
    timer = setTimeout(ask, pause);
    pause = Math.min(30_000, pause * 1.5);
  };
  const ask = () => {
    next();
    if (!document.hidden) void fn();
  };
  next();
  window.addEventListener('online', ask);
  document.addEventListener('visibilitychange', ask);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('online', ask);
    document.removeEventListener('visibilitychange', ask);
  };
}

/** Told after every change made here: the numbers in the menu follow it (app.tsx). */
export const CHANGED = 'apply:changed';
/**
 * Marks answers as out of date after a change; open pages read them again right away. Whoever waits for it gets on once the
 * new ones are there: a button that says what it has seen must not be pressed again before that.
 */
export function invalidate(...prefixes: string[]): Promise<void> {
  const again = outdate(...prefixes);
  window.dispatchEvent(new Event(CHANGED));
  return again;
}
/** The same when something has changed on the server without us. */
export async function outdate(...prefixes: string[]): Promise<void> {
  const again: Promise<void>[] = [];
  for (const [path, e] of store) {
    if (path[0] !== '/') continue; // useKept
    if (prefixes.length && !prefixes.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`))) continue;
    e.at = 0;
    if (e.watchers.size) again.push((e.busy ?? Promise.resolve()).then(() => read(path)));
  }
  await Promise.all(again);
}
/** What could not be read for want of a connection is read as soon as there is one again. */
export function mend() {
  const left = [...store].filter(([, e]) => e.watchers.size && offline(e.snap.error));
  for (const [path] of left) void read(path);
  if (left.length) return;
  asking?.();
  asking = null;
}
/** Puts an answer in place without asking the server (after a change we made ourselves). */
export function put<T>(path: string, change: T | ((old: T | undefined) => T | undefined)) {
  const e = entry(path);
  e.version++;
  show(e, { data: typeof change === 'function' ? (change as (o: T | undefined) => T | undefined)(e.snap.data) : change });
}
/** On signing out: nothing of the last person stays in memory. */
export function forget() {
  person++;
  for (const e of store.values()) {
    e.at = 0;
    show(e, {});
  }
}
/** Asked before something is sent; the answer then tells whether the same person is still here to get it. */
export const stillHere = () => {
  const me = person;
  return () => me === person;
};
/** Files sent here from another app wait in this cache until they are used (public/sw.js). */
export const SHARED = 'apply-shared';
/** Without `keys` everything goes: also on signing out, or they would be offered to the next person on this device. */
export async function forgetShared(keys?: string[]) {
  if (!('caches' in window)) return;
  const box = await caches.open(SHARED);
  for (const key of keys ?? (await box.keys())) await box.delete(key);
}

export interface Query<T> {
  data: T | undefined;
  error: unknown;
  /** True while there is nothing to show yet. */
  loading: boolean;
  reload: () => Promise<void>;
}

/** `path` may be null: nothing is read then. An answer younger than `fresh` milliseconds is not asked for again. */
export function useGet<T>(path: string | null, fresh = 15_000): Query<T> {
  const snap = useSyncExternalStore(
    useCallback(
      (fn: () => void) => {
        if (!path) return () => {};
        const e = entry(path);
        e.watchers.add(fn);
        return () => void e.watchers.delete(fn);
      },
      [path],
    ),
    () => (path ? entry(path).snap : undefined),
  );
  useEffect(() => {
    if (path && Date.now() - entry(path).at > fresh) void read(path);
  }, [path, fresh]);
  const reload = useCallback(async () => {
    if (path) await read(path);
  }, [path]);
  return { data: snap?.data as T | undefined, error: snap?.error, loading: !!path && snap?.data === undefined && !snap?.error, reload };
}

/** Several paths at once: `data` has one place for each, filled as the answers come in. */
export function useMany<T>(paths: string[], fresh = 15_000): { data: (T | undefined)[]; errors: unknown[]; reload: () => Promise<void> } {
  const key = paths.join('\n');
  const list = useMemo(() => (key ? key.split('\n') : []), [key]);
  const last = useRef<{ list: string[]; snaps: Snap[] }>({ list: [], snaps: [] });
  const snaps = useSyncExternalStore(
    useCallback(
      (fn: () => void) => {
        for (const p of list) entry(p).watchers.add(fn);
        return () => list.forEach((p) => entry(p).watchers.delete(fn));
      },
      [list],
    ),
    () => {
      const now = list.map((p) => entry(p).snap);
      // The same answers have to be the same array, or React would never stop drawing.
      if (last.current.list !== list || now.some((s, i) => s !== last.current.snaps[i])) last.current = { list, snaps: now };
      return last.current.snaps;
    },
  );
  useEffect(() => {
    for (const p of list) if (Date.now() - entry(p).at > fresh) void read(p);
  }, [list, fresh]);
  const reload = useCallback(async () => void (await Promise.all(list.map(read))), [list]);
  return useMemo(() => ({ data: snaps.map((s) => s.data as T | undefined), errors: snaps.map((s) => s.error), reload }), [snaps, reload]);
}

/** Like useState, but it outlives the page: what was half written stands there again on the way back. Gone on signing out. */
export function useKept<T>(name: string, first: T) {
  const key = `kept:${name}`;
  const { data = first } = useGet<T>(key, Infinity);
  const set = (change: T | ((old: T) => T)) => put<T>(key, (old = first) => (typeof change === 'function' ? (change as (old: T) => T)(old) : change));
  return [data, set] as const;
}

/** Somebody has written something that has not gone, and it is kept nowhere but here. */
export const unsent = () => [...store].some(([key, x]) => /^kept:(text|waiting|report) /.test(key) && x.snap.data?.length > 0);

/** Sent `at` this moment, and nobody knows whether it arrived: how many seconds ago that was, for the server to look (triedSince in server/db.ts). */
export const secondsSince = (at: number) => Math.max(0, (Date.now() - at) / 1000);
/**
 * Runs a change: `busy` while it goes on, `error` when it failed. Answers what `fn` answered. What is run once more because
 * no answer came is told how many seconds ago it was tried first: it may have arrived all the same.
 */
export function useAction() {
  const [state, set] = useState<{ busy: boolean; error: unknown }>({ busy: false, error: null });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const running = useRef(false);
  const lost = useRef(0);
  const run = useCallback(async <T>(fn: (tried?: number) => Promise<T>): Promise<T | undefined> => {
    // A second tap while the first is on its way does nothing.
    if (running.current) return undefined;
    running.current = true;
    set({ busy: true, error: null });
    const now = Date.now();
    try {
      const out = await fn(lost.current ? secondsSince(lost.current) : undefined);
      lost.current = 0;
      if (live.current) set({ busy: false, error: null });
      return out;
    } catch (error) {
      // Kept through refusals too: the first one may still have arrived.
      if (unsure(error)) {
        lost.current ||= now;
        void invalidate(); // the page shows whether it has arrived
      }
      if (live.current) set({ busy: false, error });
      return undefined;
    } finally {
      running.current = false;
    }
  }, []);
  const clear = useCallback(() => set({ busy: false, error: null }), []);
  return { ...state, run, clear };
}

/** The address of the app's script, which changes with every new version. */
const scriptOf = (html: string) => /src="(\/assets\/index-[^"]+\.js)"/.exec(html)?.[1] ?? null;
/** True when the site has a newer version than the one that is open. */
export async function hasNewVersion() {
  if (phone) return false; // its screens are inside the app; the server says when it is old (phone-app.tsx)
  const mine = document.querySelector<HTMLScriptElement>('script[src^="/assets/index-"]')?.getAttribute('src');
  if (!mine) return false; // not a built version (development)
  try {
    const theirs = scriptOf(await (await fetch('/', { cache: 'no-store' })).text());
    return theirs !== null && theirs !== mine;
  } catch {
    return false;
  }
}
