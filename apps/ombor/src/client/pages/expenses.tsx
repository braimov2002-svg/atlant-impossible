import { useState } from 'react';
import type { Expense, ObjectFolder } from '../../shared/types';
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
  const act = useAction();
  const save = () =>
    act.run(() => api('POST', '/expenses', f)).then((ok) => {
      if (ok) { setF({ ...f, name: '', unit: '', qty: '', note: '' }); setTick(tick + 1); }
    });
  const remove = (e: Expense) =>
    confirm(t('confirm_delete')) && act.run(() => api('DELETE', `/expenses/${e.id}`)).then((ok) => ok && setTick(tick + 1));

  return (
    <>
      <PageHead title={t('expenses')} sub={t('expenses_sub')} />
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
