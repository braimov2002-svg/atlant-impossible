// "Can I get in?", point by point: what the university officially asks and what there is.
import type { Check, CheckState, Evaluation } from '../../shared/match';
import { testLabel } from '../../shared/names';
import { num, useFmt, useT } from '../context';
import { dict } from '../i18n';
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
  edu_no: ["O'qish boshlanguncha hali bo'lmaydi", 'К началу учёбы ещё не будет', 'Not there yet when studies begin'],
  need_foundation: [
    "Shahodatnomaning o'zi yetmaydi: avval tayyorlov yili (foundation) kerak",
    'Одного аттестата мало: сначала нужен подготовительный год (foundation)',
    'The school certificate alone is not enough: a foundation year comes first',
  ],
  ask_foundation: [
    "Shahodatnomaning o'zi yetmaydi, lekin universitetda o'qiganingiz yordam berishi mumkin. Oldindan so'rab bilamiz",
    'Одного аттестата мало, но учёба в вузе может помочь. Мы заранее уточним',
    'The school certificate alone is not enough, but your time at a university may count. We will ask first',
  ],
  ask_foundation_they: [
    "Shahodatnomaning o'zi yetmaydi, universitetda o'qigani hisobga olinishi mumkin: so'rash kerak",
    'Одного аттестата мало, учёба в вузе может засчитаться: нужно уточнить',
    'The school certificate alone is not enough, time at a university may count: ask the university',
  ],
  ask_lyceum: [
    'Litsey yoki kollej diplomi kerak, oddiy maktab shahodatnomasi yetmaydi',
    'Нужен диплом лицея или колледжа, обычного школьного аттестата мало',
    'A lyceum or college diploma is needed, an ordinary school certificate is not enough',
  ],
  tell_edu: ["Qayerda va qachon o'qiganingizni yozing", 'Укажите, где и когда вы учились', 'Tell us where and when you studied'],

  or: [' yoki ', ' или ', ' or '],
  no_test: ['Til sertifikati shart emas', 'Языковой сертификат не обязателен', 'No language certificate needed'],
  no_test_but: ['Til sertifikati shart emas ({tests} afzallik beradi)', 'Языковой сертификат не обязателен ({tests} даст преимущество)', 'No language certificate needed ({tests} is an advantage)'],
  lang_unknown: ['Til talabi', 'Требование к языку', 'Language requirement'],
  have: ['Sizda {x}', 'У вас {x}', 'You have {x}'],
  have_they: ['Talabada {x}', 'У студента {x}', 'The student has {x}'],
  other_cert: [
    "Sizda {x}. Ro'yxatda u yo'q, qabul qilinishini oldindan so'rab bilamiz",
    'У вас {x}. В списке его нет, мы заранее уточним, примут ли его',
    'You have {x}. It is not on the list, we will ask first whether it is accepted',
  ],
  other_cert_they: ["Talabada {x}. Ro'yxatda u yo'q: so'rash kerak", 'У студента {x}. В списке его нет: нужно уточнить', 'The student has {x}. It is not on the list: ask the university'],
  no_cert: ["Sizda mos sertifikat hali yo'q", 'Подходящего сертификата у вас пока нет', 'You do not have such a certificate yet'],
  no_cert_they: ["Mos sertifikati hali yo'q", 'Подходящего сертификата пока нет', 'No such certificate yet'],
  tell_cert: ['Sertifikatingizni yozing', 'Укажите свой сертификат', 'Tell us about your certificate'],

  grade: ["O'rtacha baho kamida {n}%", 'Средний балл не ниже {n}%', 'An average grade of {n}% or more'],
  grade_unknown: ["O'rtacha baho", 'Средний балл', 'Average grade'],
  tell_grade: ["O'rtacha bahoingizni yozing", 'Укажите свой средний балл', 'Tell us your average grade'],

  years: ["Kamida {n} yil o'qigan bo'lish", 'Не менее {n} {n:года|лет|лет} обучения', 'At least {n} years of schooling'],
  years_n: ['{n} yil', '{n} {n:год|года|лет}', '{n} {n:year|years}'],
  years_ask: ['{have}. Qabul qilinishini universitetdan oldindan so\'rab bilamiz', '{have}. Мы заранее уточним в университете, примут ли', '{have}. We will ask the university first whether it accepts that'],
  tell_years: ["Maktabda necha yil o'qiganingizni yozing", 'Укажите, сколько лет вы учились в школе', 'Tell us how many years you went to school'],

  close: ['Ariza {day}gacha qabul qilinadi', 'Приём заявок до {day}', 'Applications close on {day}'],
  close_about: ['Ariza taxminan {day}gacha qabul qilinadi', 'Приём заявок примерно до {day}', 'Applications close around {day}'],
  close_unknown: ['Ariza topshirish muddati', 'Срок подачи заявок', 'Closing day'],
  closed: ['Qabul {day} kuni yopilgan', 'Приём закрылся {day}', 'Applications closed on {day}'],
  send_by: ['Bizga {day}gacha yuborsangiz, ulguramiz', 'Успеем, если вы отправите нам до {day}', 'We will be in time if you send it to us by {day}'],
  soft: ['Universitet arizani {day}gacha topshirishni tavsiya qiladi', 'Университет рекомендует подать заявку до {day}', 'The university recommends applying by {day}'],
  soft_passed: ["Bu kun o'tgan, lekin kechroq arizalar ham ko'riladi", 'Этот день прошёл, но рассматривают и более поздние заявки', 'That day has passed, but later applications are looked at too'],
  late: ["Vaqt juda kam: darhol yuborsangiz, urinib ko'ramiz", 'Времени очень мало: отправьте сразу, и мы попробуем', 'Very little time is left: send it at once and we will try'],
  open_next: ['Keyingi qabulni kuting', 'Дождитесь следующего приёма', 'Wait for the next intake'],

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
        : c.state === 'ask' ? t(c.rule === 'lyceum' ? 'ask_lyceum' : they ? 'ask_foundation_they' : 'ask_foundation')
        : c.state === 'fail' ? t(c.rule === 'foundation' ? 'need_foundation' : 'edu_no')
        : undefined;
      return { need: t(c.need), have, tell: t('tell_edu'), to: '/profile/study' };
    }
    if (c.key === 'language') {
      const tests = c.needs.map((n) => testLabel(n.test, n.min)).join(t('or'));
      const need = c.free ? (tests ? t('no_test_but', { tests }) : t('no_test')) : tests || t('lang_unknown');
      const have = c.have ? t(c.state === 'ask' ? (they ? 'other_cert_they' : 'other_cert') : they ? 'have_they' : 'have', { x: testLabel(c.have.test, c.have.score) }) : c.state === 'fail' ? t(they ? 'no_cert_they' : 'no_cert') : undefined;
      return { need, have, tell: t('tell_cert'), to: '/profile/certs' };
    }
    if (c.key === 'grade') return { need: c.need === null ? t('grade_unknown') : t('grade', { n: num(c.need, 1) }), have: c.have !== null && c.need !== null ? t(they ? 'have_they' : 'have', { x: `${num(c.have, 1)}%` }) : undefined, tell: t('tell_grade'), to: '/profile/study' };
    if (c.key === 'years') {
      const have = c.have === null ? undefined : t(they ? 'have_they' : 'have', { x: t('years_n', { n: c.have }) });
      return { need: t('years', { n: c.need }), have: c.state === 'ask' && !they ? t('years_ask', { have: have! }) : have, tell: t('tell_years'), to: '/profile/study' };
    }
    if (c.key === 'deadline') {
      if (!c.close) return { need: t('close_unknown') };
      const day = f.day(c.close);
      if (c.state === 'fail') return { need: t('closed', { day }), have: t('open_next') };
      if (c.state === 'ask') return { need: t('soft', { day }), have: t('soft_passed') };
      return { need: t(c.soft ? 'soft' : ev.intake?.sure === false ? 'close_about' : 'close', { day }), have: c.state === 'near' ? t('late') : c.sendBy ? t('send_by', { day: f.day(c.sendBy) }) : undefined };
    }
    const sum = (n: number) => f.money(n, 'USD');
    return { need: t('budget', { sum: sum(c.need!) }), have: t(they ? 'their_budget' : 'your_budget', { sum: sum(c.have!) }) };
  };
  // Our own remark about the budget is worth a line only when both numbers are known.
  const list = ev.checks.filter((c) => c.key !== 'budget' || c.state !== 'none');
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
              {look && <span className="sr">, {t(look.word)}</span>}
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
