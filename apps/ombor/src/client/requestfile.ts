import { strFromU8, unzipSync } from 'fflate';
import { type Cell, excelDate, readSheets, type SheetRow } from './xlsx';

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

/** The name of the first sheet of an .xlsx file. */
export function firstSheetName(file: Uint8Array): string | null {
  const wb = unzipSync(file, { filter: (f) => f.name === 'xl/workbook.xml' })['xl/workbook.xml'];
  if (!wb) return null;
  const m = /<sheet\b[^>]*\bname="([^"]*)"/.exec(strFromU8(wb));
  return m ? m[1].replace(/&amp;/g, '&') : null;
}

/**
 * Reads a request written on the company's form («Наъмуна заява»): the date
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

/** Reads a request file chosen by the warehouse keeper. Throws if the file has no request form. */
export async function readRequestFile(file: File): Promise<LoadedRequest> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = firstSheetName(bytes);
  if (!name) throw new Error('bad_file');
  const sheets = readSheets(bytes, [name], 16);
  const out = readRequestRows(sheets[name] ?? []);
  if (out.items.length === 0) throw new Error('bad_file');
  return out;
}
