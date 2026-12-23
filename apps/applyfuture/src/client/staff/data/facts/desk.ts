// The desk of one institution, or of one country: its facts, the pages they were taken from, and everything
// one does with them. <FactsDesk> (index.tsx) stands around a page; useDesk() gives its pieces what they need.
import { createContext, useContext, useMemo, useRef, useState } from 'react';
import { serverNow } from '../../../../shared/dates';
import { cleanFact, lacksProof, PROGRAM_TABLES, TABLES, type FactRow, type FactTable } from '../../../../shared/facts';
import type { Currency, Text3 } from '../../../../shared/names';
import type { DataCountryDetail, DataFact, DataInstitution, DataProgram, DataSource, FactRef, FactsDone } from '../../../../shared/types';
import { api, ApiError, unsure } from '../../../api';
import { useErrorText } from '../../../context';
import { invalidate, put, stillHere, useGet } from '../../../data';
import { confirm as ask, toast } from '../../../ui/float';
import { IDENTITY, isOver, useWords, type Around, type Refusal, type RowWords } from './words';

export type Place = DataInstitution | DataCountryDetail;
const isInstitution = (x: Place): x is DataInstitution => 'place' in x;
export const pathOf = (x: Place) => (isInstitution(x) ? `/data/institutions/${x.place.id}` : `/data/countries/${x.country.code}`);
/** Everything of an institution for the desk; `null` waits. */
export const useInstitution = (id: number | string | null) => useGet<DataInstitution>(id === null ? null : `/data/institutions/${id}`);
export const useCountry = (code: string | null) => useGet<DataCountryDetail>(code ? `/data/countries/${code}` : null);

export const keyOf = (x: Pick<DataFact, 'table' | 'id'>) => `${x.table}:${x.id}`;
const refOf = (x: DataFact): FactRef => ({ table: x.table, id: x.id, was: x.updated_at });
/** All facts in the order in which one reads them: the institution's own, then programme by programme. */
export const factsOf = (x: Place): DataFact[] =>
  isInstitution(x) ? [...x.accreditations, ...x.programs.flatMap((p) => [p, ...[...p.facts].sort((a, b) => PROGRAM_TABLES.indexOf(a.table as 'intakes') - PROGRAM_TABLES.indexOf(b.table as 'intakes'))])] : x.visa;

const DAY = 24 * 3600_000;
/** Whether I have opened the page within the last day: a tab may have been open for longer than that. */
export const isOpened = (s: Pick<DataSource, 'opened_at'>) => !!s.opened_at && Date.parse(`${s.opened_at.replace(' ', 'T')}Z`) > +serverNow() - DAY;
/** At most this many rows go to the server in one call. */
const MOST = 50;

export interface NewSource {
  url: string;
  title: string;
  kind: DataSource['kind'];
  language: string | null;
}
/** What the form is open for: rows that hold the same (one, or one for each of several programmes), or a new one. */
export type Editing = { facts: DataFact[] } | { /** The first is offered, the others can be chosen. */ tables: FactTable[]; parent?: number; source?: number };
export interface Saving {
  table: FactTable;
  /** The rows to change; none – new ones, one for each of `parents`. */
  facts: DataFact[];
  parents: (number | string)[];
  source_id: number | null;
  row: FactRow;
  confirm: boolean;
  /** As `run` tells it (client/data.ts). */
  tried?: number;
}
/** Some rows were saved, then something stopped it: what is left to do. */
export class Stopped extends Error {
  constructor(public cause: unknown, public facts: DataFact[], public parents: (number | string)[]) {
    super('stopped');
  }
}

