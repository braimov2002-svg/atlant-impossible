// The invented institutions of /demo, as students would read them once a moderator has confirmed every row.
import { readdirSync, readFileSync } from 'node:fs';
import type { CountryInfo } from '../src/shared/catalog';
import { PROGRAM_TABLES, readDraft, type Draft, type FactRow } from '../src/shared/facts';
import type { Country } from '../src/shared/names';
import { compile, type CatalogRecord, type FactState, type ProgramFacts, type Stored } from '../src/shared/publish';
import { DEFAULT_RULES } from '../src/shared/rounds';
import type { Catalog } from '../src/shared/types';
import { RATES, TODAY } from './sample';

const DIR = new URL('../demo/', import.meta.url);
export const demoFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) as Record<string, unknown>);

export type Fate = { state?: FactState; checked_at?: string | null };
/** A draft as it lies in the database; `fate` says what a moderator has made of each row. */
export function recordOf(d: Draft, fate: (table: string, row: FactRow, program: string) => Fate = () => ({})): CatalogRecord {
  let id = 0;
  const names = Object.keys(d.sources);
  const store = (table: string, x: { row: FactRow; source: string }, program = ''): Stored => {
    const { state = x.row.said === false ? 'unknown' : 'confirmed', checked_at = state === 'draft' ? null : TODAY } = fate(table, x.row, program);
    return { id: ++id, row: x.row, state, checked_at, source_id: names.indexOf(x.source) + 1, replaces_id: null };
  };
  return {
    institution: d.institution as unknown as CatalogRecord['institution'],
    sources: names.map((k, n) => ({ id: n + 1, url: d.sources[k].url as string, title: d.sources[k].title as string, kind: d.sources[k].kind as 'official' })),
    accreditations: d.accreditations.map((x) => store('accreditations', x)),
    programs: d.programs.map((p) => ({
      ...store('programs', p, p.row.code as string),
      facts: Object.fromEntries(PROGRAM_TABLES.map((t) => [t, p.facts[t].map((x) => store(t, x, p.row.code as string))])) as unknown as ProgramFacts,
    })),
  };
}
export const demoDrafts = () => demoFiles().map((f) => readDraft(f).draft);

const ZONES: Record<Country, string> = { KR: 'Asia/Seoul', IT: 'Europe/Rome', DE: 'Europe/Berlin' };
export const countryInfo = (code: Country): CountryInfo => ({
  code, name: { uz: code, ru: code, en: code }, currency: code === 'KR' ? 'KRW' : 'EUR', zone: ZONES[code] ?? 'Asia/Tashkent', state: 'open', list: null, entered: 1, visa: [], sources: [],
});
export function demoCatalog(fate?: Parameters<typeof recordOf>[1]): Catalog {
  const universities = demoDrafts().map((d, n) => ({ ...compile(recordOf(d, fate)), id: n + 1 }));
  return { version: '1', countries: ['KR', 'IT', 'DE'].map(countryInfo), places: universities, universities, rates: RATES, rates_on: TODAY, rules: DEFAULT_RULES };
}
