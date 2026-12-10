import { useState } from 'react';
import type { Expense, ObjectFolder, PendingReceipt } from '../../shared/types';
import { api } from '../api';
import { Empty, ErrorLine, Field, fmtDate, fmtQty, Icon, Loaded, PageHead, Suggest, today, useAction, useApp, useLoad } from '../ui';

/** Расход: small materials are written off by themselves; large ones are entered here. */
export function ExpensesPage() {
  const { t, user } = useApp();
  const [tick, setTick] = useState(0);
  const list = useLoad(() => api<Expense[]>('GET', '/expenses?limit=100'), [tick]);
  const objects = useLoad(() => api<ObjectFolder[]>('GET', '/objects'), []);
  // Known materials: picking one fills in its unit.
  const names = useLoad(() => api<{ name: string; unit: string }[]>('GET', '/names'), []);
  const mayEnter = user.role === 'warehouse' || user.role === 'boss' || user.role === 'admin';
  const [f, setF] = useState({ date: today(), object_id: '', name: '', unit: '', qty: '', foreman: '', note: '' });
  // The foremen of the chosen object, from the list kept for each object.
  const foremen = useLoad(
    () => (f.object_id ? api<{ name: string; note: string }[]>('GET', `/expenses/foremen?object_id=${f.object_id}`) : Promise.resolve([])),
    [f.object_id],
  );
  const act = useAction();
  const save = () =>
    act.run(() => api('POST', '/expenses', f)).then((ok) => {
      if (ok) { setF({ ...f, name: '', unit: '', qty: '', note: '' }); setTick(tick + 1); }
    });
  const remove = (e: Expense) =>
    confirm(t('confirm_delete')) && act.run(() => api('DELETE', `/expenses/${e.id}`)).then((ok) => ok && setTick(tick + 1));

  // Materials not yet written off by the 15-day rule; one can be written off by hand on a chosen day.
  const pending = useLoad(() => api<PendingReceipt[]>('GET', '/expenses/pending'), [tick]);
  // Қолдиқ of every material: shown next to a row, so the write-off sees what is left.
  const stock = useLoad(() => api<{ name: string; unit: string; qty: number }[]>('GET', '/expenses/stock'), [tick]);
  const stockOf = (name: string, unit: string) =>
    (stock.data ?? []).find((s) => s.name.toLowerCase() === name.toLowerCase() && s.unit.toLowerCase() === unit.toLowerCase())?.qty;
  const [wo, setWo] = useState<{ id: number; date: string; foreman: string; object_id: number | null } | null>(null);
  // Foremen of the object of the material being written off: picked, not typed.
  const woForemen = useLoad(
    () => (wo?.object_id ? api<{ name: string; note: string }[]>('GET', `/expenses/foremen?object_id=${wo.object_id}`) : Promise.resolve([])),
    [wo?.object_id],
  );
  const setHold = (receiptId: number, hold: boolean) =>
    act.run(() => api('POST', `/expenses/hold/${receiptId}`, { hold })).then((ok) => ok && setTick(tick + 1));
  const writeOff = () =>
    wo && act.run(() => api('POST', `/expenses/write-off/${wo.id}`, { date: wo.date, foreman: wo.foreman })).then((ok) => {
      if (ok) { setWo(null); setTick(tick + 1); }
    });

  return (
    <>
      <PageHead title={t('expenses')} sub={t('expenses_sub')} />
      {mayEnter && (pending.data ?? []).length > 0 && (
        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('pending_title')}</h2>
          <p className="muted" style={{ margin: 0 }}>{t('pending_sub')}</p>
          {(pending.data ?? []).map((p) => (
            <div className="row" key={p.id}>
              <span className="muted">{fmtDate(p.date)}</span>
              <strong>{p.name}</strong>
              <span className="num">{fmtQty(p.qty)} {p.unit}</span>
              <span className="muted">{t('ctr_stock')}: {stockOf(p.name, p.unit) !== undefined ? fmtQty(stockOf(p.name, p.unit) as number) : '—'}</span>
              <span className="muted">{p.object ?? ''}</span>
              <span className="pill">{p.hold ? t('held') : `${t('auto_on')} ${fmtDate(p.auto_date)}`}</span>
              {p.hold ? (
                <button className="btn ghost" disabled={act.busy} onClick={() => setHold(p.id, false)}>{t('auto_on_btn')}</button>
              ) : null}
              {wo?.id === p.id ? (
                <form className="row" onSubmit={(e) => { e.preventDefault(); void writeOff(); }}>
                  <input type="date" value={wo.date} onChange={(e) => setWo({ ...wo, date: e.target.value })} required />
                  <button type="button" className="btn ghost" onClick={() => setWo({ ...wo, date: today() })}>{t('today_btn')}</button>
                  {(woForemen.data ?? []).length > 0 && (
                    <select value="" onChange={(e) => e.target.value && setWo({ ...wo, foreman: e.target.value })}>
                      <option value="">{t('foreman_pick')}</option>
                      {(woForemen.data ?? []).map((x) => (
                        <option key={x.name} value={x.name}>{x.name}{x.note ? ` (${x.note})` : ''}</option>
                      ))}
                    </select>
                  )}
                  <input value={wo.foreman} onChange={(e) => setWo({ ...wo, foreman: e.target.value })} placeholder={t('foreman_hint')} required />
                  <button className="btn primary" disabled={act.busy}>{t('write_off_save')}</button>
                  <button type="button" className="btn ghost" onClick={() => setWo(null)}>{t('cancel')}</button>
                </form>
              ) : (
                <button className="btn" onClick={() => setWo({ id: p.id, date: today(), foreman: '', object_id: p.object_id ?? null })}>{t('write_off')}</button>
              )}
            </div>
          ))}
          <ErrorLine text={act.error} />
        </div>
      )}
      {mayEnter && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <h2 className="wide" style={{ margin: 0 }}>{t('new_expense')}</h2>
          <Field label={t('date')}>
            <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={t('object')}>
            <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })}>
              <option value="" />
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label={t('name')} wide>
            <Suggest
              id="materials"
              value={f.name}
              onChange={(v) => setF({ ...f, name: v, unit: names.data?.find((n) => n.name === v)?.unit ?? f.unit })}
              options={(names.data ?? []).map((n) => n.name)}
            />
          </Field>
          <Field label={t('unit')}>
            <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
          </Field>
          <Field label={t('qty')}>
            <input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required />
          </Field>
          {(foremen.data ?? []).length > 0 && (
            <Field label={t('foreman_pick')} wide>
              <select value="" onChange={(e) => e.target.value && setF({ ...f, foreman: e.target.value })}>
                <option value="">{t('ctr_pick')}</option>
                {(foremen.data ?? []).map((x) => (
                  <option key={x.name} value={x.name}>{x.name}{x.note ? ` (${x.note})` : ''}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t('foreman')} wide>
            <input value={f.foreman} onChange={(e) => setF({ ...f, foreman: e.target.value })} placeholder={t('foreman_hint')} required />
          </Field>
          <Field label={t('note')} wide>
            <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
          <ErrorLine text={act.error} />
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
        </form>
      )}
      <h2 style={{ margin: '12px 0 4px' }}>{t('written_off_list')}</h2>
      <Loaded q={list}>
        {(rows) => rows.length === 0 ? <Empty /> : (
          <div className="stack">
            {rows.map((e, i) => (
              <div className="card row" key={`${e.source}-${e.id ?? i}-${e.date}-${e.name}`}>
                <span className="muted">{fmtDate(e.date)}</span>
                <strong>{e.name}</strong>
                <span className="num">{fmtQty(e.qty)} {e.unit}</span>
                <span className="muted">{e.object ?? ''}{e.foreman ? ` · ${e.foreman}` : ''}</span>
                <span className="pill">{e.source === 'auto' ? t('expense_auto') : t('expense_manual')}</span>
                {e.source === 'auto' && e.receipt_id && mayEnter && (
                  <button className="btn" disabled={act.busy} onClick={() => setHold(e.receipt_id!, true)}>{t('auto_off_btn')}</button>
                )}
                {e.source === 'manual' && mayEnter && (
                  <button className="btn ghost" aria-label={t('delete')} onClick={() => remove(e)}><Icon name="trash" /></button>
                )}
              </div>
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}
