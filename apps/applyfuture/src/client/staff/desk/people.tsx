// The people of a case: the student with every way to reach them, and who of us keeps it.
import { useState, type ReactNode } from 'react';
import type { AppDetail, Person, StudentDetail, Thread } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useFmt, useMe, useT } from '../../context';
import { invalidate, useAction, useGet, type Query } from '../../data';
import { desk } from '../../i18n/desk';
import { go, Link } from '../../router';
import { confirm, Menu, Sheet, toast } from '../../ui/float';
import type { IconName } from '../../ui/icons';
import { Avatar, Btn, CopyBtn, ErrorLine, Icon, Section, Select, Show } from '../../ui/kit';
import type { Open } from './case';

/** The conversation with a student, without opening it; null where there is none, undefined until that is known. */
export function useThread(student: number) {
  const all = useGet<{ threads: Thread[] }>('/staff/threads').data?.threads;
  return all && (all.find((x) => x.student.id === student) ?? null);
}

export function StudentPart({ a, q, open }: { a: AppDetail; q: Query<StudentDetail>; open: (o: Open) => void }) {
  const t = useT(desk);
  return (
    <Section title={t('student')} action={<Link className="link" to={`/staff/students/${a.student!.id}`}>{t('student_page')}</Link>}>
      <Show q={q} lines={3}>{(who) => <Reach who={who} open={open} />}</Show>
    </Section>
  );
}

function Reach({ who, open }: { who: StudentDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  const line = (icon: IconName, what: string, text: string, href?: string, shown: ReactNode = text) => text && (
    <li><Icon name={icon} size={20} />{href ? <a className="link dk-tap" href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{shown}</a> : <span>{shown}</span>}<CopyBtn text={text} label={t('copy_of', { what })} /></li>
  );
  const p = who.profile.person;
  const phone = who.phone || p.phone;
  const unread = useThread(who.id)?.unread ?? 0;
  const [box, host] = who.email.split('@');
  return (
    <div className="stack g12">
      <ul className="dk-reach">
        {line('phone', t('d_phone'), phone, `tel:${phone}`, f.phone(phone))}
        {line('telegram-logo', 'Telegram', p.telegram && `@${p.telegram}`, `https://t.me/${p.telegram}`)}
        {line('envelope-simple', 'Email', who.email, `mailto:${who.email}`, <>{box}@<wbr />{host}</>)}
        <li><Icon name="translate" size={20} /><span>{t(`lang_${who.lang}`)}</span></li>
      </ul>
      <div><Btn kind={unread ? 'line' : 'soft'} size="s" icon="chat-circle-text" onClick={() => open({ do: 'talk' })}>{unread ? t('talk_new', { n: unread }) : t('write')}</Btn></div>
    </div>
  );
}

/** On a phone the student stays within reach of the thumb, however long the page is. */
export function ReachMenu({ student }: { student: Person }) {
  const t = useT(desk);
  const who = useGet<StudentDetail>(`/staff/students/${student.id}`).data;
  if (!who) return null;
  const { phone, telegram } = who.profile.person;
  const number = who.phone || phone;
  return (
    <Menu
      icon="phone" label={t('reach', { name: student.name })}
      items={[
        !!number && { label: t('reach_call'), icon: 'phone', run: () => location.assign(`tel:${number}`) },
        !!telegram && { label: 'Telegram', icon: 'telegram-logo', run: () => window.open(`https://t.me/${telegram}`, '_blank', 'noreferrer') },
        { label: t('write'), icon: 'chat-circle-text', run: () => void go(`/staff/messages?student=${student.id}`) },
      ]}
    />
  );
}

export function KeeperPart({ a, open }: { a: AppDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const me = useMe();
  const { busy, error, run } = useAction();
  const mine = a.staff?.id === me.id;
  if (a.status === 'draft') return null; // A draft has nobody yet: it is the student's own.
  const take = async () => {
    if (a.staff && !(await confirm({ title: t('take_q'), text: t('take_text', { name: a.staff.name }), yes: t('take'), no: t('cancel') }))) return;
    await run(async () => {
      // The server gives it to whoever asks last, so a colleague who was quicker by a moment is noticed here.
      const now = await api<AppDetail>('GET', `/applications/${a.id}`).catch((x: unknown) => {
        if (x instanceof ApiError && x.code === 'not_found') return null;
        throw x;
      });
      const late = !now || (now.staff && now.staff.id !== a.staff?.id && now.staff.id !== me.id);
      if (!late) await api('PATCH', `/applications/${a.id}/work`, { staff_id: me.id });
      invalidate();
      if (!late) toast(t('taken'));
      else if (now) toast(t('take_late', { name: now.staff!.name }), { tone: 'warn' });
    });
  };
  return (
    <Section title={t('keeper')} action={<Btn kind="quiet" size="s" onClick={() => open({ do: 'keeper' })}>{t('hand_over')}</Btn>}>
      <div className="stack g12">
        {a.staff ? <p className="dk-person"><Avatar name={a.staff.name} size={36} /><span><b>{a.staff.name}</b>{mine && <small className="muted">{t('that_is_you')}</small>}</span></p> : <p className="muted">{t('keeper_none')}</p>}
        {!mine && <div><Btn kind="soft" size="s" icon="user-plus" busy={busy} onClick={() => void take()}>{t('take')}</Btn></div>}
        <ErrorLine error={error} />
      </div>
    </Section>
  );
}

const NOBODY = 'nobody';
export function KeeperSheet({ a, who, onClose }: { a: AppDetail; who: StudentDetail | undefined; onClose: () => void }) {
  const t = useT(desk);
  const me = useMe();
  const { busy, error, run } = useAction();
  const people = useGet<{ people: Person[] }>('/staff/people');
  const [to, setTo] = useState('');
  // Whoever is neither an admin nor in charge of the student sees only what is their own.
  const gone = !!to && to !== NOBODY && Number(to) !== me.id && me.role !== 'admin' && who?.manager?.id !== me.id;
  const save = () => run(async () => {
    await api('PATCH', `/applications/${a.id}/work`, { staff_id: to === NOBODY ? null : Number(to) });
    toast(t(to === NOBODY ? 'freed' : 'handed'));
    onClose();
    if (gone) await go('/staff/queue', { replace: true });
    invalidate();
  });
  return (
    <Sheet title={t('hand_q')} onClose={onClose} foot={<><Btn kind="quiet" onClick={onClose}>{t('cancel')}</Btn><Btn disabled={!to} busy={busy} onClick={() => void save()}>{t(to === NOBODY ? 'hand_free' : 'hand_yes')}</Btn></>}>
      <div className="stack g20">
        <Select
          label={t('keeper')} value={to} onChange={setTo}
          options={[...(people.data?.people ?? []).filter((x) => x.id !== a.staff?.id).map((x) => ({ value: String(x.id), label: x.name })), ...(a.staff ? [{ value: NOBODY, label: t('hand_nobody') }] : [])]}
        />
        <p className="muted">{t(gone ? 'hand_gone' : to === NOBODY ? 'hand_nobody_text' : 'hand_text')}</p>
        <ErrorLine error={error ?? people.error} />
      </div>
    </Sheet>
  );
}
