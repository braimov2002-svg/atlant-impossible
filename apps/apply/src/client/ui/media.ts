import { useCallback, useSyncExternalStore } from 'react';

/** Whether a media query holds now; the part of the page that asks is drawn again when that changes. */
export function useMedia(query: string) {
  const watch = useCallback((fn: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}
