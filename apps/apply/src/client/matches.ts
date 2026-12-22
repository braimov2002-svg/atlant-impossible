// The catalog and the student's own chances in it.
import { useMemo } from 'react';
import { tashkentToday } from '../shared/dates';
import { emptyProfile, type Profile } from '../shared/profile';
import { matchAll, type Match, type Want } from '../shared/suggest';
import type { Catalog, ProfileInfo } from '../shared/types';
import { useApp } from './context';
import { useGet, type Query } from './data';

/** Large and seldom changed: asked again after ten minutes, or by `reload()` when a university is not found in it. */
export const useCatalog = () => useGet<Catalog>('/catalog', 600_000);
/** The student's profile; for staff and guests nothing is asked and `data` stays undefined. */
export function useProfile(): Query<ProfileInfo> {
  const { user } = useApp();
  return useGet<ProfileInfo>(user?.role === 'student' ? '/profile' : null);
}

const nobody = emptyProfile();
/**
 * Every university with its best programme for this student (shared/suggest.ts).
 * `profile` lets a guest try with a few answers. `known` is false while we know
 * nothing about the person: then the verdicts say only "we need your details".
 */
export function useMatches(want: Want = {}, profile?: Profile): { list: Match[] | undefined; catalog: Catalog | undefined; profile: Profile; error: unknown; reload: () => Promise<void> } {
  const cat = useCatalog();
  const mine = useProfile();
  const { user } = useApp();
  const p = profile ?? mine.data?.profile ?? nobody;
  // Pages write the wish anew on every render; what it says decides, not which object it is.
  const wish = JSON.stringify(want);
  // A student whose answers have not come is no stranger: better nothing than chances counted without them.
  const wait = !profile && user?.role === 'student' && !mine.data;
  const list = useMemo(() => (cat.data && !wait ? matchAll(cat.data, p, tashkentToday(), JSON.parse(wish) as Want) : undefined), [cat.data, p, wish, wait]);
  return {
    list, catalog: cat.data, profile: p, error: cat.data ? (wait ? mine.error : null) : cat.error,
    reload: async () => void (await Promise.all([cat.reload(), mine.reload()])),
  };
}
