// How far a country has come, for every list it stands in: its state, how much of its official list is entered, what it still lacks.
import { tashkentToday } from '../../../../shared/dates';
import type { DataCountry, DataDesk } from '../../../../shared/types';
import { callCountries } from '../../../context';
import { useGet } from '../../../data';
import { line } from '../../../places/words';
import { Mark } from '../../../ui/kit';
import { useWords, type RowWords } from '../facts';

const ICON = { open: 'check-circle', soon: 'clock', hidden: 'eye-slash' } as const;
export function StateMark({ state }: { state: DataCountry['state'] }) {
  const { t } = useWords();
  return <Mark tone={state === 'open' ? 'ok' : 'off'} icon={ICON[state]}>{t(`v_state.${state}`)}</Mark>;
}

/** The first page of the desk; with it `f.country` knows the names administrators have given. */
export function useDataDesk() {
  const desk = useGet<DataDesk>('/data');
  callCountries(desk.data?.countries);
  return desk;
}
export function useLand(): (code: string) => string {
  const { f } = useWords();
  useDataDesk();
  return f.country as (code: string) => string;
}

/** Institutions of the official list that are not entered, as far as anybody can tell. */
const leftOf = (c: DataCountry) => Math.max(0, (c.list.count ?? 0) - c.institutions);
/** Nobody has begun with it. */
export const isEmpty = (c: DataCountry) => !c.institutions && c.list.count === null && !c.drafts;

/** "14 of the 40 on the official list entered"; without a count there is nothing to measure it by. */
export const coverOf = (c: DataCountry, { t }: RowWords) => (c.list.count === null ? t('dl_entered_n', { n: c.institutions }) : t('dl_cover', { n: c.list.count, x: c.institutions }));

/** What it still lacks, what comes first in front: "26 institutions", "3 facts to compare". */
export const lacksOf = (c: DataCountry, { t }: RowWords) =>
  [
    c.list.count === null && t(c.list.name || c.list.url ? 'dl_no_count' : 'dl_no_list'),
    leftOf(c) > 0 && t('dl_to_enter', { n: leftOf(c) }),
    c.institutions > 0 && !c.programs && t('dl_no_programs'),
    c.drafts > 0 && t('dl_to_compare', { n: c.drafts }),
    c.institutions > c.published && t('dl_to_publish', { n: c.institutions - c.published }),
    c.state === 'open' && !c.active && t('dl_nobody_sees'),
  ].filter((x) => x !== false);

export interface Sum {
  institutions: number;
  published: number;
  active: number;
  programs: number;
  confirmed: number;
  /** Countries whose official list says how many are on it; how many that makes; those of them that are entered. */
  lists: number;
  listed: number;
  entered: number;
}
export function sumOf(list: DataCountry[]): Sum {
  const sum = (of: (c: DataCountry) => number) => list.reduce((n, c) => n + of(c), 0);
  return {
    institutions: sum((c) => c.institutions), published: sum((c) => c.published), active: sum((c) => c.active), programs: sum((c) => c.programs), confirmed: sum((c) => c.confirmed),
    lists: list.filter((c) => c.list.count !== null).length, listed: sum((c) => c.list.count ?? 0), entered: sum((c) => Math.min(c.institutions, c.list.count ?? 0)),
  };
}
/** What all of them lack together, each a sentence of its own. */
export function allLack(list: DataCountry[], { t, f }: RowWords): string[] {
  const all = sumOf(list);
  const left = list.reduce((n, c) => n + leftOf(c), 0);
  const unseen = list.filter((c) => c.state === 'open' && !c.active);
  return [
    left > 0 && t('dl_lack_places', { n: left }),
    all.programs > all.confirmed && t('dl_lack_programs', { n: all.programs - all.confirmed }),
    all.institutions > all.published && t('dl_lack_publish', { n: all.institutions - all.published }),
    list.length > all.lists && t('dl_lack_lists', { n: list.length - all.lists }),
    ...unseen.map((c) => t('dl_lack_seen', { x: f.text(c.name) })),
  ].filter((x) => x !== false);
}

/** The state of the catalog as a text to send on, with plain spaces: other apps search in it. */
export function reportOf(list: DataCountry[], words: RowWords): string {
  const { t, f } = words;
  const all = sumOf(list);
  const [begun, rest] = [list.filter((c) => !isEmpty(c)), list.filter(isEmpty)];
  const lacks = allLack(list, words);
  return [
    `ApplyFuture, ${f.term(tashkentToday())}`,
    '',
    `${t('dl_entered_n', { n: all.institutions })}. ${t('dl_published_seen', { n: all.published, m: all.active })}.`,
    ...(all.lists ? [`${t('dl_of_lists', { x: all.entered, n: all.listed, m: all.lists })}.`] : []),
    `${t('dl_programs_n', { n: all.programs, m: all.confirmed })}.`,
    ...(lacks.length ? ['', `${t('dl_lacks')}:`, ...lacks.map((x) => `– ${x}`)] : []),
    '',
    ...begun.map((c) => `${f.text(c.name)} (${t(`v_state.${c.state}`).toLowerCase()}): ${line([coverOf(c, words), c.institutions > 0 && t('dl_published_n', { n: c.published }), c.institutions > 0 && t('dl_programs_n', { n: c.programs, m: c.confirmed })])}.${lacksOf(c, words).length ? ` ${t('dl_lacks')}: ${lacksOf(c, words).join(', ')}.` : ''}`),
    ...(rest.length ? [`${t('dl_not_begun')}: ${rest.map((c) => f.text(c.name)).join(', ')}.`] : []),
  ].join('\n').replaceAll('\u00a0', ' ');
}
