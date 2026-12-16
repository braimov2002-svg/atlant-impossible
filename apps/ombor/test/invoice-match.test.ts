import { describe, expect, it } from 'vitest';
import { nameKey, suggestLine, type MatchCandidate } from '../src/shared/invoiceMatch';

const c = (id: number, date: string, name: string, qty: number, spec_no = ''): MatchCandidate => ({ id, date, name, qty, spec_no });

describe('nameKey', () => {
  it('ignores case, spacing and punctuation', () => {
    expect(nameKey('Проволока волочильная -1,2 мм')).toBe(nameKey('проволока волочильная 1.2мм'));
    expect(nameKey('Гвозди 20')).not.toBe(nameKey('Гвозди 25'));
  });
});

describe('suggestLine', () => {
  it('takes the earliest receipts until the line quantity is covered', () => {
    const cands = [c(1, '2026-12-03', 'Гвозди', 400), c(2, '2026-12-01', 'Гвозди', 300), c(3, '2026-12-05', 'Гвозди', 500)];
    const s = suggestLine({ name: 'гвозди', qty: 600 }, cands, '');
    expect(s.ids).toEqual([2, 1]);
    expect(s.covered).toBe(true);
  });

  it('reports an uncovered line when the receipts are short', () => {
    const s = suggestLine({ name: 'Гвозди', qty: 1000 }, [c(1, '2026-12-01', 'Гвозди', 400)], '');
    expect(s.ids).toEqual([1]);
    expect(s.covered).toBe(false);
  });

  it('puts the same specification first and leaves out another specification', () => {
    const cands = [
      c(1, '2026-12-01', 'Гвозди', 100, 'S-2'),
      c(2, '2026-12-02', 'Гвозди', 100, 'S-1'),
      c(3, '2026-12-03', 'Гвозди', 100, ''),
    ];
    const s = suggestLine({ name: 'Гвозди', qty: 200 }, cands, 'S-1');
    expect(s.ids).toEqual([2, 3]);
    expect(s.pool.map((p) => p.id)).toEqual([2, 3]);
  });

  it('finds nothing for a name that was never received', () => {
    expect(suggestLine({ name: 'Труба', qty: 5 }, [c(1, '2026-12-01', 'Гвозди', 5)], '')).toEqual({ ids: [], covered: false, pool: [] });
  });
});
