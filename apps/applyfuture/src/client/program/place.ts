// One institution of the catalog, found by its address: what both of its pages begin with.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Found } from '../../shared/find';
import type { AppRow, CatalogUniversity, DocInfo, Place } from '../../shared/types';
import { useApp } from '../context';
import { outdate, useGet } from '../data';
import { useChancesIn, useHead, useWhole, type Chances } from '../matches';

export interface Here extends Omit<Chances, 'all'> {
  /** The institution, once it has been read. */
  u: CatalogUniversity | undefined;
  /** Its programmes with what each says to whoever looks; undefined while something is still being read. */
  list: Found[] | undefined;
  place: Place | undefined;
  /** Asked for twice and not there: the institution, or the programme. */
  gone: boolean;
}

/** Only the institution itself is read: the page opens quickly from a link. */
export function usePlace(slug: string, code?: string): Here {
  const head = useHead();
  const place = head.data?.places.find((p) => p.slug === slug);
  const { all, ...rest } = useChancesIn(useWhole(place));
  const u = rest.catalog?.universities[0];

  // It may have been added after this device read the list: read it once more before saying no.
  const absent = !!rest.catalog && !(u && (!code || u.programs.some((p) => p.code === code)));
  const looked = useRef(false);
  const [sure, setSure] = useState(false);
  const { reload } = rest;
  useEffect(() => {
    if (!absent || looked.current) return;
    looked.current = true;
    // The lists were read as long ago.
    outdate('/catalog');
    void reload().finally(() => setSure(true));
  }, [absent, reload]);

  // Out of reach it could not be read again: that is a reason to try once more, not to say it is gone.
  const missed = absent && sure ? head.error : null;
  return { ...rest, u, list: all, place, gone: absent && sure && !missed, error: rest.error ?? missed };
}

/** Over: they may begin anew. */
const OVER = ['withdrawn', 'rejected', 'declined'];
export interface Mine {
  /** The applications of a student that are still going on; none for anybody else. */
  apps: AppRow[];
  /** Those the university has refused. */
  refused: AppRow[];
  docs: DocInfo[];
  wait: boolean;
}
/** What a student has here already. Asked for together with the catalog, not after it: the page's button hangs on it. */
export function useMine(): Mine {
  const { user } = useApp();
  const student = user?.role === 'student';
  const apps = useGet<{ applications: AppRow[] }>(student ? '/applications' : null);
  const docs = useGet<{ documents: DocInfo[] }>(student ? '/documents' : null);
  return {
    apps: useMemo(() => (apps.data?.applications ?? []).filter((a) => !OVER.includes(a.status)), [apps.data]),
    refused: useMemo(() => (apps.data?.applications ?? []).filter((a) => a.status === 'rejected'), [apps.data]),
    docs: docs.data?.documents ?? [],
    wait: student && ((!apps.data && !apps.error) || (!docs.data && !docs.error)),
  };
}
