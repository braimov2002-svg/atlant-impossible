import { strFromU8, unzipSync } from 'fflate';
import { type Cell, excelDate, readSheets, type SheetRow } from './xlsx';
import { readRequestPdf } from './requestpdf';

export interface LoadedItem {
  name: string;
  unit: string;
  qty: number;
  place: string;
  work: string;
  ordered_by: string;
  spec: string;
  executor: string;
}

export interface LoadedRequest {
  date: string | null;
  items: LoadedItem[];
}

const str = (v: Cell) => (v === null ? '' : String(v).replace(/\s+/g, ' ').trim());
const low = (v: Cell) => str(v).toLowerCase();

/** The names of all sheets of an .xlsx file, in order. */
export function sheetNames(file: Uint8Array): string[] {
  const wb = unzipSync(file, { filter: (f) => f.name === 'xl/workbook.xml' })['xl/workbook.xml'];
  if (!wb) return [];
  return [...strFromU8(wb).matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
}

/**
 * Reads a request written on the company form («Наъмуна заява»): the date
 * above the table and the lines under its header, down to the signatures.
 */
export function readRequestRows(rows: SheetRow[]): LoadedRequest {
  const header = rows.findIndex((r) => low(r.cells[1]).includes('описание') && /кол|quant/.test(low(r.cells[3])));
  if (header < 0) return { date: null, items: [] };

  let date: string | null = null;
  for (const r of rows.slice(0, header)) {
    for (const c of r.cells) {
      date = date ?? excelDate(c);
    }
  }

  const items: LoadedItem[] = [];
  for (const r of rows.slice(header + 1)) {
    // The signature block ends the list.
    if (r.cells.some((c) => /зав склад|руководитель проекта/.test(low(c)))) break;
    const name = str(r.cells[1]);
    const qty = typeof r.cells[3] === 'number' ? r.cells[3] : Number(str(r.cells[3]).replace(/\s/g, '').replace(',', '.'));
    if (!name || !Number.isFinite(qty) || qty <= 0) continue;
    items.push({
      name,
      unit: str(r.cells[2]),
      qty,
      place: str(r.cells[4]),
      work: str(r.cells[5]),
      ordered_by: str(r.cells[6]),
      spec: str(r.cells[7]),
      executor: str(r.cells[8]),
    });
    if (items.length >= 200) break;
  }
  return { date, items };
}

/**
 * Reads a request file chosen by the warehouse keeper. The request may sit on
 * any sheet (the company workbook keeps it on its own sheet), so sheets named
 * like a request are tried first. Throws if no sheet holds a request.
 */
export async function readRequestFile(file: File): Promise<LoadedRequest> {
  if (/\.pdf$/i.test(file.name)) {
    const out = await readRequestPdf(file);
    if (out.items.length > 0) return out;
    throw new Error('bad_file');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const names = sheetNames(bytes);
  const likely = /заяв|заяк|наъмуна/i;
  const order = [...names.filter((n) => likely.test(n)), ...names.filter((n) => !likely.test(n))];
  for (const name of order) {
    const out = readRequestRows(readSheets(bytes, [name], 16)[name] ?? []);
    if (out.items.length > 0) return out;
  }
  throw new Error('bad_file');
}
