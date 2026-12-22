// "Can I get in?", point by point: what the university officially asks and what there is.
import { tashkentToday } from '../../shared/dates';
import type { Check, CheckState, Evaluation } from '../../shared/match';
import { useFmt, useT } from '../context';
import { dict } from '../i18n';
import { split } from '../papers/plan';
import { Link } from '../router';
import type { IconName } from './icons';
import { Icon } from './kit';

const texts = dict({
  list: ['Rasmiy talablar', 'Официальные требования', 'Official requirements'],
  met: ["to'g'ri keladi", 'выполнено', 'met'],
  tight: ['chegarada', 'на грани', 'only just met'],
  to_ask: ["universitetdan so'raymiz", 'уточним в университете', 'we will ask the university'],
  not_met: ["yetmaydi", 'не выполнено', 'not met'],
  not_told: ["ma'lumot kerak", 'нужны данные', 'needs your details'],
  not_said: ["e'lon qilinmagan", 'не опубликовано', 'not published'],

  school: ["Maktab, litsey yoki kollejni tugatgan bo'lish", 'Окончена школа, лицей или колледж', 'School, lyceum or college finished'],
  bachelor: ["Bakalavr diplomi bo'lishi", 'Диплом бакалавра', "A bachelor's degree"],
  master: ["Magistr diplomi bo'lishi", 'Диплом магистра', "A master's degree"],
  edu_ok: ['Bor', 'Есть', 'You have it'],
  edu_ok_they: ['Bor', 'Есть', 'Has it'],
  edu_early: ['Keyingi qabulgacha tugatasiz', 'К следующему набору вы закончите', 'You will have finished by the next intake'],
  edu_early_they: ['Keyingi qabulgacha tugatadi', 'К следующему набору закончит', 'Will have finished by the next intake'],
  edu_no: ["O'qish boshlanguncha hali bo'lmaydi", 'К началу учёбы ещё не будет', 'Not there yet when studies begin'],
  need_foundation: [
    "Attestatning o'zi yetmaydi: avval tayyorlov yili (foundation) kerak",
    'Одного аттестата мало: сначала нужен подготовительный год (foundation)',
    'The school certificate alone is not enough: a foundation year comes first',
  ],
  ask_foundation: [
    "Attestatning o'zi yetmaydi, lekin universitetda o'qiganingiz yordam berishi mumkin. Oldindan so'rab bilamiz",
    'Одного аттестата мало, но учёба в вузе может помочь. Мы заранее уточним',
    'The school certificate alone is not enough, but your time at a university may count. We will ask first',
  ],
  ask_foundation_they: [
    "Attestatning o'zi yetmaydi, universitetda o'qigani hisobga olinishi mumkin: so'rash kerak",
    'Одного аттестата мало, учёба в вузе может засчитаться: нужно уточнить',
    'The school certificate alone is not enough, time at a university may count: ask the university',
  ],
  ask_lyceum: [
    'Litsey yoki kollej diplomi kerak, oddiy maktab attestati yetmaydi',
    'Нужен диплом лицея или колледжа, обычного школьного аттестата мало',
    'A lyceum or college diploma is needed, an ordinary school certificate is not enough',
  ],
  tell_edu: ["Qayerda va qachon o'qiganingizni yozing", 'Укажите, где и когда вы учились', 'Tell us where and when you studied'],

  or: [' yoki ', ' или ', ' or '],
  no_test: ['Til sertifikati shart emas', 'Языковой сертификат не обязателен', 'No language certificate needed'],
  no_test_but: ['Til sertifikati shart emas ({tests} afzallik beradi)', 'Языковой сертификат не обязателен ({tests} даст преимущество)', 'No language certificate needed ({tests} is an advantage)'],
  own_test: [
    "{tests}. Sertifikat bo'lmasa, tilni universitetning o'zi tekshiradi yoki avval til kursi kerak bo'ladi",
    '{tests}. Без сертификата университет сам проверит язык или сначала потребует языковой курс',
    '{tests}. Without a certificate the university tests the language itself, or a language course comes first',
  ],
  lang_free: ["Qanday va qayerda bo'lishini universitetdan so'rab bilamiz", 'Мы уточним в университете, как и где это проходит', 'We will ask the university how and where'],
  lang_free_they: ["Qanday va qayerda bo'lishini so'rash kerak", 'Нужно уточнить, как и где это проходит', 'Ask the university how and where'],
  lang_unknown: ['Til talabi', 'Требование к языку', 'Language requirement'],
  any_cert: ["Til sertifikati (ball e'lon qilinmagan)", 'Языковой сертификат (балл не опубликован)', 'A language certificate (no score is published)'],
  have: ['Sizda {x}', 'У вас {x}', 'You have {x}'],
  have_they: ['Talabada {x}', 'У студента {x}', 'The student has {x}'],
  other_cert: [
    "Sizda {x}. Ro'yxatda u yo'q, qabul qilinishini oldindan so'rab bilamiz",
    'У вас {x}. В списке его нет, мы заранее уточним, примут ли его',
    'You have {x}. It is not on the list, we will ask first whether it is accepted',
  ],
  other_cert_they: ["Talabada {x}. Ro'yxatda u yo'q: so'rash kerak", 'У студента {x}. В списке его нет: нужно уточнить', 'The student has {x}. It is not on the list: ask the university'],
  have_until: ['Sizda {x}, {day}gacha amal qiladi', 'У вас {x}, действует до {day}', 'You have {x}, valid until {day}'],
  have_until_they: ['Talabada {x}, {day}gacha amal qiladi', 'У студента {x}, действует до {day}', 'The student has {x}, valid until {day}'],
  have_ends: ["Sizda {x}, lekin {day} kuni muddati tugaydi. Yangisi kerak bo'ladi", 'У вас {x}, но срок истекает {day}. Понадобится новый', 'You have {x}, but it runs out on {day}. You will need a new one'],
  have_ends_they: ["Talabada {x}, {day} kuni muddati tugaydi. Yangisi kerak bo'ladi", 'У студента {x}, срок истекает {day}. Понадобится новый', 'The student has {x}, it runs out on {day}. A new one will be needed'],
  have_ended: ['Sizda {x}, lekin muddati {day} kuni tugagan. Yangisi kerak', 'У вас {x}, но срок истёк {day}. Нужен новый', 'You have {x}, but it ran out on {day}. You need a new one'],
  have_ended_they: ['Talabada {x}, muddati {day} kuni tugagan. Yangisi kerak', 'У студента {x}, срок истёк {day}. Нужен новый', 'The student has {x}, it ran out on {day}. A new one is needed'],
  lang_ask: [
    "Talab e'lon qilinmagan. Qanday sertifikat va ball kerakligini universitetdan so'rab bilamiz",
    'Требование не опубликовано. Мы уточним в университете, какой сертификат и балл нужны',
    'No requirement is published. We will ask the university which certificate and score it wants',
  ],
  lang_ask_they: ["Talab e'lon qilinmagan: qanday sertifikat va ball kerakligini so'rash kerak", 'Требование не опубликовано: уточните, какой сертификат и балл нужны', 'No requirement is published: ask which certificate and score are wanted'],
  no_cert: ["Sizda mos sertifikat hali yo'q", 'Подходящего сертификата у вас пока нет', 'You do not have such a certificate yet'],
  no_cert_they: ["Mos sertifikati hali yo'q", 'Подходящего сертификата пока нет', 'No such certificate yet'],
  tell_cert: ['Sertifikatingizni yozing', 'Укажите свой сертификат', 'Tell us about your certificate'],

  grade: ["O'rtacha baho kamida {n}%", 'Средний балл не ниже {n}%', 'An average grade of {n}% or more'],
  grade_unknown: ["O'rtacha baho", 'Средний балл', 'Average grade'],
  grade_ask: [
    "Sizda {x}. Baholar turlicha hisoblanadi, universitetdan so'rab bilamiz",
    'У вас {x}. Баллы пересчитывают по-разному, мы уточним в университете',
    'You have {x}. Grades are converted in different ways, so we will ask the university',
  ],
  grade_ask_they: ["Talabada {x}. Baholar turlicha hisoblanadi: so'rash kerak", 'У студента {x}. Баллы пересчитывают по-разному: нужно уточнить', 'The student has {x}. Grades are converted in different ways: ask the university'],
  tell_grade: ["O'rtacha bahoyingizni yozing", 'Укажите свой средний балл', 'Tell us your average grade'],

  years: ["Kamida {n} yil o'qigan bo'lish", 'Не менее {n} {n:года|лет|лет} обучения', 'At least {n} years of schooling'],
  years_n: ['{n} yil', '{n} {n:год|года|лет}', '{n} {n:year|years}'],
  years_ask: ['{have}. Qabul qilinishini universitetdan oldindan so\'rab bilamiz', '{have}. Мы заранее уточним в университете, примут ли', '{have}. We will ask the university first whether it accepts that'],
  tell_years: ["Maktabda necha yil o'qiganingizni yozing", 'Укажите, сколько лет вы учились в школе', 'Tell us how many years you went to school'],

  close: ['Ariza {day}gacha qabul qilinadi', 'Приём заявок до {day}', 'Applications close on {day}'],
  close_about: ['Ariza taxminan {day}gacha qabul qilinadi', 'Приём заявок примерно до {day}', 'Applications close around {day}'],
  close_unknown: ['Ariza topshirish muddati', 'Срок подачи заявок', 'Closing day'],
  close_ask: [
    "Ko'p universitetlar bu vaqtda qabulni yopgan bo'ladi: avval so'rab bilamiz",
    'Многие университеты к этому времени приём уже закрыли: сначала мы уточним',
    'Many universities have closed by this time: we will ask first',
  ],
  close_ask_they: ["Ko'p universitetlar bu vaqtda qabulni yopgan bo'ladi: so'rash kerak", 'Многие университеты к этому времени приём уже закрыли: нужно уточнить', 'Many universities have closed by this time: ask the university'],
  closed: ['Qabul {day} kuni yopilgan', 'Приём закрылся {day}', 'Applications closed on {day}'],
  closed_no_day: ['Bu qabul yopilgan', 'Этот набор закрыт', 'This intake has closed'],
  papers_by: ['Asl hujjatlar u yerga {day}gacha yetib borishi kerak', 'Оригиналы должны прийти туда до {day}', 'The original papers must be there by {day}'],
  send_by: ['Bizga {day}gacha yuborsangiz, ulguramiz', 'Успеем, если вы отправите нам до {day}', 'We will be in time if you send it to us by {day}'],
  send_by_about: ['Bizga taxminan {day}gacha yuboring', 'Отправьте нам примерно до {day}', 'Send it to us by about {day}'],
  soft: ['Universitet arizani {day}gacha topshirishni tavsiya qiladi', 'Университет рекомендует подать заявку до {day}', 'The university recommends applying by {day}'],
  soft_passed: ["Bu kun o'tgan, lekin kechroq arizalar ham ko'riladi", 'Этот день прошёл, но рассматривают и более поздние заявки', 'That day has passed, but later applications are looked at too'],
  late: ["Vaqt juda kam: darhol yuborsangiz, urinib ko'ramiz", 'Времени очень мало: отправьте сразу, и мы попробуем', 'Very little time is left: send it at once and we will try'],
  open_next: ['Keyingi qabulni kuting', 'Дождитесь следующего набора', 'Wait for the next intake'],

  women: ['Faqat ayollar qabul qilinadi', 'Принимают только женщин', 'Only women are admitted'],
  contest: ["O'rinlar tanlov asosida beriladi", 'Места дают по конкурсу', 'Places are won in a contest'],
  contest_more: ["Talablarga javob berishning o'zi yetmaydi", 'Одних выполненных требований мало', 'Meeting the requirements is not enough'],
  earned: ['Buni hujjatlar bilan birga yuklaysiz', 'Это загружают вместе с документами', 'You upload it with your papers'],
  earned_they: ['Hujjatlar bilan birga yuklanadi', 'Загружают вместе с документами', 'It is uploaded with the papers'],

  budget: ["O'qish yiliga {sum} dan", 'Учёба от {sum} в год', 'Tuition from {sum} a year'],
  your_budget: ['Byudjetingiz {sum}', 'Ваш бюджет {sum}', 'Your budget is {sum}'],
  their_budget: ['Byudjeti {sum}', 'Бюджет {sum}', 'The budget is {sum}'],
});

