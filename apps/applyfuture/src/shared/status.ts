// Where an application is, who sends it, whose turn it is, and the way to the answer.
import type { University } from './catalog.ts';
import type { Names } from './names.ts';

export const STATUSES = {
  draft: ['Qoralama', 'Черновик', 'Draft'],
  submitted: ['Tekshiruvda', 'На проверке', 'Being checked'],
  fix: ['Tuzatish kerak', 'Нужно исправить', 'Needs a fix'],
  preparing: ['Topshirishga tayyor', 'Готово к подаче', 'Ready to submit'],
  sent: ['Universitetga topshirildi', 'Подано в университет', 'Submitted to the university'],
  mailed: ['Asl hujjatlar pochtada', 'Оригиналы в пути', 'Originals in the post'],
  review: ["Universitet ko'rib chiqmoqda", 'Университет рассматривает', 'Under review'],
  interview: ['Suhbat', 'Собеседование', 'Interview'],
  waitlist: ["Kutish ro'yxatida", 'В листе ожидания', 'On the waiting list'],
  accepted: ['Qabul qilindi', 'Место предложено', 'Admitted'],
  enrolled: ["O'rin tasdiqlandi", 'Место подтверждено', 'Place confirmed'],
  declined: ['Taklifdan voz kechildi', 'Предложение отклонено', 'Offer declined'],
  rejected: ['Rad etildi', 'Отказ', 'Not admitted'],
  withdrawn: ['Bekor qilindi', 'Отозвано', 'Withdrawn'],
} as const satisfies Record<string, Names>;
export type Status = keyof typeof STATUSES;

const DECISIONS: Status[] = ['accepted', 'rejected', 'waitlist'];
export const isDecision = (s: Status) => DECISIONS.includes(s);

/** The usual moves of our staff. Anything else needs a note and is marked in the history. */
export const TRANSITIONS: Record<Status, Status[]> = {
  draft: [],
  submitted: ['preparing', 'fix', 'sent', 'withdrawn'],
  fix: ['fix', 'submitted', 'preparing', 'withdrawn'], // one thing more is asked for
  preparing: ['sent', 'fix', 'withdrawn'],
  sent: ['mailed', 'review', 'interview', ...DECISIONS, 'fix', 'withdrawn'],
  mailed: ['review', 'interview', ...DECISIONS, 'fix', 'withdrawn'],
  review: ['interview', ...DECISIONS, 'fix', 'withdrawn'],
  interview: ['review', ...DECISIONS, 'withdrawn'],
  waitlist: ['accepted', 'rejected', 'withdrawn'],
  accepted: ['enrolled', 'declined'],
  enrolled: [],
  declined: [],
  rejected: [],
  withdrawn: [],
};
export const canMove = (from: Status, to: Status) => TRANSITIONS[from].includes(to);

/** Closed for good. */
export const FINAL: Status[] = ['enrolled', 'declined', 'rejected', 'withdrawn'];
export const isFinal = (s: Status) => FINAL.includes(s);

/**
 * Who hands the application in: we only to a partner; everywhere else the student, on the university's own site,
 * and they write down here what it answers. An application from before anybody wrote that down has no `submit`.
 */
export type Sender = 'student' | 'us';
export const senderOf = (submit: University['submit'] = 'portal'): Sender => (submit === 'portal' ? 'student' : 'us');

export type Turn = 'student' | 'staff' | 'university' | 'nobody';
export function turnOf(s: Status, sender: Sender): Turn {
  if (s === 'preparing') return sender === 'student' ? 'student' : 'staff';
  if (s === 'draft' || s === 'fix' || s === 'interview' || s === 'accepted') return 'student';
  if (s === 'submitted') return 'staff';
  if (isFinal(s)) return 'nobody';
  return 'university';
}

/** What a student can write down about an application of their own hand. */
export const MARKS = ['sent', 'mailed', 'review', 'fix', 'interview', 'waitlist', 'accepted', 'rejected'] as const satisfies Status[];
export type Mark = (typeof MARKS)[number];
/** `sent`: the university has had it, so a `fix` is something it asks for. What has an ending of its own is not marked over. */
export function marksFrom(s: Status, sent: boolean): readonly Mark[] {
  if (s === 'enrolled' || s === 'declined' || s === 'withdrawn') return [];
  return sent || !['draft', 'submitted', 'fix', 'preparing'].includes(s) ? MARKS : ['sent'];
}

/**
 * Where a first «sent» of the student's own came from, while nothing has happened since: a wrong one goes back there. Not
 * always to «preparing»: what we have never checked would count as checked. `steps`: its statuses, the oldest first.
 */
export function beforeSent(steps: { status: Status | null; by: number | null }[], student: number): Status | null {
  const now = steps.at(-1);
  if (now?.status !== 'sent' || now.by !== student) return null;
  const old = steps.slice(0, -1).map((s) => s.status ?? 'draft');
  // The university asks for something more only once it has been sent.
  const from = old.filter((s) => s !== 'fix').at(-1) ?? 'draft';
  return from === 'draft' || from === 'submitted' || from === 'preparing' ? old.at(-1) ?? 'draft' : null;
}

/** Our staff say why: with a step out of the order, and where only the student can know it, who submits it and gets the answers. */
export const needsWhy = (from: Status, to: Status, own: boolean, sent: boolean) =>
  !canMove(from, to) || (own && to !== 'fix' && (sent || from === 'preparing' || (MARKS as readonly Status[]).includes(to)));

// --- the line with its stations ------------------------------------------

