/**
 * Keeps every open screen fresh. Every few minutes (three unless the head of
 * the warehouse chose otherwise), and when the app comes back to the front,
 * the app asks the server whether anything changed; open lists reload only
 * if it did. That keeps an idle screen from re-reading the whole database.
 */
let everyMs = 3 * 60 * 1000;
const listeners = new Set<() => void>();
let probe: (() => void) | null = null;
let last = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  if (document.hidden) return; // nobody is looking; catch up when they return
  last = Date.now();
  // The app asks the server one small question; it calls refreshNow()
  // itself if the answer shows that something changed.
  if (probe) probe();
  else refreshNow();
}

/** What to do on every tick (set once by the app). */
export function setProbe(fn: (() => void) | null) {
  probe = fn;
}

/** Reloads every open list right away. */
export function refreshNow() {
  for (const fn of [...listeners]) fn();
}

/** The interval comes from the server: the head of the warehouse sets it for everyone. */
export function setRefreshMinutes(minutes: number) {
  const ms = Math.max(1, minutes) * 60 * 1000;
  if (ms === everyMs && timer) return;
  everyMs = ms;
  clearInterval(timer);
  timer = setInterval(tick, everyMs);
}

if (typeof window !== 'undefined') {
  setRefreshMinutes(3);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - last >= everyMs) tick();
  });
  window.addEventListener('online', tick);
}

/** Calls `fn` whenever open lists should reload; returns the function that stops it. */
export function onRefresh(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The address of the app's script, which changes with every new version. */
const scriptOf = (html: string) => /src="(\/assets\/index-[^"]+\.js)"/.exec(html)?.[1] ?? null;

/** True when the site has a newer version than the one that is open. */
export async function hasNewVersion() {
  const mine = document.querySelector<HTMLScriptElement>('script[src^="/assets/index-"]')?.getAttribute('src');
  if (!mine) return false; // not a built version (development)
  try {
    const theirs = scriptOf(await (await fetch('/', { cache: 'no-store' })).text());
    return theirs !== null && theirs !== mine;
  } catch {
    return false;
  }
}
