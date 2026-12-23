// A line of the log in words, and what stood there before and after it.
import { TABLES, type FactRow, type FactTable } from '../../../../shared/facts';
import type { DataLine } from '../../../../shared/types';
import { dayOf } from '../../people/when';
import { ChangeList, useWords, type AnyTable, type RowWords } from '../facts';

const isFact = (table: DataLine['table']): table is FactTable => table in TABLES;

/** Lines that tell one thing, the newest first: somebody confirmed the rows of a page one after the other. */
export type Deed = [DataLine, ...DataLine[]];
/** What was done about one institution or country in a row. */
export interface Run { key: string; first: DataLine; deeds: Deed[] }

const placeOf = (x: DataLine) => JSON.stringify([x.institution?.id ?? isGone(x), x.country]);
/** An institution goes together with its programmes: these are named by its address, not by a row. */
const isWhole = (x: DataLine) => x.action === 'delete' && (x.table === 'institutions' || (x.table === 'programs' && x.row_id === null));
const deedOf = (x: DataLine) =>
  (isWhole(x) ? JSON.stringify([x.by, x.note]) : isFact(x.table) || x.action === 'open' ? JSON.stringify([placeOf(x), x.by, x.action, x.source?.url ?? x.note]) : String(x.id));
/** What a program did by itself: its note says so, and how many rows it was. */
interface ByProgram { by: 'program'; rows?: number; left?: number }
export function byProgram(x: DataLine): ByProgram | null {
  if (x.by !== null || !x.note.startsWith('{')) return null;
  try {
    const n = JSON.parse(x.note) as ByProgram;
    return n.by === 'program' ? n : null;
  } catch {
    return null;
  }
}
/** It was about an institution that has been deleted since: only those lines have lost theirs. */
export const isGone = (x: DataLine) => !x.institution && (x.table === 'institutions' || x.table === 'reports' || (isFact(x.table) && x.table !== 'country_visa_rules'));

export function byDay(lines: DataLine[]): [day: string, runs: Run[]][] {
  const days = new Map<string, Run[]>();
  for (const x of lines) {
    const day = dayOf(x.at);
    const runs = days.get(day) ?? [];
    days.set(day, runs);
    let run = runs.at(-1);
    if (!run || placeOf(run.first) !== placeOf(x)) runs.push((run = { key: `${day} ${x.id}`, first: x, deeds: [] }));
    const last = run.deeds.at(-1);
    if (last && deedOf(last[0]) === deedOf(x)) last.push(x);
    else run.deeds.push([x]);
  }
  return [...days];
}

const nameOf = (row: FactRow | null) => {
  const x = (row?.institution ?? row) as { name?: unknown } | null;
  return typeof x?.name === 'string' ? x.name : '';
};
const pageOf = (x: DataLine) => {
  const title = x.source?.title ?? (x.after ?? x.before)?.title;
  return typeof title === 'string' && title ? title : x.note;
};

/** The programme by its name; one that is gone is known by its code only. */
const programOf = (x: DataLine, w: RowWords) => (x.program ? w.f.text(x.program) : x.note);

/** What a fact says. A line of long ago may lack what the words need: then it is at least named. */
function factOf(x: DataLine, w: RowWords): string {
  const row = x.after ?? x.before;
  if (!isFact(x.table)) return '';
  try {
    if (row) return w.line(x.table, row);
  } catch { /* named below */ }
  return w.t(x.table);
}
function changesOf(x: DataLine, w: RowWords) {
  if (!x.before || !x.after || x.table === 'reports') return [];
  try {
    return w.changes(x.table as AnyTable, x.before, x.after);
  } catch {
    return [];
  }
}