export interface Desk {
  words: RowWords;
  /** Where all of it comes from: '/data/institutions/12', '/data/countries/KR'. */
  path: string;
  institution: DataInstitution | null;
  country: string;
  currency: Currency | null;
  sources: DataSource[];
  facts: DataFact[];
  /** Without the drafts that would replace one. */
  programs: DataProgram[];
  around: Around;
  source: (x: Pick<DataFact, 'source_id'>) => DataSource | null;
  /** The programme a fact is of; null – it is the institution's or the country's. */
  program: (x: DataFact) => DataProgram | null;
  /** The confirmed row a draft would take the place of. */
  old: (x: DataFact) => DataFact | null;
  /** The draft that waits to take the place of this one. */
  waiting: (x: DataFact) => DataFact | null;
  /** Its start is over, and the same has been compared for a later one: nobody needs it any more. */
  past: (x: DataFact) => boolean;
  /** What stands in the way of confirming it now. */
  trouble: (x: DataFact) => Refusal | null;
  /** Why the last thing done with it did not work, in words; '' when all is well. */
  refused: (x: DataFact) => string;
  isBusy: (x: DataFact) => boolean;
  /** The server did not learn that this page was opened. */
  unnoted: (s: DataSource) => boolean;
  /** Tells the server that I have opened this page. The link itself opens it. */
  opened: (s: Pick<DataSource, 'id'>) => Promise<void>;
  confirm: (facts: DataFact[]) => Promise<boolean>;
  /** The page has been read and does not say it: saved so and confirmed at once. */
  unsaid: (facts: DataFact[]) => Promise<boolean>;
  outdate: (facts: DataFact[]) => Promise<boolean>;
  /** Asks first. */
  drop: (facts: DataFact[]) => Promise<boolean>;
  /** Throws `Stopped`. */
  save: (x: Saving) => Promise<void>;
  addSource: (x: NewSource, tried?: number) => Promise<number>;
  /** Reads everything again. */
  renew: () => Promise<Place>;
  edit: (facts: DataFact[]) => void;
  /** Of one of these tables; `parent`: the programme it is for. */
  add: (tables: FactTable[], at?: { parent?: number; source?: number }) => void;
  editing: Editing | null;
  close: () => void;
  /** What has just been done, for those who hear the page. */
  said: string;
}
export const DeskContext = createContext<Desk | null>(null);
export function useDesk(): Desk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error('useDesk outside of <FactsDesk>');
  return desk;
}

type Trouble = { why?: Refusal; error?: unknown };
/** The reasons a single change is refused for that belong to the row, not to the connection. */
const reasonOf = (e: unknown): Trouble =>
  e instanceof ApiError && e.code === 'changed' ? { why: 'changed' } : e instanceof ApiError && e.code === 'not_opened' ? { why: 'not_opened' } : e instanceof ApiError && e.status === 404 ? { why: 'gone' } : { error: e };

/** What should go has gone already: a moment ago, only the answer did not arrive, or by a colleague. */
export const unlessGone = (e: unknown) => {
  if (!(e instanceof ApiError && e.status === 404)) throw e;
};

