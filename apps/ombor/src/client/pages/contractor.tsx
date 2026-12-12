import { useState } from 'react';
import { api } from '../api';
import { MaterialLoad } from './material-load';
import { can, Empty, ErrorLine, Field, fmtDate, fmtQty, Loaded, PageHead, today, useAction, useApp, useLoad } from '../ui';

type Contractor = { id: number; name: string };
type Obj = { id: number; name: string; contractor: string };
type Stock = { object_id: number; name: string; unit: string; qty: number };
type Move = { id: number; kind: 'in' | 'out'; date: string; object: string; name: string; unit: string; qty: number; price: number; note: string; author: string };

/** Гемподрат билан ишлаш: a separate stock for what the contractor brings or buys for himself. */
export function ContractorPage() {
  const { t, user } = useApp();
  const rights = can(user);
  const canWrite = rights.contractorWrite;
  const [tick, setTick] = useState(0);
  const contractors = useLoad(() => api<Contractor[]>('GET', '/contractor/contractors'), [tick]);
  const objects = useLoad(() => api<Obj[]>('GET', '/contractor/objects'), [tick]);
  const stock = useLoad(() => api<Stock[]>('GET', '/contractor/stock'), [tick]);
  const moves = useLoad(() => api<Move[]>('GET', '/contractor/movements'), [tick]);
  const act = useAction();
  const refresh = () => setTick((x) => x + 1);

  const [newC, setNewC] = useState('');
  const [newO, setNewO] = useState({ contractor_id: '', name: '' });
  const [f, setF] = useState({ kind: 'in', date: today(), object_id: '', name: '', unit: '', qty: '', price: '', note: '' });
  const objName = (id: number) => objects.data?.find((o) => o.id === id)?.name ?? '';

  const addContractor = () =>
    act.run(() => api('POST', '/contractor/contractors', { name: newC })).then((ok) => { if (ok) { setNewC(''); refresh(); } });
  const addObject = () =>
    act.run(() => api('POST', '/contractor/objects', newO)).then((ok) => { if (ok) { setNewO({ contractor_id: '', name: '' }); refresh(); } });
  const save = () =>
    act.run(() => api('POST', '/contractor/movements', f)).then((ok) => {
      if (ok) { setF({ ...f, name: '', unit: '', qty: '', price: '', note: '' }); refresh(); }
    });

  if (!rights.contractor) return <PageHead title={t('contractor_title')} />;

  return (
    <>
      <PageHead title={t('contractor_title')} sub={t('contractor_sub')} />
      <div className="row no-print"><a className="btn ghost" href="#/reports?section=contractor">{t('reports_menu')}</a></div>

      {canWrite && (
      <div className="card stack">
          <Field label={t('ctr_new')}>
            <div className="row">
              <input value={newC} onChange={(e) => setNewC(e.target.value)} placeholder={t('ctr_name')} />
              <button className="btn" disabled={act.busy || !newC.trim()} onClick={addContractor}>{t('ctr_new')}</button>
            </div>
          </Field>
          <Field label={t('ctr_object_new')}>
            <div className="row">
              <select value={newO.contractor_id} onChange={(e) => setNewO({ ...newO, contractor_id: e.target.value })}>
                <option value="">{t('ctr_pick')}</option>
                {(contractors.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input value={newO.name} onChange={(e) => setNewO({ ...newO, name: e.target.value })} placeholder={t('ctr_object_name')} />
              <button className="btn" disabled={act.busy || !newO.contractor_id || !newO.name.trim()} onClick={addObject}>{t('ctr_object_new')}</button>
            </div>
          </Field>
        </div>
      )}

      {canWrite && (
        <form
          className="card stack"
          onSubmit={(e) => { e.preventDefault(); void save(); }}
        >
          <h2 style={{ margin: 0 }}>{t('ctr_entry')}</h2>
          <Field label={t('ctr_kind')}>
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option value="in">{t('ctr_in')}</option>
              <option value="out">{t('ctr_out')}</option>
            </select>
          </Field>
          <Field label={t('ctr_date')}>
            <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={t('ctr_object')}>
            <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })} required>
              <option value="">{t('ctr_pick')}</option>
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.contractor} · {o.name}</option>)}
            </select>
          </Field>
          <Field label={t('ctr_material')}>
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          </Field>
          <Field label={t('unit')}>
            <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} required />
          </Field>
          <Field label={t('ctr_qty')}>
            <input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required />
          </Field>
          <Field label={t('ctr_price')}>
            <input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
          </Field>
          <Field label={t('note')}>
            <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <ErrorLine text={act.error} />
        </form>
      )}

      {canWrite && <MaterialLoad objects={objects.data ?? []} endpoint="/contractor/bulk" onDone={refresh} />}

      <div className="card stack">
        <h2 style={{ margin: 0 }}>{t('ctr_stock')}</h2>
        <Loaded q={stock}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">{t('ctr_no_stock')}</p>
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
        <h2 style={{ margin: 0 }}>{t('ctr_moves')}</h2>
        <Loaded q={moves}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              rows.map((m) => (
                <div className="row" key={m.id}>
                  <span className="muted">{fmtDate(m.date)}</span>
                  <span className="pill">{t(m.kind === 'in' ? 'ctr_in' : 'ctr_out')}</span>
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
