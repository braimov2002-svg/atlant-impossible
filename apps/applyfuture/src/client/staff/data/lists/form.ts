// The small forms of the desk: a country, its official list, a new institution, an answer to a student.
import { useRef, useState } from 'react';
import { useAction } from '../../../data';
import { useUnsaved } from '../../../ui/float';
import { stopAtWrong } from '../../../ui/kit';

/**
 * What is typed, and what is wrong with it: `wrong` answers a sentence for each field that is, and they are
 * shown once somebody has tried to save. `body` goes around the fields, so that the first of them gets the cursor.
 */
export function useForm<T extends object>(start: T, wrong: (value: T) => Partial<Record<keyof T, string | false | undefined>>) {
  const [first] = useState(start);
  const [value, setValue] = useState(first);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const body = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(first);
  const free = useUnsaved(dirty);
  const bad = wrong(value);
  return {
    value, dirty, busy, error, body,
    set: (some: Partial<T>) => setValue((old) => ({ ...old, ...some })),
    /** What stands under a field. */
    bad: (k: keyof T) => (tried && bad[k]) || undefined,
    /** Asks first when something would be lost. */
    leave: (close: () => void) => void free().then((may) => may && close()),
    /** `fn` is told what `run` tells it (client/data.ts). */
    send: (fn: Parameters<typeof run>[0]) => {
      setTried(true);
      if (Object.values(bad).some(Boolean)) requestAnimationFrame(() => stopAtWrong(body.current!));
      else void run(fn);
    },
  };
}