export function useDeskOf(of: Place): Desk {
  const words = useWords();
  const errorText = useErrorText();
  const path = pathOf(of);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const working = useRef<ReadonlySet<string>>(busy);
  const [troubles, setTroubles] = useState<Readonly<Record<string, Trouble>>>({});
  const [unnoted, setUnnoted] = useState<readonly number[]>([]);
  const [said, setSaid] = useState('');
  /** Changes go one after the other, so that nobody has to wait before the next press; the page is read again after the last. */
  const line = useRef<{ last: Promise<unknown>; left: number }>({ last: Promise.resolve(), left: 0 });

  const known = useMemo(() => {
    const facts = factsOf(of);
    const institution = isInstitution(of) ? of : null;
    const all = institution?.programs ?? [];
    const programs = all.filter((p) => !p.replaces_id);
    const byKey = new Map(facts.map((x) => [keyOf(x), x]));
    const program = new Map(all.flatMap((p) => [p, ...p.facts].map((x) => [keyOf(x), programs.find((q) => q.id === (p.replaces_id ?? p.id)) ?? p] as const)));
    /** The last start each thing has been compared for. */
    const latest = new Map<string, string>();
    const topic = (x: DataFact) => [x.table, program.get(keyOf(x))?.id, ...['kind', 'type', 'test', 'language', 'citizenship'].map((k) => x.row[k])].join();
    for (const x of facts) if (x.state !== 'draft' && x.row.term && (x.row.term as string) > (latest.get(topic(x)) ?? '')) latest.set(topic(x), x.row.term as string);
    return {
      facts, institution, programs, sources: of.sources,
      country: institution ? institution.place.country : (of as DataCountryDetail).country.code,
      currency: institution ? ((facts.find((x) => x.table === 'tuition_fees' && x.row.currency)?.row.currency as Currency | undefined) ?? null) : (of as DataCountryDetail).country.currency,
      around: { country: institution ? institution.place.country : (of as DataCountryDetail).country.code, courses: Object.fromEntries(programs.map((p) => [p.row.code as string, words.f.text(p.row.name as Text3)])) },
      source: (x: Pick<DataFact, 'source_id'>) => of.sources.find((s) => s.id === x.source_id) ?? null,
      program: (x: DataFact) => program.get(keyOf(x)) ?? null,
      old: (x: DataFact) => (x.replaces_id ? (byKey.get(keyOf({ table: x.table, id: x.replaces_id })) ?? null) : null),
      waiting: (x: DataFact) => facts.find((y) => y.table === x.table && y.replaces_id === x.id) ?? null,
      past: (x: DataFact) => isOver(x) && (x.row.term as string) < (latest.get(topic(x)) ?? ''),
    };
  }, [of, words]);

  const { reload } = useGet<Place>(path);
  const renew = async () => {
    const same = stillHere();
    const next = await api<Place>('GET', path);
    if (same()) put(path, next);
    return next;
  };
  /** With which of them it was done although the answer was lost on the way: that is seen at the rows, if they can be read. */
  const arrived = async (rows: FactRef[]) => {
    const now = await renew().then(factsOf, () => null);
    // It is not as before, and no draft waits for the second half, in its place or beside it.
    const open = (x: FactRef, y: DataFact) => (keyOf(y) === keyOf(x) ? y.updated_at === x.was || y.state === 'draft' : y.table === x.table && y.replaces_id === x.id);
    return now ? rows.filter((x) => !now.some((y) => open(x, y))).map(keyOf) : [];
  };
  /** Everything that counts or shows facts is out of date after a change, this page too: it is waited for. */
  const settle = () => {
    invalidate('/data', '/staff/dashboard', '/catalog');
    return reload();
  };

  const mark = (keys: string[], on: boolean) => {
    working.current = new Set(on ? [...working.current, ...keys] : [...working.current].filter((k) => !keys.includes(k)));
    setBusy(working.current);
  };
  /** Runs one change of these rows and keeps, at each of them, why it did not work. */
  async function act(facts: DataFact[], fn: (mine: DataFact[]) => Promise<FactsDone['refused']>): Promise<DataFact[] | null> {
    const mine = facts.filter((x) => !working.current.has(keyOf(x)));
    if (!mine.length) return null;
    const keys = mine.map(keyOf);
    mark(keys, true);
    // A change takes the place of its row, and with it what was said there.
    const about = mine.flatMap((x) => [x, known.old(x) ?? x]).map(keyOf);
    const others = (old: Record<string, Trouble>) => Object.fromEntries(Object.entries(old).filter(([k]) => !about.includes(k)));
    setTroubles(others);
    line.current.left++;
    const turn = line.current.last.then(async (): Promise<Record<string, Trouble>> => {
      try {
        return Object.fromEntries((await fn(mine)).map((r) => [keyOf(r), { why: r.why }]));
      } catch (e) {
        const done = unsure(e) ? await arrived(mine.map(refOf)) : [];
        return Object.fromEntries(keys.filter((k) => !done.includes(k)).map((k) => [k, reasonOf(e)]));
      }
    });
    line.current.last = turn;
    const wrong = await turn;
    if (!--line.current.left) await settle();
    mark(keys, false);
    setTroubles((old) => ({ ...others(old), ...wrong }));
    // It is no longer on the page, so nothing beside it can say so.
    if (Object.values(wrong).some((x) => x.why === 'gone')) toast(words.refusal('gone'), { tone: 'warn' });
    return mine.filter((x) => !wrong[keyOf(x)]);
  }
  const tell = (text: string, facts: DataFact[]) => {
    const lines = [...new Set(facts.map((x) => words.line(x.table, x.row, known.around)))];
    setSaid(lines.length > 3 ? '' : `${text}: ${lines.join('; ')}`); // of many the toast says how many
  };

  async function send(to: '/data/confirm' | '/data/outdate', refs: FactRef[]) {
    const refused: FactsDone['refused'] = [];
    for (let n = 0; n < refs.length; n += MOST) refused.push(...(await api<FactsDone>('POST', to, { facts: refs.slice(n, n + MOST) })).refused);
    return refused;
  }
  /** Rows as they are now, to go on with after they were saved. */
  const refsOf = async (saved: { table: FactTable; id: number }[]) => factsOf(await renew()).filter((x) => saved.some((s) => s.table === x.table && s.id === x.id)).map(refOf);

  async function confirm(facts: DataFact[]) {
    const done = await act(facts, (mine) => send('/data/confirm', mine.map(refOf)));
    if (!done) return false;
    if (done.length) tell(words.t('s_confirmed'), done);
    if (facts.length > 1 && done.length) toast(words.t('done_confirm', { n: done.length }), { tone: 'ok' });
    if (facts.length > 1 && done.length < facts.length) toast(words.t('done_refused', { n: facts.length - done.length }), { tone: 'warn' });
    return done.length === facts.length;
  }

  async function unsaid(facts: DataFact[]) {
    const done = await act(facts, async (mine) => {
      const saved: { table: FactTable; id: number }[] = [];
      for (const x of mine) {
        if (x.row.said === false) {
          saved.push(x);
          continue;
        }
        const row = { ...Object.fromEntries(IDENTITY.flatMap((k) => (x.row[k] ? [[k, x.row[k]]] : []))), ...(x.table === 'scholarships' ? { name: x.row.name } : {}), said: false };
        saved.push({ table: x.table, id: (await api<{ id: number }>('PUT', `/data/facts/${x.table}/${x.id}`, { was: x.updated_at, source_id: x.source_id, row })).id });
      }
      const refused = await send('/data/confirm', await refsOf(saved));
      // Of a confirmed row a draft was made beside it, and that one was refused: said at both.
      return [...refused, ...refused.flatMap((r) => { const n = saved.findIndex((s) => keyOf(s) === keyOf(r)); return n >= 0 && mine[n].id !== r.id ? [{ ...r, id: mine[n].id }] : []; })];
    });
    if (done?.length) tell(words.t('done_unsaid'), done);
    return done?.length === facts.length;
  }

  async function outdate(facts: DataFact[]) {
    const done = await act(facts, (mine) => send('/data/outdate', mine.map(refOf)));
    if (done?.length) toast(words.t('done_outdate'), { tone: 'ok' });
    return done?.length === facts.length;
  }

  async function drop(facts: DataFact[]) {
    const [first] = facts;
    const change = !!first.replaces_id;
    const past = facts.every(known.past);
    const text = first.state === 'draft' ? words.t(change ? 's_change_text' : 'drop_text_draft') : words.t(past ? 'drop_past_text' : 'drop_text');
    const sure = await ask({
      title: past ? words.t('drop_past_ask', { n: facts.length }) : words.t('drop_ask', { x: words.words(first.table, first.row, known.around).name }),
      text: first.table === 'programs' && !change ? `${text} ${words.t('drop_text_program')}` : text,
      yes: words.t(change ? 'drop_change' : 'drop_fact'), danger: true,
    });
    if (!sure) return false;
    const done = await act(facts, async (mine) => {
      for (const x of mine) await api('DELETE', `/data/facts/${x.table}/${x.id}`, { was: x.updated_at }).catch(unlessGone);
      return [];
    });
    if (done?.length) toast(words.t('done_drop'), { tone: 'ok' });
    return !!done?.length;
  }

  async function save({ table, facts, parents, source_id, row, confirm: now, tried }: Saving) {
    const saved: { table: FactTable; id: number }[] = [];
    const left = { facts: [...facts], parents: [...parents] };
    try {
      while (left.facts.length) {
        const [x] = left.facts;
        saved.push({ table, id: (await api<{ id: number }>('PUT', `/data/facts/${table}/${x.id}`, { was: x.updated_at, source_id, row, tried })).id });
        left.facts.shift();
      }
      while (!facts.length && left.parents.length) {
        saved.push({ table, id: (await api<{ id: number }>('POST', `/data/facts/${table}`, { parent: left.parents[0], source_id, row })).id });
        left.parents.shift();
      }
    } catch (e) {
      if (saved.length) void settle();
      throw new Stopped(e, left.facts, left.parents);
    }
    // From here on everything is saved: what does not work any more is said at the rows.
    const refused: FactsDone['refused'] = [];
    let failed: unknown;
    let open: string[] = [];
    if (now) {
      let refs: FactRef[] = [];
      try {
        refs = await refsOf(saved);
        for (let n = 0; n < refs.length; n += MOST) refused.push(...(await api<FactsDone>('POST', '/data/confirm', { facts: refs.slice(n, n + MOST) })).refused);
      } catch (e) {
        failed = e;
        const done = unsure(e) ? await arrived(refs) : [];
        open = saved.map(keyOf).filter((k) => !done.includes(k));
      }
    }
    await settle();
    setTroubles((old) => ({
      ...Object.fromEntries(Object.entries(old).filter(([k]) => !facts.some((x) => keyOf(x) === k))),
      ...Object.fromEntries(refused.map((r) => [keyOf(r), { why: r.why }])),
      ...Object.fromEntries(open.map((k) => [k, reasonOf(failed)])),
    }));
    if (!now) toast(words.t('done_draft'), { tone: 'ok' });
    else if (refused.length || open.length) toast(words.t('done_refused', { n: refused.length || open.length }), { tone: 'warn' });
    else toast(words.t('done_confirm', { n: saved.length }), { tone: 'ok' });
  }

  async function opened(s: Pick<DataSource, 'id'>) {
    const same = stillHere();
    try {
      const { opened_at } = await api<{ opened_at: string }>('POST', `/data/sources/${s.id}/open`);
      if (!same()) return;
      put<Place>(path, (old) => old && ({ ...old, sources: old.sources.map((x) => (x.id === s.id ? { ...x, opened_at } : x)) } as Place));
      setUnnoted((old) => old.filter((id) => id !== s.id));
      setTroubles((old) => Object.fromEntries(Object.entries(old).filter(([, x]) => x.why !== 'not_opened')));
    } catch {
      setUnnoted((old) => [...old.filter((id) => id !== s.id), s.id]);
    }
  }

  async function addSource(x: NewSource, tried?: number) {
    const { id } = await api<{ id: number }>('POST', '/data/sources', { ...(known.institution ? { institution: known.institution.place.id } : { country: known.country }), ...x, tried });
    await renew();
    return id;
  }

  return {
    ...known, words, path, editing, said, renew, confirm, unsaid, outdate, drop, save, addSource, opened,
    trouble: (x) => {
      if (known.past(x)) return 'past';
      const s = known.source(x);
      if (!s) return 'no_source';
      const lacks = lacksProof(x.table, s.kind);
      if (lacks) return lacks;
      if (x.state !== 'draft' && isOver(x)) return 'over';
      if (cleanFact(x.table, x.row).problems.length) return 'wrong';
      return isOpened(s) ? null : 'not_opened';
    },
    refused: (x) => {
      const at = troubles[keyOf(x)];
      return !at ? '' : at.why ? words.refusal(at.why) : errorText(at.error);
    },
    isBusy: (x) => busy.has(keyOf(x)),
    unnoted: (s) => unnoted.includes(s.id),
    edit: (facts) => setEditing({ facts }),
    add: (tables, at = {}) => setEditing({ tables, ...at }),
    close: () => setEditing(null),
  };
}
/** The id a new fact is put under: the country's code, the institution, or one of its programmes. */
export const parentsOf = (table: FactTable, desk: Pick<Desk, 'institution' | 'country'>): (number | string)[] =>
  TABLES[table].parent === 'country' ? [desk.country] : TABLES[table].parent === 'institution' ? [desk.institution!.place.id] : [];
