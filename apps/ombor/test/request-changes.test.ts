import { describe, expect, it } from 'vitest';
import { diffFields } from '../src/shared/changes';

describe('diffFields', () => {
  it('lists only the fields that changed', () => {
    const before = { name: 'Труба', qty: 5, unit: 'шт', price: null };
    const after = { name: 'Труба', qty: 8, unit: 'шт', price: 1200 };
    expect(diffFields(before, after, ['name', 'qty', 'unit', 'price'])).toEqual({
      qty: [5, 8],
      price: [null, 1200],
    });
  });

  it('treats a missing side as empty so a new line lists its filled fields', () => {
    expect(diffFields(null, { name: 'Муфта', qty: 5, note: '' }, ['name', 'qty', 'note'])).toEqual({
      name: [null, 'Муфта'],
      qty: [null, 5],
    });
  });

  it('is empty when nothing changed', () => {
    expect(diffFields({ qty: 3 }, { qty: 3 }, ['qty'])).toEqual({});
  });
});
