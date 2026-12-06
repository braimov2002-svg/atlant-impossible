import type { Dashboard } from '../../shared/types';
import { api, qs } from '../api';
import { fmtMoney, Icon, iso, Loaded, today, useApp, useLoad } from '../ui';
import { Folders } from './objects';

export function HomePage() {
  const { user, t } = useApp();
  const now = new Date();
  const from = iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const q = useLoad(() => api<Dashboard>('GET', `/dashboard${qs({ from, to: today() })}`), []);
  // Everything received so far: the dashboard without a period covers all time.
  const total = useLoad(() => api<Dashboard>('GET', '/dashboard'), []);
  return (
    <>
      {/* The banner also sits faintly behind the main page. */}
      <div className="home-bg" aria-hidden="true" />
      <div className="home-wordmark" aria-hidden="true">ATLANT CONSTRUCTION</div>
      <img className="banner" src="/banner.webp" alt="Atlant Construction" />
      <h1 style={{ margin: '16px 0 2px' }}>{t('hello')}, {user.name}</h1>
      <p className="muted" style={{ marginBottom: 14 }}>{t('slogan')}</p>
      <Loaded q={total}>
        {(d) => (
          <a className="card" href="#/receipts" style={{ display: 'block', marginBottom: 12 }}>
            <p>{t('total_received')}</p>
            <p className="big">{fmtMoney(d.receipts.sum)} {t('sum_unit')}</p>
            <small className="muted">{t('total_received_hint')} · {t('records')}: {d.receipts.count}</small>
          </a>
        )}
      </Loaded>
      <Loaded q={q}>
        {(d) => (
          <div className="stats">
            <a className="card dark" href="#/receipts">
              <p>{t('month_receipts')}</p>
              <p className="big">{fmtMoney(d.receipts.sum)} {t('sum_unit')}</p>
              <small>{t('records')}: {d.receipts.count}</small>
            </a>
            <a className="card" href="#/requests">
              <p>{t('open_requests')}</p>
              <p className="big">{d.badges.open_requests}</p>
              <small className="muted">{t('requests')}</small>
            </a>
            <a className="card" href="#/supply">
              <p>{t('pay_pending')}</p>
              <p className="big">{fmtMoney(d.payments.pending.sum)} {t('sum_unit')}</p>
              <small className="muted">{t('payments_count')}: {d.payments.pending.count} · {t('to_pay')}: {d.payments.approved.count}</small>
            </a>
          </div>
        )}
      </Loaded>
      {user.role === 'admin' && (
        <a className="card line" href="#/users" style={{ alignItems: 'center' }}>
          <span className="line" style={{ alignItems: 'center', justifyContent: 'flex-start' }}>
            <Icon name="users" size={26} />
            <span><b>{t('users')}</b><br /><small className="muted">{t('users_sub')}</small></span>
          </span>
          <Icon name="plus" />
        </a>
      )}
      <div className="line" style={{ alignItems: 'center' }}>
        <h2>{t('objects')}</h2>
        <a className="btn small" href="#/objects"><Icon name="folder" size={16} /> {t('all')}</a>
      </div>
      <Folders limit={8} />
    </>
  );
}
