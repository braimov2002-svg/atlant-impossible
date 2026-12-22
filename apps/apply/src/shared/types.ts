// The contract between the server and the screens: every answer of /api, by name.
// Dates are 'YYYY-MM-DD', moments are UTC 'YYYY-MM-DD HH:MM:SS' as SQLite writes them.
import type { Program, University } from './catalog.ts';
import type { DocLike, DocStatus, Item, Part } from './checklist.ts';
import type { Rates, Rules, statKey } from './match.ts';
import type { Country, DocType, Lang, Level, Text3 } from './names.ts';
import type { NoticeKind, NoticeParams } from './notify.ts';
import type { ProblemCode, Profile } from './profile.ts';
import type { Station, Status, Turn } from './status.ts';

export const ROLES = ['student', 'staff', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** The version of the privacy text a student agrees to; a new text means asking again. */
export const CONSENT_VERSION = '2026-12-22';

// --- account -------------------------------------------------------------

/** When somebody is there to answer, by the clock of Tashkent. `hoursText` says it in words. */
export interface Hours {
  /** 1 is Monday, 7 Sunday; in this order, at least one. */
  days: number[];
  /** 'HH:MM', `from` before `to`. */
  from: string;
  to: string;
}
/** Our agency's contacts, set by the admin; what is empty is simply not shown. */
export interface Org {
  name: string;
  phone: string;
  telegram: string;
  email: string;
  address: string;
  hours: Hours | null;
}
export interface Me {
  id: number;
  email: string;
  email_verified: boolean;
  name: string;
  role: Role;
  lang: Lang;
  /** Signs in with a password / with Google (either or both). */
  has_password: boolean;
  has_google: boolean;
  /** Has agreed to the current privacy text. */
  consent: boolean;
  /** Notifications also go to the mailbox. */
  mail_on: boolean;
}
export interface Features {
  google: boolean;
  /** The server can send mail. */
  mail: boolean;
  /** VAPID public key when push notifications work, else null. */
  push: string | null;
  /** Documents can be stored (the encryption key is set). */
  files: boolean;
  /** Nobody is admin yet: the /setup page works. */
  setup: boolean;
}
export interface AuthState {
  user: Me | null;
  features: Features;
  org: Org;
}
/** GET /pulse: is there anything new? Asked every 30 s while the app is open. */
export interface Pulse {
  /** Unread notifications. This and the other numbers end at 100: the app shows 99+. */
  notices: number;
  /** The number of the last notification: a higher one than before means news, however many are unread. */
  newest: number;
  /** Unread messages (for staff: threads waiting for an answer). */
  messages: number;
  /** Staff only: applications that wait for our work, as on the first list of the queue, and new requests. */
  queue?: number;
  requests?: number;
  /** Changes whenever something of mine changed; the client then refreshes the open page. */
  stamp: string;
  /** Whose session it is: another window may have signed somebody else in. */
  me: number;
}

// --- profile and documents -----------------------------------------------

/** GET /profile, PATCH /profile (body: any sections of Profile). */
export interface ProfileInfo {
  profile: Profile;
  percent: number;
  missing: string[];
  problems: Record<string, ProblemCode>;
  updated_at: string | null;
}

/** GET /documents → { documents: DocInfo[] }: the current version of each. */
export interface DocInfo extends DocLike {
  title: string;
  /** File name, type and size. */
  name: string;
  mime: string;
  size: number;
  created_at: string;
  reviewed_at: string | null;
  /** Applications already sent with it: then it can be replaced but not deleted. */
  used: number;
  /** Our staff uploaded it, so they may delete it. */
  by_staff: boolean;
}
/** POST /documents. Answers { id }. */
export interface DocUpload {
  /** The number of a file that was sent ahead (server/routes/files.ts). */
  file: number;
  type: DocType;
  part?: Part;
  /** Language of a translation. */
  lang?: string;
  title?: string;
  /** `DocLike.about`: the exam of a language certificate, or the line of the list the paper is for (`Item.about`). */
  about?: string;
  expires_on?: string;
  /** Puts the new file in place of this one (needed only for types that may repeat). */
  replaces?: number;
}
/** POST /documents/:id/review (staff). */
export interface DocReview {
  status: Extract<DocStatus, 'verified' | 'rejected'>;
  /** Required when rejecting; the student sees it. */
  reason?: string;
  /** What it was when the page was read. By now it is something else: 409 doc_judged. */
  was?: DocStatus;
}

// --- catalog -------------------------------------------------------------

export interface CatalogUniversity extends University {
  id: number;
}
/** Our own applicants' results: answers received and admissions among them. */
export interface Stat {
  answers: number;
  accepted: number;
}
export interface Catalog {
  version: string;
  universities: CatalogUniversity[];
  rates: Rates;
  /** Day the exchange rates are from. */
  rates_on: string;
  rules: Rules;
  /** By university and level, see `statKey`. */
  stats: Partial<Record<ReturnType<typeof statKey>, Stat>>;
}
export type RequestStatus = 'open' | 'done' | 'declined';
/** "My university is not in the list." GET/POST /requests, GET/POST /staff/requests (?status=&page= → { requests, more }). */
export interface UniRequest {
  id: number;
  name: string;
  country: string;
  note: string;
  status: RequestStatus;
  answer: string;
  /** The university that was added for it. */
  university: { id: number; slug: string; name: string } | null;
  created_at: string;
  answered_at: string | null;
  /** Staff only. */
  student?: { id: number; name: string };
}

// --- applications --------------------------------------------------------

export interface Person {
  id: number;
  name: string;
}
export interface UniBrief {
  id: number;
  slug: string;
  name: string;
  name_local: string;
  country: Country;
  city: string;
}
export interface AppRow {
  id: number;
  status: Status;
  turn: Turn;
  university: UniBrief;
  program: { code: string; level: Level; name: Text3 };
  term: string;
  major: string;
  /** Closing day at the university, whether it is officially announced, and our own last day. */
  close_on: string | null;
  close_sure: boolean;
  send_by: string | null;
  /** Expected answer. */
  expected_on: string | null;
  interview_at: string | null;
  /** The student must accept the offer by this day. */
  offer_until: string | null;
  /** Required documents ready / needed now. */
  docs: { done: number; total: number };
  line: Station[];
  staff: Person | null;
  created_at: string;
  submitted_at: string | null;
  updated_at: string;
  /**
   * It cannot be sent as it is: its programme has left the catalog, its start no longer takes
   * applications, or it is a draft for a start before the student finishes school (for a master's: university).
   */
  shut?: 'gone' | 'closed' | 'early';
  /** Staff only. */
  student?: Person;
  /** Staff only: what must be done by when, and whether that day has passed. */
  due?: { what: 'check' | 'send'; on: string; late: boolean } | null;
}

/**
 * Why «Yuborish» does not work yet. `no_intake`: the chosen start is no longer offered;
 * `too_early`: it begins before the student finishes school (for a master's: university).
 * Our own last day (send_by) only warns; the university's closing day stops.
 */
export type SendBlock = 'documents' | 'profile' | 'closed' | 'program_gone' | 'no_intake' | 'too_early';
export interface AppEvent {
  id: number;
  at: string;
  kind: 'status' | 'note' | 'letter' | 'edit';
  status: Status | null;
  /** The step was not one of the usual ones. */
  unusual: boolean;
  /** The document it is about: rejected, so the application came back. */
  doc: DocType | null;
  /** For `edit`: the changed fields, 'tracking,courier'. */
  note: string;
  /** Visible to the student. */
  public: boolean;
  /** Who: null – the system. */
  by: Person | null;
}
export interface Letter {
  id: number;
  application_id: number | null;
  from: string;
  subject: string;
  body: string;
  source: 'mail' | 'staff';
  /** What the words of the letter hint at; staff confirm it. */
  suggested: Status | null;
  handled: boolean;
  files: { id: number; name: string; mime: string; size: number }[];
  created_at: string;
}
/** GET /applications/:id */
export interface AppDetail extends AppRow {
  /** The whole programme: as it was on the day of sending, live while it is a draft. */
  full_program: Program;
  website: string;
  items: Item[];
  /** Profile fields still empty, like 'person.passport_no'. */
  missing: string[];
  /** For our staff: fields the student has changed since they pressed «Yuborish». The university may have the old ones. */
  changed: string[];
  /** Empty: the student may press «Yuborish». Only for draft and fix. */
  blocks: SendBlock[];
  /** Other intakes this draft could move to. */
  intakes: { term: string; close: string | null; sure: boolean }[];
  student_note: string;
  /** Only once there is something in it. The password: GET /applications/:id/portal. */
  portal: { url: string; login: string; number: string; has_password: boolean } | null;
  post: { courier: string; tracking: string } | null;
  interview_place: string;
  events: AppEvent[];
  letters: Letter[];
  /** Mailbox for this student's letters, when inbound mail is on. */
  inbox: string | null;
}
/**
 * GET /applications/needed → { needed }: what the student's applications still ask for, each
 * paper once, with the applications it is for: all papers of the open ones (drafts and those
 * that came back, while their doors are open), and what is missing or no good of those on their way.
 */
export interface Needed extends Item {
  for: { from: { id: number; university: UniBrief; send_by: string | null }; /** The university's own remark on it. */ note?: Text3; /** This one can do without it, or takes it after sending. */ wait?: true }[];
}
/** POST /applications → { id } */
export interface NewApplication {
  university_id: number;
  program_code: string;
  term?: string;
  major?: string;
}
/** POST /applications/:id/status (staff) */
export interface StatusChange {
  status: Status;
  /** Required for `fix`, `rejected` and any unusual step. */
  note?: string;
  /** Whether the student sees the note (default yes). */
  public?: boolean;
  /** With `fix`: documents to add to this application's list. */
  ask?: { type: DocType; note?: string }[];
  number?: string;
  portal_url?: string;
  portal_login?: string;
  portal_password?: string;
  courier?: string;
  tracking?: string;
  expected_on?: string;
  /** A UTC moment. */
  interview_at?: string;
  interview_place?: string;
  offer_until?: string;
}
/** PATCH /applications/:id/work (staff): the same fields without a step, and who keeps it. */
export type WorkChange = Omit<StatusChange, 'status' | 'note' | 'public' | 'ask'> & { staff_id?: number | null };

// --- messages and notifications ------------------------------------------

export interface Message {
  id: number;
  /** Written by our staff (true) or by the student. */
  staff: boolean;
  author: string;
  body: string;
  application_id: number | null;
  created_at: string;
  /** Read by the other side. */
  read: boolean;
}
/** GET /staff/threads?page= → { threads: Thread[]; more: boolean } */
export interface Thread {
  student: Person;
  last: { body: string; at: string; staff: boolean };
  /** The student's messages no one has read. */
  unread: number;
}
/** GET /notifications → { notifications: Notice[]; unread: number } */
export interface Notice {
  id: number;
  kind: NoticeKind;
  params: NoticeParams;
  /** Page of the app it leads to. */
  link: string;
  created_at: string;
  read: boolean;
}

// --- staff ---------------------------------------------------------------

/** GET /staff/dashboard */
export interface Dashboard {
  /** Applications waiting for our hands, the most urgent first. */
  urgent: AppRow[];
  counts: { waiting: number; late: number; fix: number; at_university: number; accepted: number; requests: number; threads: number; letters: number };
  /** Told to an admin only, who sets everything up. */
  students?: number;
  /** Universities whose data was checked more than 90 days ago. */
  stale: { id: number; name: string; checked_at: string }[];
  /** Closing days in the next 30 days of applications not sent yet, drafts included. */
  closing: { id: number; university: string; slug: string; student: string; status: Status; send_by: string | null; close_on: string; close_sure: boolean }[];
  /** Last twelve months. */
  results: { month: string; sent: number; accepted: number; rejected: number }[];
}
/** GET /staff/students?q=&page= */
export interface StudentRow extends Person {
  email: string;
  phone: string;
  percent: number;
  manager: Person | null;
  applications: number;
  /** The status that needs attention soonest. */
  status: Status | null;
  created_at: string;
  seen_at: string | null;
}
/** GET /staff/students/:id */
export interface StudentDetail extends StudentRow {
  lang: Lang;
  email_verified: boolean;
  profile: Profile;
  missing: string[];
  problems: Record<string, ProblemCode>;
  documents: DocInfo[];
  apps: AppRow[];
  inbox: string | null;
}
/**
 * POST /admin/team answers { id, link } and PATCH /admin/team/:id { ok, link? }: with the link
 * the colleague chooses a password. It is shown to the admin once, to be handed over.
 */
export interface TeamMember extends Person {
  email: string;
  role: Role;
  active: boolean;
  applications: number;
  seen_at: string | null;
}
export interface LogRow {
  id: number;
  at: string;
  by: string;
  student: Person | null;
  action: LogAction;
  ref: string;
}
export const LOG_ACTIONS = [
  'file', 'doc_add', 'doc_delete', 'profile', 'portal_password', 'review', 'status', 'take', 'reset_link', 'role', 'settings', 'catalog', 'erase', 'login_failed', 'export',
] as const;
export type LogAction = (typeof LOG_ACTIONS)[number];

/** GET/PUT /admin/settings */
export interface Settings {
  org: Org;
  rules: Rules;
  rates: Rates;
  rates_on: string;
  /** Rates are renewed every day from the Central Bank of Uzbekistan. */
  rates_auto: boolean;
}
/**
 * GET /admin/connections: what is switched on, never the secrets themselves. Mail and the sign-in with Google
 * are connected in the app: PUT /admin/connections/mail { user, password } (a Gmail address and its "app
 * password") or { key, from } (Resend, with a domain of one's own), PUT /admin/connections/google { id, secret }.
 * The server first tries them, for mail with a test letter to the admin, and keeps only what works.
 * DELETE takes off what was connected here (`own`), not what stands in Cloudflare.
 */
export interface Connections {
  files: { on: boolean; store: 'd1' | 'r2'; used_mb: number; limit_mb: number };
  google: { on: boolean; own: boolean; callback: string };
  /**
   * `via`: 'gmail' needs no domain, the other two do. `full`: the mails a day that people ask for themselves
   * (to prove an address, for a new password) are used up; others go on.
   */
  mail: { on: boolean; own: boolean; via: 'resend' | 'cloudflare' | 'gmail' | ''; from: string; queued: number; failed: number; full: boolean };
  inbox: { on: boolean; domain: string };
  push: { on: boolean; devices: number };
  /** When the hourly job last ran. */
  job_at: string | null;
}
