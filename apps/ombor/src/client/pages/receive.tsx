import { useState } from 'react';
import type { Contract, RequestDetail } from '../../shared/types';
import { api } from '../api';
import { imageDataUrl } from '../image';
import { ErrorLine, Field, fmtMoney, fmtQty, go, Icon, Loaded, PageHead, QtyHint, Suggest, today, useAction, useApp, useLoad } from '../ui';

/** Goods of a request arrived: enter what came, it goes into the receipts journal. */
export function ReceivePage({ id }: { id: number }) {
  const { t, refreshBadges } = useApp();
  const q = useLoad(() => api<RequestDetail>('GET', `/requests/${id}`), [id]);
  const suppliers = useLoad(() => api<{ name: string }[]>('GET', '/suppliers'), []);
  const contracts = useLoad(() => api<Contract[]>('GET', '/contracts'), []);
  const [f, setF] = useState({ date: today(), supplier: '', invoice_no: '', spec_no: '', contract_no: '', vehicle: '', vehicle_date: '', note: '' });
  const [lines, setLines] = useState<Record<number, { qty?: string; price?: string; large?: boolean }>>({});
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const [photoInfo, setPhotoInfo] = useState<{ matched: number; total: number; unmatched: string[]; sum: number } | null>(null);
  const act = useAction();

  // Matches a name read from the photo to the request's item: same words, one contains the other.
  const norm = (v: string) => v.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
  const sameItem = (a: string, b: string) => {
    const x = norm(a);
    const y = norm(b);
    return x.length > 0 && y.length > 0 && (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))));
  };

  // The waybill photo fills the quantities and prices of matching items; the user checks them before saving.
  const loadPhoto = async (file: File | undefined, items: { id: number; name: string }[]) => {
    if (!file) return;
    setPhotoErr('');
    setPhotoInfo(null);
    if (file.size > 30_000_000) { setPhotoErr(t('photo_too_big')); return; }
    setPhotoBusy(true);
    try {
      const image = await imageDataUrl(file);
      const r = await api<{ items: { name: string; unit: string; qty: number; price: number | null }[] }>('POST', '/requests/parse-photo', { image });
      if (r.items.length === 0) { setPhotoErr(t('photo_none')); return; }
      const used = new Set<number>();
      const unmatched: string[] = [];
      let matched = 0;
      let sum = 0;
      const patch: Record<number, { qty?: string; price?: string }> = {};
      for (const p of r.items) {
        sum += p.qty * (p.price ?? 0);
        const hit = items.find((it) => !used.has(it.id) && sameItem(it.name, p.name));
        if (!hit) { unmatched.push(p.name); continue; }
        used.add(hit.id);
        matched++;
        patch[hit.id] = { qty: String(p.qty), ...(p.price != null ? { price: String(p.price) } : {}) };
      }
      setLines((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(patch)) next[Number(k)] = { ...next[Number(k)], ...v };
        return next;
      });
      setPhotoInfo({ matched, total: r.items.length, unmatched, sum });
    } catch {
      setPhotoErr(t('photo_failed'));
    } finally {
      setPhotoBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const num = (s: string | undefined) => Number(String(s ?? '').replace(/\s/g, '').replace(',', '.')) || 0;

  return (
    <Loaded q={q}>
      {(r) => {
        // What is still expected is filled in; the user corrects it.
        const qtyOf = (itemId: number, left: number) => lines[itemId]?.qty ?? (left > 0 ? String(left) : '');
        // The price the request states fills in; the user corrects it.
        const priceOf = (it: { id: number; price: number | null }) => lines[it.id]?.price ?? (it.price != null ? String(it.price) : '');
        const total = r.items.reduce((a, it) => a + num(qtyOf(it.id, it.qty - it.received)) * num(priceOf(it)), 0);
        const save = () =>
          act.run(async () => {
            await api('POST', `/requests/${id}/receive`, {
              ...f,
              lines: r.items.map((it) => ({ item_id: it.id, qty: qtyOf(it.id, it.qty - it.received), price: priceOf(it), large: !!lines[it.id]?.large })),
            });
            refreshBadges();
            go(`/requests/${id}`);
          });
        // One item on its own: only this line goes into the journal; the rest of the request stays as it is.
        const saveOne = (it: (typeof r.items)[number]) =>
          act.run(async () => {
            await api('POST', `/requests/${id}/receive`, {
              ...f,
              lines: [{ item_id: it.id, qty: qtyOf(it.id, it.qty - it.received), price: priceOf(it), large: !!lines[it.id]?.large }],
            });
            setLines((prev) => {
              const next = { ...prev };
              delete next[it.id];
              return next;
            });
            refreshBadges();
            q.reload();
          });
        return (
          <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <PageHead back={`/requests/${id}`} title={t('receive_title')} sub={`${r.number} · ${r.object ?? ''}`} />
            <div className="card form">
              <Field label={t('date')}><input type="date" value={f.date} onChange={set('date')} required /></Field>
              <Field label={t('supplier')}>
                <Suggest id="suppliers" value={f.supplier} onChange={(v) => setF({ ...f, supplier: v })} options={(suppliers.data ?? []).map((s) => s.name)} />
              </Field>
              <Field label={t('invoice_no')}><input value={f.invoice_no} onChange={set('invoice_no')} /></Field>
              <Field label={t('invoice_spec')}><input value={f.spec_no} onChange={set('spec_no')} /></Field>
              <Field label={t('contract_no')}><Suggest id="contracts" value={f.contract_no} onChange={(v) => setF({ ...f, contract_no: v })} options={(contracts.data ?? []).map((c) => c.number)} /></Field>
              <Field label={t('vehicle')}><input value={f.vehicle} onChange={set('vehicle')} /></Field>
              <Field label={t('vehicle_date')}><input type="date" value={f.vehicle_date} onChange={set('vehicle_date')} /></Field>
              <Field label={t('note')} wide><input value={f.note} onChange={set('note')} /></Field>
            </div>
            <div className="card" style={{ marginBottom: 12 }}>
              <label className="btn primary" aria-disabled={photoBusy}>
                <Icon name="upload" size={18} /> {photoBusy ? '…' : t('load_photo')}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={photoBusy}
                  onChange={(e) => { void loadPhoto(e.target.files?.[0], r.items); e.target.value = ''; }} />
              </label>
              <p className="muted" style={{ marginTop: 8 }}>{t('load_photo_hint')}</p>
              {photoErr && <p className="err">{photoErr}</p>}
              {photoInfo && (
                <div style={{ marginTop: 8 }}>
                  <p className="ok">{t('photo_matched')}: {photoInfo.matched} / {photoInfo.total}</p>
                  <p><b>{t('photo_total')}: {fmtMoney(photoInfo.sum)} {t('sum_unit')}</b></p>
                  {photoInfo.unmatched.length > 0 && (
                    <p className="err">{t('photo_unmatched')}: {photoInfo.unmatched.join(', ')}</p>
                  )}
                </div>
              )}
            </div>
            <p className="muted" style={{ margin: '4px 0 10px' }}>{t('receive_hint')}</p>
            {r.items.map((it, i) => {
              const left = Math.max(0, it.qty - it.received);
              return (
                <div className="item-edit" key={it.id}>
                  <h3><span className="muted">{i + 1}.</span> {it.name}</h3>
                  <small className="muted">{t('asked')}: {fmtQty(it.qty)} {it.unit} · {t('arrived')}: {fmtQty(it.received)} · {t('left')}: {fmtQty(left)}</small>
                  <div className="form" style={{ marginTop: 8 }}>
                    <Field label={`${t('arrived')}, ${it.unit}`}>
                      <input inputMode="decimal" value={qtyOf(it.id, left)} aria-label={`${t('arrived')} ${it.name}`}
                        onChange={(e) => setLines({ ...lines, [it.id]: { ...lines[it.id], qty: e.target.value } })} />
                      <QtyHint value={qtyOf(it.id, left)} />
                    </Field>
                    <Field label={t('price')}>
                      <input inputMode="decimal" value={priceOf(it)} aria-label={`${t('price')} ${it.name}`}
                        onChange={(e) => setLines({ ...lines, [it.id]: { ...lines[it.id], price: e.target.value } })} />
                    </Field>
                    <label className="check">
                      <input type="checkbox" checked={!!lines[it.id]?.large}
                        onChange={(e) => setLines({ ...lines, [it.id]: { ...lines[it.id], large: e.target.checked } })} />
                      {t('large_material')}
                    </label>
                  </div>
                  {left > 0 && (
                    <button type="button" className="btn primary" style={{ marginTop: 8 }}
                      disabled={act.busy || num(qtyOf(it.id, left)) <= 0}
                      onClick={() => void saveOne(it)}>
                      {t('receive_one')}
                    </button>
                  )}
                </div>
              );
            })}
            <p><b>{t('total')}: {fmtMoney(total)} {t('sum_unit')}</b></p>
            <ErrorLine text={act.error} />
            <div className="row">
              <button className="btn primary" disabled={act.busy}>{t('receive')}</button>
              <a className="btn" href={`#/requests/${id}`}>{t('cancel')}</a>
            </div>
          </form>
        );
      }}
    </Loaded>
  );
}