const LOOK: Record<CheckState, { icon: IconName; word: 'met' | 'tight' | 'to_ask' | 'not_met' | 'not_told' | 'not_said' }> = {
  ok: { icon: 'check', word: 'met' },
  near: { icon: 'warning', word: 'tight' },
  ask: { icon: 'question', word: 'to_ask' },
  fail: { icon: 'x', word: 'not_met' },
  info: { icon: 'question', word: 'not_told' },
  none: { icon: 'minus', word: 'not_said' },
};

/**
 * `who` it is about: you – the student reads it; they – our staff read about a student;
 * nobody – a guest who has not answered anything, then only the requirements stand here.
 */
export function Checks({ ev, who = 'you' }: { ev: Evaluation; who?: 'you' | 'they' | 'nobody' }) {
  const t = useT(texts);
  const f = useFmt();
  const they = who === 'they';
  const say = (c: Check): { need: string; have?: string; tell?: string; to?: string } => {
    if (c.key === 'education') {
      const have =
        c.state === 'ok' ? t(they ? 'edu_ok_they' : 'edu_ok')
        : c.early ? t(they ? 'edu_early_they' : 'edu_early')
        : c.state === 'ask' ? t(c.rule === 'lyceum' ? 'ask_lyceum' : they ? 'ask_foundation_they' : 'ask_foundation')
        : c.state === 'fail' ? t(c.rule === 'foundation' ? 'need_foundation' : 'edu_no')
        : undefined;
      return { need: t(c.need), have, tell: t('tell_edu'), to: '/profile/study' };
    }
    if (c.key === 'language') {
      const tests = c.needs.map((n) => f.result(n.test, n.min)).join(t('or'));
      const need = c.free ? (tests ? t(c.state === 'ok' ? 'no_test_but' : 'own_test', { tests }) : t('no_test')) : tests || t(c.state === 'fail' ? 'any_cert' : 'lang_unknown');
      const x = c.have ? f.result(c.have.test, c.have.score) : '';
      const key =
        !c.have ? (c.state === 'fail' ? 'no_cert' : c.state === 'ask' ? (c.free ? 'lang_free' : 'lang_ask') : null)
        : c.state === 'ask' ? 'other_cert'
        : !c.until ? 'have'
        : c.until < tashkentToday() ? 'have_ended'
        : c.state === 'ok' ? 'have_until' : 'have_ends';
      return { need, have: key ? t(they ? `${key}_they` : key, { x, day: c.until ? f.day(c.until) : '' }) : undefined, tell: t('tell_cert'), to: '/profile/certs' };
    }
    if (c.key === 'grade') return { need: c.need === null ? t('grade_unknown') : t('grade', { n: f.num(c.need, 1) }), have: c.have !== null && c.need !== null ? t(c.state === 'ask' ? (they ? 'grade_ask_they' : 'grade_ask') : they ? 'have_they' : 'have', { x: `${f.num(c.have, 1)}%` }) : undefined, tell: t('tell_grade'), to: '/profile/study' };
    if (c.key === 'years') {
      const have = c.have === null ? undefined : t(they ? 'have_they' : 'have', { x: t('years_n', { n: c.have }) });
      return { need: t('years', { n: c.need }), have: c.state === 'ask' && !they ? t('years_ask', { have: have! }) : have, tell: t('tell_years'), to: '/profile/study' };
    }
    if (c.key === 'women') return { need: t('women') };
    if (c.key === 'contest') return { need: t('contest'), have: t('contest_more') };
    if (c.key === 'earned') {
      const [need, more] = split(f.text(c.note));
      return { need, have: [more, t(they ? 'earned_they' : 'earned')].filter(Boolean).join(' ') };
    }
    if (c.key === 'deadline') {
      if (!c.close) return c.state === 'fail' ? { need: t('closed_no_day'), have: t('open_next') } : { need: t('close_unknown'), have: t(they ? 'close_ask_they' : 'close_ask') };
      const day = f.day(c.close);
      if (c.state === 'fail') return { need: t('closed', { day }), have: t('open_next') };
      if (c.state === 'ask') return { need: t('soft', { day }), have: t('soft_passed') };
      const have = [c.state === 'near' ? t('late') : c.sendBy && t(ev.intake?.sure === false ? 'send_by_about' : 'send_by', { day: f.day(c.sendBy) }), c.docsBy && t('papers_by', { day: f.day(c.docsBy) })];
      return { need: t(c.soft ? 'soft' : ev.intake?.sure === false ? 'close_about' : 'close', { day }), have: have.filter(Boolean).join('. ') };
    }
    const sum = (n: number) => f.money(n, 'USD');
    return { need: t('budget', { sum: sum(c.need!) }), have: t(they ? 'their_budget' : 'your_budget', { sum: sum(c.have!) }) };
  };
  // Our own remark about the budget is worth a line only when both numbers are known, and there is something to pay.
  const list = ev.checks.filter((c) => c.key !== 'budget' || (c.state !== 'none' && c.need));
  return (
    <ul className="checks" aria-label={t('list')}>
      {list.map((c) => {
        const { need, have, tell, to } = say(c);
        const state = who === 'nobody' && c.key !== 'deadline' && c.state !== 'none' ? 'plain' : c.state;
        const look = state === 'plain' ? null : LOOK[state];
        return (
          <li key={c.key} className={state}>
            <span className="check-dot">{look && <Icon name={look.icon} size={16} />}</span>
            <span className="check-body">
              <b>{need}</b>
              {look && c.key !== 'contest' && c.key !== 'earned' && <span className="sr">, {t(look.word)}</span>}
              {state === 'none' ? <span className="check-have">{t('not_said')}</span>
                : who === 'nobody' && c.key !== 'deadline' ? null
                : state === 'info' ? (they ? <span className="check-have">{t('not_told')}</span> : <Link className="link" to={to!}>{tell}</Link>)
                : have && <span className="check-have">{have}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
