/** Reads a rental return act photo: only the rows whose quantity is written by hand. */
export const RENTAL_READ_FIELDS = ['name', 'supplier', 'unit', 'quantity', 'daily_price', 'start_date'] as const;

export function rentalReadPrompt(): string {
  return [
    'This is a photo of a rental return act (equipment rented from a supplier).',
    'Return ONLY a JSON array, one object per table row whose "Количество" (quantity) cell has a handwritten number.',
    'Skip every row where the quantity cell is empty. Do not invent values.',
    'Keys: "name" (text, the Наименование plus the Размер), "supplier" (text, the company that rented it, e.g. the ООО in the header),',
    '"unit" (text, Ед. изм.), "quantity" (number, the handwritten count), "daily_price" (number, the Цена за ед. as printed),',
    '"start_date" (YYYY-MM-DD, the date of the act). Use null for a missing value. No prose, only the JSON array.',
  ].join(' ');
}

/** Keeps only the known keys and rows with a positive quantity; a non-array answer gives no rows. */
export function parseRentalReadings(answer: string): Record<string, string | number | null>[] {
  const start = answer.indexOf('[');
  const end = answer.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(answer.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const out: Record<string, string | number | null>[] = [];
  for (const item of parsed.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const row: Record<string, string | number | null> = {};
    for (const key of RENTAL_READ_FIELDS) {
      const v = (item as Record<string, unknown>)[key];
      if (key === 'quantity' || key === 'daily_price') {
        const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/\s/g, '')) : NaN;
        row[key] = Number.isFinite(n) ? n : null;
      } else if (key === 'start_date') {
        row[key] = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
      } else {
        row[key] = typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null;
      }
    }
    if (typeof row.quantity === 'number' && row.quantity > 0 && row.name) out.push(row);
  }
  return out;
}

export function returnReadPrompt(): string {
  return [
    'This is a photo of a return act (equipment returned to the supplier).',
    'Return ONLY a JSON array, one object per table row whose "Количество" (quantity) cell has a handwritten number.',
    'Skip every row where the quantity cell is empty. Do not invent values.',
    'Keys: "name" (text, the Наименование plus the Размер), "quantity" (number, the handwritten count),',
    '"return_date" (YYYY-MM-DD, the date of the act). Use null for a missing value. No prose, only the JSON array.',
  ].join(' ');
}

export function parseReturnReadings(answer: string): { name: string; quantity: number; return_date: string | null }[] {
  const start = answer.indexOf('[');
  const end = answer.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(answer.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const out: { name: string; quantity: number; return_date: string | null }[] = [];
  for (const item of parsed.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const q = typeof o.quantity === 'number' ? o.quantity : typeof o.quantity === 'string' ? Number(o.quantity.replace(/\s/g, '')) : NaN;
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 200) : '';
    const date = typeof o.return_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.return_date) ? o.return_date : null;
    if (name && Number.isFinite(q) && q > 0) out.push({ name, quantity: q, return_date: date });
  }
  return out;
}
