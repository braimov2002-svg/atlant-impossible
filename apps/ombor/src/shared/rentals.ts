/** Amount of one rental line: the price per hour times the hours it ran, rounded to whole money units. */
export const rentalAmount = (price: number, hours: number): number => Math.round(price * hours * 100) / 100;

/** A start date written as YYYY-MM-DD, or null when it is not one. */
export const isRentalDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
