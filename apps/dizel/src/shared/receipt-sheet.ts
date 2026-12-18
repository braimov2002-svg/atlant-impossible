// Reads receipt lines from any Excel sheet whose header names the columns.
import type { Cell, SheetRow } from './drivers-sheet';

export interface SheetLine {
  name: string;
  qty: number;
  unit: string;
  price: number | null;
}
export interface SheetInvoice {
  date: string;
  supplier: string;
  invoice: string;
  lines: SheetLine[];
}

const clean = (v: Cell) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const COLS: Record<keyof SheetLine | 'date' | 'supplier' | 'invoice', RegExp> = {
  date: /^(дата|сана|date|sana)/i,
  name: /^(наименован|номи|номланиш|товар|маҳсулот|nomi|name)/i,
  qty: /^(кол|миқдор|сони|miqdor|qty|количество)/i,
  unit: /^(ед|бирлик|birlik|unit|ўлчов)/i,
  price: /^(цена|нарх|narx|price)/i,
  supplier: /^(поставщик|етказиб|yetkazib|supplier)/i,
  invoice: /^(накладн|№ накладн|invoice|nakladnoy|ҳужжат)/i,
};

const num = (v: Cell) => {
  if (v === null || clean(v) === '') return null;
  const n = typeof v === 'number' ? v : Number(clean(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Excel day number or a written date → YYYY-MM-DD; '' when it is not a date. */
export function cellDate(v: Cell): string {
  if (typeof v === 'number') {
    if (v < 36526 || v > 73050) return '';
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  }
  const s = clean(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}

export function parseReceiptSheet(rows: SheetRow[]): SheetInvoice[] {
  const hi = rows.findIndex((r) => {
    const cells = r.cells.map(clean);
    return cells.some((c) => COLS.name.test(c)) && cells.some((c) => COLS.qty.test(c));
  });
  if (hi < 0) return [];
  const head = rows[hi].cells.map(clean);
  const col = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((c) => re.test(c))])) as Record<keyof typeof COLS, number>;
  const at = (r: SheetRow, k: keyof typeof COLS) => (col[k] >= 0 ? r.cells[col[k]] ?? null : null);
  const groups = new Map<string, SheetInvoice>();
  let lastDate = '';
  for (const r of rows.slice(hi + 1)) {
    const name = clean(at(r, 'name'));
    const qty = num(at(r, 'qty'));
    if (!name || !qty || qty <= 0) continue;
    const date = cellDate(at(r, 'date')) || lastDate;
    lastDate = date;
    const supplier = clean(at(r, 'supplier'));
    const invoice = clean(at(r, 'invoice'));
    const key = `${date}|${supplier}|${invoice}`;
    const g = groups.get(key) ?? { date, supplier, invoice, lines: [] };
    g.lines.push({ name, qty, unit: clean(at(r, 'unit')), price: num(at(r, 'price')) });
    groups.set(key, g);
  }
  return [...groups.values()];
}
