import { JOURNAL_KINDS, type JournalField, type JournalKind } from '../shared/journals';

/** Vision prompt for one page of a paper journal: the model returns one JSON object with the journal's fields. */
export function journalReadPrompt(kind: JournalKind): string {
  const fields = (JOURNAL_KINDS[kind].fields as JournalField[])
    .map((f) => `"${f.key}" (${f.label}, ${f.type === 'number' ? 'number' : f.type === 'date' ? 'date YYYY-MM-DD' : 'text'})`)
    .join('; ');
  return (
    `This photo shows one page of the paper journal "${JOURNAL_KINDS[kind].title}". ` +
    `Return ONLY one JSON object, no other text, with these keys: ${fields}. ` +
    'Use the value written on the paper. Use null for a key that is not written. ' +
    'Numbers must be JSON numbers. Dates must be YYYY-MM-DD. Do not invent values.'
  );
}

/** Takes the first JSON object out of the model's answer and keeps only the keys of the journal kind. */
export function parseJournalReading(answer: string, kind: JournalKind): Record<string, string | number | null> | null {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: Record<string, string | number | null> = {};
  for (const field of JOURNAL_KINDS[kind].fields as JournalField[]) {
    const v = src[field.key];
    if (v === null || v === undefined || v === '') {
      out[field.key] = null;
    } else if (field.type === 'number') {
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
      out[field.key] = Number.isFinite(n) ? n : null;
    } else if (field.type === 'date') {
      const s = String(v).trim();
      out[field.key] = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    } else {
      out[field.key] = String(v).replace(/\s+/g, ' ').trim().slice(0, 300) || null;
    }
  }
  return out;
}
