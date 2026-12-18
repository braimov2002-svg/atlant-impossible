import { useState } from 'react';
import type { Product, Receipt } from '../../shared/types';
import { parseReceiptSheet, type SheetInvoice } from '../../shared/receipt-sheet';
import { api, upload } from '../api';
import type { Key } from '../i18n';
import {
  AddButton, ErrorLine, Field, Icon, Loaded, PageHead, fmtDate, has, fmtQty, productName, toNum, today, useAction, useApp, useLoad,
} from '../ui';
import { readSheets, sheetNames } from '../xlsx';
import { CorrectForm } from './corrections';

type Line = { product_id: string; name: string; qty: string; unit: string; price: string };
type Head = { date: string; supplier: string; invoice: string; note: string };
const NEW = 'new';
const emptyLine = (): Line => ({ product_id: '', name: '', qty: '', unit: '', price: '' });

/** What came into the warehouse: typed in, read from an invoice photo, or loaded from Excel. */
export function ReceiptsPage() {
  const { t, lang, user } = useApp();
  const products = useLoad(() => api<Product[]>('GET', '/products'), []);
  const list = useLoad(() => api<Receipt[]>('GET', '/receipts?limit=200'), []);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const may = has(user, 'corrections');
  const [mode, setMode] = useState<'hand' | 'photo' | 'excel' | null>(null);
  const done = () => { setMode(null); list.reload(); products.reload(); };
  const modes: ['hand' | 'photo' | 'excel', string, Key][] = [['hand', 'edit', 'by_hand'], ['photo', 'camera', 'by_photo'], ['excel', 'upload', 'by_excel']];
  return (
    <>
      <PageHead back="/" title={t('receipts')} sub={t('receipts_sub')}>
        {!mode && <AddButton onClick={() => setMode('hand')} />}
      </PageHead>
      {mode && (
        <div className="tabs" role="tablist">
          {modes.map(([m, icon, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={() => setMode(m)}>
              <Icon name={icon} size={18} /> {t(label)}
            </button>
          ))}
        </div>
      )}
      <Loaded q={products}>
        {(ps) => (
          <>
            {mode === 'hand' && <InvoiceForm products={ps} onDone={done} onCancel={() => setMode(null)} />}
            {mode === 'photo' && <PhotoScan products={ps} onDone={done} onCancel={() => setMode(null)} />}
            {mode === 'excel' && <ExcelLoad products={ps} onDone={done} onCancel={() => setMode(null)} />}
          </>
        )}
      </Loaded>
      {editing && (
        <>
          <h2 className="section">{t('correct')}: {productName({ name: editing.product, name_ru: editing.product_ru }, lang)} · {fmtDate(editing.date)}</h2>
          <CorrectForm target="receipt" record={editing} onDone={(changed) => { setEditing(null); if (changed) list.reload(); }} />
        </>
      )}
      <Loaded q={list}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th>{t('date')}</th><th>{t('product')}</th><th className="num">{t('qty')}</th><th className="num">{t('price')}</th><th>{t('supplier')}</th><th>{t('invoice')}</th><th>{t('photo')}</th>{may && <th />}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td data-l={t('date')}>{fmtDate(r.date)}</td>
                    <td data-l={t('product')}><b>{productName({ name: r.product, name_ru: r.product_ru }, lang)}</b></td>
                    <td data-l={t('qty')} className="num">{fmtQty(r.qty)} {r.unit}</td>
                    <td data-l={t('price')} className="num">{fmtQty(r.price)}</td>
                    <td data-l={t('supplier')}>{r.supplier}</td>
                    <td data-l={t('invoice')}>{r.invoice}</td>
                    <td data-l={t('photo')}>{r.photos > 0 && <a href={`#/journal?photos=receipt-${r.id}`} onClick={(e) => { e.preventDefault(); void openPhoto(r.id); }}><Icon name="camera" size={18} /></a>}</td>
                    {may && <td><button className="iconbtn" aria-label={t('correct')} onClick={() => { setEditing(r); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon name="edit" size={18} /></button></td>}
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

async function openPhoto(id: number) {
  const ids = await api<number[]>('GET', `/photos/of/receipt/${id}`).catch(() => []);
  if (ids[0]) window.open(`/api/photos/${ids[0]}`, '_blank');
}

/** One invoice: its header and lines. Lines may name a new item; the server adds it to the list. */
function InvoiceForm({ products, initial, photoFile, onDone, onCancel }: {
  products: Product[]; initial?: { head: Head; lines: Line[] }; photoFile?: File | null; onDone: () => void; onCancel: () => void;
}) {
  const { t, lang } = useApp();
  const [head, setHead] = useState<Head>(initial?.head ?? { date: today(), supplier: '', invoice: '', note: '' });
  const [lines, setLines] = useState<Line[]>(initial?.lines.length ? initial.lines : [emptyLine()]);
  const [photo, setPhoto] = useState<File | null>(photoFile ?? null);
  const act = useAction();
  const setL = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, j) => {
    if (j !== i) return l;
    const next = { ...l, [k]: v };
    if (k === 'product_id') next.unit = products.find((p) => String(p.id) === v)?.unit ?? next.unit;
    return next;
  }));
  const save = () => act.run(async () => {
    const body = {
      ...head,
      lines: lines.filter((l) => l.qty.trim()).map((l) => ({
        ...(l.product_id && l.product_id !== NEW ? { product_id: Number(l.product_id) } : { name: l.name }),
        unit: l.unit, qty: toNum(l.qty), price: toNum(l.price),
      })),
    };
    const r = await api<{ ids: number[] }>('POST', '/receipts/batch', body);
    if (photo && r.ids[0]) await upload(`/photos/receipt/${r.ids[0]}`, photo);
  }).then((ok) => ok && onDone());
  return (
    <form className="card form receipt-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('date')}><input type="date" value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} required /></Field>
      <Field label={t('supplier')}><input value={head.supplier} onChange={(e) => setHead({ ...head, supplier: e.target.value })} /></Field>
      <Field label={t('invoice')}><input value={head.invoice} onChange={(e) => setHead({ ...head, invoice: e.target.value })} /></Field>
      <Field label={t('note')}><input value={head.note} onChange={(e) => setHead({ ...head, note: e.target.value })} /></Field>
      <div className="wide lines">
        <b>{t('lines')}</b>
        {lines.map((l, i) => (
          <div key={i} className="line-row">
            <select aria-label={t('product')} value={l.product_id} onChange={(e) => setL(i, 'product_id', e.target.value)} required>
              <option value="">{t('choose')}</option>
              {products.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{productName(p, lang)}</option>)}
              <option value={NEW}>+ {t('new_item')}</option>
            </select>
            {l.product_id === NEW && <input aria-label={t('new_item')} placeholder={t('new_item')} value={l.name} onChange={(e) => setL(i, 'name', e.target.value)} required />}
            <input aria-label={t('qty')} placeholder={t('qty')} inputMode="decimal" value={l.qty} onChange={(e) => setL(i, 'qty', e.target.value)} required className="n" />
            <input aria-label={t('unit')} placeholder={t('unit')} value={l.unit} onChange={(e) => setL(i, 'unit', e.target.value)} className="u" />
            <input aria-label={t('price')} placeholder={t('price')} inputMode="decimal" value={l.price} onChange={(e) => setL(i, 'price', e.target.value)} className="n" />
            {lines.length > 1 && (
              <button type="button" className="iconbtn" aria-label={t('remove')} onClick={() => setLines(lines.filter((_, j) => j !== i))}><Icon name="trash" size={18} /></button>
            )}
          </div>
        ))}
        <button type="button" className="btn small" onClick={() => setLines([...lines, emptyLine()])}>{t('add_line')}</button>
      </div>
      <Field label={t('attach_invoice')} wide>
        <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </Field>
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row">
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** A known item is picked by its name; others stay as new items. */
const toLine = (products: Product[], l: { name: string; qty: number; unit: string; price: number | null; product_id?: number | null }): Line => {
  const hit = l.product_id ?? products.find((p) => p.name.toLowerCase() === l.name.toLowerCase() || p.name_ru.toLowerCase() === l.name.toLowerCase())?.id;
  return { product_id: hit ? String(hit) : NEW, name: l.name, qty: String(l.qty), unit: l.unit || (hit ? products.find((p) => p.id === hit)?.unit ?? '' : ''), price: l.price ? String(l.price) : '' };
};

function PhotoScan({ products, onDone, onCancel }: { products: Product[]; onDone: () => void; onCancel: () => void }) {
  const { t } = useApp();
  const [read, setRead] = useState<{ head: Head; lines: Line[] } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const act = useAction();
  const scan = (f: File) => {
    setFile(f);
    void act.run(async () => {
      const r = await upload<{ date: string; supplier: string; invoice: string; lines: any[] }>('/receipts/scan', f);
      setRead({ head: { date: r.date || today(), supplier: r.supplier, invoice: r.invoice, note: '' }, lines: r.lines.map((l) => toLine(products, l)) });
    });
  };
  if (read) return <InvoiceForm products={products} initial={read} photoFile={file} onDone={onDone} onCancel={onCancel} />;
  return (
    <div className="card">
      <p>{t('scan_hint')}</p>
      <label className="btn accent file-btn">
        <Icon name="camera" size={20} /> {t('by_photo')}
        <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])} />
      </label>
      {act.busy && <p className="muted">{t('scanning')}</p>}
      <ErrorLine text={act.error} />
    </div>
  );
}

