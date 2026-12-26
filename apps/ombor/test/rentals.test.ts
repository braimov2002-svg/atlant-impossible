import { describe, expect, it } from 'vitest';
import { isRentalDate, rentalAmount } from '../src/shared/rentals';

describe('rentalAmount', () => {
  it('multiplies the price per hour by the hours', () => {
    expect(rentalAmount(50000, 8)).toBe(400000);
    expect(rentalAmount(12500.5, 2.5)).toBe(31251.25);
  });
  it('is zero when nothing ran', () => {
    expect(rentalAmount(50000, 0)).toBe(0);
  });
});

describe('isRentalDate', () => {
  it('accepts only YYYY-MM-DD', () => {
    expect(isRentalDate('2026-12-26')).toBe(true);
    expect(isRentalDate('26.12.2026')).toBe(false);
    expect(isRentalDate(null)).toBe(false);
  });
});
