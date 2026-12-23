// What a visitor answered before signing up stays on this device, and goes into their profile once they do.
import { useSyncExternalStore } from 'react';
import { cleanProfile, emptyProfile, type Extra, type Goals, type Profile, type School, type Uni } from '../shared/profile';
import type { ProfileInfo } from '../shared/types';
import { api } from './api';
import { invalidate } from './data';

const KEY = 'apply_guest';
/** Some answers of the questionnaire; whatever is left out stays as it was. Of the person only the day of birth is asked there. */
export interface Answers {
  goals?: Partial<Goals>;
  school?: Partial<School>;
  uni?: Partial<Uni> | null;
  certs?: Profile['certs'];
  no_certs?: boolean;
  extra?: Partial<Extra>;
  person?: { birth_date: string };
}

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
    if (next) {
      const { goals, school, uni, certs, no_certs, extra, person: { birth_date } } = next;
      localStorage.setItem(KEY, JSON.stringify({ goals, school, uni, certs, no_certs, extra, person: { birth_date } }));
    } else localStorage.removeItem(KEY);
  } catch {
    // Nothing is kept then; the answers still count while the page is open.
  }
  watchers.forEach((fn) => fn());
};

/** The answers as a profile; null while nothing has been answered. */
export const useGuest = () => useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);
export const tellGuest = (a: Answers) => keep(cleanProfile(a, now ?? emptyProfile()));
export const forgetGuest = () => keep(null);

/** «None» is an answer where it was asked for (`ready: []`); an empty list of wishes is none. */
const untold = (v: unknown, lists: boolean) =>
  v === null || v === undefined || v === '' || (Array.isArray(v) ? lists && !v.length : typeof v === 'object' && !Object.keys(v).length);
/** What `told` answers and `mine` does not. */
function news<T extends object>(mine: T, told: T, lists = false): Partial<T> {
  const out = Object.fromEntries(Object.entries(told).filter(([k, v]) => !untold(v, lists) && untold(mine[k as keyof T], lists))) as Partial<T>;
  // An average without its scale says nothing, and every scale is some scale.
  if ('grade' in out && 'scale' in told) Object.assign(out, { scale: told.scale });
  return out;
}

/** What of the guest's answers a profile does not say yet. */
export function answersFor(p: Profile, told: Profile): Answers {
  const some = <T extends object>(x: T) => (Object.keys(x).length ? x : undefined);
  const { unsure, conditions, ...extra } = news(p.extra, told.extra);
  // «I do not know» counts for as long as nobody knows better.
  const open = told.extra.unsure.filter((q) => !p.extra.unsure.includes(q));
  // Each condition is a question of its own.
  const said = Object.entries(told.extra.conditions).filter(([seal]) => !(seal in p.extra.conditions));
  const change: Answers = {
    goals: some(news(p.goals, told.goals, true)),
    school: some(news(p.school, told.school)),
    uni: !p.uni && told.uni ? told.uni : undefined,
    extra: some({
      ...extra,
      ...(open.length ? { unsure: [...p.extra.unsure, ...open] } : {}),
      ...(said.length ? { conditions: { ...Object.fromEntries(said), ...p.extra.conditions } } : {}),
    }),
    person: !p.person.birth_date && told.person.birth_date ? { birth_date: told.person.birth_date } : undefined,
    ...(p.certs.length || p.no_certs ? {} : told.certs.length ? { certs: told.certs } : told.no_certs ? { no_certs: true } : {}),
  };
  return Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined));
}

/** After signing in as a student: fills only what their profile does not say yet. */
export async function moveGuest() {
  const told = now;
  if (!told) return;
  const { profile } = await api<ProfileInfo>('GET', '/profile');
  const change = answersFor(profile, told);
  if (Object.keys(change).length) await api('PATCH', '/profile', change);
  forgetGuest();
  invalidate('/profile');
}
