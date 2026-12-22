// The catalog, the person, and what each programme says to them.
import { useCallback, useMemo } from 'react';
import type { Country } from '../shared/names';
import { cleanProfile, emptyProfile, type Profile } from '../shared/profile';
import { findAll, type Found } from '../shared/find';
import type { Catalog, CatalogCountry, CatalogHead, ProfileInfo } from '../shared/types';
import { api } from './api';
import { useApp } from './context';
import { invalidate, put, stillHere, useGet, useMany, type Query } from './data';
import { tellGuest, useGuest, type Answers } from './guest';

/** Large and seldom changed: asked again after ten minutes, or by `reload()` when an institution is not found in it. */
const FRESH = 600_000;
/** Which countries there are, open and coming, and the names of all institutions. */
export const useHead = () => useGet<CatalogHead>('/catalog', FRESH);

/**
 * The institutions of all open countries, or of those in `only`. There is something to show as soon as every
 * country has answered; one that could not be read is left out, and `error` says why.
 */
export function useCatalog(only?: Country[]): Query<Catalog> {
  const head = useHead();
  const wanted = only?.join();
  const paths = useMemo(() => {
    const open = head.data?.countries.filter((k) => k.state === 'open').map((k) => k.code) ?? [];
    return open.filter((code) => wanted === undefined || wanted.split(',').includes(code)).map((code) => `/catalog/${code}`);
  }, [head.data, wanted]);
  const parts = useMany<CatalogCountry>(paths, FRESH);
  const come = parts.data.every((d, i) => d || parts.errors[i]);
  const some = !paths.length || parts.data.some(Boolean);
  const data = useMemo(
    () => (head.data && come && some ? { ...head.data, universities: parts.data.flatMap((d) => d?.universities ?? []) } : undefined),
    [head.data, parts.data, come, some],
  );
  const error = head.data ? parts.errors.find(Boolean) ?? null : head.error;
  const { reload: again } = head;
  const { reload: rest } = parts;
  return { data, error, loading: !data && !error, reload: useCallback(async () => void (await Promise.all([again(), rest()])), [again, rest]) };
}

/** The student's profile; for staff and guests nothing is asked and `data` stays undefined. */
export function useProfile(): Query<ProfileInfo> {
  const { user } = useApp();
  return useGet<ProfileInfo>(user?.role === 'student' ? '/profile' : null);
}

const nobody = emptyProfile();
/** Answers go to the server one after the other, so that the last word is the last one it hears. */
let line: Promise<unknown> = Promise.resolve();
let sent = 0;
async function tellServer(a: Answers) {
  const here = stillHere();
  const nth = ++sent;
  put<ProfileInfo>('/profile', (old) => old && { ...old, profile: cleanProfile(a, old.profile) });
  const mine = line.catch(() => {}).then(() => api<ProfileInfo>('PATCH', '/profile', a));
  line = mine;
  try {
    const now = await mine;
    // What was answered since then is already on the screen and still on its way.
    if (nth !== sent || !here()) return;
    put('/profile', now);
    invalidate('/applications');
  } catch (e) {
    if (here()) invalidate('/profile');
    throw e;
  }
}

export interface Person {
  profile: Profile;
  /** Something has been answered: before that there is nothing to say about anybody. */
  told: boolean;
  /** A student whose answers have not come yet is no stranger: better nothing than chances counted without them. */
  wait: boolean;
  error: unknown;
  /** Keeps answers where they belong, and shows them at once: in the profile of a student, on this device for a guest. */
  tell: (a: Answers) => Promise<void>;
}
/** Whoever looks at the app: a student with their profile, a guest with what they told on this device; staff have no answers of their own. */
export function usePerson(): Person {
  const { user } = useApp();
  const mine = useProfile();
  const guest = useGuest();
  const student = user?.role === 'student';
  const profile = (student ? mine.data?.profile : user ? null : guest) ?? nobody;
  const { goals, extra } = profile;
  const told = profile !== nobody && !!(goals.level || extra.citizenship || profile.certs.length || profile.no_certs || profile.school.finished !== null || profile.uni);
  const tell = useCallback(async (a: Answers) => (student ? tellServer(a) : tellGuest(a)), [student]);
  return { profile, told, wait: student && !mine.data, error: student ? mine.error : null, tell };
}

export interface Chances {
  /** Every programme with what it says to this person; undefined while something is still being read. */
  all: Found[] | undefined;
  catalog: Catalog | undefined;
  profile: Profile;
  told: boolean;
  error: unknown;
  reload: () => Promise<void>;
}
/** `about`: somebody else than who looks (our staff see a student's chances). `only`: these countries. */
export function useChances(about?: Profile, only?: Country[]): Chances {
  const cat = useCatalog(only);
  const me = usePerson();
  const profile = about ?? me.profile;
  const wait = !about && me.wait;
  const all = useMemo(() => (cat.data && !wait ? findAll(cat.data, profile) : undefined), [cat.data, profile, wait]);
  return { all, catalog: cat.data, profile, told: !!about || me.told, error: all ? null : (cat.error ?? me.error), reload: cat.reload };
}
