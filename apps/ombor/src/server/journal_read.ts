import { JOURNAL_KINDS, type JournalField, type JournalKind } from '../shared/journals';

/** Vision prompt for one page of a paper journal: the model returns one JSON object with the journal's fields. */
export function journalReadPrompt(kind: JournalKind): string {
  const fields = (JOURNAL_KINDS[kind].fields as JournalField[])
    .map((f) => `"${f.key}" (${f.label}, ${f.type === 'number' ? 'number' : f.type === 'date' ? 'date YYYY-MM-DD' : 'text'})`)
    .join('; ');
  return (
    `This photo shows one page of the paper journal "${JOURNAL_KINDS[kind].title}". ` +
    `Return ONLY a JSON array, no other text: one object per table row that has writing in it, in page order. ` +
    `Each object has these keys: ${fields}. ` +
    'Use the value written on the paper. Use null for a key that is not written. Skip empty rows. ' +
    'Numbers must be JSON numbers. Dates must be YYYY-MM-DD. Do not invent values.'
  );
}

/** Takes the JSON array of rows out of the model's answer, keeps only the keys of the journal kind, types the values. */
export function parseJournalReadings(answer: string, kind: JournalKind): Record<string, string | number | null>[] {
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
  const out: Record<string, string | number | null>[] = [];
  for (const row of raw.slice(0, 100)) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const src = row as Record<string, unknown>;
    const clean: Record<string, string | number | null> = {};
    let any = false;
    for (const field of JOURNAL_KINDS[kind].fields as JournalField[]) {
      const v = src[field.key];
      let value: string | number | null = null;
      if (v === null || v === undefined || v === '') {
        value = null;
      } else if (field.type === 'number') {
        const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
        value = Number.isFinite(n) ? n : null;
      } else if (field.type === 'date') {
        const d = String(v).trim();
        value = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
      } else {
        value = String(v).replace(/\s+/g, ' ').trim().slice(0, 300) || null;
      }
      clean[field.key] = value;
      if (value !== null) any = true;
    }
    if (any) out.push(clean);
  }
  return out;
}
