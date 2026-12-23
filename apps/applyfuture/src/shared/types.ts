// The contract between the server and the screens: every answer of /api, by name.
// Dates are 'YYYY-MM-DD', moments are UTC 'YYYY-MM-DD HH:MM:SS' as SQLite writes them.
import type { applicationFee, CountryInfo, INSTITUTION_TYPES, Program, Source, SUBMITS, University } from './catalog.ts';
import type { DocLike, DocStatus, Item, Part } from './checklist.ts';
import type { FactRow, FactTable } from './facts.ts';
import type { FactState, RawRecord } from './publish.ts';
import type { Rates, Rules } from './rounds.ts';
import type { Country, Currency, DocType, Lang, Level, Text3 } from './names.ts';
import type { NoticeKind, NoticeParams } from './notify.ts';
import type { ProblemCode, Profile } from './profile.ts';
import type { Mark, Station, Status, Turn } from './status.ts';

export const ROLES = ['student', 'staff', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** The version of the privacy text a student agrees to; a new text means asking again. */
export const CONSENT_VERSION = '2026-12-23';

// --- account -------------------------------------------------------------

/** When somebody is there to answer, by the clock of Tashkent. `hoursText` says it in words. */
export interface Hours {
  /** 1 is Monday, 7 Sunday; in this order, at least one. */
  days: number[];
  /** 'HH:MM', `from` before `to`. */
  from: string;
  to: string;
}
/** How to reach our office, set by the admin; what is empty is simply not shown. */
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
  /** Only for the phone app, whose screens do not renew themselves: the newest version there is, and the oldest that still works. */
  phone?: { newest: string; oldest: string };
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
/** One institution in the list one types a name into. */
export type Place = Pick<University, 'slug' | 'name' | 'name_local' | 'aliases' | 'city' | 'country' | 'kind' | 'type'> & { id: number };
/** GET /catalog: what there is. The institutions of one country come with GET /catalog/:country. */
export interface CatalogHead {
  version: string;
  countries: CountryInfo[];
  places: Place[];
  rates: Rates;
  /** Day the exchange rates are from. */
  rates_on: string;
  rules: Rules;
}
/** GET /catalog/:country/:slug, with everything there is to say about it. */
export interface CatalogOne {
  version: string;
  university: CatalogUniversity;
}
/** GET /catalog/:country, each as the lists need it (`University.brief`). */
export interface CatalogCountry {
  version: string;
  universities: CatalogUniversity[];
}
/** Both together, as the screens use it. */
export interface Catalog extends CatalogHead {
  universities: CatalogUniversity[];
}
/** What a report says is wrong. */
export const REPORT_PARTS = ['language', 'price', 'dates', 'papers', 'requirements', 'link', 'other'] as const;
export type ReportPart = (typeof REPORT_PARTS)[number];
/** POST /catalog/reports, for guests too: "something is wrong here". Answers { ok }. */
export interface NewReport {
  /** The institution's slug. */
  university: string;
  /** The programme's code; '' – about the institution. */
  program: string;
  part: ReportPart;
  text: string;
}
/*
 * GET /catalog/notify → { countries }: those whose opening the student wants to hear of.
 * PUT and DELETE /catalog/notify/:country.
 */

// --- the data desk: /data, for our staff ----------------------------------
//
// Everybody of our staff is a moderator: they may add, change and confirm facts. Publishing, hiding and
// deleting an institution and everything about countries is for the admin.

/** GET /data */
export interface DataDesk {
  countries: DataCountry[];
  /** Rows that wait for a first look; that were compared more than five months ago, or are out of date; reports without an answer. */
  queue: { drafts: number; old: number; reports: number };
}
export interface DataCountry {
  code: Country;
  name: { uz: string; ru: string; en: string };
  currency: Currency;
  zone: string;
  /** The order in which countries are filled. */
  wave: number;
  /** open – students search it; soon – they see that it is coming; hidden – they see nothing of it. */
  state: 'soon' | 'open' | 'hidden';
  /** The official list of recognised institutions, and how many are on it. */
  list: { name: string; url: string; count: number | null; at: string | null };
  /** Entered here, whatever their state / published / really seen by students / with everything compared, only not published yet. */
  institutions: number;
  published: number;
  active: number;
  ready: number;
  /** Programmes entered, and those whose own row is confirmed. */
  programs: number;
  confirmed: number;
  /** Rows that wait to be compared; those a program has checked are not among them. */
  drafts: number;
  /** Students who want to be told when it opens. */
  watching: number;
  updated_at: string;
}
/** GET /data/institutions?country=KR → { institutions } */
export interface DataPlace {
  id: number;
  /** Grows with every change of any of its rows. */
  rev: number;
  slug: string;
  name: string;
  name_local: string;
  country: Country;
  city: string;
  kind: 'public' | 'private' | '';
  type: (typeof INSTITUTION_TYPES)[number];
  aliases: string[];
  demo: boolean;
  state: 'draft' | 'published' | 'hidden';
  /** Students see it: published, its country open, its recognition confirmed and not run out. */
  active: boolean;
  /** Its recognition is confirmed and has not run out: without it nothing can be published. */
  recognised: boolean;
  programs: number;
  confirmed: number;
  /** Rows of facts: that wait / that are confirmed or known not to be said / that are out of date or will be within a month. */
  drafts: number;
  checked: number;
  old: number;
  reports: number;
  /** The day of the oldest check among what students see. */
  checked_at: string | null;
}
export interface DataSource extends Source {
  id: number;
  language: string | null;
  /** The day the drafts were taken from it. */
  seen_at: string | null;
  /** When I opened it last, if that was within the last day (a moment, UTC): only then may I confirm facts from it. */
  opened_at: string | null;
}
/** One row of a table of facts. `row` holds its fields (shared/facts.ts). */
export interface DataFact {
  table: FactTable;
  id: number;
  row: FactRow;
  source_id: number | null;
  state: FactState;
  checked_at: string | null;
  checked_by: string | null;
  /** A program has compared it with its page, no person: `checked_by` is empty then. Somebody may still confirm it. */
  auto: boolean;
  drafted_by: 'ai' | 'staff' | 'institution';
  /** The confirmed row this draft would take the place of. */
  replaces_id: number | null;
  updated_at: string;
}
export interface DataProgram extends DataFact {
  facts: DataFact[];
}
/** GET /data/institutions/:id */
export interface DataInstitution {
  place: DataPlace;
  website: string;
  qs_rank: number | null;
  qs_url: string | null;
  about: Text3 | null;
  submit: (typeof SUBMITS)[number];
  published_at: string | null;
  updated_at: string;
  /** Applications of students hold on to it: then it can be hidden, not deleted. */
  applications: number;
  sources: DataSource[];
  accreditations: DataFact[];
  programs: DataProgram[];
  reports: DataReport[];
  /** What students see of it now (or would, once it is published): drafts are not in it. */
  shown: University;
  /** What keeps it from being published or seen: 'accreditation', 'programs' (none confirmed), 'country' (not open). */
  blocks: ('accreditation' | 'programs' | 'country')[];
}
/** GET /data/institutions/:id/rows: the bare rows of the database, for «See it as a student». */
export interface DataRows extends RawRecord {
  rev: number;
}
/** GET /data/countries/:code */
export interface DataCountryDetail {
  country: DataCountry;
  visa: DataFact[];
  sources: DataSource[];
}
/** What a change of facts is about; `was` is `updated_at` as the page showed it. */
export interface FactRef {
  table: FactTable;
  id: number;
  was: string;
}
/**
 * POST /data/confirm { facts: FactRef[] }, at most fifty of one institution or country: "I have opened the page, and it says so".
 * POST /data/outdate the same: the page has changed, and nobody has looked yet at what it says now.
 */
export interface FactsDone {
  done: number;
  /**
   * changed – somebody was quicker; not_opened – I have not opened its source within the last day; source – none is named, or it is
   * nobody's official page; register – that a place is recognised is only taken from a register; wrong – something in the row cannot be as it is; gone – it is not there any more.
   */
  refused: { table: FactTable; id: number; why: 'changed' | 'not_opened' | 'source' | 'register' | 'wrong' | 'gone' }[];
}
/** GET /data/queue?kind=drafts|old&country= → { groups }: what waits, by the page it is to be compared with; of twenty institutions at a time, those with the oldest checks first. */
export interface DataGroup {
  institution: { id: number; slug: string; name: string; country: Country } | null;
  country: Country;
  source: { id: number; url: string; title: string; kind: Source['kind'] } | null;
  rows: number;
  /** The oldest check among them; null – never looked at. */
  checked_at: string | null;
}
/** GET /data/reports?state=open|done&page= → { reports, more }; POST /data/reports/:id { state: 'fixed' | 'right', answer }. */
export interface DataReport {
  id: number;
  institution: { id: number; slug: string; name: string };
  program: string;
  /** null: it is about the whole institution, or the programme was deleted later. */
  program_name: Text3 | null;
  part: ReportPart;
  text: string;
  /** null: a guest. */
  student: string | null;
  state: 'open' | 'fixed' | 'right';
  answer: string;
  answered_at: string | null;
  answered_by: string | null;
  created_at: string;
}
export const DATA_ACTIONS = ['open', 'create', 'edit', 'confirm', 'unknown', 'outdate', 'delete', 'publish', 'hide', 'import', 'answer'] as const;
/** GET /data/log?institution=&country=&before= → { lines, more } */
/**
 * What a program did stands in one line about the whole institution (or country): `by` null, and `note` is JSON.
 * confirm { by: 'program', rows, left, checked_at } – so many rows checked, so many left as drafts; outdate { by: 'program', rows } – they
 * are drafts again; publish and hide { by: 'program' }.
 */
export interface DataLine {
  id: number;
  at: string;
  by: string | null;
  action: (typeof DATA_ACTIONS)[number];
  table: FactTable | 'institutions' | 'countries' | 'sources' | 'reports';
  row_id: number | null;
  country: Country | null;
  /** null – it is about the country, or the institution was deleted later. */
  institution: { id: number; name: string } | null;
  /** The name of the programme a fact is about, while it is there. */
  program: Text3 | null;
  source: { url: string; title: string } | null;
  before: FactRow | null;
  after: FactRow | null;
  note: string;
}
/*
 * The rest of the desk:
 * POST /data/institutions (fields of INSTITUTION_FIELDS) → { id }; PATCH /data/institutions/:id { was, …fields }
 * POST /data/institutions/:id/state { state: 'published' | 'hidden' } (admin); DELETE /data/institutions/:id (admin)
 * POST /data/sources { institution | country, url, title, kind, language } → { id }; PATCH /data/sources/:id { was: the DataSource one has seen, …fields }; DELETE /data/sources/:id
 * POST /data/sources/:id/open → { opened_at }
 * POST /data/facts/:table { parent (number of the programme or institution, code of the country), source_id, row } → { id }
 * PUT /data/facts/:table/:id { was, source_id, row } → { id }: a draft is changed, beside anything else a draft is put that may take its place
 * DELETE /data/facts/:table/:id { was }
 * POST /data/countries (admin), PATCH /data/countries/:code { was, state, wave, name_en, name_uz, name_ru, currency, zone, list_name, list_url, list_count } (admin)
 * POST /data/import { file, by: 'ai' | 'staff' } → DataImport; GET /data/institutions/:id/file → the same kind of file
 */
/** What came of a draft file (shared/facts.ts `readDraft`). With `problems` nothing was written. */
export interface DataImport {
  id: number | null;
  slug: string;
  problems: string[];
  /**
   * Rows put in as drafts / that say something else than what was there: beside it (these are drafts put in, too), or in the
   * place of what an older file had said / that were there already / left alone, because a colleague has changed or deleted them.
   */
  added: number;
  changed: number;
  same: number;
  kept: number;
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
  /** Staff only. `lang`: the one the student reads the app in, and the answer. */
  student?: { id: number; name: string; lang: Lang };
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
  /** How an application gets there, see `senderOf` in shared/status.ts: live for a draft, as of the sending for the rest. */
  submit: University['submit'];
}
export interface AppRow {
  id: number;
  status: Status;
  turn: Turn;
  university: UniBrief;
  program: { code: string; level: Level; name: Text3; /** How one applies: on a site, by e-mail or by post. '': nobody has found out yet. */ method: Program['method'] };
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
  /** Of one that came back: the first of its documents that was sent back and has not been replaced. */
  back?: Item;
  line: Station[];
  staff: Person | null;
  created_at: string;
  submitted_at: string | null;
  updated_at: string;
  /**
   * It cannot be sent as it is: its programme has left the catalog, its university is not shown for a while, its start no
   * longer takes applications, or it is a draft for a start before the student finishes school (for a master's: university).
   */
  shut?: 'gone' | 'hidden' | 'closed' | 'early';
  /** Staff only. */
  student?: Person;
  /** Staff only: what we have to do by when, and whether that day has passed. Null where nothing is left to us. */
  due?: { what: 'check' | 'send'; on: string; late: boolean } | null;
}

/**
 * Why «Yuborish» does not work yet. `no_intake`: the chosen start is no longer offered;
 * `too_early`: it begins before the student finishes school (for a master's: university).
 * Our own last day (send_by) only warns; the university's closing day stops.
 */
export type SendBlock = 'documents' | 'profile' | 'closed' | 'program_gone' | 'hidden' | 'no_intake' | 'too_early';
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
  /** Students see its university today: only then is there a page about it. */
  listed: boolean;
  website: string;
  items: Item[];
  /** Profile fields still empty, like 'person.passport_no'. */
  missing: string[];
  /** For our staff: fields the student has changed since they pressed «Yuborish». The university may have the old ones. */
  changed: string[];
  /** Empty: the student may press «Yuborish». Only for draft and fix; not for what the student sends on to the university by themselves. */
  blocks: SendBlock[];
  /** Other intakes this draft could move to. */
  intakes: { term: string; close: string | null; sure: boolean }[];
  student_note: string;
  /** The number the university knows it by; '' – nobody has written it down. */
  number: string;
  /** How one applies there, for whoever does it. The closing day: `close_on`, `close_sure`. */
  apply: {
    /** The page for applying; where none is known, the institution's own site. */
    url: string;
    /** What applying costs; an amount of 0: nothing. null: not determined. */
    fee: ReturnType<typeof applicationFee>;
    /** The papers themselves go to the university by post, with the application. */
    originals: boolean;
  };
  /** What the student can write down now by POST /applications/:id/mark. Empty: an application to a partner, or an ended one. */
  marks: Mark[];
  /** Where it goes when the student takes a wrong «sent» back (`to: 'back'`); null: there is nothing to take back, or something has happened since. */
  undo: Status | null;
  post: { courier: string; tracking: string } | null;
  interview_place: string;
  events: AppEvent[];
  letters: Letter[];
  /** Mailbox for this student's letters, when inbound mail is on. */
  inbox: string | null;
}
/** GET /auth/export: all we have of a student, for themselves (server/export.ts). The files are fetched one by one. */
export interface Export {
  profile: Profile;
  documents: { id: number; name: string }[];
  applications: { id: number; papers: { key: string; document_id: number; replaced_at: string | null }[]; steps: { status: Status | null; note: string }[] }[];
  letters: Omit<Letter, 'suggested' | 'handled'>[];
  notifications: { title: string; text: string }[];
  [part: string]: unknown;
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
  /** The status the page showed. When it is another one by now, nothing happens: 409 `changed`. From `fix` to `fix`: one thing more. */
  from?: Status;
  /** Required for `fix`, `rejected` and any unusual step. */
  note?: string;
  /** Whether the student sees the note (default yes). */
  public?: boolean;
  /** With `fix`: documents to add to this application's list. */
  ask?: { type: DocType; note?: string }[];
  number?: string;
  courier?: string;
  tracking?: string;
  expected_on?: string;
  /** A UTC moment. */
  interview_at?: string;
  interview_place?: string;
  offer_until?: string;
}
/** PATCH /applications/:id/work (staff): the same fields without a step, and who keeps it. */
export type WorkChange = Omit<StatusChange, 'status' | 'from' | 'note' | 'public' | 'ask'> & { staff_id?: number | null };
/**
 * POST /applications/:id/mark → { ok: true, status }: the student writes down what they have done at the university
 * themselves, or what it has answered. Only where they submit it (`senderOf`); what is allowed now stands in `marks`.
 */
