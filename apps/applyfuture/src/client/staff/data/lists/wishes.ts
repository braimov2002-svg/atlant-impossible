// Institutions students ask for: who wants the same one, and whether it has been entered meanwhile.
import { useMemo } from 'react';
import { fold } from '../../../../shared/search';
import type { DataCountry, DataPlace, UniRequest } from '../../../../shared/types';
import { useGet, useMany, type Query } from '../../../data';
import { useDataDesk } from './country';

/** Students who want the same institution. `here`: it is entered by now, which does not mean that students see it. */
export interface Wish { name: string; here?: DataPlace; requests: UniRequest[] }

/** The open ones first, then the newest answers. */
export const requestsAt = (page: number) => `/staff/requests?status=all${page > 1 ? `&page=${page}` : ''}`;

/** «Woosong», «woosong university» and «University of Woosong» are one name. */
export const keyOf = (name: string) =>
  fold(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/^(universit|vuz|oligoh|(uni|of|the)$)/.test(w)).sort().join(' ') || fold(name);

/** How many students: one may have asked twice. */
export const askers = (requests: UniRequest[]) => new Set(requests.map((r) => r.student!.id)).size;

/** Every institution that is entered, whatever its state: nothing before all of them are read, or one of them would be called missing. */
export function useEntered(): Query<{ countries: DataCountry[]; places: DataPlace[] }> {
  const desk = useDataDesk();
  const lists = useMany<{ institutions: DataPlace[] }>(desk.data?.countries.filter((c) => c.institutions).map((c) => `/data/institutions?country=${c.code}`) ?? []);
  const data = useMemo(
    () => (desk.data && lists.data.every(Boolean) ? { countries: desk.data.countries, places: lists.data.flatMap((d) => d!.institutions) } : undefined),
    [desk.data, lists.data],
  );
  const error = data ? undefined : (desk.error ?? lists.errors.find(Boolean));
  return { data, error, loading: !data && !error, reload: async () => void (await Promise.all([desk.reload(), lists.reload()])) };
}

/** Puts requests together: the most wanted first, then who has waited longest. */
export function useWishes(places: DataPlace[]) {
  /** Every name and spelling of what is entered. «KNU» is three of them: that says nothing. */
  const known = useMemo(() => {
    const out = new Map<string, DataPlace | undefined>();
    for (const p of places) {
      for (const name of [p.name, p.name_local ?? '', ...p.aliases]) {
        const key = keyOf(name);
        if (key) out.set(key, out.has(key) && out.get(key) !== p ? undefined : p);
      }
    }
    return out;
  }, [places]);
  return (requests: UniRequest[]): Wish[] => {
    const all = new Map<unknown, Wish>();
    for (const r of requests) {
      const here = known.get(keyOf(r.name));
      const wish = all.get(here ?? keyOf(r.name));
      if (wish) wish.requests.push(r);
      else all.set(here ?? keyOf(r.name), { name: r.name, here, requests: [r] });
    }
    // Not entered: the fullest spelling gives the name, if possible one with a capital letter.
    const capital = (name: string) => Number(/^\p{Lu}/u.test(name));
    for (const wish of all.values()) wish.name = wish.here?.name ?? wish.requests.map((r) => r.name).sort((a, b) => capital(b) - capital(a) || b.length - a.length)[0];
    return [...all.values()].sort((a, b) => askers(b.requests) - askers(a.requests) || a.requests[0].created_at.localeCompare(b.requests[0].created_at));
  };
}
