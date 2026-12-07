// Reads a request typed or pasted as plain text, e.g.
//   Заявка на 07.12.2026.
//   Объект: Панельный 1 этап.
//   Участок: Офис мезонин, насосная
//   1) Гипсокартон стеновой--6 листов.
//   2) Профиль перегородочный ---20шт.
//   (для тепл. пола)
// Lines are split by number; the quantity and unit are taken from the end of each line.

export interface TextItem { name: string; unit: string; qty: string }
export interface TextRequest { date?: string; object?: string; section?: string; supplier?: string; items: TextItem[] }

const UNIT_STEMS: [RegExp, string][] = [
  [/^лист/i, 'лист'], [/^мешк/i, 'мешок'], [/^шт/i, 'шт'], [/^кг/i, 'кг'], [/^(пм|п\.?\s?м|п\/м)$/i, 'п/м'],
  [/^(м2|м²)$/i, 'м2'], [/^(м3|м³)$/i, 'м3'], [/^м$/i, 'м'], [/^рулон/i, 'рулон'], [/^пачк/i, 'пачка'],
  [/^(литр|л)$/i, 'литр'], [/^пар/i, 'пара'], [/^комплект/i, 'комплект'],
];

const unitOf = (raw: string) => UNIT_STEMS.find(([re]) => re.test(raw.trim()))?.[1] ?? raw.trim().replace(/\.$/, '');

/** 07.12.2026 or 07-12-2026 → 2026-12-07 */
const isoDate = (raw: string) => {
  const m = raw.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined;
};

const field = (line: string, label: RegExp) => {
  const m = line.match(label);
  return m ? m[1].replace(/[.;\s]+$/, '').trim() || undefined : undefined;
};

export function parseRequestText(text: string): TextRequest {
  const out: TextRequest = { items: [] };
  let last: TextItem | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^заявка/i.test(line)) { out.date = isoDate(line) ?? out.date; continue; }
    const obj = field(line, /^объект\s*[:：]\s*(.+)$/i);
    if (obj) { out.object = obj; continue; }
    const sec = field(line, /^участок\s*[:：]\s*(.+)$/i);
    if (sec) { out.section = sec; continue; }
    const sup = field(line, /^поставщик\s*[:：]\s*(.+)$/i);
    if (sup) { out.supplier = sup; continue; }
    // A note in brackets belongs to the item above it.
    if (line.startsWith('(') && last) { last.name = `${last.name} ${line.replace(/\.$/, '')}`; continue; }
    const item = line.match(/^\d+\s*[).]\s*(.+)$/);
    if (!item) continue;
    const body = item[1].trim().replace(/\.$/, '');
    // Quantity and unit at the end: "--6 листов", "---20шт", "--50м2".
    const q = body.match(/^(.*?)\s*-+\s*(\d+(?:[.,]\d+)?)\s*([^\s-]*)$/);
    last = q
      ? { name: q[1].trim(), qty: q[2].replace(',', '.'), unit: unitOf(q[3] || 'шт') }
      : { name: body, qty: '', unit: 'шт' };
    out.items.push(last);
  }
  return out;
}
