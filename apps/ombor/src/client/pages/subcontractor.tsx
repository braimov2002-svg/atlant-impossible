import { useState } from 'react';
import { api } from '../api';
import { MaterialLoad } from './material-load';
import { can, Empty, ErrorLine, Field, fmtDate, fmtMoney, fmtQty, Loaded, PageHead, today, useAction, useApp, useLoad } from '../ui';

type Subcontractor = { id: number; name: string };
type Obj = { id: number; name: string; subcontractor: string };
type Stock = { object_id: number; name: string; unit: string; qty: number; sum_in: number };
type Move = { id: number; kind: 'in' | 'out'; date: string; object: string; name: string; unit: string; qty: number; price: number; sum: number; note: string; author: string };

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
  const removeMove = (m: Move) => {
    if (!window.confirm(t('mv_delete_q'))) return;
    act.run(() => api('DELETE', `/subcontractor/movements/${m.id}`)).then((ok) => { if (ok) refresh(); });
  };

  const [newC, setNewC] = useState('');
  const [newO, setNewO] = useState({ subcontractor_id: '', name: '' });
  const acts = useLoad(() => api<ActRow[]>('GET', '/subcontractor/acts'), [tick]);
  const loads = useLoad(() => api<LoadRow[]>('GET', '/subcontractor/loads'), [tick]);
  const [openAct, setOpenAct] = useState<number | null>(null);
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

  if (openAct !== null) return <ActSheet id={openAct} onBack={() => setOpenAct(null)} onDeleted={() => { setOpenAct(null); refresh(); }} canWrite={canWrite} />;

  return (
    <>
      <PageHead title={t('subcontractor_title')} sub={t('subcontractor_sub')} />
      <div className="row no-print"><a className="btn ghost" href="#/reports?section=subcontractor">{t('reports_menu')}</a></div>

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

      {canWrite && <ActForm objects={objects.data ?? []} onSaved={refresh} />}
      {canWrite && <MaterialLoad objects={objects.data ?? []} endpoint="/subcontractor/bulk" onDone={refresh} />}
      {canWrite && <LoadList loads={loads} objects={objects.data ?? []} onChanged={refresh} />}

      <div className="card stack">
        <h2 style={{ margin: 0 }}>{t('sub_acts')}</h2>
        <Loaded q={acts}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              rows.map((a) => (
                <button key={a.id} className="row" style={{ textAlign: 'left' }} onClick={() => setOpenAct(a.id)}>
                  <strong>{t('sub_act_no')} {a.number}</strong>
                  <span className="muted">{fmtDate(a.date)}</span>
                  <span className="muted">{a.subcontractor} · {a.object}</span>
                  <span className="num">{a.lines}</span>
                </button>
              ))
            )
          }
        </Loaded>
      </div>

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
                  <span className="num">{fmtMoney(r.sum_in)}</span>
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
                  <span className="num">{m.price ? `${fmtMoney(m.price)} × ` : ''}{fmtMoney(m.sum)}</span>
                  <span className="muted">{m.object}</span>
                  {canWrite && m.kind === 'in' && <button className="btn ghost" disabled={act.busy} onClick={() => removeMove(m)}>{t('delete')}</button>}
                </div>
              ))
            )
          }
        </Loaded>
      </div>
    </>
  );
}


type ActRow = { id: number; number: number; date: string; object_id: number; object: string; subcontractor: string; lines: number };
type ActLine = { name: string; unit: string; qty: number; price: number };
type ActHead = { id: number; number: number; date: string; object: string; subcontractor: string; note: string; lines: ActLine[] };

/** Акт приёма-передачи: materials we hand over to a subcontractor. Each line becomes an incoming on his stock. */
function ActForm({ objects, onSaved }: { objects: Obj[]; onSaved: () => void }) {
  const { t } = useApp();
  const act = useAction();
  const [head, setHead] = useState({ object_id: '', date: today(), note: '' });
  const [rows, setRows] = useState([{ name: '', unit: '', qty: '', price: '' }]);
  const setRow = (i: number, k: string, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = () =>
    act.run(() =>
      api('POST', '/subcontractor/acts', {
        object_id: head.object_id, date: head.date, note: head.note,
        items: rows.filter((r) => r.name.trim()),
      }),
    ).then((ok) => {
      if (ok) { setRows([{ name: '', unit: '', qty: '', price: '' }]); setHead({ ...head, note: '' }); onSaved(); }
    });
  return (
    <form className="card stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2 style={{ margin: 0 }}>{t('sub_act_new')}</h2>
      <Field label={t('sub_object')}>
        <select value={head.object_id} onChange={(e) => setHead({ ...head, object_id: e.target.value })} required>
          <option value="">{t('sub_pick')}</option>
          {objects.map((o) => <option key={o.id} value={o.id}>{o.subcontractor} · {o.name}</option>)}
        </select>
      </Field>
      <Field label={t('sub_date')}>
        <input type="date" value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} required />
      </Field>
      {rows.map((r, i) => (
        <div className="row" key={i}>
          <input placeholder={t('sub_material')} value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} />
          <input placeholder={t('unit')} value={r.unit} onChange={(e) => setRow(i, 'unit', e.target.value)} style={{ maxWidth: 80 }} />
          <input placeholder={t('sub_qty')} inputMode="decimal" value={r.qty} onChange={(e) => setRow(i, 'qty', e.target.value)} style={{ maxWidth: 100 }} />
          <input placeholder={t('sub_price')} inputMode="decimal" value={r.price} onChange={(e) => setRow(i, 'price', e.target.value)} style={{ maxWidth: 100 }} />
          {rows.length > 1 && <button type="button" className="btn ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>}
        </div>
      ))}
      <button type="button" className="btn ghost" onClick={() => setRows([...rows, { name: '', unit: '', qty: '', price: '' }])}>+ {t('sub_line_add')}</button>
      <Field label={t('note')}>
        <input value={head.note} onChange={(e) => setHead({ ...head, note: e.target.value })} />
      </Field>
      <button className="btn primary" disabled={act.busy || !head.object_id}>{t('sub_act_save')}</button>
      <ErrorLine text={act.error} />
    </form>
  );
}

