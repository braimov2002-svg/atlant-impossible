// What a visitor answered before signing up («what do you want to study, where, how
// are your marks») stays on this device, and goes into their profile once they do.
import { useSyncExternalStore } from 'react';
import { cleanProfile, emptyProfile, type Goals, type Profile, type School, type Uni } from '../shared/profile';
import type { ProfileInfo } from '../shared/types';
import { api } from './api';
import { invalidate } from './data';

const KEY = 'apply_guest';
/** `uni`: for a master's the mark and the diploma are those of the university. */
export interface Answers { goals?: Partial<Goals>; school?: Partial<School>; uni?: Partial<Uni> | null; certs?: Profile['certs']; no_certs?: boolean }

const load = (): Profile | null => {
  try {
    const kept = localStorage.getItem(KEY);
    return kept ? cleanProfile(JSON.parse(kept)) : null;
  } catch {
    return null;
  }
};
let now: Profile | null = load();
const watchers = new Set<() => void>();
const keep = (next: Profile | null) => {
  now = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify({ goals: next.goals, school: next.school, uni: next.uni, certs: next.certs, no_certs: next.no_certs }));
    else localStorage.removeItem(KEY);
  } catch {
    // Nothing is kept then; the answers still count while the page is open.
  }
  watchers.forEach((fn) => fn());
};

/** The answers as a profile for `useMatches(want, guest)`; null while nothing has been answered. */
export const useGuest = () => useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);
export const tellGuest = (a: Answers) => keep(cleanProfile(a, now ?? emptyProfile()));
export const forgetGuest = () => keep(null);

/** After signing in as a student: fills only what their profile does not say yet. */
export async function moveGuest() {
  const told = now;
  if (!told) return;
  const { profile: p } = await api<ProfileInfo>('GET', '/profile');
  const change: Answers = {};
  const { goals, school } = told;
  if (!p.goals.level && goals.level) change.goals = goals;
  if (p.school.grade === null && school.grade !== null) change.school = { grade: school.grade, scale: school.scale };
  if (p.school.finished === null && school.finished !== null) change.school = { ...change.school, finished: school.finished, ...(p.school.end_year === null ? { end_year: school.end_year } : {}) };
  if (!p.uni && told.uni) change.uni = told.uni;
  if (!p.certs.length && !p.no_certs) Object.assign(change, told.certs.length ? { certs: told.certs } : told.no_certs ? { no_certs: true } : {});
  if (Object.keys(change).length) await api('PATCH', '/profile', change);
  forgetGuest();
  invalidate('/profile');
}
