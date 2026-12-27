// The universities somebody has chosen from their results. Kept on this device beside a guest's answers, but in a place of its
// own: the answers move into the profile on registering (guest.ts), and the choice has to be there still when they come back.
import { useEffect, useSyncExternalStore } from 'react';
import { changed, cleanChoice, still, toggled, type Choice } from '../../shared/choose';
import type { Catalog } from '../../shared/types';
import { useCatalog, useUnread } from '../matches';

const KEY = 'apply_choice';
const load = (): Choice[] => {
  try {
    return cleanChoice(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
};
let now = load();
const watchers = new Set<() => void>();
const show = (next: Choice[]) => {
  now = next;
  watchers.forEach((fn) => fn());
};
const keep = (next: Choice[]) => {
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Nothing is kept then; the choice still counts while the page is open.
  }
  show(next);
};
// Chosen in another window of the same browser.
globalThis.window?.addEventListener?.('storage', (e) => (e.key === KEY || e.key === null) && show(load()));

export const useChoice = () => useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);
export const toggleChoice = (one: Choice) => keep(toggled(now, one));
export const changeChoice = (id: number, change: { program: string } | { term: string }) => keep(changed(now, id, change));
export const dropChoice = (ids: number[]) => keep(now.filter((x) => !ids.includes(x.id)));
/** «Delete my answers», and signing out: nothing of it stays for the next person at this device. */
export const forgetChoice = () => keep([]);

/** The choice without what has left the catalogue. While a country could not be read nobody knows what has left it. */
export function useLiveChoice(): { choice: Choice[]; catalog: Catalog | undefined; failed: unknown; reload: () => Promise<void> } {
  const all = useChoice();
  const { data, error, reload } = useCatalog();
  const unread = useUnread();
  const whole = !!data && !error && !unread.length;
  const choice = whole ? still(all, data.universities) : all;
  useEffect(() => {
    if (choice !== all) keep(choice);
  }, [choice, all]);
  return { choice, catalog: data, failed: data ? null : error, reload };
}
