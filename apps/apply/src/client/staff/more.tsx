// On the phone: everything that has no place in the bar at the bottom. On a computer the side column has it all.
import { ApiError } from '../api';
import { useApp, useMe, useT } from '../context';
import { useAction } from '../data';
import { more } from '../i18n/office';
import type { IconName } from '../ui/icons';
import { Avatar, Btn, Count, ErrorLine, Icon, Page, Row, Rows, Section } from '../ui/kit';
import { Langs } from '../ui/shell';
import { useTroubles } from './office/troubles';

export default function More() {
  const { pulse, online, signOut } = useApp();
  const me = useMe();
  const admin = me.role === 'admin';
  const t = useT(more);
  const troubles = useTroubles(admin);
  const out = useAction();
  const leave = () =>
    out.run(async () => {
      // Only the server ends a session: without it they would stay signed in on this device and not know.
      if (!online) throw new ApiError('network', 0);
      await signOut();
    });
  const place = (to: string, icon: IconName, title: string, sub: string, n?: number) => (
    <Row to={to} lead={<Icon name={icon} size={26} />} title={title} sub={sub} end={n ? <><Count n={n} /><span className="sr">{t('waiting', { n })}</span></> : undefined} />
  );
  return (
    <Page title={t('more')} width="narrow">
      <Rows label={t('more')}>
        {place('/staff/requests', 'question', t('requests'), t('requests_sub'), pulse?.requests)}
        {admin ? place('/staff/catalog', 'buildings', t('catalog'), t('catalog_sub')) : place('/universities', 'buildings', t('universities'), t('universities_sub'))}
        {admin && (
          <>
            {place('/staff/team', 'users-three', t('team'), t('team_sub'))}
            <Row to={troubles?.length ? '/staff/agency?part=links' : '/staff/agency'} lead={<Icon name="gear" size={26} />} title={t('agency')} sub={t('agency_sub')}>
              {!!troubles?.length && <span className="mark warn">{t('agency_bad')}</span>}
            </Row>
            {place('/staff/log', 'list-checks', t('log'), t('log_sub'))}
          </>
        )}
        {place('/notifications', 'bell', t('notifications'), t('news_sub'), pulse?.notices)}
      </Rows>
      <Section title={t('account')}>
        <Rows>
          <Row to="/settings" lead={<Avatar name={me.name || me.email} />} title={me.name || me.email} sub={t('account_sub', { role: t(admin ? 'role_admin' : 'role_staff') })} />
          <Row title={t('language')} end={<Langs />} />
        </Rows>
        <div className="stack g12">
          <div><Btn kind="line" icon="sign-out" busy={out.busy} onClick={() => void leave()}>{t('sign_out')}</Btn></div>
          <ErrorLine error={out.error} />
        </div>
      </Section>
    </Page>
  );
}
