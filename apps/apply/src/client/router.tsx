// Pages have real addresses (/apps/12). Links are ordinary links; a click on one
// changes the page without loading the site again.
import { useEffect, useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());

/** Asks before leaving a page with unsaved changes; answers whether one may go. */
let guard: (() => Promise<boolean>) | null = null;
export function useGuard(fn: (() => Promise<boolean>) | null) {
  useEffect(() => {
    guard = fn;
    const stop = (e: BeforeUnloadEvent) => fn && e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => {
      if (guard === fn) guard = null;
      window.removeEventListener('beforeunload', stop);
    };
  }, [fn]);
}

// Where the reader was on each page of the history, to return there with «back».
const spots = new Map<number, number>();
let at: number = typeof history === 'undefined' ? 0 : (history.state?.n ?? 0);
let here = typeof location === 'undefined' ? '/' : location.pathname + location.search;

function scrollTo(y: number) {
  // The page may still be loading and too short: try for a moment.
  let left = 20;
  const step = () => {
    window.scrollTo(0, y);
    if (y > 0 && Math.abs(window.scrollY - y) > 2 && left-- > 0) setTimeout(step, 40);
  };
  requestAnimationFrame(step);
}

/** `force`: without asking, at once (signing out). */
export async function go(path: string, o: { replace?: boolean; force?: boolean } = {}) {
  if (path === here) return void window.scrollTo({ top: 0 });
  if (guard && !o.force && !(await guard())) return;
  guard = null;
  spots.set(at, window.scrollY);
  if (!o.replace) at++;
  history[o.replace ? 'replaceState' : 'pushState']({ n: at }, '', path);
  here = path;
  tell();
  window.scrollTo(0, 0);
}

/** One page back inside the app, or `otherwise` when the app was opened right here. */
export const back = (otherwise = '/') => (at > 0 ? history.back() : void go(otherwise, { replace: true }));

/** Changes ?q=… of the open page without adding to the history. */
export function setQuery(changes: Record<string, string | null | undefined>) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(changes)) v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
  here = url.pathname + url.search;
  history.replaceState(history.state, '', here);
  tell();
}

if (typeof window !== 'undefined') {
  history.scrollRestoration = 'manual';
  if (!history.state) history.replaceState({ n: 0 }, '');
  window.addEventListener('popstate', async (e) => {
    const n = (e.state?.n ?? 0) as number;
    // Back where one was, after choosing to stay: there is nothing to ask.
    if (n === at && location.pathname + location.search === here) return;
    if (guard && !(await guard())) {
      history.go(at - n);
      return;
    }
    guard = null;
    spots.set(at, window.scrollY);
    at = n;
    here = location.pathname + location.search;
    tell();
    scrollTo(spots.get(n) ?? 0);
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

/** match('/apps/:id', '/apps/12') → { id: '12' }; null when it is another page. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') out[a[i].slice(1)] = decodeURIComponent(b[i]);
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
