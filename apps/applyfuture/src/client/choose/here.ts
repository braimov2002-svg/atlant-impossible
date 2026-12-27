// The papers somebody has here already: the one place everything asks that counts them. Those of a student come from the server,
// those of a guest from this device, with ids below 0. What a student has not yet agreed to upload is not here (bring.tsx asks).
import { useMemo } from 'react';
import type { DocLike } from '../../shared/checklist';
import { certEnds } from '../../shared/rounds';
import type { DocInfo } from '../../shared/types';
import { useApp } from '../context';
import { useGet } from '../data';
import { useGuest } from '../guest';
import { useHeld } from './device';

const NONE: DocLike[] = [];
export function useHere(): { docs: DocLike[]; wait: boolean; error: unknown } {
  const { user } = useApp();
  const mine = useGet<{ documents: DocInfo[] }>(user?.role === 'student' ? '/documents' : null);
  const held = useHeld();
  const certs = useGuest()?.certs;
  const guest = useMemo(
    () => (!held?.length ? NONE : held.map(({ id, type, part, lang, about }): DocLike => ({
      id, type, part, lang, about, status: 'uploaded', reason: '',
      // As the server counts it: the last day of a certificate follows from the day of the exam.
      expires_on: type === 'language_cert' ? certs?.filter((c) => c.test === about).map(certEnds).sort().at(-1) ?? null : null,
    }))),
    [held, certs],
  );
  if (!user) return { docs: guest, wait: !held, error: null };
  return { docs: mine.data?.documents ?? NONE, wait: mine.loading, error: mine.data ? null : mine.error };
}
