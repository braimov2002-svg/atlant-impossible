import { useCallback, useSyncExternalStore } from 'react';

export function useMedia(query: string) {
  const watch = useCallback((fn: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}