/** What was done, in one sentence. `notes`: the page it is from, the programme it is of, the answer that was given. */
export function tellOf(deed: Deed, w: RowWords): { text: string; notes: string[] } {
  const { t, f } = w;
  const [x] = deed;
  const n = deed.length;
  if (isWhole(x)) {
    const { before, note } = deed.find((l) => l.table === 'institutions') ?? x;
    return { text: t('dl_l_place_delete', { x: nameOf(before) || note }), notes: n > 1 ? [t('dl_l_with', { n: n - 1 })] : [] };
  }
  if (x.action === 'open') return { text: t('dl_l_open', { x: pageOf(x) }), notes: n > 1 ? [t('dl_l_times', { n })] : [] };
  const auto = byProgram(x);
  if (auto && x.action === 'confirm') return { text: t('dl_l_auto', { n: auto.rows ?? 0, m: auto.left ?? 0 }), notes: [] };
  if (auto && x.action === 'outdate') return { text: t('dl_l_auto_undone', { n: auto.rows ?? 0 }), notes: [] };
  if (isFact(x.table)) {
    const act = x.action as 'create' | 'edit' | 'confirm' | 'unknown' | 'outdate' | 'delete';
    // A programme itself is named already.
    const named = x.table === 'country_visa_rules' || (x.table === 'programs' && n === 1) || !deed.every((l) => l.note === x.note);
    const program = x.note && !named ? t('dl_l_program', { x: programOf(x, w) }) : '';
    return { text: n > 1 ? t(`dl_ln_${act}`, { n }) : t(`dl_l_${act}`, { x: factOf(x, w) }), notes: [x.source?.title ?? '', program] };
  }
  if (x.action === 'import') {
    let n: { by?: 'ai' | 'staff' | 'institution'; added?: number; changed?: number } = {};
    try {
      n = JSON.parse(x.note) as typeof n;
    } catch { /* a line of long ago */ }
    return { text: t('dl_l_import', { n: n.added ?? 0, m: n.changed ?? 0 }), notes: n.by ? [w.drafted(n.by)] : [] };
  }
  switch (x.table) {
    // What is gone has no heading with its name.
    case 'institutions': return { text: t(`dl_l_place_${x.action as 'create' | 'edit' | 'publish' | 'hide'}`), notes: isGone(x) ? [nameOf(x.after)] : [] };
    case 'countries': {
      if (x.action === 'create') return { text: t('dl_l_land_create'), notes: [] };
      const keys = Object.keys(x.after ?? {});
      const state = x.after?.state !== x.before?.state && (x.after?.state as 'open' | 'soon' | 'hidden' | undefined);
      return { text: state ? t(`dl_l_land_${state}`) : t(keys.length && keys.every((k) => k.startsWith('list_')) ? 'dl_l_land_list' : 'dl_l_land_edit'), notes: [] };
    }
    case 'sources': return { text: t(`dl_l_page_${x.action as 'create' | 'edit' | 'delete'}`, { x: pageOf(x) }), notes: [] };
    default: {
      const [, state, answer] = /^(fixed|right): ([\s\S]*)$/.exec(x.note) ?? [];
      return { text: t(state === 'fixed' ? 'dl_l_answer_fixed' : 'dl_l_answer_right'), notes: [f.upper(answer ?? x.note)] };
    }
  }
}

/** One by one what was confirmed, and field by field what became of it. */
export function Details({ deed }: { deed: Deed }) {
  const w = useWords();
  const { t } = w;
  const [x] = deed;
  const many = deed.length > 1 && isFact(x.table) && !isWhole(x);
  const lines = deed.map((line) => ({ line, changes: changesOf(line, w) }));
  if (!many && !lines[0].changes.length) return null;
  const list = (changes: (typeof lines)[number]['changes']) => changes.length > 0 && <div className="dl-change"><ChangeList changes={changes} heads={[t('dl_before'), t('dl_after')]} /></div>;
  /** The same row of several programmes is said once. */
  const rows = new Map<string, { text: string; of: string[]; changes: (typeof lines)[number]['changes'] }>();
  if (many) {
    // Of one programme all of them: that stands above.
    const same = deed.every((l) => l.note === x.note);
    for (const { line, changes } of lines) {
      const text = factOf(line, w);
      const key = JSON.stringify([text, changes]);
      const row = rows.get(key) ?? { text, of: [], changes };
      if (line.note && !same && line.table !== 'country_visa_rules') row.of.push(programOf(line, w));
      rows.set(key, row);
    }
  }
  return (
    <details className="dl-more">
      <summary>{t(many ? 'dl_l_show' : 'dl_l_changes')}</summary>
      {many ? <ul>{[...rows].map(([key, r]) => <li key={key}>{r.text}{r.of.length > 0 && <small>{r.of.join(', ')}</small>}{list(r.changes)}</li>)}</ul> : list(lines[0].changes)}
    </details>
  );
}
