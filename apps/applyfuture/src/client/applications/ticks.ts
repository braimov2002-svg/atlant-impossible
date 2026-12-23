// What the student has ticked on this device: the steps of the guide, the details already copied. The names of lines only, never what stands in them.
import { useMemo } from 'react';
import { useKept } from '../data';

const keyOf = (name: string) => `apply:ticks:${name}`;
function read(name: string): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyOf(name)) ?? '[]');
    return Array.isArray(kept) ? kept.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export interface Ticks { has: (line: string) => boolean; tick: (line: string, on?: boolean) => void }
/** Where the browser keeps nothing, they last as long as the app is open. */
export function useTicks(name: string): Ticks {
  const [on, set] = useKept(`ticks ${name}`, useMemo(() => read(name), [name]));
  return {
    has: (line) => on.includes(line),
    tick: (line, yes = true) => set((old) => {
      const now = [...old.filter((x) => x !== line), ...(yes ? [line] : [])];
      try {
        localStorage.setItem(keyOf(name), JSON.stringify(now));
      } catch { /* private window */ }
      return now;
    }),
  };
}
/** The application is on its way: nobody needs them again. */
export function forgetTicks(...names: string[]) {
  try {
    for (const name of names) localStorage.removeItem(keyOf(name));
  } catch { /* private window */ }
}
