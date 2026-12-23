import { useCallback, useSyncExternalStore } from 'react';

/** An iPhone or an iPad; the latter calls itself a Mac, but no Mac has a touch screen. */
export const apple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Whether a media query holds now; the part of the page that asks is drawn again when that changes. */
export function useMedia(query: string) {
  const watch = useCallback((fn: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}

/** How the page moves to another place: at once for those who want no motion. */
export const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
