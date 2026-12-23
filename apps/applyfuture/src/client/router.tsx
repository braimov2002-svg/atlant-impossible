// Pages have real addresses (/apps/12). Links are ordinary links; a click on one
// changes the page without loading the site again.
import { useEffect, useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());

type Guard = () => Promise<boolean>;
/** The parts of the page with something to lose, the youngest last. */
const guards = new Set<{ ask: Guard }>();
/** Asks before the page is left; answers whether one may go. */
export function useGuard(ask: Guard | null) {
  useEffect(() => {
    if (!ask) return;
    const mine = { ask };
    guards.add(mine);
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => {
      guards.delete(mine);
      window.removeEventListener('beforeunload', stop);
    };
  }, [ask]);
}
/** Which part of a list that comes in pages (?page=). */
export const pageOf = (query: URLSearchParams) => Math.max(1, Math.trunc(Number(query.get('page'))) || 1);

/** Something typed on the open page has not been saved yet. */
export const unsaved = () => guards.size > 0;
/** Every part has its say, but the same question is asked only once. */
async function free() {
  for (const ask of new Set([...guards].reverse().map((g) => g.ask))) if (!(await ask())) return false;
  return true;
}

/** What lies over the page, the youngest last: «back» closes it, and the page stays. */
const covers: { close: () => void }[] = [];
export function cover(close: () => void) {
  const mine = { close };
  covers.push(mine);
  return () => void covers.splice(covers.indexOf(mine), 1);
}
/** Waits until the history is back where the page is: closing may change the address. */
let closing: (() => void) | null = null;

// Where the reader was on each page of the history, to return there with «back»: how far down, and at which link.
interface Spot { y: number; link: string | null }
const spots = new Map<number, Spot>();
const spot = (): Spot => ({ y: window.scrollY, link: document.activeElement?.getAttribute('href') ?? null });
let at: number = typeof history === 'undefined' ? 0 : (history.state?.n ?? 0);
let here = typeof location === 'undefined' ? '/' : location.pathname + location.search;

function returnTo({ y, link }: Spot) {
  // The page may still be loading and too short: try for a moment.
  let left = 20;
  const step = () => {
    window.scrollTo(0, y);
    // Whoever has gone on meanwhile is left alone.
    if (link && document.activeElement?.matches('body, #main, h1')) document.querySelector<HTMLElement>(`#main a[href="${CSS.escape(link)}"]`)?.focus({ preventScroll: true });
    if (y > 0 && Math.abs(window.scrollY - y) > 2 && left-- > 0) setTimeout(step, 40);
  };
  requestAnimationFrame(step);
}

/** `force`: without asking, at once (signing out). */
export async function go(path: string, o: { replace?: boolean; force?: boolean } = {}) {
  if (path === here) return void window.scrollTo({ top: 0 });
  if (guards.size && !o.force && !(await free())) return;
  spots.set(at, spot());
  if (!o.replace) at++;
  history[o.replace ? 'replaceState' : 'pushState']({ n: at }, '', path);
  here = path;
  tell();
  window.scrollTo(0, 0);
}

/** One page back inside the app, or `otherwise` when the app was opened right here. */
export const back = (otherwise = '/') => (at > 0 ? history.back() : void go(otherwise, { replace: true }));

/** Android's «back» in the phone app: first what lies over the page, then the page. False on the first one. */
export function stepBack(): boolean {
  if (at > 0) history.back();
  else if (covers.length) covers.at(-1)!.close();
  else if (here !== '/' && here !== '/staff') void go('/', { replace: true });
  else return false;
  return true;
}

/** Changes ?q=… of the open page without adding to the history. */
export function setQuery(changes: Record<string, string | null | undefined>) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(changes)) v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
  here = url.pathname + url.search;
  history.replaceState(history.state, '', url); // all of it: '//study' alone would be another host
  tell();
}

if (typeof window !== 'undefined') {
  history.scrollRestoration = 'manual';
  if (!history.state) history.replaceState({ n: 0 }, '');
  window.addEventListener('popstate', async (e) => {
    const n = (e.state?.n ?? 0) as number;
    // Back where one was, after choosing to stay: there is nothing to ask.
    if (n === at && location.pathname + location.search === here) {
      const close = closing;
      closing = null;
      return close?.();
    }
    const top = covers.at(-1);
    if (top && n < at) {
      closing = top.close;
      history.go(at - n);
      return;
    }
    if (guards.size && !(await free())) {
      // «Back» once more while the question stood there has answered it, and gone home already.
      const now = (history.state?.n ?? 0) as number;
      if (now !== at) history.go(at - now);
      return;
    }
    spots.set(at, spot());
    at = n;
    here = location.pathname + location.search;
    tell();
    returnTo(spots.get(n) ?? { y: 0, link: null });
  });
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export function useRoute() {
  const now = useSyncExternalStore(subscribe, () => here);
  return useMemo(() => {
    const [path, search = ''] = now.split('?');
    return { path, query: new URLSearchParams(search) };
  }, [now]);
}

/** An address somebody cut in the middle may end in half a letter («%», «%D0»): then it is read as it stands. */
const readable = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};
/** match('/apps/:id', '/apps/12') → { id: '12' }; null when it is another page. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') out[a[i].slice(1)] = readable(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}

export function Link({ to, onClick, replace, ...rest }: { to: string; replace?: boolean } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // New tab, new window, download: the browser's own business.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void go(to, { replace });
  };
  return <a href={to} onClick={click} {...rest} />;
}
