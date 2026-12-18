// Reads the «Водители» page of the company's monthly timesheet.
import type { Meter } from './types';

export type Cell = string | number | null;
export type SheetRow = { n: number; cells: Cell[] };

export interface SheetDriver {
  name: string;
  position: string;
  contract: string;
  machine: string;
}

const clean = (v: Cell) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const isNum = (v: Cell) => typeof v === 'number' || /^\d+([.,]\d+)?$/.test(clean(v));

/** The machine a driver works on, from his job title: «Водитель Экскаватор 210» → «Экскаватор 210». */
export const machineOf = (position: string) => position.replace(/^водитель\s+/i, '').trim() || position;

/** Trucks and cars are measured in kilometres; excavators, cranes and the like in engine hours. */
export const meterFor = (machine: string): Meter =>
  /дамас|исуз|чакман|шакман|shacman|чаган|камаз|газел|самосвал|isuzu|damas/i.test(machine) ? 'km' : 'hours';

export function parseDrivers(rows: SheetRow[]): { drivers: SheetDriver[]; objects: string[] } {
  const hi = rows.findIndex((r) => r.cells.some((c) => /должност/i.test(clean(c))) && r.cells.some((c) => /^ф\s*и\s*ш$/i.test(clean(c))));
  if (hi < 0) return { drivers: [], objects: [] };
  const head = rows[hi].cells.map(clean);
  const sub = (rows[hi + 1]?.cells ?? []).map(clean);
  const posCol = head.findIndex((c) => /должност/i.test(c));
  const nameCol = head.findIndex((c) => /^ф\s*и\s*ш$/i.test(c));
  let conCol = sub.findIndex((c) => /срок/i.test(c));
  if (conCol < 0) conCol = head.findIndex((c) => /срок|шартнома|договор/i.test(c));
  // Object names sit in the second header row after the day numbers.
  const lastDay = sub.reduce((last, c, i) => (isNum(c) ? i : last), -1);
  const objects = lastDay < 0 ? [] : sub.slice(lastDay + 1).filter((c) => c && !isNum(c));
  const drivers: SheetDriver[] = [];
  for (const r of rows.slice(hi + 2)) {
    const name = clean(r.cells[nameCol]);
    const position = clean(r.cells[posCol]);
    if (!name || /механик/i.test(position)) continue;
    drivers.push({ name, position, contract: conCol >= 0 ? clean(r.cells[conCol]) : '', machine: machineOf(position) });
  }
  return { drivers, objects };
}
