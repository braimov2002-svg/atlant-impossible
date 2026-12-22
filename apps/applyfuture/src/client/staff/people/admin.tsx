// What only the administrator may do with a student: hand over, let in again, erase.
import { useState } from 'react';
import { isFinal } from '../../../shared/status';
import type { Person, StudentDetail } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useErrorText, useMe, useT } from '../../context';
import { invalidate, useAction, useGet } from '../../data';
import { people } from '../../i18n/people';
import { FormSheet } from '../../profile/sheet';
import { go } from '../../router';
import { Menu, Sheet, toast } from '../../ui/float';
import { Banner, Btn, Choice, CopyBtn, ErrorLine, Facts, Input, Show } from '../../ui/kit';
import { useShowWrong } from './wrong';

export function AdminMenu({ s }: { s: StudentDetail }) {
  const t = useT(people);
  const [open, setOpen] = useState<'key' | 'erase' | null>(null);
  return (
    <>
      <Menu label={t('more_deeds')} items={[
        { label: t('key_new'), icon: 'key', run: () => setOpen('key') },
        { label: t('see_log'), icon: 'list-magnifying-glass', run: () => void go(`/staff/log?student=${s.id}`) },
        { label: t('erase'), icon: 'trash', bad: true, run: () => setOpen('erase') },
      ]} />
      {open === 'key' && <NewKey s={s} onClose={() => setOpen(null)} />}
      {open === 'erase' && <Erase s={s} onClose={() => setOpen(null)} />}
    </>
  );
}

export function HandOver({ s, onClose }: { s: StudentDetail; onClose: () => void }) {
  const t = useT(people);
  const me = useMe();
  const team = useGet<{ people: Person[] }>('/staff/people');
  const [to, setTo] = useState(String(s.manager?.id ?? 0));
  const { busy, error, run } = useAction();
  const send = () =>
    run(async () => {
      const id = Number(to);
      if (id !== (s.manager?.id ?? 0)) {
        try {
          await api('PATCH', `/staff/students/${s.id}`, { manager_id: id || null });
        } finally {
          invalidate('/staff', '/applications', '/messages');
        }
        const name = team.data?.people.find((x) => x.id === id)?.name;
        toast(name ? t('handed', { name }) : t('handed_none'));
      }
      onClose();
    });
  return (
    <FormSheet title={t('hand_q')} yes={t('save')} busy={busy} onClose={onClose} onSend={() => void send()}>
      <p>{t('hand_text')}</p>
      <Show q={team} lines={3}>
        {(d) => <Choice label={t('keeper')} hideLabel value={to} onChange={setTo} options={[...d.people.map((x) => ({ value: String(x.id), label: x.id === me.id ? t('you') : x.name })), { value: '0', label: t('hand_none') }]} />}
      </Show>
      <ErrorLine error={error} />
    </FormSheet>
  );
}

/** The link is shown once: the server keeps only its print. */
function NewKey({ s, onClose }: { s: StudentDetail; onClose: () => void }) {
  const t = useT(people);
  const [link, setLink] = useState('');
  const { busy, error, run } = useAction();
  const make = () => run(async () => setLink((await api<{ link: string }>('POST', `/admin/reset-link/${s.id}`)).link));
  return (
    <Sheet
      title={t(link ? 'key_ready' : 'key_new')} onClose={onClose}
      foot={link ? <Btn kind="line" onClick={onClose}>{t('done')}</Btn> : <><Btn kind="line" onClick={onClose}>{t('cancel')}</Btn><Btn icon="key" busy={busy} onClick={() => void make()}>{t('key_make')}</Btn></>}
    >
      <div className="stack g20">
        {link ? (
          <>
            <Input readOnly label={t('key_of', { name: s.name })} value={link} onChange={() => {}} onFocus={(e) => e.currentTarget.select()} />
            <div><CopyBtn kind="main" text={link}>{t('copy_link')}</CopyBtn></div>
            <p>{t('key_hand')}</p>
            <p className="muted">{t('key_once')}</p>
          </>
        ) : (
          <>
            <p>{t('key_text')}</p>
            <ErrorLine error={error} />
          </>
        )}
      </div>
    </Sheet>
  );
}

function Erase({ s, onClose }: { s: StudentDetail; onClose: () => void }) {
  const t = useT(people);
  const text = useErrorText();
  const [typed, setTyped] = useState('');
  const { busy, error, run } = useAction();
  const wrong = error instanceof ApiError && error.code === 'bad_confirm';
  const box = useShowWrong(error);
  // What a university already has can only be called back there.
  const there = s.apps.filter((a) => !isFinal(a.status) && a.line.some((x) => x.key === 'sent' && x.state !== 'next'));
  const send = () =>
    run(async () => {
      await api('POST', `/admin/students/${s.id}/erase`, { confirm: typed.trim() });
      toast(t('erased'));
      await go('/staff/students', { replace: true });
      invalidate();
    });
  return (
    <FormSheet danger title={t('erase_q', { name: s.name })} yes={t('erase_yes')} busy={busy} onClose={onClose} onSend={() => void send()}>
      <Facts items={[[t('erase_goes'), t('erase_goes_text')], [t('erase_stays'), t('erase_stays_text')]]} />
      {there.length > 0 && <Banner tone="warn">{t('erase_apps', { list: there.map((a) => a.university.name).join(', ') })}</Banner>}
      <div ref={box}>
        <Input
          label={t('erase_type', { email: s.email })} type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={setTyped}
          error={wrong ? t('erase_differs') : error ? text(error) : undefined}
        />
      </div>
    </FormSheet>
  );
}
