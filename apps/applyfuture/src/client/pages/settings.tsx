import { useState } from 'react';
import { ApiError } from '../api';
import { useApp, useMe, useT, type Theme } from '../context';
import { useAction } from '../data';
import { desktop, NEWEST, outdated } from '../desktop';
import { phone } from '../phone';
import { renewable } from '../phone-app';
import { settings } from '../i18n/settings';
import { DeleteSheet, NameSheet, PasswordSheet } from '../profile/account';
import { Group } from '../profile/group';
import { takeAll } from '../profile/mine';
import { Address, Tell } from '../profile/tell';
import { Btn, Choice, ErrorLine, Icon, Page, Row, Rows, Spinner } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/profile.css';

/** Everybody finds their own language by its own name, written in its own letters. */
const LANGS = ([['uz', 'O‘zbekcha'], ['ru', 'Русский'], ['en', 'English']] as const).map(([value, name]) => ({ value, label: <span lang={value}>{name}</span> }));
const THEMES: Theme[] = ['auto', 'light', 'dark'];

export default function Settings() {
  const { lang, setLang, theme, setTheme, online, signOut, versions } = useApp();
  const me = useMe();
  const t = useT(settings);
  const slim = useMedia('(max-width: 899px)');
  const [sheet, setSheet] = useState<'name' | 'password' | 'delete' | null>(null);
  const out = useAction();
  const take = useAction();
  const [at, setAt] = useState<[n: number, total: number]>();
  const far = (n: number) => (take.busy && at ? t('mine_busy', { n, total: at[1] }) : '');
  const student = me.role === 'student';
  const close = () => setSheet(null);
  const leave = () =>
    out.run(async () => {
      // Only the server ends a session: without it they would stay signed in on this device and not know.
      if (!online) throw new ApiError('network', 0);
      await signOut();
    });
  return (
    <Page title={t('settings')} back={slim ? (student ? '/profile' : '/staff/more') : undefined}>
      <div className="stack g12">
        <p className="answer">{me.name}</p>
        <Address />
      </div>
      <div>
        <Group title={t('account')}>
          <Rows>
            {student
              ? <Row to="/profile/person" title={t('name')} sub={t('name_profile')} />
              : <Row onClick={() => setSheet('name')} title={t('name')} sub={t('name_staff')} />}
            <Row onClick={() => setSheet('password')} title={t(me.has_password ? 'password' : 'password_set')} sub={t(me.has_password ? 'password_sub' : 'password_none')} />
            {me.has_google && me.has_password && <Row title="Google" sub={t('google_sub')} end={<Icon name="check" />} />}
          </Rows>
        </Group>
        <Group title={t('language')}><Choice hideLabel label={t('language')} options={LANGS} value={lang} onChange={setLang} /></Group>
        <Group title={t('theme')}><Choice hideLabel label={t('theme')} options={THEMES.map((value) => ({ value, label: t(`theme_${value}`) }))} value={theme} onChange={setTheme} /></Group>
        <Group title={t('notifications')} text={t(student ? 'tell_student' : 'tell_staff')}><Tell /></Group>
        <Group title={t('the_app')}>
          <Rows>
            {desktop
              ? <Row to={outdated() ? '/install' : undefined} title={t('version')} sub={outdated() ? t('newer', { v: desktop.version, next: NEWEST }) : t('newest', { v: desktop.version })} />
              : phone
              ? <Row to={renewable(versions) ? '/install' : undefined} title={t('version_app')} sub={renewable(versions) ? t('newer', { v: phone.version, next: versions!.newest }) : t('newest', { v: phone.version })} />
              : <Row to="/install" title={t('install')} sub={t('install_sub')} />}
            <Row to="/privacy" title={t('privacy')} sub={t('privacy_sub')} />
            {student && <Row onClick={() => void take.run(() => takeAll((...x) => setAt(x)))} title={t('mine')} sub={at && far(at[0]) || t('mine_sub')} end={take.busy && <Spinner />} />}
            <Row to="/terms" title={t('terms')} />
          </Rows>
          {/* Read aloud it says four times at most how far it is. */}
          <p className="sr" role="status">{at && far(at[0] - ((at[0] - 1) % Math.ceil(at[1] / 4)))}</p>
          <ErrorLine error={take.error} />
        </Group>
        <Group title={t('leaving')}>
          <div className="cluster">
            <Btn kind="line" icon="sign-out" busy={out.busy} onClick={() => void leave()}>{t('sign_out')}</Btn>
            {student && <Btn kind="quiet" onClick={() => setSheet('delete')}>{t('delete')}</Btn>}
          </div>
          <ErrorLine error={out.error} />
        </Group>
      </div>
      {sheet === 'name' && <NameSheet onClose={close} />}
      {sheet === 'password' && <PasswordSheet onClose={close} />}
      {sheet === 'delete' && <DeleteSheet onClose={close} />}
    </Page>
  );
}
