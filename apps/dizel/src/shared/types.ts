export type Role = 'mechanic' | 'head' | 'keeper' | 'driver';
export type Lang = 'uz' | 'ru';
export type Meter = 'hours' | 'km';
export type ProductKind = 'fuel' | 'oil' | 'part';
export type EntryKind = 'driver' | 'issue';
export type EntryStatus = 'pending' | 'approved' | 'rejected';

export const ROLES: Role[] = ['mechanic', 'head', 'keeper', 'driver'];

/** What a person may do. The role gives the starting set; managers switch single rights on or off per person. */
export const CAPS = [
  'approve', 'receipts', 'issue', 'counts', 'corrections', 'reports', 'machines', 'products', 'users', 'settings', 'import',
] as const;
export type Cap = (typeof CAPS)[number];

export const ROLE_CAPS: Record<Role, Cap[]> = {
  mechanic: ['approve', 'receipts', 'corrections', 'reports', 'machines', 'products', 'users', 'settings', 'import'],
  head: [...CAPS],
  keeper: ['approve', 'receipts', 'issue', 'counts', 'corrections', 'reports'],
  driver: [],
};

export type Perms = Partial<Record<Cap, boolean>>;

/** The rights a person ends up with: the role's, changed by the person's own switches. */
export function capsOf(role: Role, perms: Perms | string | null | undefined): Cap[] {
  let p: Perms = {};
  if (typeof perms === 'string') {
    try { p = JSON.parse(perms) ?? {}; } catch { p = {}; }
  } else if (perms) p = perms;
  return CAPS.filter((c) => (p[c] ?? ROLE_CAPS[role].includes(c)) === true);
}

export interface User {
  id: number;
  login: string;
  name: string;
  role: Role;
  lang: Lang;
  active: number;
  caps: Cap[];
}

export interface Account extends User {
  perms: Perms;
  position: string;
  contract: string;
  can_sign_in: number;
}

export interface Obj {
  id: number;
  name: string;
  active: number;
}

export interface Product {
  id: number;
  name: string;
  name_ru: string;
  kind: ProductKind;
  unit: string;
  active: number;
}

export interface Machine {
  id: number;
  name: string;
  plate: string;
  meter: Meter;
  norm: number | null;
  start_meter: number | null;
  active: number;
  drivers: { id: number; name: string }[];
}

export interface Entry {
  id: number;
  kind: EntryKind;
  product_id: number;
  product: string;
  product_ru: string;
  product_kind: ProductKind;
  unit: string;
  date: string;
  machine_id: number | null;
  machine: string | null;
  meter: Meter | null;
  driver_id: number | null;
  driver: string | null;
  position: string | null;
  recipient: string;
  object_id: number | null;
  object: string | null;
  meter_start: number | null;
  meter_end: number | null;
  hours: number | null;
  qty: number;
  note: string;
  status: EntryStatus;
  reject_reason: string;
  flagged: number;
  created_by: number | null;
  created_by_name: string | null;
  created_at: string;
  decided_by_name: string | null;
  decided_at: string | null;
  photos: number;
}

export interface Receipt {
  id: number;
  product_id: number;
  product: string;
  product_ru: string;
  unit: string;
  date: string;
  qty: number;
  supplier: string;
  price: number | null;
  invoice: string;
  note: string;
  created_by_name: string | null;
  created_at: string;
  photos: number;
}

export interface Count {
  id: number;
  product_id: number;
  product: string;
  product_ru: string;
  unit: string;
  date: string;
  qty: number;
  note: string;
  created_by_name: string | null;
  created_at: string;
  gap: number | null;
}

export interface Correction {
  id: number;
  target: 'entry' | 'receipt' | 'count';
  target_id: number;
  action: 'edit' | 'delete';
  changes: Record<string, [unknown, unknown]>;
  reason: string;
  user: string | null;
  created_at: string;
}
