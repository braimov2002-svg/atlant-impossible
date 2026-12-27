// The catalog, the person, and what each programme says to them.
import { useCallback, useMemo } from 'react';
import { ABOUT } from '../shared/checklist';
import { serverNow, tashkentToday } from '../shared/dates';
import type { Country, DocType } from '../shared/names';
import { cleanProfile, emptyProfile, type Profile } from '../shared/profile';
import { findAll, type Found } from '../shared/find';
import type { Catalog, CatalogCountry, CatalogHead, CatalogOne, DocInfo, Place, ProfileInfo } from '../shared/types';
import { api, ApiError } from './api';
import { callCountries, useApp } from './context';
import { invalidate, put, stillHere, useGet, useMany, type Query } from './data';
import { useGiven } from './given';
import { tellGuest, useGuest, type Answers } from './guest';

/** Large and seldom changed: asked again after ten minutes, or by `reload()` when an institution is not found in it. */
const FRESH = 600_000;
/** Which countries there are, open and coming, and the names of all institutions. */
export function useHead(): Query<CatalogHead> {
  const given = useGiven();
  const read = useGet<CatalogHead>(given ? null : '/catalog', FRESH);
  const head = given?.head ?? read;
  callCountries(head.data?.countries);
  return head;
}

/**
 * The institutions of all open countries, in short: what lists, filters and counts need. There is something to show as
 * soon as every country has answered; one that could not be read is left out, and `error` says why.
 */
export function useCatalog(): Query<Catalog> {
  const given = useGiven();
  const head = useHead();
  const paths = useMemo(() => (given ? [] : head.data?.countries ?? []).filter((k) => k.state === 'open').map((k) => `/catalog/${k.code}`), [head.data, !given]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const reload = useCallback(async () => void (await Promise.all([again(), rest()])), [again, rest]);
  return given?.catalog ?? { data, error, loading: !data && !error, reload };
}

/** The open countries whose institutions could not be read: how many there are is not known then, and nobody may take it for none. */
export function useUnread(): Country[] {
  const given = useGiven();
  const { data, error } = useCatalog();
  if (given) return given.unread;
  return error && data ? data.countries.filter((k) => k.state === 'open' && k.entered && !data.universities.some((u) => u.country === k.code)).map((k) => k.code) : [];
}

/** One institution with everything there is to say about it. Without `place`, and when students do not see it (any more), there is none in `data`. */
export function useWhole(place?: Pick<Place, 'country' | 'slug'>): Query<Catalog> {
  const head = useHead();
  const one = useGet<CatalogOne>(place ? `/catalog/${place.country}/${place.slug}` : null, FRESH);
  const none = !place || (one.error instanceof ApiError && one.error.status === 404);
  const u = none ? undefined : one.data?.university;
  const data = useMemo(() => (head.data && (none || u) ? { ...head.data, universities: u ? [u] : [] } : undefined), [head.data, none, u]);
  const error = head.data ? (none ? null : one.error ?? null) : head.error;
  const { reload: again } = head;
  const { reload: rest } = one;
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
/** Has anything been answered? */
export const hasTold = ({ goals, extra, certs, no_certs, school, uni }: Profile) => !!(goals.level || extra.citizenship || certs.length || no_certs || school.finished !== null || uni);
/** Whoever looks at the app: a student with their profile, a guest with what they told on this device; staff have no answers of their own. */
export function usePerson(): Person {
  const given = useGiven();
  const { user } = useApp();
  const mine = useProfile();
  const guest = useGuest();
  const student = user?.role === 'student';
  const profile = (student ? mine.data?.profile : user ? null : guest) ?? nobody;
  const tell = useCallback(async (a: Answers) => (student ? tellServer(a) : tellGuest(a)), [student]);
  return given?.person ?? { profile, told: hasTold(profile), wait: student && !mine.data, error: student ? mine.error : null, tell };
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
/** What a student has uploaded needs no preparing: the verdict and the list of papers have to say the same. */
export function papersHere(docs: DocInfo[] = []): DocType[] {
  const today = tashkentToday();
  // A letter written for one place is no letter for another.
  const good = docs.filter((d) => d.part === 'main' && d.status !== 'rejected' && !(d.expires_on && d.expires_on < today) && (d.type === 'language_cert' || !ABOUT.includes(d.type)));
  return good.map((d) => d.type);
}
/** `about`: somebody else than who looks (our staff see a student's chances). */
export const useChances = (about?: Profile): Chances => useChancesIn(useCatalog(), about);
/** In a part of the catalog. */
export function useChancesIn(cat: Query<Catalog>, about?: Profile): Chances {
  const { user } = useApp();
  const me = usePerson();
  // A student sees nobody's chances but their own, also while an answer is still being typed.
  const docs = useGet<{ documents: DocInfo[] }>(user?.role === 'student' ? '/documents' : null);
  const profile = about ?? me.profile;
  const wait = (!about && me.wait) || docs.loading;
  // A page left open: by now it may be another day in one of the countries.
  const hour = Math.floor(+serverNow() / 3_600_000);
  const all = useMemo(() => (cat.data && !wait ? findAll(cat.data, profile, undefined, papersHere(docs.data?.documents)) : undefined), [cat.data, profile, docs.data, wait, hour]); // eslint-disable-line react-hooks/exhaustive-deps
  return { all, catalog: cat.data, profile, told: !!about || me.told, error: all ? null : (cat.error ?? me.error), reload: cat.reload };
}
