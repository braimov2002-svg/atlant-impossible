/** A soft background and a stronger edge colour per object; the same object always gets the same pair. */
const PALETTE = [
  { bg: '#fdeee2', edge: '#f0a060' }, // orange
  { bg: '#e4f3e6', edge: '#5fae6a' }, // green
  { bg: '#e2edfb', edge: '#5a94d6' }, // blue
  { bg: '#f1e7fb', edge: '#9a6ccf' }, // purple
  { bg: '#fbf5d6', edge: '#c9b02a' }, // yellow
  { bg: '#ddf3f1', edge: '#3aa8a0' }, // teal
  { bg: '#fbe4eb', edge: '#d9708c' }, // pink
  { bg: '#eeebe4', edge: '#8a8170' }, // sand
];

export function objectColor(id: number | null | undefined): { bg: string; edge: string } | null {
  if (id == null) return null;
  return PALETTE[Math.abs(Math.trunc(id)) % PALETTE.length];
}
