// The interview: when, where, how to get there and how to prepare.
import { daysBetween, serverNow, tashkentToday } from '../../shared/dates';
import { give } from '../files';
import type { AppDetail } from '../../shared/types';
import { useFmt, useT } from '../context';
import { applications } from '../i18n/applications';
import { Btn, CopyBtn, Icon, Section } from '../ui/kit';
import { Panel, type Frame } from './panel';
import { isOut, isOver, msOf } from './when';
import { useWords } from './words';

const isLink = (place: string) => /^https?:\/\/\S+$/.test(place);

export function Interview(frame: Frame) {
  const { a, tell } = frame;
  const t = useWords()(a);
  const f = useFmt();
  const out = isOut(a);
  if (!a.interview_at) {
    return (
      <Panel {...frame} title={t('interview_none_big')} text={t('interview_none_text')}>
        {out && (
          <div className="ap-do">
            <Btn size="l" icon="calendar-plus" onClick={() => tell('change')}>{t('day_add')}</Btn>
            <Btn size="l" kind="line" onClick={() => tell('answer')}>{t('answered')}</Btn>
          </div>
        )}
      </Panel>
    );
  }
  if (isOver(a)) {
    return (
      <Panel {...frame} title={t('interview_was_big')} text={t('interview_was_text')}>
        <div className="ap-do">
          {out ? (
            <>
              <Btn size="l" onClick={() => tell('answer')}>{t('answered')}</Btn>
              <Btn size="l" kind="line" icon="pencil-simple" onClick={() => tell('change')}>{t('day_change')}</Btn>
            </>
          ) : <Btn size="l" kind="line" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn>}
        </div>
      </Panel>
    );
  }
  const at = msOf(a.interview_at);
  const day = tashkentToday(new Date(at));
  const moment = f.moment(a.interview_at);
  // «bugun, 10:00» and «ertaga, 10:00» are nearer than any date.
  const when = daysBetween(tashkentToday(), day) > 1 ? moment : `${f.until(day)}, ${moment.split(', ').at(-1)}`;
  const ahead = at > +serverNow();
  const link = isLink(a.interview_place);
  const add = () => give(new Blob([calendarOf(a, t('interview_event', { uni: a.university.name }))], { type: 'text/calendar;charset=utf-8' }), `${a.university.slug}.ics`);
  return (
    <Panel {...frame} title={t(ahead ? 'interview_big' : 'interview_now_big', { when })} text={[ahead && t('interview_zone'), t('interview_text')].filter(Boolean).join(' ')}>
      {a.interview_place && !link && (
        <p className="ap-place"><Icon name="map-pin" /><span><span className="sr">{t('interview_place')}: </span>{a.interview_place}</span><CopyBtn text={a.interview_place} label={`${t('interview_place')}: ${t('copy')}`} /></p>
      )}
      <div className="ap-do">
        {link && <Btn size="l" icon="video-camera" href={a.interview_place}>{t('interview_join')}</Btn>}
        {ahead && <Btn size="l" kind={link ? 'line' : 'main'} icon="calendar-check" onClick={add}>{t('interview_add')}</Btn>}
        {out && <Btn size="l" kind="quiet" icon="pencil-simple" onClick={() => tell('change')}>{t('day_change')}</Btn>}
        {out && <Btn size="l" kind="quiet" onClick={() => tell('answer')}>{t('answered_early')}</Btn>}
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
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ApplyFuture//Interview//EN', 'BEGIN:VEVENT',
    `UID:interview-${a.id}@applyfuture`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(msOf(a.interview_at!))}`,
    `SUMMARY:${clean(title)}`, ...(a.interview_place ? [`LOCATION:${clean(a.interview_place)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${clean(title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}

