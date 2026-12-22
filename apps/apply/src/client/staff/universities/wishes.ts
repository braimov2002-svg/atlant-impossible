// Universities students ask for: who wants the same one, and whether it has come onto the list meanwhile.
import { useMemo } from 'react';
import { fold } from '../../../shared/search';
import type { CatalogUniversity, UniRequest } from '../../../shared/types';
import { useCatalog } from '../../matches';

/** Students who want the same university; `here`: it is on the list by now. */
export interface Wish { name: string; here?: CatalogUniversity; requests: UniRequest[] }

/** «Woosong», «woosong university» and «University of Woosong» are one name. */
export const keyOf = (name: string) =>
  fold(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/^(universit|vuz|oligoh|(uni|of|the)$)/.test(w)).sort().join(' ') || fold(name);

/** How many students: one may have asked twice. */
export const askers = (requests: UniRequest[]) => new Set(requests.map((r) => r.student!.id)).size;

/** Puts requests together: the most wanted first, then who has waited longest. */
export function useWishes() {
  const list = useCatalog().data?.universities;
  /** Every name and spelling of the list. «KNU» is three of them: that says nothing. */
  const known = useMemo(() => {
    const out = new Map<string, CatalogUniversity | undefined>();
    for (const u of list ?? []) {
      for (const name of [u.name, u.name_local ?? '', ...u.aliases]) {
        const key = keyOf(name);
        if (key) out.set(key, out.has(key) && out.get(key) !== u ? undefined : u);
      }
    }
    return out;
  }, [list]);
  return (requests: UniRequest[]): Wish[] => {
    const all = new Map<unknown, Wish>();
    for (const r of requests) {
      const here = known.get(keyOf(r.name));
      const wish = all.get(here ?? keyOf(r.name));
      if (wish) wish.requests.push(r);
      else all.set(here ?? keyOf(r.name), { name: r.name, here, requests: [r] });
    }
    // Not on the list: the fullest spelling gives the name, if possible one with a capital letter.
    const capital = (name: string) => Number(/^\p{Lu}/u.test(name));
    for (const wish of all.values()) wish.name = wish.here?.name ?? wish.requests.map((r) => r.name).sort((a, b) => capital(b) - capital(a) || b.length - a.length)[0];
    return [...all.values()].sort((a, b) => askers(b.requests) - askers(a.requests) || a.requests[0].created_at.localeCompare(b.requests[0].created_at));
  };
}
