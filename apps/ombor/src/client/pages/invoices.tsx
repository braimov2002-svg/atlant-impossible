import { useState } from 'react';
import type { ObjectFolder } from '../../shared/types';
import { api } from '../api';
import { imageDataUrl } from '../image';
import { objectColor } from '../objcolor';
import { Empty, ErrorLine, Field, fmtDate, fmtMoney, Icon, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

/** What is read from the photo: the supplier, the contract, its date, the specification and the goods lines. */
interface Parsed {
  supplier: string;
  contract_no: string;
  contract_date: string | null;
  spec_no: string;
  items: { name: string; qty: number; price: number }[];
}
/** One object that received goods under the contract number, with the arrival dates and the sum. */
interface ContractObject {
  object_id: number | null;
  object: string | null;
  receipts: number;
  first_date: string;
  last_date: string;
  sum: number;
}
interface Analysis {
  contract: { number: string; date: string; supplier: string | null; object_id: number | null; object: string | null } | null;
  objects: ContractObject[];
}
/** A receipt that can take this счёт-фактура number (free, or already tied to it). */
interface Candidate {
  id: number;
  date: string;
  name: string;
  qty: number;
  price: number | null;
  supplier: string | null;
  contract_no: string;
  invoice_no: string;
  spec_no: string;
}
/** The suggestion for one goods line of the счёт-фактура. */
interface MatchLine {
  name: string;
  qty: number;
  ids: number[];
  covered: boolean;
  candidates: Candidate[];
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

/** One receipt with a checkbox: ticked when the head keeps it for this счёт-фактура. */
function PickRow({ r, checked, onToggle }: { r: Candidate; checked: boolean; onToggle: () => void }) {
  return (
    <label className="row" style={{ margin: 0, alignItems: 'center' }}>
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span>
        {fmtDate(r.date)} · {r.name} · {r.qty}
        {r.spec_no ? ` · ${r.spec_no}` : ''}
        {r.invoice_no ? ` · ${r.invoice_no}` : ''}
      </span>
    </label>
  );
}

/** Счёт-фактура: the head of the warehouse reads a photo, sees where the contract's goods went, ticks the receipts and confirms it. */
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
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [f, setF] = useState({ number: '', date: '', spec_no: '', object_ids: [] as number[], note: '' });
  const [lines, setLines] = useState<MatchLine[]>([]);
  // The receipts ticked for this счёт-фактура (suggested first, then changed by the head).
  const [picked, setPicked] = useState<number[]>([]);
  // Every open receipt of the contract, when the head picks by hand.
  const [allOpen, setAllOpen] = useState<Candidate[] | null>(null);
  const [q, setQ] = useState('');

  const loadMatch = async (p: Parsed, spec: string) => {
    const r = await api<{ lines: MatchLine[] }>('POST', '/invoices/match', {
      contract_no: p.contract_no, supplier: p.supplier, spec_no: spec, items: p.items,
    });
    setLines(r.lines);
    setPicked([...new Set(r.lines.flatMap((l) => l.ids))]);
  };

  const readPhoto = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    if (file.size > 30_000_000) { setErr(t('photo_too_big')); return; }
    setBusy(true);
    try {
      const image = await imageDataUrl(file);
      setPreview(image);
      const r = await api<{ invoice: Parsed | null; analysis: Analysis | null }>('POST', '/invoices/parse', { image });
      if (!r.invoice) { setErr(t('invoice_unreadable')); setParsed(null); setAnalysis(null); return; }
      setParsed(r.invoice);
      setAnalysis(r.analysis);
      setAllOpen(null);
      // The objects the contract's goods went to are ticked; the head can change them.
      setF({
        number: '',
        date: '',
        spec_no: r.invoice.spec_no ?? '',
        object_ids: (r.analysis?.objects ?? []).map((o) => o.object_id).filter((x): x is number => x !== null),
        note: '',
      });
      try {
        await loadMatch(r.invoice, r.invoice.spec_no ?? '');
      } catch {
        setLines([]);
        setPicked([]);
        setErr(t('invoice_match_failed'));
      }
    } catch (e) {
      // The server's reason (e.g. invalid:image, too_large:image, network) is shown next to the message.
      const code = e instanceof Error ? e.message : '';
      setErr(`${t('photo_failed')} (${code || 'error'})`);
    } finally {
      setBusy(false);
    }
  };

  const rematch = () => {
    if (!parsed) return;
    setErr('');
    loadMatch(parsed, f.spec_no.trim()).catch(() => setErr(t('invoice_match_failed')));
  };
  const loadAll = () => {
    if (!parsed) return;
    const qs = new URLSearchParams({ contract: parsed.contract_no, supplier: parsed.supplier, number: f.number.trim() });
    api<Candidate[]>('GET', `/invoices/candidates?${qs.toString()}`)
      .then((rows) => setAllOpen(rows))
      .catch(() => setErr(t('invoice_match_failed')));
  };
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const reset = () => {
    setParsed(null); setAnalysis(null); setPreview(''); setLines([]); setPicked([]); setAllOpen(null);
  };
  const confirm = () =>
    parsed &&
    act.run(() => api('POST', '/invoices', {
      number: f.number.trim(), date: f.date, supplier: parsed.supplier, contract_no: parsed.contract_no,
      spec_no: f.spec_no.trim(), receipt_ids: picked, object_ids: f.object_ids, note: f.note, photo: preview,
    })).then((ok) => {
      if (ok) { reset(); setF({ number: '', date: '', spec_no: '', object_ids: [], note: '' }); setErr(''); setTick(tick + 1); }
    });
  const remove = (id: number) =>
    window.confirm(t('confirm_delete')) && act.run(() => api('DELETE', `/invoices/${id}`)).then((ok) => ok && setTick(tick + 1));

  const pickedCount = picked.length;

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
              <div className="row"><span className="muted">{t('supplier')}</span><span>{parsed.supplier || '—'}</span></div>
              <div className="row"><span className="muted">{t('contract_no')}</span><span>{parsed.contract_no || '—'}</span></div>
              <div className="row"><span className="muted">{t('invoice_contract_date')}</span><span>{parsed.contract_date ? fmtDate(parsed.contract_date) : '—'}</span></div>
              {analysis?.contract && (
                <div className="row"><span className="muted">{t('invoice_contract_object')}</span><span>{analysis.contract.object ?? '—'}</span></div>
              )}

              <div className="stack">
                <strong>{t('invoice_analysis')}</strong>
                {analysis && analysis.objects.length > 0 ? (
                  analysis.objects.map((o, i) => (
                    <div key={i} className="row">
                      <span>{o.object ?? '—'}</span>
                      <span className="num muted">
                        {fmtDate(o.first_date)}{o.last_date !== o.first_date ? ` — ${fmtDate(o.last_date)}` : ''} · {o.receipts} {t('invoice_arrivals')} · {fmtMoney(o.sum)}
                      </span>
                    </div>
                  ))
                ) : (
                  <ErrorLine text={t('invoice_no_arrivals')} />
                )}
              </div>

              <Field label={t('invoice_number')}>
                <input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
              </Field>
              <Field label={t('date')}>
                <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
              </Field>
              <Field label={t('invoice_spec')} hint={t('invoice_spec_hint')}>
                <input value={f.spec_no} onChange={(e) => setF({ ...f, spec_no: e.target.value })} />
              </Field>

              <div className="stack">
                <div className="row">
                  <strong>{t('invoice_lines')}</strong>
                  <button className="btn ghost" onClick={rematch}>{t('invoice_rematch')}</button>
                </div>
                <small className="muted">{t('invoice_pick_hint')}</small>
                {lines.length === 0 && <ErrorLine text={t('invoice_match_none')} />}
                {lines.map((l, i) => (
                  <div key={i} className="card stack" style={{ gap: 6, padding: 10 }}>
                    <div className="row">
                      <span>{l.name} · {l.qty}</span>
                      <span className="num muted">{l.covered ? t('invoice_line_covered') : t('invoice_line_short')}</span>
                    </div>
                    {l.candidates.length === 0 ? (
                      <small className="muted">{t('invoice_line_none')}</small>
                    ) : (
                      l.candidates.map((c) => (
                        <PickRow key={c.id} r={c} checked={picked.includes(c.id)} onToggle={() => toggle(c.id)} />
                      ))
                    )}
                  </div>
                ))}
                <div className="row">
                  <button className="btn ghost" onClick={loadAll}>{t('invoice_pick_manual')}</button>
                  <small className="muted">{t('invoice_selected')}: {pickedCount}</small>
                </div>
                {allOpen && (
                  allOpen.length === 0 ? (
                    <ErrorLine text={t('invoice_match_none')} />
                  ) : (
                    <div className="stack" style={{ gap: 6 }}>
                      {allOpen.map((c) => (
                        <PickRow key={c.id} r={c} checked={picked.includes(c.id)} onToggle={() => toggle(c.id)} />
                      ))}
                    </div>
                  )
                )}
              </div>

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
                <button className="btn primary" disabled={act.busy || !f.number.trim()} onClick={() => void confirm()}>{t('invoice_confirm')}</button>
                <button className="btn ghost" onClick={reset}>{t('cancel')}</button>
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
