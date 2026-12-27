// What the last text left open. It lives as long as the page is open: the answers themselves are kept where all answers are.
import { useSyncExternalStore } from 'react';
import type { Level } from '../../shared/names';
import type { Ask, Told } from '../../shared/tell';

interface Left {
  /** Grows with every text, and with every level that is opened: then there may be up to three questions again. */
  round: number;
  asks: Ask[];
  without: Told['without'];
  /** Questions answered or passed over in this round. */
  done: string[];
  /** The level they have opened themselves; before that the most fitting one is shown. */
  level: Level | null;
}
const none: Left = { round: 0, asks: [], without: [], done: [], level: null };
let now = none;
const watchers = new Set<() => void>();
const set = (next: Partial<Left>) => {
  now = { ...now, ...next };
  watchers.forEach((fn) => fn());
};
export const useLeft = () => useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);
export const leave = ({ asks, without }: Pick<Told, 'asks' | 'without'>) => set({ round: now.round + 1, asks, without: [...now.without.filter((w) => !without.some((x) => x.test === w.test)), ...without], done: [] });
export const openLevel = (level: Level) => set({ level, round: now.round + 1, done: [] });
export const settle = (key: string, ask?: Ask) => set({ asks: now.asks.filter((a) => a !== ask), done: [...now.done, key] });
export const forgetLeft = () => set({ ...none, round: now.round + 1 });
