import { useState } from 'react';
import type { ObjectFolder } from '../../shared/types';
import { api } from '../api';
import { imageDataUrl } from '../image';
import { objectColor } from '../objcolor';
import { Empty, ErrorLine, Field, fmtDate, fmtMoney, Icon, Loaded, PageHead, useAction, useApp, useLoad, fmtQty } from '../ui';

interface Parsed {
  number: string;
  date: string | null;
  supplier: string;
  object?: string;
  contract_no: string;
  amount: number | null;
  amount_no_vat: number | null;
}
interface Match {
  count: number;
  total: number;
  objects: string[];
  objectIds: number[];
  contracts: string[];
  first_date: string | null;
  last_date: string | null;
}
interface SavedInvoice {
  id: number;
  object_ids: number[];
  objects: string[];
  object_id: number | null;
  number: string;
  date: string | null;
  supplier: string;
  contract_no: string;
  amount: number | null;
  object: string | null;
  created_at: string;
  has_photo: number | boolean;
}

/** Счёт-фактура: the head of the warehouse reads a photo, checks what it matches, and confirms it into its own list. */
export function InvoicesPage() {
  const { t, user } = useApp();
  const [tick, setTick] = useState(0);
  const list = useLoad(() => api<SavedInvoice[]>('GET', '/invoices'), [tick]);
  const objects = useLoad(() => api<ObjectFolder[]>('GET', '/objects'), []);
  const act = useAction();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [parsed, setParsed] = useState<Parsed | null>(null);
  // The photo that was read, shown beside the fields.
  const [preview, setPreview] = useState('');
  const [match, setMatch] = useState<Match | null>(null);
  // The concrete lines of the photo (АС бетон) and the object named on it.
  const [concrete, setConcrete] = useState<{ grade: string; qty: number }[]>([]);
  const [objectNamed, setObjectNamed] = useState<{ id: number; name: string } | null>(null);
  const [f, setF] = useState({ object_ids: [] as number[], note: '' });
  const [q, setQ] = useState('');

  const readPhoto = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    if (file.size > 30_000_000) { setErr(t('photo_too_big')); return; }
    setBusy(true);
    try {
      const image = await imageDataUrl(file);
      setPreview(image);
      const r = await api<{
        invoice: Parsed | null; match: Match | null; already_saved: number | null;
        object_named: { id: number; name: string } | null; concrete: { grade: string; qty: number }[];
      }>('POST', '/invoices/parse', { image });
      setConcrete(r.concrete ?? []);
      setObjectNamed(r.object_named);
      if (!r.invoice) { setErr(t('invoice_unreadable')); setParsed(null); return; }
      if (r.already_saved) { setErr(t('invoice_already')); }
      setParsed(r.invoice);
      setMatch(r.match);
      setF({
        object_ids: r.match && r.match.objectIds.length ? r.match.objectIds : r.object_named ? [r.object_named.id] : [],
        note: '',
      });
    } catch (e) {
      // The server's reason (e.g. invalid:image, too_large:image, network) is shown next to the message.
      const code = e instanceof Error ? e.message : '';
      setErr(`${t('photo_failed')} (${code || 'error'})`);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    parsed &&
    act.run(() => api('POST', '/invoices', { ...parsed, object_ids: f.object_ids, note: f.note, photo: preview })).then((ok) => {
      if (ok) { setParsed(null); setMatch(null); setPreview(''); setErr(''); setTick(tick + 1); }
    });
  const remove = (id: number) =>
    window.confirm(t('confirm_delete')) && act.run(() => api('DELETE', `/invoices/${id}`)).then((ok) => ok && setTick(tick + 1));

  // The receipts may hold prices with or without VAT: the sum must match one of the two totals.
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.01;
  const mismatch = !!parsed && !!match && match.count > 0 && !!parsed.amount &&
    !near(parsed.amount, match.total) && !(parsed.amount_no_vat != null && near(parsed.amount_no_vat, match.total));

  return (
    <>
      <PageHead title={t('invoices')} sub={t('invoices_sub')} />
      {user.role === 'admin' && (
        <div className="card stack">
          <label className="btn primary" aria-disabled={busy}>
            <Icon name="upload" size={18} /> {busy ? '…' : t('invoice_upload')}
            <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => { void readPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <p className="muted" style={{ margin: 0 }}>{t('invoice_hint')}</p>
          <ErrorLine text={err} />

          {parsed && (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div className="stack" style={{ flex: '1 1 320px', minWidth: 0 }}>
              <h2 style={{ margin: 0 }}>{t('invoice_check')}</h2>
              <div className="row"><span className="muted">{t('number')}</span><strong>{parsed.number}</strong></div>
              <div className="row"><span className="muted">{t('date')}</span><span>{parsed.date ? fmtDate(parsed.date) : '—'}</span></div>
              <div className="row"><span className="muted">{t('supplier')}</span><span>{parsed.supplier || '—'}</span></div>
              <div className="row"><span className="muted">{t('contract_no')}</span><span>{parsed.contract_no || '—'}</span></div>
              <div className="row"><span className="muted">{t('invoice_object_photo')}</span><span>{objectNamed ? objectNamed.name : (parsed.object || '—')}</span></div>
              {concrete.length > 0 && (
                <div className="stack">
                  <strong>{t('concrete_lines')}</strong>
                  {concrete.map((c, i) => (
                    <div key={i} className="row"><span>{c.grade}</span><span className="num">{fmtQty(c.qty)} м³</span></div>
                  ))}
                  <div className="row"><span className="muted">{t('total')}</span><span className="num">{fmtQty(concrete.reduce((a, c) => a + c.qty, 0))} м³</span></div>
                </div>
              )}
              <div className="row"><span className="muted">{t('amount')} (ҚҚС билан)</span><span className="num">{parsed.amount ? fmtMoney(parsed.amount) : '—'}</span></div>
              <div className="row"><span className="muted">{t('amount')} (ҚҚСсиз)</span><span className="num">{parsed.amount_no_vat ? fmtMoney(parsed.amount_no_vat) : '—'}</span></div>
              {match && match.count > 0 ? (
                <div className="stack">
                  <div className="row"><span className="muted">{t('invoice_match_count')}</span><span>{match.count} · {fmtMoney(match.total)}</span></div>
                  <div className="row"><span className="muted">{t('object')}</span><span>{match.objects.join(', ') || '—'}</span></div>
                  <div className="row"><span className="muted">{t('contract_no')}</span><span>{match.contracts.join(', ') || '—'}</span></div>
                  {mismatch && <ErrorLine text={t('invoice_mismatch')} />}
                </div>
              ) : (
                <ErrorLine text={t('invoice_match_none')} />
              )}
              <Field label={t('object')} hint={t('invoice_objects_hint')}>
                <div className="stack" style={{ gap: 6 }}>
                  {(objects.data ?? []).map((o) => (
                    <label key={o.id} className="row" style={{ margin: 0, alignItems: 'center' }}>
                      <input
                        type="checkbox"
                        checked={f.object_ids.includes(o.id)}
                        onChange={(e) => setF({ ...f, object_ids: e.target.checked ? [...f.object_ids, o.id] : f.object_ids.filter((x) => x !== o.id) })}
                      />
                      <span>{o.name}</span>
                    </label>
                  ))}
                </div>
              </Field>
              <Field label={t('note')}>
                <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
              </Field>
              <div className="row">
                <button className="btn primary" disabled={act.busy} onClick={() => void confirm()}>{t('invoice_confirm')}</button>
                <button className="btn ghost" onClick={() => { setParsed(null); setMatch(null); setPreview(''); }}>{t('cancel')}</button>
              </div>
              <ErrorLine text={act.error} />
            </div>
            {preview && (
              <img src={preview} alt="" style={{ flex: '0 1 280px', width: 280, maxWidth: '100%', borderRadius: 8, border: '1px solid #ddd' }} />
            )}
            </div>
          )}
        </div>
      )}

      <h2 style={{ margin: '12px 0 4px' }}>{t('invoice_list')}</h2>
      <div className="card">
        <div className="search">
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search_invoices')} aria-label={t('search')} />
        </div>
      </div>
      <Loaded q={list}>
        {(all) => {
          const s = q.trim().toLowerCase();
          const rows = s ? all.filter((r) => [r.number, r.supplier, r.contract_no, ...r.objects].some((v) => (v ?? '').toLowerCase().includes(s))) : all;
          if (rows.length === 0) return <Empty />;
          // One coloured folder per object; the invoices of that object are listed under it.
          const groups = new Map<string, { id: number | null; name: string; items: SavedInvoice[] }>();
          // An invoice that covers several objects is listed under each of them.
          for (const r of rows) {
            const pairs: [number | null, string][] = r.object_ids.length
              ? r.object_ids.map((oid, k) => [oid, r.objects[k] ?? ''])
              : [[null, t('no_object')]];
            for (const [oid, name] of pairs) {
              const key = oid == null ? 'none' : String(oid);
              const g = groups.get(key) ?? { id: oid, name, items: [] };
              g.items.push(r);
              groups.set(key, g);
            }
          }
          return (
            <>
              {[...groups.entries()].map(([key, g]) => {
                const col = objectColor(g.id);
                return (
                  <section key={key} style={{ marginBottom: 14 }}>
                    <div className="folder" style={{ padding: '10px 14px', marginBottom: 8, ...(col ? { background: col.bg, borderColor: col.edge, borderLeftWidth: 6 } : {}) }}>
                      <Icon name="folder" size={22} /> <b style={{ display: 'inline', margin: 0, fontSize: 15 }}>{g.name}</b>{' '}
                      <small className="muted">{g.items.length} {t('invoices_n')}</small>
                    </div>
                    <div className="stack" style={{ gap: 8 }}>
                      {g.items.map((r) => (
                        <div className="card row" key={r.id} style={col ? { background: col.bg } : undefined}>
                          {r.has_photo ? (
                            <a href={`/api/invoices/${r.id}/photo`} target="_blank" rel="noreferrer">
                              <img src={`/api/invoices/${r.id}/photo`} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 6, border: '1px solid #ddd' }} />
                            </a>
                          ) : null}
                          <strong>{r.number}</strong>
                          <span className="muted">{r.date ? fmtDate(r.date) : ''}</span>
                          <span>{r.supplier}</span>
                          <span className="muted">{r.contract_no ? `${r.contract_no}` : ''}</span>
                          <span className="num">{r.amount ? fmtMoney(r.amount) : ''}</span>
                          {user.role === 'admin' && (
                            <button className="btn ghost" aria-label={t('delete')} onClick={() => remove(r.id)}><Icon name="trash" /></button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
