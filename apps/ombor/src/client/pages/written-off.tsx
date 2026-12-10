import { useState } from 'react';
import type { Expense, ObjectFolder } from '../../shared/types';
import { api } from '../api';
import { Empty, Field, fmtDate, fmtQty, Loaded, PageHead, useApp, useLoad } from '../ui';

type StockRow = { name: string; unit: string; qty: number };

/** Расход қилинган материаллар: автоматик ва қўлда ёзилганлар, объект, сана ва «ким» бўйича. */
export function WrittenOffPage() {
  const { t } = useApp();
  const [flt, setFlt] = useState({ object_id: '', from: '', to: '', who: '' });
  const objects = useLoad(() => api<ObjectFolder[]>('GET', '/objects'), []);
  const q = new URLSearchParams({ limit: '200' });
  if (flt.object_id) q.set('object_id', flt.object_id);
  if (flt.from) q.set('from', flt.from);
  if (flt.to) q.set('to', flt.to);
  const list = useLoad(() => api<Expense[]>('GET', `/expenses?${q.toString()}`), [flt.object_id, flt.from, flt.to]);
  const who = flt.who.trim().toLowerCase();
  const stock = useLoad(() => api<StockRow[]>('GET', '/expenses/stock'), []);

  return (
    <>
      <PageHead title={t('written_off_list')} sub={t('written_off_sub')} />
      <div className="card stack">
        <Field label={t('object')}>
          <select value={flt.object_id} onChange={(e) => setFlt({ ...flt, object_id: e.target.value })}>
            <option value="">{t('all_objects')}</option>
            {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label={t('ef_from')}>
          <input type="date" value={flt.from} onChange={(e) => setFlt({ ...flt, from: e.target.value })} />
        </Field>
        <Field label={t('ef_to')}>
          <input type="date" value={flt.to} onChange={(e) => setFlt({ ...flt, to: e.target.value })} />
        </Field>
        <Field label={t('wo_who')}>
          <input value={flt.who} onChange={(e) => setFlt({ ...flt, who: e.target.value })} placeholder={t('foreman_hint')} />
        </Field>
        <button className="btn ghost" onClick={() => setFlt({ object_id: '', from: '', to: '', who: '' })}>{t('clear_filter')}</button>
      </div>
      <div className="card stack">
        <h2 style={{ margin: 0 }}>{t('ctr_stock')}</h2>
        <Loaded q={stock}>
          {(rows) => rows.length === 0 ? <p className="muted">{t('ctr_no_stock')}</p> : rows.map((s) => (
            <div className="row" key={`${s.name}|${s.unit}`}>
              <strong>{s.name}</strong>
              <span className="num">{fmtQty(s.qty)} {s.unit}</span>
            </div>
          ))}
        </Loaded>
      </div>
      <Loaded q={list}>
        {(rows) => {
          const shown = rows.filter((e) => !who || (e.foreman ?? '').toLowerCase().includes(who));
          return shown.length === 0 ? <Empty /> : (
            <div className="stack">
              {shown.map((e, i) => (
                <div className="card row" key={`${e.source}-${e.id ?? i}-${e.date}-${e.name}`}>
                  <span className="muted">{fmtDate(e.date)}</span>
                  <strong>{e.name}</strong>
                  <span className="num">{fmtQty(e.qty)} {e.unit}</span>
                  <span className="muted">{e.object ?? ''}</span>
                  <span className="muted">{e.foreman ?? ''}</span>
                  <span className="pill">{e.source === 'auto' ? t('expense_auto') : t('expense_manual')}</span>
                </div>
              ))}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
