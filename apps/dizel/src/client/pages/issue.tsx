import { useState } from 'react';
import type { Entry, Obj, Product } from '../../shared/types';
import { periodRange } from '../../shared/calc';
import { api, qs } from '../api';
import { saveExcel, type XCell } from '../excel';
import type { Key } from '../i18n';
import { ExcelButton, PeriodPicker, stamp, type Range } from './reports';
import {
  ErrorLine, Field, Icon, Loaded, PageHead, StatusBadge, driverLabel, entryWho, has, fmtDate, fmtQty, productName, toNum, today,
  useAction, useApp, useLoad, type DriverRef,
} from '../ui';

const OTHER = 'other';

/** Расход: everything that left the warehouse. Who has the right writes a new one here. */
export function IssuePage() {
  const { t, lang, user } = useApp();
  const writer = has(user, 'issue');
  const refs = useLoad(() => Promise.all([
    api<Product[]>('GET', '/products'), api<DriverRef[]>('GET', '/drivers'), api<Obj[]>('GET', '/objects'),
  ]), []);
  // Issued by the warehouse and approved driver fuel alike; rejected and empty lines are not an outflow.
  const recent = useLoad(() => api<Entry[]>('GET', '/entries?limit=100'), []);
  return (
    <>
      <PageHead back="/" title={t('issue')} sub={t('issue_sub')} />
      {writer && <h2 className="section">{t('issue_form')}</h2>}
      {writer && (
        <Loaded q={refs}>
          {([products, drivers, objects]) => (
            <IssueForm products={products.filter((p) => p.active)} drivers={drivers} objects={objects.filter((o) => o.active)} onSaved={recent.reload} />
          )}
        </Loaded>
      )}
      <OutSummary />
      <h2 className="section">{t('issued_list')}</h2>
      <Loaded q={recent}>
        {(all) => {
          const rows = all.filter((e) => e.status !== 'rejected' && e.qty > 0).slice(0, 50);
          return rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush list">
            {rows.map((e) => (
              <div key={e.id} className="line">
                <span>
                  <b>{entryWho(e)}</b> <span className="tag"><Icon name="building" size={12} /> {e.object ?? t('no_object')}</span><br />
                  <small className="muted">{fmtDate(e.date)} · {productName({ name: e.product, name_ru: e.product_ru }, lang)} · {e.kind === 'driver' ? t('kind_driver') : e.note || t('kind_issue')}</small>
                </span>
                <span className="right"><b>{fmtQty(e.qty)} {e.unit}</b><br /><StatusBadge status={e.status} /></span>
              </div>
            ))}
          </div>
          );
        }}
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

type Sum = { name: string; per: Map<string, number> };

/** Adds an outflow line to its group: one total per unit (л, дона …). */
function addTo(groups: Map<string, Sum>, name: string, unit: string, qty: number) {
  const g = groups.get(name) ?? { name, per: new Map<string, number>() };
  g.per.set(unit, (g.per.get(unit) ?? 0) + qty);
  groups.set(name, g);
}
const biggest = (g: Sum) => Math.max(...g.per.values());
const amount = (g: Sum) => [...g.per].map(([u, q]) => `${fmtQty(q)} ${u}`).join(' · ');

/** Расход for a period: by object, by who took it (subcontractors, drivers, others) and by machine. */
function OutSummary() {
  const { t } = useApp();
  const [range, setRange] = useState<Range>(periodRange('month', today()));
  const q = useLoad(() => api<Entry[]>('GET', `/entries${qs({ ...range, limit: 5000 })}`), [range.from, range.to]);
  return (
    <>
      <h2 className="section">{t('out_summary')}</h2>
      <PeriodPicker onChange={setRange} />
      <Loaded q={q}>
        {(all) => {
          // Only approved litres have left the warehouse.
          const lines = all.filter((e) => e.status === 'approved' && e.qty > 0);
          const byObject = new Map<string, Sum>();
          const byWho = new Map<string, Sum>();
          const byMachine = new Map<string, Sum>();
          for (const e of lines) {
            addTo(byObject, e.object ?? t('no_object'), e.unit, e.qty);
            addTo(byWho, e.driver || e.recipient || '—', e.unit, e.qty);
            addTo(byMachine, e.machine ?? t('no_machine_short'), e.unit, e.qty);
          }
          const groups: [Key, string, Sum[]][] = [
            ['by_object', 'building', [...byObject.values()]],
            ['by_who', 'users', [...byWho.values()]],
            ['by_machine', 'truck', [...byMachine.values()]],
          ];
          for (const g of groups) g[2].sort((x, y) => biggest(y) - biggest(x));
          const excel = () => saveExcel(
            `Rasxod_${range.from}_${range.to}.xlsx`,
            `${t('company')} — ${t('issue')} — ${stamp(range)}`,
            [t('n'), t('name'), t('qty')],
            groups.flatMap(([title, , rows]) => [
              [{ value: t(title), bold: true, span: 3 }] as XCell[],
              ...rows.map((r, i) => [i + 1, r.name, amount(r)] as XCell[]),
              [] as XCell[],
            ]),
            [5, 40, 24],
          );
          if (!lines.length) return <p className="muted center pad">{t('empty')}</p>;
          return (
            <>
              <ExcelButton onClick={excel} />
              <div className="out-groups">
                {groups.map(([title, icon, rows]) => (
                  <section key={title} className="card flush list">
                    <h3 className="out-title"><Icon name={icon} size={16} /> {t(title)}</h3>
                    {rows.map((r) => (
                      <div key={r.name} className="line">
                        <span>{r.name}</span>
                        <span className="right"><b>{amount(r)}</b></span>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
