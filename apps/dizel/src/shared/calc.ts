// The numbers of the app, kept free of the database so they can be checked on their own.
import type { EntryKind, EntryStatus, Meter, ProductKind } from './types';

type Moved = { date: string; qty: number; created_at: string };
type Counted = Moved & { id: number };

export interface Stock {
  received: number;
  issued: number;
  diff: number;
  /** Only once someone measured the tank: the count plus what came and went after it. */
  known: { date: string; counted: number; balance: number } | null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const after = (x: Moved, c: Moved) => x.date > c.date || (x.date === c.date && x.created_at > c.created_at);

/** One product's stock from its receipts, approved issues and counts (all from the start date on). */
export function stock(receipts: Moved[], issued: Moved[], counts: Counted[]): Stock {
  const sum = (rows: Moved[]) => round(rows.reduce((s, r) => s + r.qty, 0));
  const received = sum(receipts);
  const out = sum(issued);
  const last = [...counts].sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1)).pop();
  const known = last
    ? {
        date: last.date,
        counted: last.qty,
        balance: round(last.qty + sum(receipts.filter((r) => after(r, last))) - sum(issued.filter((r) => after(r, last)))),
      }
    : null;
  return { received, issued: out, diff: round(received - out), known };
}

/** Counted minus what the books expected; negative means something is missing. */
export const countGap = (expected: number, counted: number) => round(counted - expected);

export type Period = 'day' | 'week' | 'month' | 'quarter' | 'year';
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The calendar period around a day; weeks run Monday to Sunday. */
export function periodRange(period: Period, anchor: string): { from: string; to: string } {
  const d = new Date(`${anchor}T00:00:00Z`);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const utc = (yy: number, mm: number, dd: number) => iso(new Date(Date.UTC(yy, mm, dd)));
  switch (period) {
    case 'day':
      return { from: anchor, to: anchor };
    case 'week': {
      const back = (d.getUTCDay() + 6) % 7;
      return { from: utc(y, m, d.getUTCDate() - back), to: utc(y, m, d.getUTCDate() - back + 6) };
    }
    case 'month':
      return { from: utc(y, m, 1), to: utc(y, m + 1, 0) };
    case 'quarter': {
      const q = Math.floor(m / 3) * 3;
      return { from: utc(y, q, 1), to: utc(y, q + 3, 0) };
    }
    case 'year':
      return { from: utc(y, 0, 1), to: utc(y, 11, 31) };
  }
}

export interface CalcEntry {
  kind: EntryKind;
  status: EntryStatus;
  product_id: number;
  product_kind: ProductKind;
  driver_id: number | null;
  recipient: string;
  machine_id: number | null;
  object_id: number | null;
  date: string;
  meter_start: number | null;
  meter_end: number | null;
  hours: number | null;
  qty: number;
}

export interface Took {
  driver_id: number | null;
  recipient: string;
  machine_id: number | null;
  product_id: number;
  qty: number;
  count: number;
}

/** Who took how much: approved quantities by person (or named recipient), machine and product. */
export function whoTook(entries: CalcEntry[]): Took[] {
  const map = new Map<string, Took>();
  for (const e of entries) {
    if (e.status !== 'approved' || e.qty <= 0) continue;
    const key = `${e.driver_id ?? `r:${e.recipient}`}|${e.machine_id ?? ''}|${e.product_id}`;
    const t = map.get(key) ?? { driver_id: e.driver_id, recipient: e.driver_id ? '' : e.recipient, machine_id: e.machine_id, product_id: e.product_id, qty: 0, count: 0 };
    t.qty = round(t.qty + e.qty);
    t.count++;
    map.set(key, t);
  }
  // People first, then named recipients; within each, by machine and product.
  return [...map.values()].sort(
    (a, b) =>
      Number(a.driver_id === null) - Number(b.driver_id === null) ||
      (a.driver_id ?? 0) - (b.driver_id ?? 0) ||
      a.recipient.localeCompare(b.recipient) ||
      (a.machine_id ?? 0) - (b.machine_id ?? 0) ||
      a.product_id - b.product_id,
  );
}

export interface Use {
  machine_id: number;
  qty: number;
  work: number;
  rate: number | null;
  norm: number | null;
  over: boolean;
}

/** Fuel used per machine against its norm: litres per engine hour, or per 100 km. */
export function consumption(entries: CalcEntry[], machines: { id: number; meter: Meter; norm: number | null }[]): Use[] {
  const out = new Map<number, { qty: number; work: number }>();
  for (const e of entries) {
    if (e.machine_id === null || e.status !== 'approved' || e.product_kind !== 'fuel') continue;
    const u = out.get(e.machine_id) ?? { qty: 0, work: 0 };
    u.qty = round(u.qty + e.qty);
    if (e.meter_start !== null && e.meter_end !== null && e.meter_end > e.meter_start) u.work = round(u.work + e.meter_end - e.meter_start);
    out.set(e.machine_id, u);
  }
  return [...out.entries()].map(([machine_id, u]) => {
    const m = machines.find((x) => x.id === machine_id);
    const rate = u.work > 0 ? round(m?.meter === 'km' ? (u.qty / u.work) * 100 : u.qty / u.work) : null;
    const norm = m?.norm ?? null;
    return { machine_id, qty: u.qty, work: u.work, rate, norm, over: rate !== null && norm !== null && rate > norm };
  });
}

export interface SheetRow {
  driver_id: number;
  days: number[];
  first: number;
  second: number;
  total: number;
  byObject: Record<number, number>;
}

/** The monthly timesheet: hours per driver per day, halves of the month, and hours per object. */
export function timesheet(entries: CalcEntry[], month: string): SheetRow[] {
  const map = new Map<number, SheetRow>();
  for (const e of entries) {
    if (e.driver_id === null || e.status === 'rejected' || !e.hours || !e.date.startsWith(month)) continue;
    const r: SheetRow = map.get(e.driver_id) ?? { driver_id: e.driver_id, days: Array(31).fill(0), first: 0, second: 0, total: 0, byObject: {} };
    const day = Number(e.date.slice(8, 10));
    r.days[day - 1] = round(r.days[day - 1] + e.hours);
    if (day <= 15) r.first = round(r.first + e.hours);
    else r.second = round(r.second + e.hours);
    r.total = round(r.total + e.hours);
    if (e.object_id !== null) r.byObject[e.object_id] = round((r.byObject[e.object_id] ?? 0) + e.hours);
    map.set(e.driver_id, r);
  }
  return [...map.values()];
}
