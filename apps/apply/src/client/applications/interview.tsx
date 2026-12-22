// The interview: when, where, how to get there and how to prepare.
import type { AppDetail } from '../../shared/types';
import { tashkentToday } from '../../shared/dates';
import { useFmt, useT } from '../context';
import { applications } from '../i18n/applications';
import { Btn, CopyBtn, Icon, Section } from '../ui/kit';
import { Panel, type Frame } from './panel';
import { isOver, msOf } from './when';

const isLink = (place: string) => /^https?:\/\/\S+$/.test(place);

export function Interview(frame: Frame) {
  const { a } = frame;
  const t = useT(applications);
  const f = useFmt();
  if (!a.interview_at) return <Panel {...frame} title={t('interview_none_big')} text={t('interview_none_text')} />;
  if (isOver(a)) {
    return (
      <Panel {...frame} title={t('interview_was_big', { day: f.day(tashkentToday(new Date(msOf(a.interview_at)))) })} text={t('interview_was_text')}>
        <div className="ap-do"><Btn size="l" kind="line" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn></div>
      </Panel>
    );
  }
  const link = isLink(a.interview_place);
  const add = () => save(`${a.university.slug}.ics`, calendarOf(a, t('interview_event', { uni: a.university.name })));
  return (
    <Panel {...frame} title={t('interview_big', { when: f.moment(a.interview_at) })} text={t('interview_text')}>
      {a.interview_place && !link && (
        <p className="ap-place"><Icon name="map-pin" /><span><span className="sr">{t('interview_place')}: </span>{a.interview_place}</span><CopyBtn text={a.interview_place} label={`${t('interview_place')}: ${t('copy')}`} /></p>
      )}
      <div className="ap-do">
        {link && <Btn size="l" icon="video-camera" href={a.interview_place}>{t('interview_join')}</Btn>}
        <Btn size="l" kind={link ? 'line' : 'main'} icon="calendar-check" onClick={add}>{t('interview_add')}</Btn>
      </div>
    </Panel>
  );
}

/** Plain advice that holds for any interview: nothing here pretends to know this university's questions. */
export function Prepare({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const steps = [a.interview_place && (isLink(a.interview_place) ? 'prep_line' : 'prep_road'), 'prep_passport', 'prep_why', 'prep_repeat', 'prep_early'] as const;
  return <Section title={t('prep')}><ul className="ap-list-plain">{steps.map((k) => k && <li key={k}>{t(k)}</li>)}</ul></Section>;
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
/** Commas, semicolons and line ends have a meaning of their own in a calendar file, and its lines are short. */
const clean = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const fold = (line: string) => line.replace(/(.{60})(?=.)/gu, '$1\r\n ');

/** An .ics file every calendar opens. Without an end: nobody has told us how long it takes. */
export function calendarOf(a: AppDetail, title: string) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlant Apply//Interview//EN', 'BEGIN:VEVENT',
    `UID:interview-${a.id}@atlant-apply`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(msOf(a.interview_at!))}`,
    `SUMMARY:${clean(title)}`, ...(a.interview_place ? [`LOCATION:${clean(a.interview_place)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${clean(title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
