export type Role = 'mechanic' | 'head' | 'keeper' | 'driver';
export type Lang = 'uz' | 'ru';
export type Meter = 'hours' | 'km';
export type ProductKind = 'fuel' | 'oil';
export type EntryKind = 'driver' | 'issue';
export type EntryStatus = 'pending' | 'approved' | 'rejected';

export const ROLES: Role[] = ['mechanic', 'head', 'keeper', 'driver'];
/** Who looks after machines, products, accounts and settings. */
export const MANAGERS: Role[] = ['mechanic', 'head'];
/** Who approves, records receipts and corrects. */
export const STAFF: Role[] = ['mechanic', 'head', 'keeper'];
/** Who gives fuel out of the warehouse and measures the tank. */
export const WAREHOUSE: Role[] = ['head', 'keeper'];

export interface User {
  id: number;
  login: string;
  name: string;
  role: Role;
  lang: Lang;
  active: number;
}

export interface Account extends User {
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
  liters: number;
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
  date: string;
  liters: number;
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
  date: string;
  liters: number;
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
