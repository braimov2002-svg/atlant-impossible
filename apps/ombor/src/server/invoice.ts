/** Workers AI vision model that reads a счёт-фактура photo (same model as the request photo). */
export { PHOTO_MODEL as INVOICE_MODEL } from './photo';

// Only the supplier and the contract named on the invoice are read. The invoice number, the amounts and the
// objects are not read: the head types the number, and the object is worked out from the contract.
export const INVOICE_PROMPT =
  'This photo shows an invoice (счёт-фактура / хисобварақ-фактура). Return ONLY one JSON object, no other text: ' +
  '{"supplier": string, "contract_no": string or "", "contract_date": "YYYY-MM-DD" or null}. ' +
  'supplier is the seller (Поставщик / Таъминотчи), not the buyer. ' +
  'contract_no is the number of the contract (шартнома / договор) named in the header, e.g. "19" in "13.11.2026 дағи 19-сонли шартнома". ' +
  'contract_date is the date of that contract, not the invoice date. ' +
  'Do not invent values; use null or "" when unclear.';

export interface ParsedInvoice {
  supplier: string;
  contract_no: string;
  contract_date: string | null;
}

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
  return { supplier, contract_no, contract_date };
}
