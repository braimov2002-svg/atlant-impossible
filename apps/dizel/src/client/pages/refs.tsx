import { useState } from 'react';
import type { Obj, Product, ProductKind } from '../../shared/types';
import { api } from '../api';
import type { Key } from '../i18n';
import { AddButton, ErrorLine, Field, Icon, Loaded, PageHead, has, productName, useAction, useApp, useLoad } from '../ui';

const KINDS: ProductKind[] = ['fuel', 'oil', 'part'];

/** Building sites the warehouse gives to. */
export function ObjectsPage() {
  const { t, user } = useApp();
  const q = useLoad(() => api<Obj[]>('GET', '/objects'), []);
  const [editing, setEditing] = useState<Obj | 'new' | null>(null);
  const [name, setName] = useState('');
  const act = useAction();
  const may = has(user, 'machines');
  const open = (o: Obj | 'new') => { setEditing(o); setName(o === 'new' ? '' : o.name); };
  const save = (body: object, o?: Obj) =>
    act.run(() => (o ? api('PATCH', `/objects/${o.id}`, body) : api('POST', '/objects', body))).then((ok) => {
      if (ok) { setEditing(null); q.reload(); }
    });
  return (
    <>
      <PageHead back="/menu" title={t('objects')}>
        {!editing && <AddButton show={may} onClick={() => open('new')} />}
      </PageHead>
      {editing && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void save({ name }, editing === 'new' ? undefined : editing); }}>
          <Field label={t('name')} wide><input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
          <div className="wide">
            <ErrorLine text={act.error} />
            <div className="row">
              <button className="btn primary" disabled={act.busy}>{t('save')}</button>
              <button type="button" className="btn" onClick={() => setEditing(null)}>{t('cancel')}</button>
            </div>
          </div>
        </form>
      )}
      <Loaded q={q}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush list">
            {rows.map((o) => (
              <div key={o.id} className="line" style={{ alignItems: 'center' }}>
                <span><Icon name="building" size={18} /> <b>{o.name}</b> {!o.active && <span className="tag">{t('disabled')}</span>}</span>
                {may && (
                  <span className="row" style={{ margin: 0 }}>
                    <label className="toggle">
                      <input type="checkbox" checked={!!o.active} disabled={act.busy} onChange={() => save({ active: !o.active }, o)} />
                      <span>{t('active')}</span>
                    </label>
                    <button className="iconbtn" aria-label={`${t('edit')}: ${o.name}`} onClick={() => open(o)}><Icon name="edit" size={18} /></button>
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </Loaded>
    </>
  );
}

function ProductForm({ p, onDone }: { p?: Product; onDone: (saved: boolean) => void }) {
  const { t } = useApp();
  const [f, setF] = useState({ name: p?.name ?? '', name_ru: p?.name_ru ?? '', kind: (p?.kind ?? 'part') as ProductKind, unit: p?.unit ?? 'дона', active: p ? !!p.active : true });
  const act = useAction();
  const save = () => act.run(() => (p ? api('PATCH', `/products/${p.id}`, f) : api('POST', '/products', f))).then((ok) => ok && onDone(true));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('name')}><input value={f.name} onChange={set('name')} required autoFocus /></Field>
      <Field label={t('name_ru')}><input value={f.name_ru} onChange={set('name_ru')} /></Field>
      <Field label={t('kind')}>
        <select value={f.kind} onChange={(e) => {
          const kind = e.target.value as ProductKind;
          // Fuel and oil are counted in litres, parts in pieces; the unit can still be changed.
          setF({ ...f, kind, unit: kind === 'part' ? (f.unit === 'л' ? 'дона' : f.unit) : f.unit === 'дона' ? 'л' : f.unit });
        }}>
          {KINDS.map((k) => <option key={k} value={k}>{t(`kind_${k}` as Key)}</option>)}
        </select>
      </Field>
      <Field label={t('unit')}><input value={f.unit} onChange={set('unit')} required list="units" /></Field>
      <datalist id="units">{['л', 'дона', 'кг', 'м', 'комплект'].map((u) => <option key={u} value={u} />)}</datalist>
      {p && (
        <label className="toggle wide">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          <span>{t('active')}</span>
        </label>
      )}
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

/** Fuel, oils and spare parts, grouped by kind. */
export function ProductsPage() {
  const { t, user, lang } = useApp();
  const q = useLoad(() => api<Product[]>('GET', '/products'), []);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const done = (saved: boolean) => { setEditing(null); if (saved) q.reload(); };
  const may = has(user, 'products');
  return (
    <>
      <PageHead back="/menu" title={t('products')}>
        {!editing && <AddButton show={may} onClick={() => setEditing('new')} />}
      </PageHead>
      {editing && <ProductForm key={editing === 'new' ? 'new' : editing.id} p={editing === 'new' ? undefined : editing} onDone={done} />}
      <Loaded q={q}>
        {(rows) => (
          <>
            {KINDS.map((k) => {
              const group = rows.filter((p) => p.kind === k);
              if (!group.length) return null;
              return (
                <section key={k}>
                  <h2>{t(`kind_${k}` as Key)}</h2>
                  <div className="card flush list">
                    {group.map((p) => (
                      <div key={p.id} className="line" style={{ alignItems: 'center' }}>
                        <span><b>{productName(p, lang)}</b> <span className="muted">· {p.unit}</span> {!p.active && <span className="tag">{t('disabled')}</span>}</span>
                        {may && <button className="iconbtn" aria-label={`${t('edit')}: ${p.name}`} onClick={() => { setEditing(p); window.scrollTo(0, 0); }}><Icon name="edit" size={18} /></button>}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </Loaded>
    </>
  );
}
