// The words of every notification: the same in the app, in the mail and on the
// phone's lock screen. Uzbek is typed with plain apostrophes and set by uzText.
import { daysBetween } from './dates.ts';
import { DOC_TYPES, LANGS, nameOf, uzText, type DocType, type Lang, type Names } from './names.ts';
import { STATUSES, type Status } from './status.ts';

export interface NoticeParams {
  uni?: string;
  status?: Status;
  note?: string;
  doc?: DocType;
  reason?: string;
  /** 'YYYY-MM-DD' */
  date?: string;
  days?: number;
  at?: string;
  place?: string;
  subject?: string;
  name?: string;
  student?: string;
  text?: string;
  count?: number;
  /** Start of studies, 'YYYY-MM'. */
  term?: string;
}

const MONTHS: Record<Lang, string[]> = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
/** 'yanvar' … 'dekabr' */
export const monthNames = (lang: Lang) => MONTHS_ALONE[lang];
const MONTHS_ALONE: Record<Lang, string[]> = {
  ...MONTHS,
  // Russian months stand in another form next to a day.
  ru: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
};
/**
 * 2027-05-21 → "2027-yil 21-may" / "21 мая 2027" / "21 May 2027". Given `today`, a day
 * nobody can mistake (up to ten months ahead, four behind) is written without its year.
 */
export function dayText(day: string | null | undefined, lang: Lang, today = ''): string {
  if (!day || !/^\d{4}-\d{2}/.test(day)) return '';
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  const away = today && d ? daysBetween(today, day.slice(0, 10)) : Infinity;
  const near = away > -120 && away < 300;
  const month = (d ? MONTHS : MONTHS_ALONE)[lang][m - 1];
  if (lang === 'uz') return `${near ? '' : `${y}-yil `}${d ? `${d}-` : ''}${month}`;
  return `${d ? `${d} ` : ''}${month}${near ? '' : ` ${y}`}`;
}

/** Russian counting: 1 день, 2 дня, 5 дней. */
export const ruCount = (n: number, one: string, few: string, many: string) => {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
};
export const daysText = (n: number, lang: Lang) =>
  lang === 'uz' ? `${n} kun` : lang === 'ru' ? `${n} ${ruCount(n, 'день', 'дня', 'дней')}` : `${n} ${n === 1 ? 'day' : 'days'}`;

type Line = (p: Required<NoticeParams> & { docName: string; dateText: string; daysText: string; statusText: string; atText: string; termText: string }) => string;
type Texts = { title: readonly [Line, Line, Line]; body: readonly [Line, Line, Line] };
const t = (uz: Line, ru: Line, en: Line) => [uz, ru, en] as const;

/** What a new status means for the student, in one sentence. */
const STATUS_BODY: Record<Status, Names> = {
  draft: ['', '', ''],
  submitted: ['Hujjatlaringiz qabul qilindi va tekshirilmoqda.', 'Документы получены, мы их проверяем.', 'We have your documents and are checking them.'],
  fix: ["Arizada tuzatish kerak bo'lgan joy bor. Ochib ko'ring.", 'В заявке нужно кое-что исправить. Откройте её.', 'Something in the application needs a fix. Open it to see what.'],
  preparing: ["Hujjatlar joyida. Arizani universitetga topshirishga tayyorlayapmiz.", 'Документы в порядке. Готовим заявку к подаче.', 'Your documents are fine. We are preparing the submission.'],
  sent: ['Arizangiz universitetga topshirildi. Endi javobini kutamiz.', 'Заявка подана в университет. Ждём ответа.', 'Your application is with the university. Now we wait for the answer.'],
  mailed: ["Asl hujjatlaringiz universitetga pochta orqali jo'natildi.", 'Оригиналы документов отправлены в университет почтой.', 'Your original documents are on their way to the university.'],
  review: ["Universitet arizangizni ko'rib chiqmoqda.", 'Университет рассматривает вашу заявку.', 'The university is reviewing your application.'],
  interview: ['Universitet sizni suhbatga taklif qildi.', 'Университет приглашает вас на собеседование.', 'The university has invited you to an interview.'],
  waitlist: ["Siz kutish ro'yxatidasiz. O'rin bo'shasa, xabar beramiz.", 'Вы в листе ожидания. Сообщим, если появится место.', 'You are on the waiting list. We will tell you if a place opens.'],
  accepted: ['Tabriklaymiz, siz qabul qilindingiz!', 'Поздравляем, вы приняты!', 'Congratulations, you are admitted!'],
  enrolled: ["O'rningiz tasdiqlandi.", 'Ваше место подтверждено.', 'Your place is confirmed.'],
  declined: ['Siz taklifni rad etdingiz.', 'Вы отказались от предложения.', 'You declined the offer.'],
  rejected: ['Universitet bu safar rad javobini berdi.', 'Университет ответил отказом.', 'The university did not admit you this time.'],
  withdrawn: ['Ariza bekor qilindi.', 'Заявка отозвана.', 'The application was withdrawn.'],
};

