// One colleague: name and role, a link when the password is forgotten, switching off and on again.
import { useState } from 'react';
import type { TeamMember } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useErrorText, useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { team } from '../../i18n/office';
import { FormSheet } from '../../profile/sheet';
import { confirm, Sheet, toast } from '../../ui/float';
import { Btn, ErrorLine, Facts, Icon, Input, Row, Rows } from '../../ui/kit';
import type { Fresh } from './link';
import { RoleChoice, type TeamRole } from './roles';

interface Props { m: TeamMember; onClose: () => void; onLink: (x: Fresh) => void }

export function MemberSheet({ onOff, ...p }: Props & { onOff: () => void }) {
  const me = useMe();
  return p.m.id === me.id ? <Myself {...p} /> : p.m.active ? <Colleague {...p} onOff={onOff} /> : <Away {...p} />;
}

function About({ m }: { m: TeamMember }) {
  const t = useT(team);
  const f = useFmt();
  return (
    <Facts items={[
      [t('email'), <span className="of-any">{m.email}</span>],
      [t('open_apps'), m.active && f.num(m.applications)],
      [t('seen'), m.seen_at ? f.ago(m.seen_at) : t('seen_never')],
    ]} />
  );
}

const changed = () => invalidate('/admin/team', '/staff', '/applications', '/messages');

function Colleague({ m, onClose, onLink, onOff }: Props & { onOff: () => void }) {
  const t = useT(team);
  const say = useErrorText();
  const [name, setName] = useState(m.name);
  const [role, setRole] = useState(m.role as TeamRole);
  const [key, setKey] = useState(false);
  const { busy, error, run } = useAction();
  const dirty = name.trim() !== m.name || role !== m.role;
  const send = async () => {
    if (!name.trim()) return;
    if (role === 'admin' && m.role !== 'admin' && !(await confirm({ title: t('admin_q', { name: m.name }), text: t('admin_q_text'), yes: t('admin_yes') }))) return;
    void run(async () => {
      if (dirty) {
        await api('PATCH', `/admin/team/${m.id}`, { name: name.trim(), role }).finally(changed);
        toast(t('saved'));
      }
      onClose();
    });
  };
  /** What was typed here and not saved would be lost on the way. */
  const away = async (open: () => void) => {
    if (!dirty || (await confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }))) open();
  };
  if (key) return <NewKey m={m} onClose={onClose} onLink={onLink} />;
  return (
    <FormSheet title={m.name} yes={t('save')} busy={busy} onClose={onClose} onSend={() => void send()}>
      <About m={m} />
      <Input label={t('name')} hint={t('name_hint')} value={name} onChange={setName} maxLength={80} autoComplete="off" error={!name.trim() && say(new ApiError('required:name', 400))} />
      <RoleChoice value={role} onChange={setRole} />
      <ErrorLine error={error} />
      <Rows>
        <Row onClick={() => void away(() => setKey(true))} lead={<Icon name="key" />} title={t('key')} sub={t(m.seen_at ? 'key_sub' : 'key_sub_new')} />
        <Row onClick={() => void away(onOff)} lead={<Icon name="prohibit" />} title={t('go_off')} sub={t('go_off_sub')} />
      </Rows>
    </FormSheet>
  );
}

const makeKey = async (m: TeamMember): Promise<Fresh> => ({ name: m.name, email: m.email, days: 1, first: !m.seen_at, link: (await api<{ link: string }>('POST', `/admin/reset-link/${m.id}`)).link });

function NewKey({ m, onClose, onLink }: Props) {
  const t = useT(team);
  const { busy, error, run } = useAction();
  return (
    <Sheet
      title={t('key')} onClose={onClose}
      foot={<><Btn kind="line" onClick={onClose}>{t('cancel')}</Btn><Btn icon="key" busy={busy} onClick={() => void run(async () => onLink(await makeKey(m)))}>{t('key_make')}</Btn></>}
    >
      <div className="stack">
        <p>{t(m.seen_at ? 'key_text' : 'key_text_new', { name: m.name })}</p>
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

/** Switched off: what they did is kept, and they can be let in again. */
function Away({ m, onClose, onLink }: Props) {
  const t = useT(team);
  const { busy, error, run } = useAction();
  const back = () =>
    run(async () => {
      await api('PATCH', `/admin/team/${m.id}`, { active: true }).finally(changed);
      // Whoever has never been in has no password either.
      if (!m.seen_at) return onLink(await makeKey(m));
      toast(t('on_done', { name: m.name }));
      onClose();
    });
  return (
    <Sheet title={m.name} onClose={onClose} foot={<><Btn kind="line" onClick={onClose}>{t('cancel')}</Btn><Btn busy={busy} onClick={() => void back()}>{t('on_yes')}</Btn></>}>
      <div className="stack g20">
        <About m={m} />
        <p>{t(m.seen_at ? 'on_text' : 'on_text_new')}</p>
        {m.seen_at && <p className="muted">{t('on_cases')}</p>}
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

function Myself({ m, onClose }: Props) {
  const t = useT(team);
  return (
    <Sheet title={`${m.name} (${t('you')})`} onClose={onClose} foot={<><Btn kind="line" onClick={onClose}>{t('close')}</Btn><Btn to="/settings">{t('mine_open')}</Btn></>}>
      <div className="stack g20">
        <About m={m} />
        <p>{t('mine_text')}</p>
        <p className="muted">{t('mine_role')}</p>
      </div>
    </Sheet>
  );
}
