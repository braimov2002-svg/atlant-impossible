import { useState } from 'react';
import { api } from '../api';
import { readFirstSheet, type Cell, type SheetRow } from '../xlsx';
import { ErrorLine, Field, fmtMoney, fmtQty, today, useAction, useApp } from '../ui';

export type LoadItem = { name: string; unit: string; qty: number; price: number; sum: number };
export type LoadObject = { id: number; name: string; subcontractor?: string };

const numOf = (v: Cell) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[\s ]/g, '').replace(',', '.')));
const strOf = (v: Cell) => (v === null ? '' : String(v).replace(/\s+/g, ' ').trim());

/**
 * Reads a material list (№, Наименование, Ед изм, Кол-во, Сумма) from the first sheet.
 * Price is the sum divided by the quantity; rows without a name, a quantity or a «Итого» line are skipped.
 */
export function readMaterialList(rows: SheetRow[]): LoadItem[] {
  const head = rows.find((r) => r.cells.some((c) => /наимен/i.test(strOf(c))));
  if (!head) return [];
  const col = (re: RegExp) => head.cells.findIndex((c) => re.test(strOf(c)));
  const iName = col(/наимен/i);
  const iUnit = col(/ед/i);
  const iQty = col(/кол/i);
  const iSum = col(/сумм/i);
  const items: LoadItem[] = [];
  for (const r of rows.filter((x) => x.n > head.n)) {
    const name = strOf(r.cells[iName] ?? null);
    const qty = numOf(r.cells[iQty] ?? null);
    if (!name || /итого/i.test(name) || !(qty > 0)) continue;
    const sum = iSum >= 0 ? numOf(r.cells[iSum] ?? null) : 0;
    items.push({
      name,
      unit: strOf(r.cells[iUnit] ?? null) || '-',
      qty,
      price: sum > 0 ? Math.round((sum / qty) * 100) / 100 : 0,
      sum,
    });
  }
  return items;
}

/** The «Итого» value the file itself states, if it has one (the largest number on that row). */
export function readFileTotal(rows: SheetRow[]): number | null {
  const row = rows.find((r) => r.cells.some((c) => /итого/i.test(strOf(c))));
  if (!row) return null;
  const nums = row.cells.map((c) => numOf(c)).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.max(...nums) : null;
}

/** Excel loading of incoming materials into one object of a section (subcontractor or contractor). */
export function MaterialLoad({ objects, endpoint, onDone }: { objects: LoadObject[]; endpoint: string; onDone: () => void }) {
  const { t } = useApp();
  const act = useAction();
  const [items, setItems] = useState<LoadItem[]>([]);
  const [objectId, setObjectId] = useState('');
  const [date, setDate] = useState(today());
  const [msg, setMsg] = useState('');
  const [fileErr, setFileErr] = useState('');
  const [fileTotal, setFileTotal] = useState<number | null>(null);

  const choose = async (file: File | undefined) => {
    setMsg('');
    setFileErr('');
    setItems([]);
    setFileTotal(null);
    if (!file) return;
    try {
      const rows = readFirstSheet(new Uint8Array(await file.arrayBuffer()));
      const list = readMaterialList(rows);
      setFileTotal(readFileTotal(rows));
      if (list.length === 0) setFileErr(t('xl_no_rows'));
      setItems(list);
    } catch {
      setFileErr(t('bad_file'));
    }
  };

  const total = items.reduce((s, i) => s + i.sum, 0);
  const upload = () =>
    act.run(() => api('POST', endpoint, { object_id: objectId, date, items })).then((ok) => {
      if (ok) {
        setMsg(`${t('xl_done')}: ${items.length}`);
        setItems([]);
        onDone();
      }
    });

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>{t('xl_title')}</h2>
      <Field label={t('xl_file')}>
        <input type="file" accept=".xlsx" onChange={(e) => void choose(e.target.files?.[0])} />
      </Field>
      <ErrorLine text={fileErr} />
      {items.length > 0 && (
        <>
          <Field label={t('sub_object')}>
            <select value={objectId} onChange={(e) => setObjectId(e.target.value)} required>
              <option value="">{t('sub_pick')}</option>
              {objects.map((o) => <option key={o.id} value={o.id}>{o.subcontractor ? `${o.subcontractor} · ` : ''}{o.name}</option>)}
            </select>
          </Field>
          <Field label={t('sub_date')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <p className="muted">{items.length} {t('xl_rows')}</p>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            <table className="list">
              <thead>
                <tr><th>#</th><th>{t('sub_material')}</th><th>{t('unit')}</th><th>{t('sub_qty')}</th><th>{t('sub_price')}</th></tr>
              </thead>
              <tbody>
                {items.map((i, n) => (
                  <tr key={n}><td>{n + 1}</td><td>{i.name}</td><td>{i.unit}</td><td className="num">{fmtQty(i.qty)}</td><td className="num">{i.price || ''}</td></tr>
                ))}
              </tbody>
              <tfoot>
                <tr><th colSpan={4} style={{ textAlign: 'right' }}>{t('xl_total')}</th><th className="num">{fmtMoney(total)}</th></tr>
                {fileTotal !== null && (
                  <tr>
                    <td colSpan={5} className="muted" style={{ textAlign: 'right' }}>
                      {t('xl_file_total')}: {fmtMoney(fileTotal)}
                      {Math.abs(fileTotal - total) > 1 && <> · {t('xl_diff')}: {fmtMoney(fileTotal - total)}</>}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
          <button className="btn primary" disabled={act.busy || !objectId} onClick={upload}>{t('xl_upload')}</button>
          <ErrorLine text={act.error} />
        </>
      )}
      {msg && <p>{msg}</p>}
    </div>
  );
}
