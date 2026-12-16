/**
 * Matching the lines of a счёт-фактура to the receipts of the same delivery. Pure functions, used by the server
 * (suggestions) and the tests.
 */

/** The name as a key: letters and digits only, lower-cased, so spacing and punctuation do not matter. */
export const nameKey = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export interface MatchCandidate {
  id: number;
  date: string;
  name: string;
  qty: number;
  spec_no: string;
}

export interface MatchSuggestion {
  /** Receipts to link, earliest first; spec-number matches come before the rest. */
  ids: number[];
  /** True when the chosen receipts cover the whole invoice line quantity. */
  covered: boolean;
  /** Candidates with the same name, in the order they are suggested. */
  pool: MatchCandidate[];
}

const EPS = 1e-9;

/**
 * Suggests the receipts for one invoice line. A receipt with a different specification number is left out;
 * receipts with the same specification number come first, then the ones without one, earliest first.
 * The receipts are taken until their quantity covers the line.
 */
export function suggestLine(line: { name: string; qty: number }, cands: MatchCandidate[], spec: string): MatchSuggestion {
  const key = nameKey(line.name);
  const pool = cands
    .filter((c) => nameKey(c.name) === key)
    .filter((c) => !spec || c.spec_no === '' || c.spec_no === spec)
    .sort((a, b) => {
      const sa = spec !== '' && a.spec_no === spec ? 0 : 1;
      const sb = spec !== '' && b.spec_no === spec ? 0 : 1;
      return sa - sb || a.date.localeCompare(b.date) || a.id - b.id;
    });
  let need = line.qty;
  const ids: number[] = [];
  for (const c of pool) {
    if (need <= EPS) break;
    ids.push(c.id);
    need -= c.qty;
  }
  return { ids, covered: need <= EPS, pool };
}
