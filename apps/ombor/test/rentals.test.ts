import { describe, expect, it } from 'vitest';
import { equipmentAmount, isRentalDate, isRentalKind, toolAmount } from '../src/shared/rentals';

describe('equipmentAmount', () => {
  it('multiplies the price per hour by the hours', () => {
    expect(equipmentAmount(50000, 8)).toBe(400000);
    expect(equipmentAmount(12500.5, 2.5)).toBe(31251.25);
  });
});

describe('toolAmount', () => {
  it('multiplies quantity, daily price and days', () => {
    expect(toolAmount(10, 2000, 5)).toBe(100000);
    expect(toolAmount(0, 2000, 5)).toBe(0);
  });
});

describe('guards', () => {
  it('accepts only the two kinds and YYYY-MM-DD dates', () => {
    expect(isRentalKind('tool')).toBe(true);
    expect(isRentalKind('other')).toBe(false);
    expect(isRentalDate('2026-12-26')).toBe(true);
    expect(isRentalDate('26.12.2026')).toBe(false);
  });
});
