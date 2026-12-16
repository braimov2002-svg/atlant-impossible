/** Workers AI vision model that reads a счёт-фактура photo (same model as the request photo). */
export { PHOTO_MODEL as INVOICE_MODEL } from './photo';

// The supplier, the contract and its date, the specification number and the goods lines are read. The invoice
// number and the amounts are not read: the head types the number, and the lines are matched to the receipts.
export const INVOICE_PROMPT =
  'This photo shows an invoice (счёт-фактура / хисобварақ-фактура). Return ONLY one JSON object, no other text: ' +
  '{"supplier": string, "contract_no": string or "", "contract_date": "YYYY-MM-DD" or null, "spec_no": string or "", ' +
  '"items": [{"name": string, "qty": number, "price": number or null}]}. ' +
  'supplier is the seller (Поставщик / Таъминотчи), not the buyer. ' +
  'contract_no is the number of the contract (шартнома / договор) named in the header, e.g. "19" in "13.11.2026 дағи 19-сонли шартнома", or "Г 12/12" in "к договору № Г 12/12 от 12.12.2026". ' +
  'contract_date is the date of that contract, not the invoice date. ' +
  'spec_no is the specification number (спецификация / ilova) of this delivery, when the invoice names one; otherwise "". ' +
  'items are the goods lines of the table: name as written, qty as the number in the quantity column, price per unit without VAT (or null). ' +
  'Do not invent values; use null or "" when unclear.';

export interface ParsedItem {
  name: string;
  qty: number;
  price: number | null;
}

export interface ParsedInvoice {
  supplier: string;
  contract_no: string;
  contract_date: string | null;
  spec_no: string;
  items: ParsedItem[];
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')));
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Takes the JSON object out of the model's answer; null when neither the supplier nor the contract is in it. */
export function parseInvoice(answer: string): ParsedInvoice | null {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: any;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return null;
  }
  const supplier = txt(raw?.supplier, 200);
  const contract_no = txt(raw?.contract_no, 60);
  if (!supplier && !contract_no) return null;
  const contract_date = typeof raw.contract_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.contract_date) ? raw.contract_date : null;
  const spec_no = txt(raw?.spec_no, 60);
  const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, 300).flatMap((i: any): ParsedItem[] => {
    const name = txt(i?.name, 300);
    const qty = num(i?.qty);
    if (!name || !Number.isFinite(qty) || qty <= 0) return [];
    const price = Number.isFinite(num(i?.price)) && num(i?.price) > 0 ? num(i.price) : null;
    return [{ name, qty, price }];
  });
  return { supplier, contract_no, contract_date, spec_no, items };
}
