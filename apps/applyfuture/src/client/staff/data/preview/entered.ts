// All that is entered, read a few institutions at a time and put together here: together it would be far more than one
// request may work on (shared/publish.ts, previewOf). What was read stays in memory until its rows change.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CountryInfo } from '../../../../shared/catalog';
import { tashkentToday } from '../../../../shared/dates';
import { previewOf, previewVisa, recordOf, stateNow, type CatalogRecord, type Preview } from '../../../../shared/publish';
import type { Catalog, CatalogHead, DataCountry, DataCountryDetail, DataPlace, DataRows } from '../../../../shared/types';
import { api, ApiError, offline } from '../../../api';
import { stillHere, useMany, type Query } from '../../../data';
import { useHead } from '../../../matches';
import { useDataDesk } from '../lists/country';

/** So many are read at the same time. */
const AT_ONCE = 3;
/** `auto`: the rows only a program has compared with their pages, and that are not out of date. */
export type Made = Preview & { auto: number };
interface Kept { rev: number; day: string; made: Made }
const autoIn = (r: CatalogRecord, day: string) =>
  [...r.accreditations, ...r.programs, ...r.programs.flatMap((p) => Object.values(p.facts).flat())].filter((x) => x.auto && ['confirmed', 'unknown'].includes(stateNow(x, day))).length;
const kept = new Map<number, Kept>();
/** Deleted by a colleague while the lists here still had them: nothing that could not be read, there is just no more to read. */
const gone = new Set<number>();
/** Whoever has signed in since finds nothing of it. */
let here = stillHere();

export interface Entered {
  head: Query<CatalogHead>;
  catalog: Query<Catalog>;
  /** How each institution stands, by its number. */
  made: ReadonlyMap<number, Made>;
  /** Institutions there are and those read so far; undefined until the lists are here. */
  all: number | undefined;
  done: number;
  /** What could not be read: the results are without it. */
  failed: { places: DataPlace[]; countries: DataCountry[] };
  retry: () => void;
}

export function useEntered(): Entered {
  if (!here()) {
    kept.clear();
    gone.clear();
    here = stillHere();
  }
  const day = tashkentToday();
  const desk = useDataDesk();
  const real = useHead();
  const lands = useMemo(() => desk.data?.countries.filter((k) => k.institutions > 0), [desk.data]);
  const codes = lands?.map((k) => k.code).join(' ') ?? '';
  const paths = useMemo(() => codes.split(' ').filter(Boolean), [codes]);
  const lists = useMany<{ institutions: DataPlace[] }>(useMemo(() => paths.map((c) => `/data/institutions?country=${c}`), [paths]));
  const rules = useMany<DataCountryDetail>(useMemo(() => paths.map((c) => `/data/countries/${c}`), [paths]));

  /** What an administrator has hidden is not meant to be seen. */
  const listed = !!lands && paths.every((_, i) => lists.data[i] || lists.errors[i]);
  const known = useMemo(() => (listed ? lists.data.flatMap((x) => x?.institutions ?? []).filter((x) => x.state !== 'hidden') : undefined), [listed, lists.data]);
  const [turn, setTurn] = useState(0);
  const places = useMemo(() => (known?.some((x) => gone.has(x.id)) ? known.filter((x) => !gone.has(x.id)) : known), [known, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tries, setTries] = useState(0);
  const errors = useRef(new Map<number, unknown>());

  useEffect(() => {
    if (!known) return;
    const mine = stillHere();
    let open = true;
    const left = known.filter((x) => {
      if (gone.has(x.id)) return false;
      const old = kept.get(x.id);
      return !old || old.rev < x.rev || old.day !== day;
    });
    errors.current.clear();
    if (!left.length) return;
    // Read again behind results that stand there already: they change once, not with every institution.
    const again = left.every((x) => kept.has(x.id));
    const one = async () => {
      for (let x = left.shift(); x && open; x = left.shift()) {
        try {
          const rows = await api<DataRows>('GET', `/data/institutions/${x.id}/rows`);
          if (!mine()) return;
          const record = recordOf(rows);
          kept.set(x.id, { rev: rows.rev, day, made: { ...previewOf(record, day), auto: autoIn(record, day) } });
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) gone.add(x.id);
          // Without a connection the others need not be tried one after the other.
          else for (const y of offline(e) ? [x, ...left.splice(0)] : [x]) errors.current.set(y.id, e);
        }
        if (open && !again) setTurn((n) => n + 1);
      }
    };
    void Promise.all(Array.from({ length: AT_ONCE }, one)).then(() => open && setTurn((n) => n + 1));
    return () => void (open = false);
  }, [known, day, tries]);

  const [again, listsAgain, rulesAgain, realAgain] = [desk.reload, lists.reload, rules.reload, real.reload];
  const retry = useCallback(() => {
    errors.current.clear();
    setTries((n) => n + 1);
    void Promise.all([again(), listsAgain(), rulesAgain(), realAgain()]);
  }, [again, listsAgain, rulesAgain, realAgain]);

  const made = useMemo(() => new Map((places ?? []).flatMap((x) => (kept.has(x.id) ? [[x.id, kept.get(x.id)!.made] as const] : []))), [places, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const failed = {
    places: (places ?? []).filter((x) => !made.has(x.id) && errors.current.has(x.id)),
    countries: (lands ?? []).filter((_, i) => lists.errors[i] && !lists.data[i]),
  };
  const lost = failed.places.length + failed.countries.length > 0;
  useEffect(() => {
    if (!lost) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [lost, retry]);

  const head = useMemo((): CatalogHead | undefined => {
    if (!real.data || !lands) return undefined;
    const known = new Map(real.data.countries.map((k) => [k.code, k]));
    const opened = lands.map((k, i): CountryInfo => {
      const { country, sources = [], visa = [] } = rules.data[i] ?? {};
      const list = (country ?? k).list;
      return {
        code: k.code, name: k.name, currency: k.currency, zone: k.zone,
        list: known.get(k.code)?.list ?? (list.count !== null && list.at ? { name: list.name, url: list.url, count: list.count, at: list.at } : null),
        state: 'open', entered: places?.filter((x) => x.country === k.code).length ?? k.institutions, ...previewVisa(visa, sources, day),
      };
    });
    const ours = new Map(opened.map((k) => [k.code, k]));
    // In the order students have them; a country that is hidden from them comes last.
    return { ...real.data, countries: [...real.data.countries.map((k) => ours.get(k.code) ?? k), ...opened.filter((k) => !known.has(k.code))] };
  }, [real.data, lands, rules.data, places, day]);

  const settled = !!places && made.size + failed.places.length === places.length && paths.every((_, i) => rules.data[i] || rules.errors[i]);
  const data = useMemo(() => (head && settled ? { ...head, universities: [...made].map(([id, x]) => ({ ...x.university, id })) } : undefined), [head, settled, made]);
  const error = (!desk.data && desk.error) || (!real.data && real.error) || null;
  const reload = useCallback(async () => retry(), [retry]);
  return {
    head: { data: head, error, loading: !head && !error, reload }, catalog: { data, error, loading: !data && !error, reload },
    made, all: places?.length, done: made.size + failed.places.length, failed, retry,
  };
}
