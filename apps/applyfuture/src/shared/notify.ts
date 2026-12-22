// The words of every notification: the same in the app, in the mail and on the
// phone's lock screen. Uzbek is typed with plain apostrophes and set by uzText.
import { daysBetween } from './dates.ts';
import { DOC_TYPES, LANGS, nameOf, uzText, type DocType, type Lang, type Names } from './names.ts';
import { STATUSES, type Status } from './status.ts';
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
  /** 1: our own last day has passed, `date` is the one of the university. */
  late?: number;
  /** 1: the university has not announced its day yet, `date` and `days` go by last year. */
  about?: number;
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

const TEXTS = {
  status: {
    title: t((p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`, (p) => `${p.uni}: ${p.statusText.toLowerCase()}`),
    body: t(
      (p) => [STATUS_BODY[p.status][0], p.at && `${p.atText} (Toshkent vaqti).`, STATUS_NEXT[p.status]?.[0](p), p.note].filter(Boolean).join(' '),
      (p) => [STATUS_BODY[p.status][1], p.at && `${p.atText} (по Ташкенту).`, STATUS_NEXT[p.status]?.[1](p), p.note].filter(Boolean).join(' '),
      (p) => [STATUS_BODY[p.status][2], p.at && `${p.atText} (Tashkent time).`, STATUS_NEXT[p.status]?.[2](p), p.note].filter(Boolean).join(' '),
    ),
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
        ? `Bizga yuborish muddati o'tdi, universitet esa ${p.dateText} kunigacha qabul qiladi. Ulgurishga harakat qilamiz, lekin ulgurmasligimiz ham mumkin.`
        : `Arizani bizga ${p.dateText} kunigacha yuboring, shunda universitetga vaqtida topshiramiz.${p.about ? " Aniq muddatni universitet hali e'lon qilmagan." : ''}`),
      (p) => (p.late
        ? `Срок отправки нам прошёл, но университет принимает заявки до ${p.dateText}. Мы постараемся успеть, но можем и не успеть.`
        : `Отправьте нам заявку до ${p.dateText}, чтобы мы успели подать её в университет.${p.about ? ' Точный срок университет ещё не объявил.' : ''}`),
      (p) => (p.late
        ? `It was due to us already, but the university takes applications until ${p.dateText}. We will try to make it, but we may not.`
        : `Send us the application by ${p.dateText} so that we can submit it in time.${p.about ? ' The university has not announced the exact day yet.' : ''}`),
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
  // Also for whoever keeps the application: then `student` is set.
  closed: {
    title: t(
      (p) => (p.about ? `${p.uni}: taxminiy muddat o'tdi` : `${p.uni}: qabul yopildi`),
      (p) => (p.about ? `${p.uni}: примерный срок прошёл` : `${p.uni}: приём закрыт`),
      (p) => (p.about ? `${p.uni}: the expected closing day has passed` : `${p.uni}: applications have closed`),
    ),
    body: t(
      (p) => (p.student ? `${p.student}: ariza topshirilmay qoldi. Talaba bilan keyingi qabulni kelishing.` : `Oxirgi kun ${p.dateText} edi. ${p.status === 'fix' ? "Arizani ochib, keyingi qabulni tanlang yoki «Xabarlar» bo'limida bizga yozing." : "Keyingi qabul e'lon qilinishi bilan arizangizni o'zimiz o'tkazamiz va xabar beramiz."}`),
      (p) => (p.student ? `${p.student}: заявка осталась неподанной. Договоритесь со студентом о следующем наборе.` : `Последний день был ${p.dateText}. ${p.status === 'fix' ? 'Откройте заявку и выберите следующий набор или напишите нам в разделе «Сообщения».' : 'Как только объявят следующий набор, мы сами перенесём заявку и сообщим вам.'}`),
      (p) => (p.student ? `${p.student}: the application was not submitted. Agree on the next intake with the student.` : `The last day was ${p.dateText}. ${p.status === 'fix' ? 'Open the application and choose the next intake, or write to us in Messages.' : 'As soon as the next intake is announced we will move your application and tell you.'}`),
    ),
  },
  gone: {
    title: t((p) => `${p.uni}: dastur ro'yxatdan olindi`, (p) => `${p.uni}: программа снята со списка`, (p) => `${p.uni}: the programme was taken off the list`),
    body: t(
      () => "Hozircha bu dasturga ariza topshirib bo'lmaydi. Hujjatlaringiz saqlangan, boshqa dastur yoki universitetni tanlang.",
      () => 'Сейчас подать на неё заявку нельзя. Ваши документы сохранены, выберите другую программу или университет.',
      () => 'You cannot apply for it at the moment. Your documents are kept; choose another programme or university.',
    ),
  },
  waiting: {
    title: t(
      (p) => (p.student ? `${p.uni}: talaba hali javob bermadi` : `${p.uni}: tuzatishingizni kutyapmiz`),
      (p) => (p.student ? `${p.uni}: от студента пока нет ответа` : `${p.uni}: ждём вашего исправления`),
      (p) => (p.student ? `${p.uni}: no answer from the student yet` : `${p.uni}: we are waiting for your fix`),
    ),
    body: t(
      (p) => (p.student ? `${p.student}: tuzatish ${p.daysText} oldin so'ralgan.` : `Tuzatishni ${p.daysText} oldin so'ragan edik. Arizani ochsangiz, nima kerakligi yozilgan.`),
      (p) => (p.student ? `${p.student}: исправление запрошено ${p.daysText} назад.` : `Мы попросили об исправлении ${p.daysText} назад. Откройте заявку, там написано, что нужно.`),
      (p) => (p.student ? `${p.student}: the fix was asked for ${p.daysText} ago.` : `We asked for a fix ${p.daysText} ago. Open the application to see what is needed.`),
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
      (p) => (p.student ? `${p.student} taklifga hali javob bermadi. Oxirgi kun ${p.dateText}.` : `O'rningizni ${p.dateText} kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin.`),
      (p) => (p.student ? `Ответа на предложение пока нет: ${p.student}. Последний день ${p.dateText}.` : `Подтвердите место до ${p.dateText}, иначе его могут отдать другому.`),
      (p) => (p.student ? `${p.student} has not answered the offer yet. The last day is ${p.dateText}.` : `Confirm your place by ${p.dateText}, or it may go to someone else.`),
    ),
  },
  unanswered: {
    title: t((p) => `${p.uni}: taklif javob kutyapti`, (p) => `${p.uni}: предложение ждёт ответа`, (p) => `${p.uni}: the offer waits for an answer`),
    body: t(
      (p) => (p.student ? `${p.student} taklifga ${p.daysText}dan beri javob bermadi.` : `Sizga o'rin ${p.daysText} oldin taklif qilingan. Ilovada tasdiqlang yoki rad eting.`),
      (p) => (p.student ? `${p.student}: ответа на предложение нет уже ${p.daysText}.` : `Место предложили ${p.daysText} назад. Подтвердите его в приложении или откажитесь.`),
      (p) => (p.student ? `${p.student} has not answered the offer for ${p.daysText}.` : `You were offered a place ${p.daysText} ago. Confirm it in the app or decline it.`),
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
      (p) => `${p.student}: ariza ${p.dateText} kunigacha topshirilishi kerak.`,
      (p) => `${p.student}: заявку нужно подать до ${p.dateText}.`,
      (p) => `${p.student}: the application has to be submitted by ${p.dateText}.`,
    ),
  },
  no_answer: {
    title: t((p) => `${p.uni}: javob kelmadi`, (p) => `${p.uni}: ответа нет`, (p) => `${p.uni}: no answer yet`),
    body: t(
      (p) => `${p.student}: javob ${p.dateText} kunigacha kutilgan edi. Universitetdan so'rang.`,
      (p) => `${p.student}: ответ ждали до ${p.dateText}. Спросите университет.`,
      (p) => `${p.student}: the answer was expected by ${p.dateText}. Ask the university.`,
    ),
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
    uni: '', note: '', reason: '', date: '', days: 0, at: '', place: '', subject: '', name: '', student: '', text: '', count: 0, term: '', late: 0, about: 0, ...params,
    status: params.status ?? 'draft', doc: params.doc ?? 'other',
    docName: nameOf((DOC_TYPES[params.doc!] ?? DOC_TYPES.other).names, lang),
    dateText: about + dayText(params.date, lang),
    daysText: about + daysText(params.days ?? 0, lang),
    statusText: nameOf(STATUSES[params.status!] ?? ['', '', ''], lang),
    atText: momentText(params.at, lang),
    termText: dayText(params.term, lang),
  };
  const set = (!params.status || STATUSES[params.status]) && TEXTS[kind] || UNKNOWN;
  const out = { title: set.title[i](p), body: set.body[i](p) };
  return lang === 'uz' ? { title: uzText(out.title), body: uzText(out.body) } : out;
}
