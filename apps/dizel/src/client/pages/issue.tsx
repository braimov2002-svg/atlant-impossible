import { useState } from 'react';
import type { Entry, Obj, Product } from '../../shared/types';
import { api } from '../api';
import {
  ErrorLine, Field, Icon, Loaded, PageHead, StatusBadge, driverLabel, entryWho, fmtDate, fmtQty, productName, toNum, today,
  useAction, useApp, useLoad, type DriverRef,
} from '../ui';

const OTHER = 'other';

/** The keeper writes who took what from the warehouse. */
export function IssuePage() {
  const { t, lang } = useApp();
  const refs = useLoad(() => Promise.all([
    api<Product[]>('GET', '/products'), api<DriverRef[]>('GET', '/drivers'), api<Obj[]>('GET', '/objects'),
  ]), []);
  const recent = useLoad(() => api<Entry[]>('GET', '/entries?kind=issue&limit=30'), []);
  return (
    <>
      <PageHead back="/" title={t('issue')} sub={t('issue_sub')} />
      <Loaded q={refs}>
        {([products, drivers, objects]) => (
          <IssueForm products={products.filter((p) => p.active)} drivers={drivers} objects={objects.filter((o) => o.active)} onSaved={recent.reload} />
        )}
      </Loaded>
      <h2 className="section">{t('issued_list')}</h2>
      <Loaded q={recent}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush list">
            {rows.map((e) => (
              <div key={e.id} className="line">
                <span>
                  <b>{entryWho(e)}</b><br />
                  <small className="muted">{fmtDate(e.date)} · {productName({ name: e.product, name_ru: e.product_ru }, lang)}{e.object ? ` · ${e.object}` : ''}</small>
                </span>
                <span className="right"><b>{fmtQty(e.qty)} {e.unit}</b><br /><StatusBadge status={e.status} /></span>
              </div>
            ))}
          </div>
        ))}
      </Loaded>
    </>
  );
}

function IssueForm({ products, drivers, objects, onSaved }: { products: Product[]; drivers: DriverRef[]; objects: Obj[]; onSaved: () => void }) {
  const { t, lang } = useApp();
  const fuel = products.find((p) => p.kind === 'fuel');
  const blank = { product_id: String(fuel?.id ?? products[0]?.id ?? ''), date: today(), driver_id: '', machine_id: '', recipient: '', object_id: '', qty: '', note: '' };
  const [f, setF] = useState(blank);
  const [done, setDone] = useState('');
  const act = useAction();
  const driver = drivers.find((d) => String(d.id) === f.driver_id);
  const product = products.find((p) => String(p.id) === f.product_id);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setDone(''); setF({ ...f, [k]: e.target.value }); };
  const pickDriver = (v: string) => {
    const d = drivers.find((x) => String(x.id) === v);
    // A driver with one machine gets it chosen at once.
    setDone('');
    setF({ ...f, driver_id: v, machine_id: d && d.machines.length === 1 ? String(d.machines[0].id) : '' });
  };
  const save = () => act.run(async () => {
    const other = f.driver_id === OTHER;
    await api('POST', '/entries', {
      product_id: Number(f.product_id), date: f.date,
      driver_id: other || !f.driver_id ? null : Number(f.driver_id),
      recipient: other ? f.recipient : '',
      machine_id: f.machine_id ? Number(f.machine_id) : null,
      object_id: f.object_id ? Number(f.object_id) : null,
      qty: toNum(f.qty), note: f.note,
    });
  }).then((ok) => {
    if (!ok) return;
    const who = driver ? driverLabel(driver) : f.recipient;
    setDone(`${t('issue_done')}: ${who} — ${f.qty} ${product?.unit ?? ''}`);
    setF({ ...blank, product_id: f.product_id, date: f.date, object_id: f.object_id });
    onSaved();
  });
  return (
    <form className="card form issue-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('product')}>
        <select name="product_id" value={f.product_id} onChange={set('product_id')} required>
          {products.map((p) => <option key={p.id} value={p.id}>{productName(p, lang)} ({p.unit})</option>)}
        </select>
      </Field>
      <Field label={t('date')}><input type="date" name="date" value={f.date} onChange={set('date')} required /></Field>
      <Field label={t('driver')} wide>
        <select name="driver_id" value={f.driver_id} onChange={(e) => pickDriver(e.target.value)} required>
          <option value="">{t('choose')}</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{driverLabel(d)}</option>)}
          <option value={OTHER}>— {t('other_recipient')} —</option>
        </select>
      </Field>
      {f.driver_id === OTHER && (
        <Field label={t('recipient_name')} wide><input name="recipient" value={f.recipient} onChange={set('recipient')} required /></Field>
      )}
      {driver && driver.machines.length > 1 && (
        <Field label={t('machine')}>
          <select name="machine_id" value={f.machine_id} onChange={set('machine_id')} required={product?.kind === 'fuel'}>
            <option value="">{product?.kind === 'fuel' ? t('choose') : t('none')}</option>
            {driver.machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      )}
      <Field label={t('object')}>
        <select name="object_id" value={f.object_id} onChange={set('object_id')}>
          <option value="">{t('none')}</option>
          {objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </Field>
      <Field label={`${t('qty')}${product ? `, ${product.unit}` : ''}`}>
        <input name="qty" inputMode="decimal" value={f.qty} onChange={set('qty')} required />
      </Field>
      <Field label={t('note')} wide><input name="note" value={f.note} onChange={set('note')} /></Field>
      <div className="wide">
        <ErrorLine text={act.error} />
        {done && <p className="ok issue-done" role="status"><Icon name="check" size={18} /> {done}</p>}
        <button type="submit" className="btn primary big-btn" disabled={act.busy}>{t('save')}</button>
      </div>
    </form>
  );
}
