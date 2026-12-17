/**
 * Field-by-field diff for the change history of a request line.
 * Only fields that differ are kept: { field: [before, after] }.
 * A missing side (null) counts as empty, so adding a line lists its filled fields.
 */
export type Changes = Record<string, [unknown, unknown]>;

export function diffFields(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  fields: readonly string[],
): Changes {
  const out: Changes = {};
  for (const f of fields) {
    const a = before ? (before[f] ?? '') : '';
    const b = after ? (after[f] ?? '') : '';
    if (a !== b) out[f] = [before ? (before[f] ?? null) : null, after ? (after[f] ?? null) : null];
  }
  return out;
}
