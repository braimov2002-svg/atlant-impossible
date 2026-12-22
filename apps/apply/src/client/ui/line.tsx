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
  mailed: ['Asl hujjatlar pochtasi', 'Отправка оригиналов', 'Posting the originals'],
  review: ["Universitet ko'rib chiqishi", 'Рассмотрение', 'Review'],
  interview: ['Suhbat', 'Собеседование', 'Interview'],
  enrolled: ["O'rinni tasdiqlash", 'Подтверждение места', 'Confirming the place'],
};

export function Route({ line, shape }: { line: Station[]; /** mini: without words, for lists; col: down the page; auto: across the page where there is room, down it where there is not */ shape: 'mini' | 'col' | 'auto' }) {
  const { lang } = useApp();
  const t = useT(texts);
  const f = useFmt();
  const name = (s: Station) => (s.status === 'decision' ? t('decision') : f.name(s.state === 'next' ? (AHEAD[s.key] ?? STATUSES[s.status]) : STATUSES[s.status]));
  const when = (s: Station) => {
    if (s.state === 'now' && s.due) return s.key === 'interview' ? f.moment(s.due) : s.key === 'review' || s.key === 'decision' ? t('expected', { day: f.day(s.due) }) : t('until', { day: f.day(s.due) });
    if (s.at) return f.day(s.at);
    if (!s.due) return '';
    return s.key === 'interview' ? f.moment(s.due) : s.key === 'sent' ? t('until', { day: f.day(s.due) }) : t('expected', { day: f.day(s.due) });
  };
  const now = line.findIndex((s) => s.state === 'now');
  if (shape === 'mini') {
    return (
      <ol className="route mini" role="img" aria-label={now < 0 ? t('way') : t('step_of', { n: now + 1, total: line.length, name: name(line[now]) })}>
        {line.map((s) => <li key={s.key} className={`${s.state} ${s.tone}`}><span className="st-dot" /></li>)}
      </ol>
    );
  }
  return (
    <div className="route-box">
      <ol className={`route col ${shape}`} aria-label={t('way')} lang={lang}>
        {line.map((s) => (
          <li key={s.key} className={`${s.state} ${s.tone}`} aria-current={s.state === 'now' ? 'step' : undefined}>
            <span className="st-dot" aria-hidden="true" />
            <span className="st-text"><span className="st-name">{name(s)}</span>{when(s) && <span className="st-when">{when(s)}</span>}</span>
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