function ExcelLoad({ products, onDone, onCancel }: { products: Product[]; onDone: () => void; onCancel: () => void }) {
  const { t, lang } = useApp();
  const [invoices, setInvoices] = useState<SheetInvoice[] | null>(null);
  const act = useAction();
  const readFile = (f: File) => act.run(async () => {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const names = sheetNames(bytes);
    const sheets = readSheets(bytes, names, 30);
    const found = names.flatMap((n) => parseReceiptSheet(sheets[n] ?? []));
    if (!found.length) throw new Error('bad_file');
    setInvoices(found);
  });
  const saveAll = () => act.run(async () => {
    for (const inv of invoices!) {
      await api('POST', '/receipts/batch', {
        date: inv.date || today(), supplier: inv.supplier, invoice: inv.invoice,
        lines: inv.lines.map((l) => {
          const line = toLine(products, l);
          return { ...(line.product_id !== NEW ? { product_id: Number(line.product_id) } : { name: l.name }), unit: l.unit, qty: l.qty, price: l.price };
        }),
      });
    }
  }).then((ok) => ok && onDone());
  return (
    <div className="card">
      <p className="muted">{t('excel_hint')}</p>
      <label className="btn accent file-btn">
        <Icon name="upload" size={20} /> {t('choose_file')}
        <input type="file" accept=".xlsx" hidden onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
      </label>
      <ErrorLine text={act.error} />
      {invoices && (
        <>
          <p><b>{invoices.length}</b> {t('invoices_found')}</p>
          {invoices.map((inv, i) => (
            <div key={i} className="invoice">
              <b>{fmtDate(inv.date)} · {inv.supplier} {inv.invoice && `№ ${inv.invoice}`}</b>
              <ul>
                {inv.lines.map((l, j) => {
                  const hit = toLine(products, l);
                  const p = products.find((x) => String(x.id) === hit.product_id);
                  return <li key={j}>{p ? productName(p, lang) : <>{l.name} <span className="tag">{t('new_item')}</span></>} — {fmtQty(l.qty)} {l.unit}</li>;
                })}
              </ul>
            </div>
          ))}
          <div className="row">
            <button className="btn primary" disabled={act.busy} onClick={() => void saveAll()}>{t('save_all')}</button>
            <button className="btn" onClick={onCancel}>{t('cancel')}</button>
          </div>
        </>
      )}
    </div>
  );
}
