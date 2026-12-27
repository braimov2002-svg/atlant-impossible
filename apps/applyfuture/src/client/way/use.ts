// The whole way of whoever looks, counted from the catalog. It takes a moment: what was pressed shows first, this follows.
import { useDeferredValue, useMemo } from 'react';
import { serverNow } from '../../shared/dates';
import type { Profile } from '../../shared/profile';
import type { Catalog, DocInfo } from '../../shared/types';
import { waysFor, type LevelWays } from '../../shared/ways';
import { useApp } from '../context';
import { useGet } from '../data';
import { papersHere, useCatalog, usePerson, type Person } from '../matches';
import { chipsOf, type Chip } from './facts';

export interface MyWay extends Person {
  chips: Chip[];
  /** Undefined while something is still being read, and before anything is told. */
  levels: LevelWays[] | undefined;
  /** What `levels` was counted from. */
  counted: Profile;
  /** The numbers still belong to the answers before the last one. */
  busy: boolean;
  catalog: Catalog | undefined;
  failed: unknown;
  reload: () => Promise<void>;
}
export function useMyWay(): MyWay {
  const { user } = useApp();
  const me = usePerson();
  const cat = useCatalog();
  const docs = useGet<{ documents: DocInfo[] }>(user?.role === 'student' ? '/documents' : null);
  const counted = useDeferredValue(me.profile);
  const chips = useMemo(() => chipsOf(me.profile), [me.profile]);
  const hour = Math.floor(+serverNow() / 3_600_000);
  const wait = me.wait || docs.loading;
  const some = chips.length > 0;
  const levels = useMemo(
    () => (cat.data && !wait && some ? waysFor(cat.data, counted, undefined, papersHere(docs.data?.documents)) : undefined),
    [cat.data, wait, some, counted, docs.data, hour], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return { ...me, chips, levels, counted, busy: counted !== me.profile, catalog: cat.data, failed: levels ? null : (cat.error ?? me.error), reload: cat.reload };
}
