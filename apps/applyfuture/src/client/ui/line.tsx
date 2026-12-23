// The way of an application drawn as a line with stations.
import type { ReactNode } from 'react';
import type { Names } from '../../shared/names';
import { STATUSES, type Station, type StationKey } from '../../shared/status';
import { useApp, useFmt, useT } from '../context';
import { dict } from '../i18n';

const texts = dict({
  way: ["Arizaning yo'li", 'Путь заявки', 'The way of the application'],
  step_of: ['{n}-bekat, jami {total}: {name}', 'Станция {n} из {total}: {name}', 'Station {n} of {total}: {name}'],
  decision: ['Universitet javobi', 'Ответ университета', "The university's answer"],
  until: ['{day}gacha', 'до {day}', 'by {day}'],
  expected: ['taxminan {day}', 'примерно {day}', 'around {day}'],
});
/** A station not reached yet is named by what will happen there. */
const AHEAD: Partial<Record<StationKey, Names>> = {
  draft: ['Tayyorlash', 'Подготовка', 'Preparation'],
  submitted: ["Bizning tekshiruv", 'Наша проверка', 'Our check'],
  sent: ['Universitetga topshirish', 'Подача в университет', 'Submission to the university'],
  mailed: ["Asl hujjatlarni jo'natish", 'Отправка оригиналов', 'Posting the originals'],
  review: ["Universitet ko'rib chiqishi", 'Рассмотрение', 'Review'],
  interview: ['Suhbat', 'Собеседование', 'Interview'],
  enrolled: ["O'rinni tasdiqlash", 'Подтверждение места', 'Confirming the place'],
};
/** One already behind is named by what has happened there. */
const PASSED: Partial<Record<StationKey, Names>> = {
  draft: ['Tayyorlandi', 'Подготовлено', 'Prepared'],
  submitted: ['Tekshirildi', 'Проверено', 'Checked'],
  mailed: ["Asl hujjatlar jo'natildi", 'Оригиналы отправлены', 'Originals posted'],
  review: ["Universitet ko'rib chiqdi", 'Рассмотрено университетом', 'Reviewed by the university'],
  interview: ["Suhbat bo'lib o'tdi", 'Собеседование прошло', 'Interview held'],
};
/** Whether what the station stands for really happened: it may have been passed over, or the application taken back in the middle of it. */
function happened(line: Station[], i: number) {
  const { key, at } = line[i];
  if (line[i + 1]?.status === 'withdrawn') return key === 'sent' || key === 'mailed';
  return !!at || (key !== 'mailed' && key !== 'interview');
}

export function Route({ line, shape }: { line: Station[]; /** mini: without words, for lists; col: down the page; auto: across the page where there is room, down it where there is not */ shape: 'mini' | 'col' | 'auto' }) {
  const { lang } = useApp();
  const t = useT(texts);
  const f = useFmt();
  const name = (s: Station, i: number) => {
    if (s.status === 'decision') return t('decision');
    const words = s.state === 'now' ? undefined : s.state === 'done' && happened(line, i) ? PASSED : AHEAD;
    return f.name(words?.[s.key] ?? STATUSES[s.status]);
  };
  const by = (s: Station, last: boolean) => t(last && !s.about ? 'until' : 'expected', { day: f.day(s.due!) });
  const when = (s: Station) => {
    // The day the answer is expected stands at the answer.
    if (s.key === 'review' && line.some((x) => x.key === 'decision' && x.due === s.due)) return s.at ? f.day(s.at) : '';
    if (s.state === 'now' && s.due) return s.key === 'interview' ? f.moment(s.due) : by(s, s.status === 'submitted' || s.status === 'preparing');
    if (s.at) return f.day(s.at);
    if (!s.due) return '';
    return s.key === 'interview' ? f.moment(s.due) : by(s, s.key === 'sent' || s.key === 'preparing');
  };
  const now = line.findIndex((s) => s.state === 'now');
  if (shape === 'mini') {
    return (
      <ol className="route mini" role="img" aria-label={now < 0 ? t('way') : t('step_of', { n: now + 1, total: line.length, name: name(line[now], now) })}>
        {line.map((s) => <li key={s.key} className={`${s.state} ${s.tone}`}><span className="st-dot" /></li>)}
      </ol>
    );
  }
  return (
    <div className="route-box">
      <ol className={`route col ${shape}`} aria-label={t('way')} lang={lang}>
        {line.map((s, i) => (
          <li key={s.key} className={`${s.state} ${s.tone}`} aria-current={s.state === 'now' ? 'step' : undefined}>
            <span className="st-dot" aria-hidden="true" />
            <span className="st-text"><span className="st-name">{name(s, i)}</span>{when(s) && <span className="st-when">{when(s)}</span>}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Any other things that happen one after another, drawn as the same line. */
export function Steps({ label, steps }: { label: string; steps: { title: ReactNode; text?: ReactNode; state?: 'done' | 'now' | 'next' }[] }) {
  return (
    <ol className="route col" aria-label={label}>
      {steps.map((s, i) => (
        <li key={i} className={s.state ?? 'done'} aria-current={s.state === 'now' ? 'step' : undefined}>
          <span className="st-dot" aria-hidden="true" />
          <span className="st-text"><span className="st-name">{s.title}</span>{s.text && <span className="st-when">{s.text}</span>}</span>
        </li>
      ))}
    </ol>
  );
}