export interface MarkChange extends Pick<StatusChange, 'number' | 'courier' | 'tracking' | 'interview_at' | 'interview_place' | 'offer_until'> {
  /** The status the page showed. When it is another one by now, nothing happens: 409 `changed`. */
  from: Status;
  /** The same as `from`: only what is written with it is added or put right. 'back': it was not submitted after all, see `undo`. */
  to: Mark | 'back';
  /** With `sent`: when it was submitted, 'YYYY-MM-DD'. Left out: today, or as it was. */
  day?: string;
  /** Their own words; with `fix` they are needed: what the university asks for. */
  note?: string;
}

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
  /** `waiting`, `student` and `at_university` are the lists of the queue. */
  counts: { waiting: number; late: number; student: number; at_university: number; requests: number; threads: number; letters: number };
  /** Told to an admin only, who sets everything up. */
  students?: number;
  /** What waits at the data desk. */
  data: DataDesk['queue'];
  /** Told to an admin only, who alone can publish: a country where universities are ready for it. */
  ready?: { country: Country; n: number };
  /** Closing days in the next 30 days of applications not sent yet, drafts included. `ours`: it is our turn, not the student's. */
  closing: { id: number; university: string; slug: string; student: string; status: Status; ours: boolean; send_by: string | null; close_on: string; close_sure: boolean }[];
  /** Last twelve months. */
  results: { month: string; sent: number; accepted: number; rejected: number }[];
}
/** GET /staff/students?q=&page= */
export interface StudentRow extends Person {
  email: string;
  phone: string;
  percent: number;
  manager: Person | null;
  /** Who of us keeps an application of theirs that is not over yet. */
  staff: Person[];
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
  'file', 'doc_add', 'doc_delete', 'profile', 'review', 'status', 'take', 'reset_link', 'role', 'settings', 'catalog', 'erase', 'login_failed', 'export',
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
