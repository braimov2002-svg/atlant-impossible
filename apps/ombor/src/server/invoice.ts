/** Workers AI vision model that reads a счёт-фактура photo (same model as the request photo). */
export { PHOTO_MODEL as INVOICE_MODEL } from './photo';

export const INVOICE_PROMPT =
  'This photo shows an invoice (счёт-фактура / хисобварақ-фактура). Return ONLY one JSON object, no other text: ' +
  '{"number": string, "date": "YYYY-MM-DD" or null, "supplier": string, "object": string or "", "contract_no": string or "", ' +
  '"amount": number or null, "amount_no_vat": number or null, ' +
  '"items": [{"name": string, "qty": number, "price": number or null}]}. ' +
  'amount is the FINAL payable total, WITH VAT: the line "Жами тўлов учун" / "Итого к оплате" / "Всего с НДС" (e.g. 10 260 000). ' +
  'amount_no_vat is the subtotal WITHOUT VAT: the line "Жами" / "Итого" before the VAT (НДС / ҚҚС) line (e.g. 9 160 714.28). Never put the no-VAT number into amount. ' +
  'object is the construction object the goods are delivered to (Объект / Объект номи / Обьект, e.g. "Floortech"), not the supplier. ' +
  'number is the invoice number from the title (e.g. "26/10" in "...-сонли ... 26/10"), not the contract number. ' +
  'contract_no is the number of the contract (шартнома / договор) named in the header, e.g. "19" in "13.11.2026 дағи 19-сонли шартнома". ' +
  'Do not invent values; use null or "" when unclear.';

export interface ParsedInvoice {
  number: string;
  date: string | null;
  supplier: string;
  object: string;
  contract_no: string;
  amount: number | null;
  amount_no_vat: number | null;
  items: { name: string; qty: number; price: number | null }[];
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')));
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Takes the JSON object out of the model's answer; null when there is no invoice number in it. */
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
  const number = txt(raw?.number, 60);
  if (!number) return null;
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  const amount = Number.isFinite(num(raw.amount)) && num(raw.amount) > 0 ? num(raw.amount) : null;
  const noVat = Number.isFinite(num(raw.amount_no_vat)) && num(raw.amount_no_vat) > 0 ? num(raw.amount_no_vat) : null;
  const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, 300).flatMap((i: any) => {
    const name = txt(i?.name, 300);
    const qty = num(i?.qty);
    if (!name || !Number.isFinite(qty) || qty <= 0) return [];
    const price = Number.isFinite(num(i?.price)) && num(i?.price) > 0 ? num(i.price) : null;
    return [{ name, qty, price }];
  });
  return { number, date, supplier: txt(raw.supplier, 200), object: txt(raw.object, 200), contract_no: txt(raw.contract_no, 60), amount, amount_no_vat: noVat, items };
}
