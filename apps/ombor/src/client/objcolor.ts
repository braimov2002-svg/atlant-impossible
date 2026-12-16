/** A soft background and a stronger edge colour per object; the same object always gets the same pair. */
const PALETTE = [
  { bg: '#fbd9bc', edge: '#e8782a' }, // orange
  { bg: '#cdeccf', edge: '#3f9a4d' }, // green
  { bg: '#c6e0f8', edge: '#3b7fc4' }, // blue
  { bg: '#e3d0f6', edge: '#8152bd' }, // purple
  { bg: '#f6eab0', edge: '#b89a1c' }, // yellow
  { bg: '#c2ebe7', edge: '#2a9088' }, // teal
  { bg: '#f7cad8', edge: '#cc5577' }, // pink
  { bg: '#e0dbd0', edge: '#776c5b' }, // sand
];

export function objectColor(id: number | null | undefined): { bg: string; edge: string } | null {
  if (id == null) return null;
  return PALETTE[Math.abs(Math.trunc(id)) % PALETTE.length];
}

/** The colour of a счёт-фактура: the same invoice number (any letter case) always gets the same soft background. */
export function invoiceColor(number: string | null | undefined): { bg: string; edge: string } | null {
  const key = (number ?? '').trim().toLowerCase();
  if (!key) return null;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}
