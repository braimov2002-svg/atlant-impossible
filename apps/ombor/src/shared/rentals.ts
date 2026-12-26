export type RentalKind = 'equipment' | 'tool' | 'issue';
export const isRentalKind = (v: unknown): v is RentalKind => v === 'equipment' || v === 'tool' || v === 'issue';

/** Equipment: the price per hour times the hours it ran. */
export const equipmentAmount = (price: number, hours: number): number => Math.round(price * hours * 100) / 100;

/** Tools: the quantity times the one-piece daily price times the days. */
export const toolAmount = (quantity: number, dailyPrice: number, days: number): number =>
  Math.round(quantity * dailyPrice * days * 100) / 100;

/** A date written as YYYY-MM-DD, or false when it is not one. */
export const isRentalDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
