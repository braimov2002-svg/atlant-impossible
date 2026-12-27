// The choice, counted: the round at each university and the papers for all of them.
import { useMemo } from 'react';
import { chosenOf, papersFor, startsOf, type Chosen, type Paper, type Start } from '../../shared/choose';
import { serverNow, tashkentToday, todayIn } from '../../shared/dates';
import { findAll } from '../../shared/find';
import type { AppRow, CatalogOne } from '../../shared/types';
import { useApp } from '../context';
import { useGet, useMany } from '../data';
import { papersHere, usePerson, type Person } from '../matches';
import { useHere } from './here';
import { useLiveChoice } from './store';

export interface MyChoice {
  me: Person;
  /** Nothing is chosen (any more). */
  none: boolean;
  /** Undefined while something is still being read. */
  chosen: Chosen[] | undefined;
  papers: Paper[];
  starts: Start[];
  /** In Tashkent: the days by which papers are handed in here. At each university it is `Chosen.today`. */
  today: string;
  /** The remarks of the universities' pages are still on their way. */
  reading: boolean;
  failed: unknown;
  reload: () => Promise<void>;
}
export function useMyChoice(): MyChoice {
  const { user } = useApp();
  const student = user?.role === 'student';
  const me = usePerson();
  const here = useHere();
  const { choice, catalog, failed, reload } = useLiveChoice();
  const apps = useGet<{ applications: AppRow[] }>(student ? '/applications' : null);
  const some = useMemo(() => catalog?.universities.filter((u) => choice.some((c) => c.id === u.id)) ?? [], [catalog, choice]);
  // The lists come without the remarks: what a university says of a paper is read on its own page.
  const full = useMany<CatalogOne>(some.map((u) => `/catalog/${u.country}/${u.slug}`), 600_000);
  const today = tashkentToday();
  const wait = me.wait || here.wait || apps.loading;
  const hour = Math.floor(+serverNow() / 3_600_000);
  const chosen = useMemo(() => {
    if (!catalog || wait) return undefined;
    const found = findAll({ ...catalog, universities: some }, me.profile, undefined, papersHere(here.docs));
    const days = new Map(catalog.countries.map((k) => [k.code, todayIn(k.zone)]));
    return chosenOf(choice, found, { profile: me.profile, docs: here.docs }, (country) => days.get(country) ?? today, catalog.rules, full.data.flatMap((d) => (d ? [d.university] : [])));
  }, [catalog, some, choice, me.profile, here.docs, full.data, wait, today, hour]); // eslint-disable-line react-hooks/exhaustive-deps
  const papers = useMemo(() => (chosen && catalog ? papersFor(chosen, catalog.rules, me.profile.extra.ready ?? []) : []), [chosen, catalog, me.profile]);
  const starts = useMemo(() => startsOf(chosen ?? [], apps.data?.applications ?? []), [chosen, apps.data]);
  return {
    me, none: !choice.length, chosen, papers, starts, today, reading: full.data.some((d, i) => !d && !full.errors[i]),
    failed: chosen ? null : (failed ?? me.error ?? here.error ?? (apps.data ? null : apps.error)), reload,
  };
}
