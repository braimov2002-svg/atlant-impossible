/** Workers AI vision model that reads a photo of a supplier list. */
export const PHOTO_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';

export const PHOTO_PROMPT =
  'This photo shows a supplier price list (table of goods). Return ONLY a JSON array, no other text. ' +
  'One object per goods row: {"name": string, "unit": string, "qty": number, "price": number or null}. ' +
  'name is the goods name as written, unit is the unit (шт, м, м3, кг ...), qty is the quantity, ' +
  'price is the price per unit or null. Skip headers, totals and empty rows. Do not invent rows.';

export interface PhotoItem {
  name: string;
  unit: string;
  qty: number;
  price: number | null;
}

/** Takes the JSON array out of the model's answer and keeps only the rows that make sense. */
export function parsePhotoItems(answer: string): PhotoItem[] {
  const start = answer.indexOf('[');
  const end = answer.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: PhotoItem[] = [];
  for (const r of raw.slice(0, 300)) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    const qty = typeof o.qty === 'number' ? o.qty : Number(String(o.qty ?? '').replace(',', '.'));
    if (!name || !Number.isFinite(qty) || qty <= 0) continue;
    const price = typeof o.price === 'number' && o.price > 0 ? o.price : null;
    out.push({
      name,
      unit: typeof o.unit === 'string' ? o.unit.trim().slice(0, 30) : '',
      qty,
      price,
    });
  }
  return out;
}
