// What the university has said: the number, the days; and the post.
import { useState, type ReactNode } from 'react';
import { noticeText } from '../../../shared/notify';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { Sheet, toast } from '../../ui/float';
import { Btn, CopyBtn, ErrorLine, Facts, Section } from '../../ui/kit';
import type { Open } from './case';
import { changesOf, Fields, isUrl, known, Told, useForm, usePast, useTheirClock, type FieldKey } from './form';
import { Site } from './letters';
import { isTheirs } from './words';

export function WorkPart({ a, open }: { a: AppDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  if (a.status === 'draft') return null;
  const copy = (text: string | undefined, what: string, shown: ReactNode = text) => text && <span className="dk-copyable"><span>{shown}</span><CopyBtn text={text} label={t('copy_of', { what })} /></span>;
  const items: [string, ReactNode][] = [
    [t('f_number'), copy(a.number, t('f_number'))],
    [t('w_answer'), a.turn !== 'nobody' && a.status !== 'accepted' && a.expected_on && `${t('about_date')} ${f.day(a.expected_on)}`],
    [t('f_interview_at'), a.interview_at && f.moment(a.interview_at)],
    [t('f_interview_place'), a.interview_place && (isUrl(a.interview_place) ? <Site url={a.interview_place} /> : a.interview_place)],
    [t('w_offer'), a.offer_until && f.day(a.offer_until)],
    [t('f_courier'), a.post?.courier],
    [t('f_tracking'), copy(a.post?.tracking, t('f_tracking'))],
  ];
  const any = items.some(([, v]) => v);
  return (
    <Section title={t('work')} action={<Btn kind="quiet" size="s" onClick={() => open({ do: 'work' })}>{t(any ? 'edit' : 'add')}</Btn>}>
      {any ? <Facts items={items} /> : <p className="muted">{t('work_none')}</p>}
    </Section>
  );
}

/** Corrected without a step. */
export function WorkSheet({ a, who, onClose }: { a: AppDetail; who: StudentDetail | undefined; onClose: () => void }) {
  const t = useT(desk);
  const { busy, error, run } = useAction();
  const [first] = useState(() => known(a));
  const [form, setForm] = useState(first);
  const names: FieldKey[] = [
    'number', 'expected_on', ...(a.status === 'interview' || a.interview_at ? (['interview_at', 'interview_place'] as const) : []),
    ...(a.status === 'accepted' || a.offer_until ? (['offer_until'] as const) : []), 'courier', 'tracking',
  ];
  const change = changesOf(names, form, first);
  const dirty = Object.keys(change).length > 0;
  const { id, early, stops, close } = useForm(dirty, onClose);
  const bad = usePast()(form, first);
  const save = () => {
    if (stops()) return;
    if (!dirty) return onClose();
    void run(async () => {
      await api('PATCH', `/applications/${a.id}/work`, change);
      invalidate();
      toast(t('saved'));
      onClose();
    });
  };
  const lang = who?.lang ?? 'uz';
  const theirs = useTheirClock()(a, form.interview_at);
  // Another hour or place is told to the student at once.
  const told = a.status === 'interview' && form.interview_at && ('interview_at' in change || 'interview_place' in change);
  return (
    <Sheet title={t('work')} onClose={() => void close()} foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn type="submit" form={id} busy={busy}>{t(told ? 'step_yes' : 'save')}</Btn></>}>
      <form id={id} className="stack g20" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Fields names={names} form={form} set={setForm} bad={early ? bad : undefined} hint={{ expected_on: t('h_expected'), offer_until: t(isTheirs(a) ? 'h_expected' : 'h_offer'), interview_at: theirs, interview_place: t('h_place') }} />
        {told && <Told lang={lang} {...noticeText('interview', { uni: a.university.name, at: form.interview_at, place: form.interview_place }, lang)} />}
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}