/** One act as a printable sheet with the two signature lines. */
function ActSheet({ id, onBack, onDeleted, canWrite }: { id: number; onBack: () => void; onDeleted: () => void; canWrite: boolean }) {
  const { t } = useApp();
  const data = useLoad(() => api<ActHead>('GET', `/subcontractor/acts/${id}`), [id]);
  const act = useAction();
  const remove = () => {
    if (!window.confirm(t('sub_act_delete_q'))) return;
    act.run(() => api('DELETE', `/subcontractor/acts/${id}`)).then((ok) => { if (ok) onDeleted(); });
  };
  return (
    <>
      <div className="row no-print">
        <button className="btn ghost" onClick={onBack}>←</button>
        <button className="btn primary" onClick={() => window.print()}>{t('print')}</button>
        {canWrite && <button className="btn ghost" disabled={act.busy} onClick={remove}>{t('delete')}</button>}
      </div>
      <ErrorLine text={act.error} />
      <Loaded q={data}>
        {(a) => (
          <div className="card stack">
            <h2 style={{ margin: 0, textAlign: 'center' }}>{t('sub_act_title')} № {a.number}</h2>
            <p style={{ textAlign: 'center', margin: 0 }}>{fmtDate(a.date)}</p>
            <p><strong>{t('sub_object')}:</strong> {a.object}</p>
            <p><strong>{t('sub_subcontractor')}:</strong> {a.subcontractor}</p>
            <table className="list">
              <thead>
                <tr><th>#</th><th>{t('sub_material')}</th><th>{t('unit')}</th><th>{t('sub_qty')}</th><th>{t('sub_price')}</th></tr>
              </thead>
              <tbody>
                {a.lines.map((l, i) => (
                  <tr key={i}><td>{i + 1}</td><td>{l.name}</td><td>{l.unit}</td><td className="num">{fmtQty(l.qty)}</td><td className="num">{l.price || ''}</td></tr>
                ))}
              </tbody>
            </table>
            {a.note && <p>{a.note}</p>}
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 32 }}>
              <span>{t('sub_act_from')}: ____________________</span>
              <span>{t('sub_act_to')}: ____________________</span>
            </div>
          </div>
        )}
      </Loaded>
    </>
  );
}


type LoadRow = { id: number; object: string; subcontractor: string; date: string; lines: number; total: number; created_at: string; author: string | null };

/** Excel loads of the subcontractor stock. A wrong load can be taken back as a whole. */
function LoadList({ loads, objects, onChanged }: { loads: ReturnType<typeof useLoad<LoadRow[]>>; objects: Obj[]; onChanged: () => void }) {
  const { t } = useApp();
  const act = useAction();
  const [objectId, setObjectId] = useState('');
  const removeAll = () => {
    if (!window.confirm(t('xl_del_all_q'))) return;
    act.run(() => api('DELETE', `/subcontractor/excel?object_id=${objectId}`)).then((ok) => { if (ok) onChanged(); });
  };
  const remove = (l: LoadRow) => {
    if (!window.confirm(t('xl_undo_q'))) return;
    act.run(() => api('DELETE', `/subcontractor/loads/${l.id}`)).then((ok) => { if (ok) onChanged(); });
  };
  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>{t('xl_loads')}</h2>
      <div className="row">
        <select value={objectId} onChange={(e) => setObjectId(e.target.value)}>
          <option value="">{t('sub_pick')}</option>
          {objects.map((o) => <option key={o.id} value={o.id}>{o.subcontractor} · {o.name}</option>)}
        </select>
        <button className="btn ghost" disabled={act.busy || !objectId} onClick={removeAll}>{t('xl_del_all')}</button>
      </div>
      <ErrorLine text={act.error} />
      <Loaded q={loads}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">{t('xl_none')}</p>
          ) : (
            rows.map((l) => (
              <div className="row" key={l.id}>
                <span className="muted">{fmtDate(l.date)}</span>
                <strong>{l.subcontractor} · {l.object}</strong>
                <span className="muted">{l.lines} {t('xl_rows')}</span>
                <span className="num">{fmtMoney(l.total)}</span>
                <span className="muted">{l.author ?? ''}</span>
                <button className="btn ghost" disabled={act.busy} onClick={() => remove(l)}>{t('xl_undo')}</button>
              </div>
            ))
          )
        }
      </Loaded>
    </div>
  );
}
