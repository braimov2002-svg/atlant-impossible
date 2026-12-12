import { useState } from 'react';
import { api } from '../api';
import { can, Empty, ErrorLine, Field, fmtDate, fmtQty, Loaded, PageHead, today, useAction, useApp, useLoad } from '../ui';

type Subcontractor = { id: number; name: string };
type Obj = { id: number; name: string; subcontractor: string };
type Stock = { object_id: number; name: string; unit: string; qty: number };
type Move = { id: number; kind: 'in' | 'out'; date: string; object: string; name: string; unit: string; qty: number; price: number; note: string; author: string };

/** Субподряд билан ишлаш: a separate stock for what the subcontractor brings or buys for himself. */
export function SubcontractorPage() {
  const { t, user } = useApp();
  const rights = can(user);
  const canWrite = rights.subcontractorWrite;
  const [tick, setTick] = useState(0);
  const subcontractors = useLoad(() => api<Subcontractor[]>('GET', '/subcontractor/subcontractors'), [tick]);
  const objects = useLoad(() => api<Obj[]>('GET', '/subcontractor/objects'), [tick]);
  const stock = useLoad(() => api<Stock[]>('GET', '/subcontractor/stock'), [tick]);
  const moves = useLoad(() => api<Move[]>('GET', '/subcontractor/movements'), [tick]);
  const act = useAction();
  const refresh = () => setTick((x) => x + 1);

  const [newC, setNewC] = useState('');
  const [newO, setNewO] = useState({ subcontractor_id: '', name: '' });
  const [f, setF] = useState({ kind: 'in', date: today(), object_id: '', name: '', unit: '', qty: '', price: '', note: '' });
  const objName = (id: number) => objects.data?.find((o) => o.id === id)?.name ?? '';

  const addSubcontractor = () =>
    act.run(() => api('POST', '/subcontractor/subcontractors', { name: newC })).then((ok) => { if (ok) { setNewC(''); refresh(); } });
  const addObject = () =>
    act.run(() => api('POST', '/subcontractor/objects', newO)).then((ok) => { if (ok) { setNewO({ subcontractor_id: '', name: '' }); refresh(); } });
  const save = () =>
    act.run(() => api('POST', '/subcontractor/movements', f)).then((ok) => {
      if (ok) { setF({ ...f, name: '', unit: '', qty: '', price: '', note: '' }); refresh(); }
    });

  if (!rights.subcontractor) return <PageHead title={t('subcontractor_title')} />;

  return (
    <>
      <PageHead title={t('subcontractor_title')} sub={t('subcontractor_sub')} />

      {canWrite && (
        <div className="card stack">
          <Field label={t('sub_new')}>
            <div className="row">
              <input value={newC} onChange={(e) => setNewC(e.target.value)} placeholder={t('sub_name')} />
              <button className="btn" disabled={act.busy || !newC.trim()} onClick={addSubcontractor}>{t('sub_new')}</button>
            </div>
          </Field>
          <Field label={t('sub_object_new')}>
            <div className="row">
              <select value={newO.subcontractor_id} onChange={(e) => setNewO({ ...newO, subcontractor_id: e.target.value })}>
                <option value="">{t('sub_pick')}</option>
                {(subcontractors.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input value={newO.name} onChange={(e) => setNewO({ ...newO, name: e.target.value })} placeholder={t('sub_object_name')} />
              <button className="btn" disabled={act.busy || !newO.subcontractor_id || !newO.name.trim()} onClick={addObject}>{t('sub_object_new')}</button>
            </div>
          </Field>
        </div>
      )}

      {canWrite && (
        <form
          className="card stack"
          onSubmit={(e) => { e.preventDefault(); void save(); }}
        >
          <h2 style={{ margin: 0 }}>{t('sub_entry')}</h2>
          <Field label={t('sub_kind')}>
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option value="in">{t('sub_in')}</option>
              <option value="out">{t('sub_out')}</option>
            </select>
          </Field>
          <Field label={t('sub_date')}>
            <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={t('sub_object')}>
            <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })} required>
              <option value="">{t('sub_pick')}</option>
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.subcontractor} · {o.name}</option>)}
            </select>
          </Field>
          <Field label={t('sub_material')}>
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          </Field>
          <Field label={t('unit')}>
            <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} required />
          </Field>
          <Field label={t('sub_qty')}>
            <input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required />
          </Field>
          <Field label={t('sub_price')}>
            <input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
          </Field>
          <Field label={t('note')}>
            <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <ErrorLine text={act.error} />
        </form>
      )}

      <div className="card stack">
        <h2 style={{ margin: 0 }}>{t('sub_stock')}</h2>
        <Loaded q={stock}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">{t('sub_no_stock')}</p>
            ) : (
              rows.map((r) => (
                <div className="row" key={`${r.object_id}-${r.name}-${r.unit}`}>
                  <span className="muted">{objName(r.object_id)}</span>
                  <strong>{r.name}</strong>
                  <span className="num">{fmtQty(r.qty)} {r.unit}</span>
                </div>
              ))
            )
          }
        </Loaded>
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>{t('sub_moves')}</h2>
        <Loaded q={moves}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              rows.map((m) => (
                <div className="row" key={m.id}>
                  <span className="muted">{fmtDate(m.date)}</span>
                  <span className="pill">{t(m.kind === 'in' ? 'sub_in' : 'sub_out')}</span>
                  <strong>{m.name}</strong>
                  <span className="num">{fmtQty(m.qty)} {m.unit}</span>
                  <span className="muted">{m.object}</span>
                </div>
              ))
            )
          }
        </Loaded>
      </div>
    </>
  );
}
