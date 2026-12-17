export type Role = 'admin' | 'warehouse' | 'supply' | 'boss' | 'foreman' | 'master' | 'mechanic' | 'pto';
export type Lang = 'uz' | 'ru';
export type RequestStatus = 'open' | 'approved' | 'received';
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export const ROLES: Role[] = ['admin', 'warehouse', 'supply', 'boss', 'foreman', 'master', 'mechanic', 'pto'];

/** ПТО sees the object, subcontractor, contractor and journal reports only, and reads them without changing anything. */

/** Foremen, masters and the chief mechanic hand in requests and may change only their own. */
export const ownOnly = (role: Role) => role === 'foreman' || role === 'master' || role === 'mechanic' || role === 'boss';

export interface User {
  id: number;
  login: string;
  name: string;
  role: Role;
  lang: Lang;
  active: number;
  /** 1 for a director: a boss account that approves payments and sees every section. */
  director: number;
  /** JSON with the person's own colours (see routes/theme.ts); empty for the default look. */
  theme?: string;
}

export interface Ref {
  id: number;
  name: string;
}

export interface RequestItem {
  id: number;
  pos: number;
  name: string;
  unit: string;
  qty: number;
  /** The unit price as the company's request states it; null when none. */
  price: number | null;
  spec: string;
  place: string;
  work: string;
  ordered_by: string;
  executor: string;
  received: number;
}

export interface Payment {
  id: number;
  request_id: number;
  request_number: string;
  object: string | null;
  supplier: string | null;
  amount: number;
  note: string;
  status: PaymentStatus;
  created_by_name: string | null;
  created_at: string;
  decided_by_name: string | null;
  decided_at: string | null;
  paid_at: string | null;
}

export interface RequestSummary {
  id: number;
  number: string;
  date: string;
  object_id: number | null;
  object: string | null;
  status: RequestStatus;
  note: string;
  created_by: number | null;
  created_by_name: string | null;
  /** The role of the person who entered the request: a warehouse keeper or a foreman. */
  created_by_role: Role | null;
  item_count: number;
  pending_payments: number;
  /** What has arrived for this request so far, in money. */
  sum: number;
}

export interface FileInfo {
  id: number;
  name: string;
  mime: string;
  size: number;
  uploaded_by: number | null;
  uploaded_by_name: string | null;
  created_at: string;
}

export interface RequestDetail extends RequestSummary {
  items: RequestItem[];
  payments: Payment[];
  files: FileInfo[];
  /** Receipt rows of this request: prices, suppliers, contracts. */
  receipts: Receipt[];
  /** Who changed which line, newest first. */
  history: RequestChange[];
  /** Names printed under the signature lines of the request form. */
  signers: { warehouse: string; foreman: string; manager: string };
}

export interface Receipt {
  id: number;
  date: string;
  code: string;
  object_id: number | null;
  object: string | null;
  request_item_id: number | null;
  name: string;
  unit: string;
  qty: number;
  price: number | null;
  supplier: string | null;
  buyer: string;
  contract_no: string;
  invoice_no: string;
  spec_no: string;
  vehicle: string;
  vehicle_date: string | null;
  currency: string;
  note: string;
  large: number;
  /** Who entered this receipt line: the writer's login and name. */
  created_by?: number | null;
  created_by_login?: string | null;
  created_by_name?: string | null;
}

/** One change in the history of a request: a line added, edited, deleted or received. */
export interface RequestChange {
  id: number;
  /** Set on the all-requests list only. */
  request_id?: number;
  request_number?: string | null;
  item_id: number | null;
  action: 'add' | 'edit' | 'delete' | 'receive';
  name: string;
  changes: string;
  created_at: string;
  user_login: string | null;
  user_name: string | null;
}

/** A line of расход: from a small receipt (automatic) or entered by hand. */
export interface Expense {
  source: 'auto' | 'manual';
  id: number | null;
  date: string;
  object_id: number | null;
  object: string | null;
  name: string;
  unit: string;
  qty: number;
  note: string;
  /** The foreman (прораб) who took the material; empty for an automatic line. */
  foreman: string;
  /** The receipt an automatic line comes from (or a hand entry was made from). */
  receipt_id?: number | null;
}

/** A small material received but not yet written off (within its 15 days). */
export interface PendingReceipt {
  id: number;
  date: string;
  /** The day the 15-day rule would write it off by itself. */
  auto_date: string;
  object_id: number | null;
  object: string | null;
  name: string;
  unit: string;
  qty: number;
  /** 1 when the automatic write-off is turned off for it; it waits for a hand write-off. */
  hold: number;
}

export interface Dashboard {
  receipts: { sum: number; count: number; unpriced: number };
  payments: Record<PaymentStatus, { sum: number; count: number }>;
  objects: { id: number | null; name: string | null; sum: number; count: number }[];
  badges: { pending: number; to_pay: number; open_requests: number };
  /** How often every screen refreshes itself; set by the head of the warehouse. */
  refresh_minutes: number;
}

/** The refresh intervals the head of the warehouse may choose from, in minutes. */
export const REFRESH_CHOICES = [1, 2, 3, 5, 10, 15, 30];

export interface ObjectFolder {
  id: number;
  name: string;
  prefix: string;
  active: number;
  requests: number;
  open_requests: number;
  receipts: number;
  sum: number;
}

/** A contract entered by hand; its receipts are the ones with the same number. */
export interface Contract {
  id: number;
  number: string;
  date: string;
  supplier_id: number | null;
  supplier: string | null;
  object_id: number | null;
  object: string | null;
  amount: number | null;
  note: string;
  /** Receipt rows linked by the number (any letter case) and what they came to. */
  receipts: number;
  received_sum: number;
  /** Listed only because receipts carry this number; no contract was entered by hand (id is 0). */
  from_receipts?: boolean;
}

export interface ContractDetail extends Contract {
  lines: Receipt[];
}
