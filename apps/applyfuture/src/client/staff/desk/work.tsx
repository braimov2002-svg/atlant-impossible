// What the university has given us: the number, the portal, the days; and the post.
import { useState, type ReactNode } from 'react';
import { noticeText } from '../../../shared/notify';
import { turnOf } from '../../../shared/status';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { Sheet, toast } from '../../ui/float';
import { Btn, CopyBtn, ErrorLine, Facts, Section } from '../../ui/kit';
import type { Open } from './case';
import { changesOf, Fields, isUrl, known, Told, useForm, usePast, useTheirClock, type FieldKey } from './form';
import { Site } from './letters';

export function WorkPart({ a, open }: { a: AppDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  if (a.status === 'draft') return null;
  const copy = (text: string | undefined, what: string, shown: ReactNode = text) => text && <span className="dk-copyable"><span>{shown}</span><CopyBtn text={text} label={t('copy_of', { what })} /></span>;
  const items: [string, ReactNode][] = [
    [t('f_number'), copy(a.portal?.number, t('f_number'))],
    [t('portal'), a.portal?.url && <Site url={a.portal.url} />],
    [t('f_portal_login'), copy(a.portal?.login, t('f_portal_login'))],
    [t('f_portal_password'), a.portal?.has_password && <Secret key={a.staff?.id} a={a} />],
    [t('w_answer'), turnOf(a.status) !== 'nobody' && a.status !== 'accepted' && a.expected_on && `${t('about_date')} ${f.day(a.expected_on)}`],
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

/** Asked for on a press only: every look is written to the log. Begins anew with every keeper. */
function Secret({ a }: { a: AppDetail }) {
  const t = useT(desk);
  const { busy, error, run } = useAction();
  const [word, setWord] = useState('');
  if (word) return <span className="dk-copyable"><span className="dk-secret">{word}</span><CopyBtn text={word} label={t('copy_of', { what: t('f_portal_password') })} /><Btn kind="quiet" size="s" onClick={() => setWord('')}>{t('secret_hide')}</Btn></span>;
  // Only who keeps the case sees it.
  if (error instanceof ApiError && error.code === 'take_first') return <span className="dk-refused">{t('take_first')}</span>;
  return (
    <>
      <div className="cluster g8">
        <Btn kind="soft" size="s" icon="eye" busy={busy} onClick={() => void run(async () => setWord((await api<{ password: string }>('GET', `/applications/${a.id}/portal`)).password))}>{t('secret_show')}</Btn>
        <small>{t('secret_log')}</small>
      </div>
      <ErrorLine error={error} />
    </>
  );
}

/** Corrected without a step. */
export function WorkSheet({ a, who, onClose }: { a: AppDetail; who: StudentDetail | undefined; onClose: () => void }) {
  const t = useT(desk);
  const { busy, error, run } = useAction();
  const [first] = useState(() => known(a));
  const [form, setForm] = useState(first);
  const names: FieldKey[] = [
    'number', 'portal_url', 'portal_login', 'portal_password', 'expected_on', ...(a.status === 'interview' || a.interview_at ? (['interview_at', 'interview_place'] as const) : []),
    ...(a.status === 'accepted' || a.offer_until ? (['offer_until'] as const) : []), 'courier', 'tracking',
  ];
  const change = changesOf(names, form, first);
  const dirty = Object.keys(change).length > 0;
  const { id, early, stops, close } = useForm(dirty, onClose);
  const url = form.portal_url.trim();
  const bad = { ...usePast()(form, first), portal_url: !!url && !isUrl(url) && t('need_url') };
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
    <Sheet title={t('work')} onClose={() => void close()} foot={<><Btn kind="quiet" onClick={() => void close()}>{t('cancel')}</Btn><Btn type="submit" form={id} busy={busy}>{t(told ? 'step_yes' : 'save')}</Btn></>}>
      <form id={id} className="stack g20" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Fields names={names} form={form} set={setForm} bad={early ? bad : undefined} hint={{ portal_url: t('h_portal'), expected_on: t('h_expected'), portal_password: t(a.portal?.has_password ? 'h_password_has' : 'h_password'), offer_until: t('h_offer'), interview_at: theirs, interview_place: t('h_place') }} />
        {told && <Told lang={lang} {...noticeText('interview', { uni: a.university.name, at: form.interview_at, place: form.interview_place }, lang)} />}
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}
