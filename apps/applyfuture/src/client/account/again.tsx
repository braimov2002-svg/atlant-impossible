// The session has ended while something typed was not saved yet. Signing in lies over the page, which stays as it is.
import { useId, useState } from 'react';
import type { Me } from '../../shared/types';
import { api } from '../api';
import { useT } from '../context';
import { account } from '../i18n/account';
import { mayLose, Sheet } from '../ui/float';
import { Btn, ErrorLine, Password } from '../ui/kit';
import { Contacts } from './contacts';
import { useForm } from './form';
import { Google } from './google';
import '../css/account.css';

export default function Again({ user, onDone, onLeave }: { user: Me; onDone: () => Promise<void>; onLeave: () => void }) {
  const t = useT(account);
  const id = useId();
  const [password, setPassword] = useState('');
  const f = useForm({ password: !password && 'required:password' }, async () => {
    await api('POST', '/auth/login', { email: user.email, password });
    await onDone();
  });
  const close = async () => {
    if (await mayLose()) onLeave();
  };
  return (
    <Sheet
      title={t('again')} onClose={() => void close()}
      foot={<><Btn kind="line" onClick={() => void close()}>{t('leave')}</Btn>{user.has_password && <Btn type="submit" form={id} busy={f.busy}>{t('sign_in')}</Btn>}</>}
    >
      <div className="stack g20">
        <p>{t('again_text')}</p>
        {user.has_password ? (
          <form {...f.form} id={id}>
            <input type="email" name="email" autoComplete="username" value={user.email} readOnly hidden />
            <Password name="password" label={t('again_password', { email: user.email })} maxLength={200} value={password} onChange={f.edit(setPassword)} error={f.error('password')} autoFocus />
            <ErrorLine error={f.rest} />
            {f.code === 'inactive' && <Contacts />}
          </form>
        ) : <Google next="/" apart />}
      </div>
    </Sheet>
  );
}
