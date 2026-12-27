// Beginning all chosen applications, one after the other. What is there already is taken as it is, so that trying again
// after a failure begins only those that are still missing.
import { useRef, useState } from 'react';
import type { Start } from '../../shared/choose';
import { api, ApiError } from '../api';
import { invalidate } from '../data';

export interface Preparing {
  /** Which one is being begun now, and of how many. Null: nothing is going on. */
  now: { i: number; n: number } | null;
  /** By university: why it could not be begun. */
  failed: ReadonlyMap<number, unknown>;
  /** Answers the universities there is an application for now, and whether all worked. */
  run: (starts: Start[]) => Promise<{ done: number[]; all: boolean }>;
}
export function usePrepare(): Preparing {
  const [now, setNow] = useState<Preparing['now']>(null);
  const [failed, setFailed] = useState<Preparing['failed']>(new Map());
  const busy = useRef(false);
  const run = async (starts: Start[]) => {
    if (busy.current) return { done: [], all: false };
    busy.current = true;
    const make = starts.flatMap((s) => (s.kind === 'make' ? [s] : []));
    const done = starts.flatMap((s) => (s.kind === 'have' ? [s.chosen.university.id] : []));
    const wrong = new Map<number, unknown>();
    try {
      for (const [i, { chosen, body }] of make.entries()) {
        setNow({ i: i + 1, n: make.length });
        try {
          // Begun in the meantime, in another window or by an answer that was lost on its way: that one is the one.
          await api<{ id: number }>('POST', '/applications', body).catch((e) => (e instanceof ApiError && e.code === 'duplicate' && e.data.id ? null : Promise.reject(e)));
          done.push(chosen.university.id);
        } catch (e) {
          wrong.set(chosen.university.id, e);
        }
      }
      // Before the button can be pressed again it has to know what is there now.
      if (make.length) await invalidate('/applications', '/documents');
    } finally {
      busy.current = false;
      setFailed(wrong);
      setNow(null);
    }
    return { done, all: !wrong.size };
  };
  return { now, failed, run };
}
