import { useState } from 'react';
import type { Count, Product } from '../../shared/types';
import { api } from '../api';
import { CorrectForm } from './corrections';
import { AddButton, ErrorLine, Field, Icon, Loaded, PageHead, fmtDate, fmtQty, has, productName, toNum, today, useAction, useApp, useLoad } from '../ui';

/** Measuring what is really in the warehouse. The first count makes the balance known. */
export function CountsPage() {
  const { t, user, lang } = useApp();
  const products = useLoad(() => api<Product[]>('GET', '/products'), []);
  const list = useLoad(() => api<Count[]>('GET', '/counts'), []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Count | null>(null);
  const may = has(user, 'corrections');
  return (
    <>
      <PageHead back="/" title={t('counts')} sub={t('counts_sub')}>
        {!open && <AddButton show={has(user, 'counts')} onClick={() => setOpen(true)} />}
      </PageHead>
      {open && (
        <Loaded q={products}>
          {(ps) => <CountForm products={ps.filter((p) => p.active)} onDone={(saved) => { setOpen(false); if (saved) list.reload(); }} />}
        </Loaded>
      )}
      {editing && <CorrectForm target="count" record={editing} onDone={(changed) => { setEditing(null); if (changed) list.reload(); }} />}
      <Loaded q={list}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{t('date')}</th><th>{t('product')}</th><th className="num">{t('counted')}</th><th className="num">{t('gap')}</th><th>{t('note')}</th><th>{t('name')}</th>{may && <th />}</tr></thead>
              <tbody>
                {rows.map((k) => (
                  <tr key={k.id}>
                    <td data-l={t('date')}>{fmtDate(k.date)}</td>
                    <td data-l={t('product')}><b>{productName({ name: k.product, name_ru: k.product_ru }, lang)}</b></td>
                    <td data-l={t('counted')} className="num">{fmtQty(k.qty)} {k.unit}</td>
                    <td data-l={t('gap')} className={`num${k.gap !== null && k.gap < 0 ? ' neg' : ''}`}>
                      {k.gap === null ? <small className="muted">{t('first_count')}</small> : `${k.gap > 0 ? '+' : ''}${fmtQty(k.gap)}`}
                    </td>
                    <td data-l={t('note')}>{k.note}</td>
                    <td data-l={t('name')}>{k.created_by_name}</td>
                    {may && <td><button className="iconbtn" aria-label={t('correct')} onClick={() => setEditing(k)}><Icon name="edit" size={18} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </Loaded>
    </>
  );
}

function CountForm({ products, onDone }: { products: Product[]; onDone: (saved: boolean) => void }) {
  const { t, lang } = useApp();
  const [f, setF] = useState({ product_id: String(products.find((p) => p.kind === 'fuel')?.id ?? ''), date: today(), qty: '', note: '' });
  const act = useAction();
  const unit = products.find((p) => String(p.id) === f.product_id)?.unit ?? '';
  const save = () => act.run(() => api('POST', '/counts', { ...f, product_id: Number(f.product_id), qty: toNum(f.qty) })).then((ok) => ok && onDone(true));
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('product')}>
        <select value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })} required>
          <option value="">{t('choose')}</option>
          {products.map((p) => <option key={p.id} value={p.id}>{productName(p, lang)}</option>)}
        </select>
      </Field>
      <Field label={t('date')}><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Field>
      <Field label={`${t('counted')}${unit ? `, ${unit}` : ''}`}><input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required autoFocus /></Field>
      <Field label={t('note')}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row">
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}