const TEXTS = {
  status: {
    title: t((p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`),
    body: t(
      (p) => [STATUS_BODY[p.status][0], p.at && `${p.atText} (Toshkent vaqti).`, p.note].filter(Boolean).join(' '),
      (p) => [STATUS_BODY[p.status][1], p.at && `${p.atText} (по Ташкенту).`, p.note].filter(Boolean).join(' '),
      (p) => [STATUS_BODY[p.status][2], p.at && `${p.atText} (Tashkent time).`, p.note].filter(Boolean).join(' '),
    ),
  },
  note: {
    title: t((p) => `${p.uni}: yangi izoh`, (p) => `${p.uni}: новая заметка`, (p) => `${p.uni}: a new note`),
    body: t((p) => p.note, (p) => p.note, (p) => p.note),
  },
  doc_rejected: {
    title: t((p) => `Hujjatni almashtiring: ${p.docName}`, (p) => `Замените документ: ${p.docName}`, (p) => `Replace a document: ${p.docName}`),
    body: t((p) => p.reason, (p) => p.reason, (p) => p.reason),
  },
  doc_expiring: {
    title: t((p) => `Muddati tugayapti: ${p.docName}`, (p) => `Истекает срок: ${p.docName}`, (p) => `About to expire: ${p.docName}`),
    body: t(
      (p) => `Hujjat ${p.dateText} kunigacha amal qiladi. Yangisini oldindan tayyorlang.`,
      (p) => `Документ действует до ${p.dateText}. Подготовьте новый заранее.`,
      (p) => `It is valid until ${p.dateText}. Prepare a new one in advance.`,
    ),
  },
  deadline: {
    title: t(
      (p) => (p.days ? `${p.uni}: yuborishga ${p.daysText} qoldi` : `${p.uni}: yuborish uchun oxirgi kun bugun`),
      (p) => (p.days ? `${p.uni}: на отправку ${p.daysText}` : `${p.uni}: сегодня последний день отправки`),
      (p) => (p.days ? `${p.uni}: ${p.daysText} left to send` : `${p.uni}: today is the last day to send`),
    ),
    body: t(
      (p) => `Arizani bizga ${p.dateText} kunigacha yuboring, shunda universitetga vaqtida topshiramiz.`,
      (p) => `Отправьте нам заявку до ${p.dateText}, чтобы мы успели подать её в университет.`,
      (p) => `Send us the application by ${p.dateText} so that we can submit it in time.`,
    ),
  },
  intake: {
    title: t((p) => `${p.uni}: keyingi qabul`, (p) => `${p.uni}: следующий набор`, (p) => `${p.uni}: the next intake`),
    body: t(
      (p) => `Arizangiz ${p.termText} oyida boshlanadigan o'qishga o'tkazildi. ${p.date ? `Uni bizga ${p.dateText} kunigacha yuboring.` : "Qabul muddati hali e'lon qilinmagan, hujjatlarni tayyorlab turing."}`,
      (p) => `Заявка перенесена на набор с началом учёбы: ${p.termText}. ${p.date ? `Отправьте её нам до ${p.dateText}.` : 'Срок приёма ещё не объявлен, пока готовьте документы.'}`,
      (p) => `Your application now aims for studies starting in ${p.termText}. ${p.date ? `Send it to us by ${p.dateText}.` : 'The closing day is not announced yet; get your documents ready meanwhile.'}`,
    ),
  },
  interview: {
    title: t((p) => `${p.uni}: suhbat yaqin`, (p) => `${p.uni}: скоро собеседование`, (p) => `${p.uni}: interview coming up`),
    body: t(
      (p) => [`${p.atText} (Toshkent vaqti).`, p.place].filter(Boolean).join(' '),
      (p) => [`${p.atText} (по Ташкенту).`, p.place].filter(Boolean).join(' '),
      (p) => [`${p.atText} (Tashkent time).`, p.place].filter(Boolean).join(' '),
    ),
  },
  offer: {
    title: t(
      (p) => (p.days ? `${p.uni}: javob berishga ${p.daysText} qoldi` : `${p.uni}: javob berish uchun oxirgi kun bugun`),
      (p) => (p.days ? `${p.uni}: на ответ ${p.daysText}` : `${p.uni}: сегодня последний день для ответа`),
      (p) => (p.days ? `${p.uni}: ${p.daysText} left to answer` : `${p.uni}: today is the last day to answer`),
    ),
    body: t(
      (p) => `O'rningizni ${p.dateText} kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin.`,
      (p) => `Подтвердите место до ${p.dateText}, иначе его могут отдать другому.`,
      (p) => `Confirm your place by ${p.dateText}, or it may go to someone else.`,
    ),
  },
  letter: {
    title: t((p) => `${p.uni || 'Universitet'}: xat keldi`, (p) => `${p.uni || 'Университет'}: пришло письмо`, (p) => `${p.uni || 'University'}: a letter has arrived`),
    body: t((p) => p.subject, (p) => p.subject, (p) => p.subject),
  },
  message: {
    title: t((p) => p.name, (p) => p.name, (p) => p.name),
    body: t((p) => p.text, (p) => p.text, (p) => p.text),
  },
  request: {
    title: t((p) => `So'rovingizga javob: ${p.name}`, (p) => `Ответ на запрос: ${p.name}`, (p) => `About your request: ${p.name}`),
    body: t((p) => p.text, (p) => p.text, (p) => p.text),
  },
  // For our staff.
  new_application: {
    title: t((p) => `Yangi ariza: ${p.uni}`, (p) => `Новая заявка: ${p.uni}`, (p) => `New application: ${p.uni}`),
    body: t((p) => p.student, (p) => p.student, (p) => p.student),
  },
  fixed: {
    title: t((p) => `Tuzatib yuborildi: ${p.uni}`, (p) => `Исправлено: ${p.uni}`, (p) => `Fixed and sent back: ${p.uni}`),
    body: t((p) => p.student, (p) => p.student, (p) => p.student),
  },
  student_step: {
    title: t((p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`),
    body: t((p) => p.student, (p) => p.student, (p) => p.student),
  },
  new_letter: {
    title: t((p) => `Universitet xati: ${p.student}`, (p) => `Письмо университета: ${p.student}`, (p) => `University letter: ${p.student}`),
    body: t((p) => p.subject, (p) => p.subject, (p) => p.subject),
  },
  new_request: {
    title: t((p) => `Universitet so'raldi: ${p.name}`, (p) => `Просят университет: ${p.name}`, (p) => `University requested: ${p.name}`),
    body: t((p) => p.student, (p) => p.student, (p) => p.student),
  },
  overdue: {
    title: t((p) => `Muddati o'tgan ishlar: ${p.count}`, (p) => `Просроченные дела: ${p.count}`, (p) => `Overdue work: ${p.count}`),
    body: t(
      () => "Tekshirish yoki topshirish muddati o'tgan arizalar bor.",
      () => 'Есть заявки с истёкшим сроком проверки или подачи.',
      () => 'Some applications are past their checking or submission day.',
    ),
  },
} as const satisfies Record<string, Texts>;
export type NoticeKind = keyof typeof TEXTS;
export const NOTICE_KINDS = Object.keys(TEXTS) as NoticeKind[];

/** "2027-yil 10-yanvar, 14:00" in Tashkent time. */
export function momentText(at: string | null | undefined, lang: Lang, today = '') {
  if (!at) return '';
  const ms = Date.parse(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`);
  if (Number.isNaN(ms)) return '';
  const local = new Date(ms + 5 * 3600_000).toISOString();
  return `${dayText(local, lang, today)}, ${local.slice(11, 16)}`;
}

export function noticeText(kind: NoticeKind, params: NoticeParams, lang: Lang): { title: string; body: string } {
  const i = LANGS.indexOf(lang);
  const p = {
    uni: '', note: '', reason: '', date: '', days: 0, at: '', place: '', subject: '', name: '', student: '', text: '', count: 0, term: '', ...params,
    status: params.status ?? 'draft', doc: params.doc ?? 'other',
    docName: nameOf(DOC_TYPES[params.doc ?? 'other'].names, lang),
    dateText: dayText(params.date, lang),
    daysText: daysText(params.days ?? 0, lang),
    statusText: nameOf(STATUSES[params.status ?? 'draft'], lang),
    atText: momentText(params.at, lang),
    termText: dayText(params.term, lang),
  };
  const set = TEXTS[kind];
  const out = { title: set.title[i](p), body: set.body[i](p) };
  return lang === 'uz' ? { title: uzText(out.title), body: uzText(out.body) } : out;
}