/** `preparing` is a station only where the student submits it; a partner gets it from us as part of our work. */
export type StationKey = 'draft' | 'submitted' | 'preparing' | 'sent' | 'mailed' | 'review' | 'interview' | 'decision' | 'enrolled';
export interface Station {
  key: StationKey;
  /** The status whose name stands at this station. */
  status: Status | 'decision';
  state: 'done' | 'now' | 'next';
  tone: 'plain' | 'ok' | 'bad' | 'warn' | 'off';
  /** When it was reached, or once it is behind, when it was over (a server timestamp). */
  at?: string;
  /** When it is expected: a day, or the hour of the interview. */
  due?: string;
  /** The university has not announced that day yet. */
  about?: true;
}

export interface LineInput {
  status: Status;
  sender: Sender;
  /** When each status was last reached. */
  dates: Partial<Record<Status, string>>;
  /** Papers go to the university by post. */
  originals: boolean;
  interview: 'yes' | 'maybe' | 'no' | '';
  /** The university's last day, and whether it is announced. */
  close_on: string | null;
  close_sure: boolean;
  check_due: string | null;
  send_due: string | null;
  /** Expected day of the university's answer. */
  expected: string | null;
  interview_at: string | null;
}

const PLACE: Record<Status, StationKey> = {
  draft: 'draft', submitted: 'submitted', fix: 'submitted', preparing: 'submitted', sent: 'sent', mailed: 'mailed', review: 'review',
  interview: 'interview', waitlist: 'decision', accepted: 'decision', rejected: 'decision', withdrawn: 'decision', enrolled: 'enrolled', declined: 'enrolled',
};
const TONE: Partial<Record<Status, Station['tone']>> = {
  fix: 'warn', waitlist: 'warn', accepted: 'ok', enrolled: 'ok', rejected: 'bad', declined: 'off', withdrawn: 'off',
};

/** What is behind is named by its end, «Checked» or «Interview held», and bears the day of that. */
const endOf = (key: StationKey, { status, dates, interview_at }: LineInput) =>
  key === 'draft' ? (dates.submitted ?? dates.sent)
  : key === 'submitted' ? (dates.preparing ?? dates.sent)
  : key === 'review' ? (dates.interview ?? dates[status === 'enrolled' || status === 'declined' ? 'accepted' : status])
  : key === 'interview' ? interview_at
  : dates[key === 'decision' ? 'accepted' : key];

export function stations(a: LineInput): Station[] {
  const { status, dates } = a;
  const own = a.sender === 'student';
  let here = own && status === 'preparing' ? 'preparing' : PLACE[status];
  // The university itself asked for something more, and nobody has passed it on yet.
  if ((here === 'submitted' || here === 'preparing') && dates.sent) here = 'review';

  let keys: StationKey[] = ['draft', 'submitted', ...(own ? (['preparing'] as const) : []), 'sent'];
  if (a.originals || dates.mailed || status === 'mailed') keys.push('mailed');
  keys.push('review');
  if (a.interview === 'yes' || dates.interview || status === 'interview') keys.push('interview');
  keys.push('decision');
  if (['accepted', 'enrolled', 'declined'].includes(status)) keys.push('enrolled');
  // A withdrawn application shows only the way it really went.
  if (status === 'withdrawn') keys = keys.filter((k) => k === 'draft' || k === 'decision' || !!dates[k as Status]);

  // Nobody posted anything, there was no interview after all, or the student did not wait for our check: what was passed over is not shown as done.
  const at = keys.indexOf(here);
  const maybe: StationKey[] = own ? ['submitted', 'preparing', 'mailed', 'interview'] : ['mailed', 'interview'];
  const been = (k: StationKey) => !!dates[k === 'submitted' && status !== 'withdrawn' ? 'preparing' : (k as Status)];
  keys = keys.filter((k, i) => i >= at || !maybe.includes(k) || been(k));
  const now = keys.indexOf(here);
  const line = keys.map((key, i): Station => {
    const state = i < now ? 'done' : i === now ? 'now' : 'next';
    const st: Station['status'] = state === 'now' ? status : key === 'decision' ? (state === 'done' && dates.accepted ? 'accepted' : 'decision') : (key as Status);
    // Where it was taken back nothing came to its end.
    const over = state === 'done' && !(status === 'withdrawn' && i === now - 1);
    const at = state === 'next' || st === 'decision' ? undefined : over ? endOf(key, a) : dates[st];
    const due =
      state === 'done' ? undefined
      : key === 'submitted' ? (status === 'preparing' ? a.send_due : status === 'fix' ? null : a.check_due)
      : key === 'preparing' ? a.close_on
      : key === 'sent' ? (state === 'next' && status !== 'fix' ? a.send_due : null) // counted anew when it is sent again
      : key === 'interview' ? a.interview_at
      : key === 'review' ? (state !== 'now' || status === 'fix' ? null : status === 'preparing' ? a.send_due : status === 'submitted' ? a.check_due : a.expected)
      : key === 'decision' ? (state === 'next' || status === 'waitlist' ? a.expected : null)
      : null;
    return { key, status: st, state, tone: state === 'now' ? (TONE[status] ?? 'plain') : 'plain', ...(at ? { at } : {}), ...(due ? { due } : {}), ...(due && key === 'preparing' && !a.close_sure ? { about: true } : {}) };
  });
  // Some of the way is gone twice when it comes back, or marked late: only days that follow one another are told, and always the one on which it was sent.
  let later = '9999';
  for (const s of line.slice(0, now + 1).reverse()) {
    if (s.key !== 'sent' && s.at && s.at.slice(0, 10) > later) delete s.at;
    later = s.at?.slice(0, 10) ?? later;
  }
  return line;
}
