import { useSyncExternalStore } from 'react';

// Room for a column beside the content, also next to the menu.
const WIDE = '(min-width: 1200px)';
const watch = (fn: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', fn);
  return () => m.removeEventListener('change', fn);
};
export const useWide = () => useSyncExternalStore(watch, () => window.matchMedia(WIDE).matches);
