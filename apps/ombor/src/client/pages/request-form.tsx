import { useEffect, useState } from 'react';
import type { ObjectFolder, RequestDetail } from '../../shared/types';
import { STAFF_NAMES } from '../staff';
import { api, qs } from '../api';
import { readRequestFile } from '../requestfile';
import { parseRequestText } from '../requesttext';
import { imageDataUrl } from '../image';
import { ErrorLine, Field, go, Icon, PageHead, QtyHint, Suggest, today, useAction, useApp, useLoad } from '../ui';

interface Item { id?: number; name: string; unit: string; qty: string; price: string; spec: string; place: string; work: string; ordered_by: string; executor: string }
const blank = (): Item => ({ name: '', unit: 'шт', qty: '', price: '', spec: '', place: '', work: '', ordered_by: '', executor: '' });
const UNITS = ['шт', 'кг', 'т.н', 'м', 'п/м', 'м2', 'м3', 'литр', 'пара', 'комплект', 'пачка', 'мешок', 'рулон'];

/** New request, or editing one when `id` is given. */
export function RequestFormPage({ id }: { id?: number }) {
  const { user, t, refreshBadges } = useApp();
  const preset = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('object') ?? '';
  const [f, setF] = useState({ number: '', date: today(), object_id: preset, note: '' });
  // A foreman or master asking for materials is the one who ordered them.
  // A new request's executor defaults to the person logged in; they can change it.
  const [items, setItems] = useState<Item[]>([{ ...blank(), executor: user?.name ?? '' }]);
  // Every material name used so far, loaded once; suggestions are picked
  // from it here, so typing sends nothing to the server.
  const names = useLoad(() => api<{ name: string; unit: string }[]>('GET', '/names'), []).data ?? [];
  const suggest = (typed: string) => {
    const q = typed.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: string[] = [];
    for (const n of names) {
      if (n.name.toLowerCase().includes(q) && out.push(n.name) >= 8) break;
    }
    return out;
  };
  const [ready, setReady] = useState(!id);
  const objects = useLoad(() => api<ObjectFolder[]>('GET', '/objects'), []);
  const act = useAction();
  const [fileErr, setFileErr] = useState('');
  const [loaded, setLoaded] = useState(0);
  const [text, setText] = useState('');
  const [textErr, setTextErr] = useState('');
  // A photo of a supplier list: the model reads its lines; the warehouse keeper checks them before saving.
  const [photoBusy, setPhotoBusy] = useState(false);
  const loadPhoto = async (file: File | undefined) => {
    if (!file) return;
    setFileErr('');
    if (file.size > 30_000_000) { setFileErr(t('photo_too_big')); return; }
    setPhotoBusy(true);
    try {
      const image = await imageDataUrl(file);
      const r = await api<{ items: { name: string; unit: string; qty: number; price: number | null }[] }>('POST', '/requests/parse-photo', { image });
      if (r.items.length === 0) { setLoaded(0); setFileErr(t('photo_none')); return; }
      setItems(r.items.map((i) => ({ ...blank(), ...i, qty: String(i.qty), price: i.price != null ? String(i.price) : '' })));
      setLoaded(r.items.length);
    } catch {
      setLoaded(0);
      setFileErr(t('photo_failed'));
    } finally {
      setPhotoBusy(false);
    }
  };

  // The warehouse keeper's request, written on the company form in Excel: its lines fill the form.
  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setFileErr('');
    try {
      const r = await readRequestFile(file);
      setItems(r.items.map((i) => ({ ...blank(), ...i, qty: String(i.qty), price: i.price != null ? String(i.price) : '' })));
      if (r.date) setF((x) => ({ ...x, date: r.date! }));
      setLoaded(r.items.length);
    } catch {
      setLoaded(0);
      setFileErr(t('bad_request_file'));
    }
  };

  // A request typed or pasted as text: the same fields as the Excel form.
  const loadText = () => {
    const r = parseRequestText(text);
    if (!r.items.length) { setLoaded(0); setTextErr(t('text_empty')); return; }
    setTextErr('');
    setItems(r.items.map((i) => ({ ...blank(), name: i.name, unit: i.unit, qty: i.qty, executor: user?.name ?? '' })));
    if (r.date) setF((x) => ({ ...x, date: r.date! }));
    const norm = (v: string) => v.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
    const hit = r.object ? (objects.data ?? []).find((o) => norm(o.name) === norm(r.object!)) : undefined;
    if (hit) setF((x) => ({ ...x, object_id: String(hit.id) }));
    const extra = [r.object && !hit && `Объект: ${r.object}`, r.section && `Участок: ${r.section}`, r.supplier && `Поставщик: ${r.supplier}`].filter(Boolean).join('; ');
    if (extra) setF((x) => ({ ...x, note: x.note || extra }));
    setLoaded(r.items.length);
  };

  useEffect(() => {
    if (!id) return;
    api<RequestDetail>('GET', `/requests/${id}`).then((r) => {
      setF({ number: r.number, date: r.date, object_id: String(r.object_id ?? ''), note: r.note });
      setItems(r.items.map((i) => ({ ...i, qty: String(i.qty), price: i.price != null ? String(i.price) : '' })));
      setReady(true);
    }, (e) => act.setError(String(e.message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // For a new request, show the number it will get.
  const [suggested, setSuggested] = useState('');
  useEffect(() => {
    if (id || !f.object_id || !f.date) return setSuggested('');
    api('GET', `/requests/next-number${qs({ object_id: f.object_id, date: f.date })}`).then((r) => setSuggested(r.number), () => {});
  }, [id, f.object_id, f.date]);

  const setItem = (i: number, patch: Partial<Item>) => setItems(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const typeName = (i: number, name: string) => {
    const known = names.find((n) => n.name === name);
    setItem(i, known ? { name, unit: known.unit || items[i].unit } : { name });
  };

  const save = async () => {
    const toNum = (v: string) => (v.trim() === '' ? null : Number(v.replace(/\s/g, '').replace(',', '.')));
    const body = {
      ...f,
      object_id: Number(f.object_id),
      items: items.filter((i) => i.name.trim()).map((i) => ({ ...i, price: toNum(i.price) })),
    };
    const ok = await act.run(async () => {
      const saved = id ? (await api('PUT', `/requests/${id}`, body), { id }) : await api('POST', '/requests', body);
      refreshBadges();
      // A new request opens as the finished form, ready to download as PDF.
      go(id ? `/requests/${saved.id}` : `/requests/${saved.id}/form?new=1`);
    });
    return ok;
  };

  const active = (objects.data ?? []).filter((o) => o.active || String(o.id) === f.object_id);
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <PageHead back={id ? `/requests/${id}` : '/requests'} title={t(id ? 'edit_request' : 'new_request')} />
      {!ready ? <ErrorLine text={act.error} /> : (
        <>
          {!id && (
            <div className="card">
              <label className="btn primary">
                <Icon name="upload" size={18} /> {t('load_request_file')}
                <input type="file" accept=".xlsx" hidden onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <label className="btn" style={{ marginLeft: 8 }} aria-disabled={photoBusy}>
                <Icon name="upload" size={18} /> {photoBusy ? '…' : t('load_photo')}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={photoBusy} onChange={(e) => { void loadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <p className="muted" style={{ marginTop: 8 }}>{t('load_photo_hint')}</p>
              <p className="muted" style={{ marginTop: 8 }}>{t('load_request_hint')}</p>
              <label className="field" style={{ marginTop: 12 }}>
                <span>{t('load_text')}</span>
                <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Заявка на 07.12.2026.\nОбъект: ...\n1) Гипсокартон--6 листов.'} />
              </label>
              <p className="muted" style={{ marginTop: 6 }}>{t('load_text_hint')}</p>
              <button type="button" className="btn" style={{ marginTop: 8 }} disabled={!text.trim()} onClick={loadText}>
                <Icon name="upload" size={18} /> {t('load_text')}
              </button>
              {textErr && <p className="err">{textErr}</p>}
              {loaded > 0 && <p className="ok">{t('loaded_items')}: {loaded}</p>}
              {fileErr && <p className="err" role="alert">{fileErr}</p>}
            </div>
          )}
          <div className="card form">
            <Field label={t('object')}>
              <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })} required>
                <option value="" />
                {active.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
            <Field label={t('date')}><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Field>
            <Field label={t('number')} hint={id ? undefined : t('number_auto')}>
              <input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder={suggested} required={!!id} />
            </Field>
            <Field label={t('note')}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          </div>

          <h2>{t('items')}</h2>
          {items.map((it, i) => (
            <div className="item-edit" key={i}>
              <div className="line">
                <b>{i + 1}.</b>
                {items.length > 1 && (
                  <button type="button" className="iconbtn" aria-label={t('delete')} onClick={() => setItems(items.filter((_, k) => k !== i))}>
                    <Icon name="trash" size={18} />
                  </button>
                )}
              </div>
              <div className="form">
                <Field label={t('item_name')} wide>
                  <Suggest id={`names-${i}`} value={it.name} onChange={(v) => typeName(i, v)} options={suggest(it.name)} required={i === 0} />
                </Field>
                <Field label={t('qty')}><input inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} required={!!it.name} /><QtyHint value={it.qty} /></Field>
                <Field label={t('price')}><input inputMode="decimal" value={it.price} onChange={(e) => setItem(i, { price: e.target.value })} /></Field>
                <Field label={t('unit')}><Suggest id="units" value={it.unit} onChange={(v) => setItem(i, { unit: v })} options={UNITS} /></Field>
                <Field label={t('place')}><input value={it.place} onChange={(e) => setItem(i, { place: e.target.value })} /></Field>
                <Field label={t('work')}><input value={it.work} onChange={(e) => setItem(i, { work: e.target.value })} /></Field>
                <Field label={t('ordered_by')}><Suggest id="staff" value={it.ordered_by} onChange={(v) => setItem(i, { ordered_by: v })} options={STAFF_NAMES} /></Field>
                <Field label={t('executor')}><input value={it.executor} onChange={(e) => setItem(i, { executor: e.target.value })} /></Field>
                <Field label={t('spec')} wide><input value={it.spec} onChange={(e) => setItem(i, { spec: e.target.value })} /></Field>
              </div>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setItems([...items, { ...blank(), place: items.at(-1)!.place, ordered_by: items.at(-1)!.ordered_by, executor: items.at(-1)!.executor }])}>
            <Icon name="plus" size={18} /> {t('add_item')}
          </button>
          <ErrorLine text={act.error} />
          <div className="row">
            <button className="btn primary" disabled={act.busy}>{t('save')}</button>
            <a className="btn" href={id ? `#/requests/${id}` : '#/requests'}>{t('cancel')}</a>
          </div>
        </>
      )}
    </form>
  );
}
