// A new colleague: name, address, role. What comes back is the link that lets them in.
import { useState } from 'react';
import type { StudentRow, TeamMember } from '../../../shared/types';
import { wrongEmail } from '../../account/form';
import { api, ApiError, qs } from '../../api';
import { useErrorText, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { team } from '../../i18n/office';
import { FormSheet } from '../../profile/sheet';
import { Sheet } from '../../ui/float';
import { Banner, Btn, ErrorLine, Input } from '../../ui/kit';
import type { Fresh } from './link';
import { RoleChoice, type TeamRole } from './roles';

/** Whose the address is: a colleague's, a student's, or nobody's we can name. */
type Taken = { who?: TeamMember; student?: StudentRow };

export function AddSheet({ list, onClose, onLink, onSee }: { list: TeamMember[]; onClose: () => void; onLink: (x: Fresh) => void; onSee: (m: TeamMember) => void }) {
  const t = useT(team);
  const say = useErrorText();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('staff');
  const [tried, setTried] = useState(false);
  const [taken, setTaken] = useState<Taken>();
  const [joined, setJoined] = useState(false);
  const { busy, error, run, clear } = useAction();
  const mail = email.trim().toLowerCase();
  const wrong = wrongEmail(email);

  const whose = async (): Promise<Taken> => {
    const same = (x: { email: string }) => x.email.toLowerCase() === mail;
    const who = list.find(same);
    return who ? { who } : { student: (await api<{ students: StudentRow[] }>('GET', `/staff/students${qs({ q: mail })}`)).students.find(same) };
  };
  const send = () => {
    setTried(true);
    if (!name.trim() || wrong) return;
    void run(async () => {
      try {
        const { link } = await api<{ link: string }>('POST', '/admin/team', { name: name.trim(), email: mail, role });
        invalidate('/admin/team', '/staff/people');
        onLink({ name: name.trim(), email: mail, link, days: 7, first: true });
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'email_taken')) throw e;
        setTaken(await whose());
      }
    });
  };
  /** Somebody who had signed up as a student before being asked to join. */
  const join = ({ id }: StudentRow) =>
    run(async () => {
      const { link } = await api<{ link?: string }>('PATCH', `/admin/team/${id}`, { name: name.trim(), role });
      invalidate();
      link ? onLink({ name: name.trim(), email: mail, link, days: 7, first: true }) : setJoined(true);
    });

  if (joined) {
    return (
      <Sheet title={t('joined', { name: name.trim() })} onClose={onClose} foot={<Btn onClick={onClose}>{t('done')}</Btn>}>
        <p>{t('joined_text')}</p>
      </Sheet>
    );
  }
  const who = taken?.who;
  const student = taken?.student;
  return (
    <FormSheet title={t('add')} yes={t('create')} busy={busy} onClose={onClose} onSend={send}>
      <Input label={t('name')} hint={t('name_hint')} value={name} onChange={setName} maxLength={80} autoComplete="off" error={tried && !name.trim() && say(new ApiError('required:name', 400))} />
      <div className="stack g8">
        <Input
          label={t('email')} hint={t('email_hint')} type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100}
          value={email} onChange={(v) => { setEmail(v); setTaken(undefined); clear(); }}
          error={tried && wrong ? (wrong === 'required:email' ? t('email_none') : say(new ApiError(wrong, 400))) : who ? t(who.active ? 'taken_here' : 'taken_off', { name: who.name }) : taken && !student && t('taken_other')}
        />
        {who && <div><Btn kind="soft" size="s" onClick={() => onSee(who)}>{t('taken_open')}</Btn></div>}
        {student && (
          <Banner
            tone={student.applications ? 'warn' : 'plain'} title={t('taken_student', { name: student.name || student.email })}
            action={!student.applications && <Btn kind="line" size="s" busy={busy} onClick={() => void join(student)}>{t(role === 'admin' ? 'taken_make_admin' : 'taken_make')}</Btn>}
          >
            {student.applications ? say(new ApiError('has_data', 409)) : t('taken_student_text')}
          </Banner>
        )}
      </div>
      <RoleChoice value={role} onChange={setRole} />
      <ErrorLine error={error} />
    </FormSheet>
  );
}
