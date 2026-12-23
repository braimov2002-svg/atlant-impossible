// The words of every notification: the same in the app, in the mail and on the
// phone's lock screen. Uzbek is typed with plain apostrophes and set by uzText.
import type { Program, University } from './catalog.ts';
import { daysBetween, tashkentToday } from './dates.ts';
import { DOC_TYPES, LANGS, nameOf, uzText, type DocType, type Lang, type Names } from './names.ts';
import { senderOf, STATUSES, type Status } from './status.ts';
import type { Hours } from './types.ts';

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
  /** 1: our own last day has passed, `date` is the one of the university; where the student submits it, that one has passed too. */
  late?: number;
  /** 1: the university has not announced its day yet, `date` and `days` go by last year. */
  about?: number;
  /** Set where the student submits the application themselves (`senderOf`); 2: on the university's own site. */
  own?: number;
  /** 1: the student has taken their «submitted» back. */
  back?: number;
  /** 1: the programme is still there, only its university is not shown for a while. */
  hidden?: number;
}
/** `own` for an application that has reached `to`; once we have checked it, also by when the student has to submit it. */
export function ownParams(submit: University['submit'] | undefined, method: Program['method'], to: Status, close?: { on: string | null; sure: boolean } | null): NoticeParams {
  if (senderOf(submit) === 'us') return {};
  const over = !!close?.on && close.on < tashkentToday();
  const by = to === 'preparing' && close?.on && (!over || close.sure) ? close.on : null;
  return { own: method === 'portal' ? 2 : 1, ...(by && { date: by, ...(over ? { late: 1 } : close!.sure ? {} : { about: 1 }) }) };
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

const WEEKDAYS: Record<Lang, string[]> = {
  uz: ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'],
  ru: ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};
/** Monday first. */
export const weekdayNames = (lang: Lang) => WEEKDAYS[lang];
/** "Dushanba–shanba, 9:00–18:00"; days that do not follow one another are listed. */
export function hoursText({ days, from, to }: Hours, lang: Lang): string {
  const names = WEEKDAYS[lang];
  const runs: number[][] = [];
  for (const d of days) (runs.at(-1)?.at(-1) === d - 1 ? runs.at(-1)! : (runs.push([]), runs.at(-1)!)).push(d);
  const parts = runs.flatMap((r) => (r.length > 2 ? [`${names[r[0] - 1]}–${names[r.at(-1)! - 1]}`] : r.map((d) => names[d - 1])));
  const when = days.length === 7 ? { uz: 'har kuni', ru: 'ежедневно', en: 'every day' }[lang] : parts.join(', ');
  const clock = (x: string) => x.replace(/^0/, '');
  return `${when[0].toUpperCase()}${when.slice(1)}, ${clock(from)}–${clock(to)}`;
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
  submitted: ['Hujjatlaringiz bizga yetib keldi, ularni tekshiryapmiz.', 'Документы получены, мы их проверяем.', 'We have your documents and are checking them.'],
  fix: ["Arizada tuzatish kerak bo'lgan joy bor. Ochib ko'ring.", 'В заявке нужно кое-что исправить. Откройте её.', 'Something in the application needs a fix. Open it to see what.'],
  preparing: ['Hujjatlar joyida. Endi arizani universitetga biz topshiramiz.', 'Документы в порядке. Теперь мы подадим заявку в университет.', 'Your documents are fine. We will now submit the application to the university.'],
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

/** What comes next, when there is something to know: `date` is the last day of an offer, or the day an answer is expected. */
const STATUS_NEXT: Partial<Record<Status, readonly [Line, Line, Line]>> = {
  sent: t(
    (p) => p.date && `Javob ${p.dateText} atrofida kutiladi.`,
    (p) => p.date && `Ответ ожидается примерно ${p.dateText}.`,
    (p) => p.date && `The answer is expected around ${p.dateText}.`,
  ),
  accepted: t(
    (p) => (p.date ? `O'rinni ilovada ${p.dateText} kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin.` : "Endi o'rinni ilovada tasdiqlang."),
    (p) => (p.date ? `Подтвердите место в приложении до ${p.dateText}, иначе его могут отдать другому.` : 'Теперь подтвердите место в приложении.'),
    (p) => (p.date ? `Confirm your place in the app by ${p.dateText}, or it may go to someone else.` : 'Now confirm your place in the app.'),
  ),
};

const EXACT: Names = [" Aniq muddatni universitet hali e'lon qilmagan.", ' Точный срок университет ещё не объявил.', ' The university has not announced the exact day yet.'];
/** Checked by us, or not yet while the last day is near, and now it is up to the student: where, if it has a site for that, and by when, if anybody knows. */
const HAND_IN = t(
  (p) => (p.late
    ? `Hujjatlaringiz tekshirildi. ${OVER[0](p)}`
    : `${p.status === 'submitted' ? "Hujjatlaringizni hali tekshiryapmiz, lekin vaqt oz qoldi. Bizni kutmang: arizani" : 'Hujjatlaringiz tekshirildi. Endi arizani'}${p.own === 2 ? ' universitet saytida' : ''}${p.date ? ` ${p.dateText} kunigacha` : ''} o'zingiz topshiring va buni ilovada belgilang.${p.about ? EXACT[0] : ''}`),
  (p) => (p.late
    ? `Документы проверены. ${OVER[1](p)}`
    : `${p.status === 'submitted' ? 'Мы ещё проверяем документы, но времени осталось мало. Не ждите нас:' : 'Документы проверены. Теперь'} подайте заявку сами${p.own === 2 ? ' на сайте университета' : ''}${p.date ? ` до ${p.dateText}` : ''} и отметьте это в приложении.${p.about ? EXACT[1] : ''}`),
  (p) => (p.late
    ? `Your documents are checked. ${OVER[2](p)}`
    : `${p.status === 'submitted' ? 'We are still checking your documents, but there is little time left. Do not wait for us:' : 'Your documents are checked. Now'} submit the application yourself${p.own === 2 ? ' on the university website' : ''}${p.date ? ` by ${p.dateText}` : ''}, then mark it in the app.${p.about ? EXACT[2] : ''}`),
);
/** Instead of the two above where the student submits it themselves: the university deals with them and not with us. */
const OWN_STATUS: Partial<Record<Status, readonly [Line, Line, Line]>> = {
  submitted: t(
    () => "Hujjatlaringiz bizga yetib keldi, ularni tekshiryapmiz. Shundan keyin arizani o'zingiz topshirasiz.",
    () => 'Документы получены, мы их проверяем. После этого вы сами подадите заявку.',
    () => 'We have your documents and are checking them. After that you submit the application yourself.',
  ),
  preparing: HAND_IN,
  sent: t(
    (p) => `Arizangiz universitetda. Javob to'g'ridan-to'g'ri sizga keladi: uni ilovada belgilang.${p.date ? ` Javob ${p.dateText} atrofida kutiladi.` : ''}`,
    (p) => `Заявка в университете. Ответ придёт вам: отметьте его в приложении.${p.date ? ` Его ждут примерно ${p.dateText}.` : ''}`,
    (p) => `Your application is with the university. It will answer you: mark the answer in the app.${p.date ? ` It is expected around ${p.dateText}.` : ''}`,
  ),
  waitlist: t(
    () => "Siz kutish ro'yxatidasiz. O'rin bo'shasa, universitet sizga yozadi.",
    () => 'Вы в листе ожидания. Если появится место, университет напишет вам.',
    () => 'You are on the waiting list. The university will write to you if a place opens.',
  ),
  accepted: t(
    (p) => `Tabriklaymiz, siz qabul qilindingiz! ${p.date ? `O'rinni universitetda ${p.dateText} kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin. Keyin buni ilovada belgilang.` : "Endi o'rinni universitetda tasdiqlang va buni ilovada belgilang."}`,
    (p) => `Поздравляем, вы приняты! ${p.date ? `Подтвердите место в университете до ${p.dateText}, иначе его могут отдать другому. Затем отметьте это в приложении.` : 'Теперь подтвердите место в университете и отметьте это в приложении.'}`,
    (p) => `Congratulations, you are admitted! ${p.date ? `Confirm your place with the university by ${p.dateText}, or it may go to someone else. Then mark that in the app.` : 'Now confirm your place with the university, then mark that in the app.'}`,
  ),
};
/** Their own to submit, checked or not. */
const LATE: Names = ["Ulgurmagan bo'lsangiz, «Xabarlar» bo'limida bizga yozing: keyingi qabulni birga tanlaymiz.", 'Если не успели, напишите нам в разделе «Сообщения»: вместе выберем следующий набор.', 'If you did not make it, write to us in Messages and we will choose the next intake together.'];
/** What to do when the last day has gone by with it. */
const CLOSED: Partial<Record<Status, Names>> = {
  draft: ["Keyingi qabul e'lon qilinishi bilan arizangizni o'zimiz o'tkazamiz va xabar beramiz.", 'Как только объявят следующий набор, мы сами перенесём заявку и сообщим вам.', 'As soon as the next intake is announced we will move your application and tell you.'],
  fix: ["Arizani ochib, keyingi qabulni tanlang yoki «Xabarlar» bo'limida bizga yozing.", 'Откройте заявку и выберите следующий набор или напишите нам в разделе «Сообщения».', 'Open the application and choose the next intake, or write to us in Messages.'],
  submitted: LATE,
  preparing: LATE,
};
const OVER = t(
  (p) => `Oxirgi kun ${p.dateText} edi. ${(CLOSED[p.status] ?? CLOSED.draft!)[0]}${p.own ? " Uni o'zingiz topshirib bo'lgan bo'lsangiz, buni ilovada belgilang." : ''}`,
  (p) => `Последний день был ${p.dateText}. ${(CLOSED[p.status] ?? CLOSED.draft!)[1]}${p.own ? ' Если вы уже подали её сами, отметьте это в приложении.' : ''}`,
  (p) => `The last day was ${p.dateText}. ${(CLOSED[p.status] ?? CLOSED.draft!)[2]}${p.own ? ' If you have already submitted it yourself, mark that in the app.' : ''}`,
);
const statusLine = (i: 0 | 1 | 2, clock: string): Line => (p) => {
  const own = p.own ? OWN_STATUS[p.status]?.[i](p) : '';
  return (own ? [own, p.note] : [STATUS_BODY[p.status][i], p.at && `${p.atText} (${clock}).`, STATUS_NEXT[p.status]?.[i](p), p.note]).filter(Boolean).join(' ');
};

const TEXTS = {
  status: {
    title: t((p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`),
    body: t(statusLine(0, 'Toshkent vaqti'), statusLine(1, 'по Ташкенту'), statusLine(2, 'Tashkent time')),
  },
  note: {
    title: t((p) => `${p.uni}: yangi izoh`, (p) => `${p.uni}: новый комментарий`, (p) => `${p.uni}: a new note`),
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
      (p) => (p.late ? `${p.uni}: bugunoq yuboring` : p.about && !p.days ? `${p.uni}: yuborish vaqti keldi` : p.days ? `${p.uni}: yuborishga ${p.daysText} qoldi` : `${p.uni}: yuborish uchun oxirgi kun bugun`),
      (p) => (p.late ? `${p.uni}: отправьте сегодня же` : p.about && !p.days ? `${p.uni}: пора отправлять` : p.days ? `${p.uni}: на отправку ${p.daysText}` : `${p.uni}: сегодня последний день отправки`),
      (p) => (p.late ? `${p.uni}: send it today` : p.about && !p.days ? `${p.uni}: time to send` : p.days ? `${p.uni}: ${p.daysText} left to send` : `${p.uni}: today is the last day to send`),
    ),
    body: t(
      (p) => (p.late
        ? `Bizga yuborish muddati o'tdi, universitet esa ${p.dateText} kunigacha qabul qiladi. ${p.own ? "Bugunoq yuboring, tezda tekshiramiz, yoki kutmasdan universitetga o'zingiz topshiring." : 'Ulgurishga harakat qilamiz, lekin ulgurmasligimiz ham mumkin.'}`
        : `Arizani bizga ${p.dateText} kunigacha yuboring, shunda ${p.own ? "uni tekshirib beramiz va universitetga o'zingiz vaqtida topshirasiz" : 'universitetga vaqtida topshiramiz'}.${p.about ? EXACT[0] : ''}`),
      (p) => (p.late
        ? `Срок отправки нам прошёл, но университет принимает заявки до ${p.dateText}. ${p.own ? 'Отправьте её нам сегодня, мы быстро проверим, или подайте сами, не дожидаясь нас.' : 'Мы постараемся успеть, но можем и не успеть.'}`
        : `Отправьте нам заявку до ${p.dateText}, чтобы мы успели ${p.own ? 'её проверить, а вы вовремя подали её в университет' : 'подать её в университет'}.${p.about ? EXACT[1] : ''}`),
      (p) => (p.late
        ? `It was due to us already, but the university takes applications until ${p.dateText}. ${p.own ? 'Send it to us today for a quick check, or submit it yourself without waiting for us.' : 'We will try to make it, but we may not.'}`
        : `Send us the application by ${p.dateText} so that we can ${p.own ? 'check it and you can submit it in time' : 'submit it in time'}.${p.about ? EXACT[2] : ''}`),
    ),
  },
  // Where the student submits it themselves: once we have checked it, and in the last days without waiting for that.
  submit: {
    title: t(
      (p) => (p.about && !p.days ? `${p.uni}: topshirish vaqti keldi` : p.days ? `${p.uni}: topshirishga ${p.daysText} qoldi` : `${p.uni}: topshirish uchun oxirgi kun bugun`),
      (p) => (p.about && !p.days ? `${p.uni}: пора подавать` : p.days ? `${p.uni}: на подачу ${p.daysText}` : `${p.uni}: сегодня последний день подачи`),
      (p) => (p.about && !p.days ? `${p.uni}: time to submit` : p.days ? `${p.uni}: ${p.daysText} left to submit` : `${p.uni}: today is the last day to submit`),
    ),
    body: HAND_IN,
  },
  intake: {
    title: t((p) => `${p.uni}: keyingi qabul`, (p) => `${p.uni}: следующий набор`, (p) => `${p.uni}: the next intake`),
    body: t(
      (p) => `Arizangiz ${p.termText} oyida boshlanadigan o'qishga o'tkazildi. ${p.date ? `Uni bizga ${p.dateText} kunigacha yuboring.` : "Qabul muddati hali e'lon qilinmagan, hujjatlarni tayyorlab turing."}`,
      (p) => `Заявка перенесена на набор с началом учёбы: ${p.termText}. ${p.date ? `Отправьте её нам до ${p.dateText}.` : 'Срок приёма ещё не объявлен, пока готовьте документы.'}`,
      (p) => `Your application now aims for studies starting in ${p.termText}. ${p.date ? `Send it to us by ${p.dateText}.` : 'The closing day is not announced yet; get your documents ready meanwhile.'}`,
    ),
  },
  // Also for whoever keeps the application: then `student` is set.
  closed: {
    title: t(
      (p) => (p.about ? `${p.uni}: taxminiy muddat o'tdi` : `${p.uni}: qabul yopildi`),
      (p) => (p.about ? `${p.uni}: примерный срок прошёл` : `${p.uni}: приём закрыт`),
      (p) => (p.about ? `${p.uni}: the expected closing day has passed` : `${p.uni}: applications have closed`),
    ),
    body: t(
      (p) => (p.student
        ? `${p.student}: ${p.own ? "ariza topshirilgani belgilanmagan. Talabadan so'rang, topshirmagan bo'lsa, keyingi qabulni kelishing." : 'ariza topshirilmay qoldi. Talaba bilan keyingi qabulni kelishing.'}`
        : OVER[0](p)),
      (p) => (p.student
        ? `${p.student}: ${p.own ? 'заявка не отмечена как поданная. Спросите студента и, если он её не подал, договоритесь о следующем наборе.' : 'заявка осталась неподанной. Договоритесь со студентом о следующем наборе.'}`
        : OVER[1](p)),
      (p) => (p.student
        ? `${p.student}: ${p.own ? 'the application is not marked as submitted. Ask the student, and if it was not, agree on the next intake.' : 'the application was not submitted. Agree on the next intake with the student.'}`
        : OVER[2](p)),
    ),
  },
  gone: {
    title: t(
      (p) => (p.hidden ? `${p.uni}: universitet hozircha ko'rsatilmayapti` : `${p.uni}: dastur ro'yxatdan olindi`),
      (p) => (p.hidden ? `${p.uni}: университет сейчас не показывается` : `${p.uni}: программа снята со списка`),
      (p) => (p.hidden ? `${p.uni}: the university is not shown at the moment` : `${p.uni}: the programme was taken off the list`),
    ),
    body: t(
      (p) => (p.hidden ? "Hozircha ariza yuborib bo'lmaydi. Ariza va hujjatlaringiz saqlangan: universitet qaytishi bilan to'xtagan joyingizdan davom etasiz." : "Hozircha bu dasturga ariza topshirib bo'lmaydi. Hujjatlaringiz saqlangan, boshqa dastur yoki universitetni tanlang."),
      (p) => (p.hidden ? 'Отправить заявку сейчас нельзя. Она и документы сохранены: когда университет вернётся, вы продолжите с того же места.' : 'Сейчас подать на неё заявку нельзя. Ваши документы сохранены, выберите другую программу или университет.'),
      (p) => (p.hidden ? 'The application cannot be sent right now. It is kept together with your documents: when the university is back, you go on where you stopped.' : 'You cannot apply for it at the moment. Your documents are kept; choose another programme or university.'),
    ),
  },
  waiting: {
    title: t(
      (p) => (p.student ? `${p.uni}: talaba hali javob bermadi` : p.own ? `${p.uni}: universitet sizdan javob kutyapti` : `${p.uni}: tuzatishingizni kutyapmiz`),
      (p) => (p.student ? `${p.uni}: от студента пока нет ответа` : p.own ? `${p.uni}: университет ждёт от вас ответа` : `${p.uni}: ждём вашего исправления`),
      (p) => (p.student ? `${p.uni}: no answer from the student yet` : p.own ? `${p.uni}: the university is waiting for you` : `${p.uni}: we are waiting for your fix`),
    ),
    body: t(
      (p) => (p.student ? `${p.student}: tuzatish ${p.daysText} oldin so'ralgan.` : p.own ? `U ${p.daysText} oldin yana bir narsa so'ragan. Yuborgan bo'lsangiz, buni ilovada belgilang.` : `Tuzatishni ${p.daysText} oldin so'ragan edik. Arizani ochsangiz, nima kerakligi yozilgan.`),
      (p) => (p.student ? `${p.student}: исправление запрошено ${p.daysText} назад.` : p.own ? `Он попросил кое-что ещё ${p.daysText} назад. Если вы это уже отправили, отметьте в приложении.` : `Мы попросили об исправлении ${p.daysText} назад. Откройте заявку, там написано, что нужно.`),
      (p) => (p.student ? `${p.student}: the fix was asked for ${p.daysText} ago.` : p.own ? `It asked for something more ${p.daysText} ago. If you have sent it, mark that in the app.` : `We asked for a fix ${p.daysText} ago. Open the application to see what is needed.`),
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
      (p) => (p.student ? `${p.student} taklifga hali javob bermadi. Oxirgi kun ${p.dateText}.` : `O'rningizni ${p.own ? 'universitetda ' : ''}${p.dateText} kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin.${p.own ? ' Keyin buni ilovada belgilang.' : ''}`),
      (p) => (p.student ? `Ответа на предложение пока нет: ${p.student}. Последний день ${p.dateText}.` : `Подтвердите место ${p.own ? 'в университете ' : ''}до ${p.dateText}, иначе его могут отдать другому.${p.own ? ' Затем отметьте это в приложении.' : ''}`),
      (p) => (p.student ? `${p.student} has not answered the offer yet. The last day is ${p.dateText}.` : `Confirm your place ${p.own ? 'with the university ' : ''}by ${p.dateText}, or it may go to someone else.${p.own ? ' Then mark that in the app.' : ''}`),
    ),
  },
  unanswered: {
    title: t((p) => `${p.uni}: taklif javob kutyapti`, (p) => `${p.uni}: предложение ждёт ответа`, (p) => `${p.uni}: the offer waits for an answer`),
    body: t(
      (p) => (p.student ? `${p.student} taklifga ${p.daysText}dan beri javob bermadi.` : `Sizga o'rin ${p.daysText} oldin taklif qilingan. ${p.own ? 'Universitetga javob bering va javobingizni ilovada belgilang.' : 'Ilovada tasdiqlang yoki rad eting.'}`),
      (p) => (p.student ? `${p.student}: ответа на предложение нет уже ${p.daysText}.` : `Место предложили ${p.daysText} назад. ${p.own ? 'Ответьте университету и отметьте свой ответ в приложении.' : 'Подтвердите его в приложении или откажитесь.'}`),
      (p) => (p.student ? `${p.student} has not answered the offer for ${p.daysText}.` : `You were offered a place ${p.daysText} ago. ${p.own ? 'Answer the university, then mark your answer in the app.' : 'Confirm it in the app or decline it.'}`),
    ),
  },
  no_day: {
    title: t((p) => `${p.uni}: arizangiz hali yuborilmagan`, (p) => `${p.uni}: заявка ещё не отправлена`, (p) => `${p.uni}: your application is not sent yet`),
    body: t(
      (p) => `O'qish ${p.termText} oyida boshlanadi, qabulning oxirgi kuni e'lon qilinmagan. Hujjatlar tayyor bo'lishi bilan yuboring.`,
      (p) => `Начало учёбы: ${p.termText}, последний день приёма не объявлен. Отправьте заявку, как только будут готовы документы.`,
      (p) => `Studies start in ${p.termText} and no closing day is announced. Send it as soon as your documents are ready.`,
    ),
  },
  letter: {
    // Without a university nobody knows yet who has written.
    title: t((p) => (p.uni ? `${p.uni}: xat keldi` : 'Pochtangizga xat keldi'), (p) => (p.uni ? `${p.uni}: пришло письмо` : 'Вам пришло письмо'), (p) => (p.uni ? `${p.uni}: a letter has arrived` : 'A letter has arrived for you')),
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
  // To whoever asked to hear of it.
  country_open: {
    title: t((p) => `Endi ro'yxatda: ${p.name}`, (p) => `Теперь в списке: ${p.name}`, (p) => `Now open: ${p.name}`),
    body: t(
      () => "Bu davlatning birinchi universitetlari tekshirildi. Sizga mosini ko'ring.",
      () => 'Первые университеты этой страны проверены. Посмотрите, что вам подходит.',
      () => 'The first universities of this country have been checked. See which ones suit you.',
    ),
  },
  // To whoever reported a mistake in the catalog.
  report: {
    title: t((p) => `${p.uni}: xabaringizga javob`, (p) => `${p.uni}: ответ на ваше сообщение`, (p) => `${p.uni}: about your report`),
    body: t((p) => p.text, (p) => p.text, (p) => p.text),
  },
  password_set: {
    title: t(() => "Hisobingiz paroli o'zgardi", () => 'Пароль вашего аккаунта изменён', () => 'Your password was changed'),
    body: t(
      () => "Buni siz qilmagan bo'lsangiz, parolni darhol tiklang va bizga yozing.",
      () => 'Если это были не вы, сразу восстановите пароль и напишите нам.',
      () => 'If this was not you, reset the password at once and write to us.',
    ),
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
  new_paper: {
    title: t((p) => `Yangi hujjat: ${p.docName}`, (p) => `Новый документ: ${p.docName}`, (p) => `New document: ${p.docName}`),
    body: t((p) => `${p.student}, ${p.uni}`, (p) => `${p.student}, ${p.uni}`, (p) => `${p.student}, ${p.uni}`),
  },
  closing: {
    title: t((p) => `${p.uni}: oxirgi kun ${p.dateText}`, (p) => `${p.uni}: последний день ${p.dateText}`, (p) => `${p.uni}: closes ${p.about ? '' : 'on '}${p.dateText}`),
    body: t(
      (p) => `${p.student}: ${p.own ? `tezroq tekshiring, talaba arizani ${p.dateText} kunigacha o'zi topshirishi kerak` : `ariza ${p.dateText} kunigacha topshirilishi kerak`}.`,
      (p) => `${p.student}: ${p.own ? `проверьте поскорее, студент должен сам подать заявку до ${p.dateText}` : `заявку нужно подать до ${p.dateText}`}.`,
      (p) => `${p.student}: ${p.own ? `check it soon, the student has to submit it by ${p.dateText}` : `the application has to be submitted by ${p.dateText}`}.`,
    ),
  },
  no_answer: {
    title: t((p) => `${p.uni}: javob kelmadi`, (p) => `${p.uni}: ответа нет`, (p) => `${p.uni}: no answer yet`),
    body: t(
      (p) => (p.own ? `Javob ${p.dateText} kunigacha kutilgan edi. ${p.own === 2 ? "Universitet saytidagi sahifangizni ko'ring yoki universitetdan so'rang" : "Universitetdan so'rang"}, javobini esa ilovada belgilang.` : `${p.student}: javob ${p.dateText} kunigacha kutilgan edi. Universitetdan so'rang.`),
      (p) => (p.own ? `Ответ ждали до ${p.dateText}. ${p.own === 2 ? 'Загляните в свой кабинет на сайте университета или спросите его' : 'Спросите университет'}, а ответ отметьте в приложении.` : `${p.student}: ответ ждали до ${p.dateText}. Спросите университет.`),
      (p) => (p.own ? `The answer was expected by ${p.dateText}. ${p.own === 2 ? 'Look into your account on the university website or ask the university' : 'Ask the university'}, then mark the answer in the app.` : `${p.student}: the answer was expected by ${p.dateText}. Ask the university.`),
    ),
  },
  student_step: {
    title: t((p) => `${p.uni}: ${p.back ? 'hali topshirilmagan ekan' : p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.back ? 'всё-таки ещё не подана' : p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.back ? 'not submitted after all' : p.statusText.toLowerCase()}`),
    // What the university has answered, students write down themselves.
    body: t((p) => (p.own ? `Talaba belgilagan: ${p.student}` : p.student), (p) => (p.own ? `Отметка студента: ${p.student}` : p.student), (p) => (p.own ? `Marked by the student: ${p.student}` : p.student)),
  },
  new_letter: {
    title: t((p) => `Universitet xati: ${p.student}`, (p) => `Письмо университета: ${p.student}`, (p) => `University letter: ${p.student}`),
    body: t((p) => p.subject, (p) => p.subject, (p) => p.subject),
  },
  new_request: {
    title: t((p) => `Universitet so'raldi: ${p.name}`, (p) => `Просят университет: ${p.name}`, (p) => `University requested: ${p.name}`),
    body: t((p) => p.student, (p) => p.student, (p) => p.student),
  },
  new_report: {
    title: t((p) => `${p.uni}: xato haqida xabar`, (p) => `${p.uni}: сообщение об ошибке`, (p) => `${p.uni}: a mistake was reported`),
    body: t((p) => p.text, (p) => p.text, (p) => p.text),
  },
  overdue: {
    title: t((p) => `Muddati o'tgan ishlar: ${p.count}`, (p) => `Просроченные дела: ${p.count}`, (p) => `Overdue work: ${p.count}`),
    body: t(
      () => "Tekshirish yoki topshirish muddati o'tgan arizalar bor.",
      () => 'Есть заявки с истёкшим сроком проверки или подачи.',
      () => 'Some applications are past their checking or submission day.',
    ),
  },
  mail_refused: {
    title: t(() => 'Email xabarlar ketmayapti', () => 'Письма не уходят', () => 'Emails are not going out'),
    body: t(
      () => "Pochta xizmati ulanishni rad etdi, parol almashgan bo'lishi mumkin. Pochtani «Ulanishlar»da qaytadan ulang.",
      () => 'Почтовая служба отклонила подключение, возможно, сменился пароль. Подключите почту заново в разделе «Подключения».',
      () => 'The mail service refused the connection; the password may have changed. Connect the mail again under Connections.',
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

/** Somebody whose app is older than what the server has learned to say still sees that there is something, and can open it. */
const UNKNOWN: Texts = { title: t(() => 'Yangi xabar bor', () => 'Есть новое уведомление', () => 'There is something new'), body: t(() => '', () => '', () => '') };

export function noticeText(kind: NoticeKind, params: NoticeParams, lang: Lang): { title: string; body: string } {
  const i = LANGS.indexOf(lang);
  const about = params.about ? ['taxminan ', 'примерно ', 'about '][i] : '';
  const p = {
    uni: '', note: '', reason: '', date: '', days: 0, at: '', place: '', subject: '', name: '', student: '', text: '', count: 0, term: '', late: 0, about: 0, own: 0, back: 0, hidden: 0, ...params,
    status: params.status ?? 'draft', doc: params.doc ?? 'other',
    docName: nameOf((DOC_TYPES[params.doc!] ?? DOC_TYPES.other).names, lang),
    dateText: about + dayText(params.date, lang),
    daysText: about + daysText(params.days ?? 0, lang),
    statusText: nameOf(STATUSES[params.status!] ?? ['', '', ''], lang),
    atText: momentText(params.at, lang),
    termText: dayText(params.term, lang),
  };
  const set = (!params.status || STATUSES[params.status]) && TEXTS[kind] || UNKNOWN;
  // In Russian "about" stands before "by": «примерно до 16 января».
  const say = (x: string) => (lang === 'uz' ? uzText(x) : about ? x.replace('до примерно ', 'примерно до ') : x);
  return { title: say(set.title[i](p)), body: say(set.body[i](p)) };
}
