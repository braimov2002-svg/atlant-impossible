import { useState } from 'react';
import type { Entry, ProductKind } from '../../shared/types';
import { api } from '../api';
import type { Car } from './petrol';
import type { Key } from '../i18n';
import {
  ErrorLine, Icon, Loaded, PageHead, StatusBadge, entryWho, fmtDate, fmtQty, has, productName, seesOut, today, useAction, useApp, useLoad,
} from '../ui';

interface Dash {
  start_date: string;
  products: {
    id: number; name: string; name_ru: string; kind: ProductKind; unit: string;
    stock: { received: number; issued: number; diff: number; known: { date: string; counted: number; balance: number } | null };
  }[];
  pending: number;
  pending_fuel: number;
  today_fuel: number;
}

/** The staff's first screen: what is in the warehouse, and what waits for approval. */
export function HomePage() {
  const { t, user, lang } = useApp();
  const office = ['approve', 'receipts', 'issue', 'reports'].some((c) => has(user, c as never));
  const dash = useLoad(() => (office ? api<Dash>('GET', '/dashboard') : Promise.resolve(null)), [office]);
  const tiles: [string, string, Key, boolean][] = [
    ['/issue', 'drop', 'issue', seesOut(user)],
    ['/petrol', 'pump', 'petrol', seesOut(user)],
    ['/receipts', 'download', 'receipts', has(user, 'receipts')],
    ['/counts', 'check', 'counts', has(user, 'counts') || has(user, 'receipts')],
    ['/reports', 'file', 'reports', has(user, 'reports')],
    ['/journal', 'menu', 'journal', true],
    ['/corrections', 'edit', 'corrections', has(user, 'corrections')],
    ['/machines', 'truck', 'machines', has(user, 'machines')],
    ['/users', 'users', 'users', has(user, 'users')],
  ];
  return (
    <>
      <div className="hero">
        <div>
          <p className="hero-kicker">{t('company')}</p>
          <h1>{t('app_short')}</h1>
          <p>{user.name} · {t(`role_${user.role}` as Key)}</p>
        </div>
      </div>
      {seesOut(user) && <FuelBadges dash={dash.data} />}
      <div className="grid quick">
        {tiles.filter((x) => x[3]).map(([path, icon, label]) => (
          <a key={path} className="card tile link-tile" href={`#${path}`}>
            <Icon name={icon} size={24} />
            <b>{t(label)}</b>
          </a>
        ))}
      </div>
      {office && (
        <Loaded q={dash}>
          {(d) => d && (
            <>
              <PageHead title={t('stock_title')} sub={`${t('since_start')}: ${fmtDate(d.start_date)}`} />
              <div className="stock-grid">
                {d.products.map((p) => {
                  const s = p.stock;
                  const main = p.kind === 'fuel';
                  return (
                    <div key={p.id} className={`card stock${main ? ' main' : ''}`}>
                      <div className="stock-name"><Icon name={p.kind === 'part' ? 'box' : 'drop'} size={18} /> <b>{productName(p, lang)}</b></div>
                      {s.known ? (
                        <p className="stock-big">
                          <b className={s.known.balance < 0 ? 'neg' : ''}>{fmtQty(s.known.balance)}</b> {p.unit}
                          <small>{t('in_stock')} · {t('by_count')} {fmtDate(s.known.date)} {t('plus_moves')}</small>
                        </p>
                      ) : (
                        <p className="warn small-warn"><Icon name="warn" size={16} /> {t('unknown_start')}</p>
                      )}
                      <dl className="stock-moves">
                        <div><dt>{t('received')}</dt><dd>{fmtQty(s.received)}</dd></div>
                        <div><dt>{t('issued')}</dt><dd>{fmtQty(s.issued)}</dd></div>
                        <div><dt>{t('diff')}</dt><dd className={s.diff < 0 ? 'neg' : ''}>{fmtQty(s.diff)}</dd></div>
                      </dl>
                      {main && (
                        <p className="muted small">
                          {t('today_fuel')}: <b>{fmtQty(d.today_fuel)} {p.unit}</b>
                          {d.pending_fuel > 0 && <> · {fmtQty(d.pending_fuel)} {p.unit} {t('pending_fuel')}</>}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Loaded>
      )}
      {has(user, 'approve') && <Pending onChange={dash.reload} />}
    </>
  );
}

/** Entries waiting for approval, newest first, each with approve and reject. */
function Pending({ onChange }: { onChange: () => void }) {
  const { t, lang } = useApp();
  const q = useLoad(() => api<Entry[]>('GET', '/entries?status=pending&limit=200'), []);
  const [rejecting, setRejecting] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [over, setOver] = useState(false);
  const act = useAction();
  const done = () => { q.reload(); onChange(); };
  const approve = (e: Entry) => act.run(async () => {
    const r = await api<{ over_stock: boolean }>('POST', `/entries/${e.id}/approve`);
    setOver(r.over_stock);
  }).then((ok) => ok && done());
  const reject = (e: Entry) => act.run(() => api('POST', `/entries/${e.id}/reject`, { reason })).then((ok) => {
    if (ok) { setRejecting(null); setReason(''); done(); }
  });
  const meterUnit = (e: Entry) => (e.meter === 'km' ? 'км' : 'мч');
  return (
    <section className="pending">
      <PageHead title={t('pending_title')} />
      {over && <p className="warn"><Icon name="warn" size={18} /> {t('over_stock')}</p>}
      <ErrorLine text={act.error} />
      <Loaded q={q}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('nothing_pending')}</p> : (
          <div className="entries">
            {rows.map((e) => (
              <article key={e.id} className={`card entry${e.flagged ? ' flag' : ''}`}>
                <header className="entry-head">
                  <b className="who">{entryWho(e)}</b>
                  <span className="muted">{fmtDate(e.date)}</span>
                </header>
                <p className="entry-qty">
                  <b>{fmtQty(e.qty)} {e.unit}</b> {productName({ name: e.product, name_ru: e.product_ru }, lang)}
                  {e.object && <span className="tag"><Icon name="building" size={14} /> {e.object}</span>}
                </p>
                {(e.meter_start !== null || e.hours !== null) && (
                  <p className="muted small">
                    {e.meter_start !== null && <>{fmtQty(e.meter_start)} → {fmtQty(e.meter_end)} {meterUnit(e)}</>}
                    {e.hours !== null && <> · {t('hours')}: {fmtQty(e.hours)}</>}
                  </p>
                )}
                {e.note && <p className="small">{e.note}</p>}
                {!!e.flagged && <p className="warn small-warn"><Icon name="warn" size={16} /> {t('flagged')}</p>}
                <p className="muted small">{e.kind === 'driver' ? t('kind_driver') : t('kind_issue')} · {e.created_by_name} <StatusBadge status={e.status} /></p>
                {rejecting === e.id ? (
                  <form className="row" onSubmit={(ev) => { ev.preventDefault(); void reject(e); }}>
                    <input className="grow" placeholder={t('reject_reason')} value={reason} onChange={(ev) => setReason(ev.target.value)} required autoFocus />
                    <button className="btn danger" disabled={act.busy}>{t('reject')}</button>
                    <button type="button" className="btn" onClick={() => setRejecting(null)}>{t('cancel')}</button>
                  </form>
                ) : (
                  <div className="row">
                    <button className="btn primary approve" disabled={act.busy} onClick={() => approve(e)}><Icon name="check" size={18} /> {t('approve')}</button>
                    <button className="btn reject" disabled={act.busy} onClick={() => { setRejecting(e.id); setReason(''); }}><Icon name="x" size={18} /> {t('reject')}</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ))}
      </Loaded>
    </section>
  );
}

/** Two big signs on the home screen: diesel (warehouse stock) and petrol (fuel cards, this month). */
function FuelBadges({ dash }: { dash: Dash | null | undefined }) {
  const { t } = useApp();
  const cars = useLoad(() => api<Car[]>('GET', `/cars?month=${today().slice(0, 7)}`), []);
  const fuel = dash?.products.find((p) => p.kind === 'fuel');
  const diesel = fuel?.stock.known ? `${fmtQty(fuel.stock.known.balance)} ${fuel.unit}` : '—';
  const active = (cars.data ?? []).filter((c) => c.active);
  const used = active.reduce((s, c) => s + c.used, 0);
  const limit = active.reduce((s, c) => s + c.month_limit, 0);
  const over = active.filter((c) => c.left < 0).length;
  return (
    <div className="fuel-badges">
      <a className="fuel-badge diesel" href="#/issue">
        <span className="fuel-ico"><Icon name="drop" size={30} /></span>
        <span>
          <b>{t('diesel_short')}</b>
          <small>{t('diesel_home')}</small>
          <strong className={fuel?.stock.known && fuel.stock.known.balance < 0 ? 'neg' : ''}>{diesel}</strong>
        </span>
      </a>
      <a className="fuel-badge petrol" href="#/petrol">
        <span className="fuel-ico"><Icon name="pump" size={30} /></span>
        <span>
          <b>{t('petrol')}</b>
          <small>{t('petrol_home')}</small>
          <strong>{cars.data ? `${fmtQty(used)} / ${fmtQty(limit)} л` : '—'}</strong>
          {over > 0 && <small className="neg">{t('over_limit')}: {over}</small>}
        </span>
      </a>
    </div>
  );
}
