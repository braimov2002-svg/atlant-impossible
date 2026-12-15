import { useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { latinName } from '../filename';
import { JOURNAL_KINDS, type JournalField, type JournalKind } from '../../shared/journals';
import { api } from '../api';
import type { Tr } from '../i18n';
import { ErrorLine, Empty, Field, Icon, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type JournalRow = { id: number; kind: JournalKind; number: string; object: string; created_at: string; entries: number; photos: number };
type Entry = { id: number; page: number | null; date: string | null; data: Record<string, string | number | null> };
type Photo = { id: number; page: number | null; name: string; mime: string; size: number; created_at: string };
type JournalDetail = { id: number; kind: JournalKind; number: string; object: string; fields: JournalField[]; entries: Entry[]; photos: Photo[] };

const MAX_UPLOAD = 1_900_000;
const WRITERS = ['admin', 'warehouse', 'foreman', 'master'];

/** Each journal kind gets its own colour on the list: a bar and a soft background. */
const KIND_COLOR: Record<JournalKind, { bar: string; bg: string }> = {
  incoming_control: { bar: '#1d4ed8', bg: '#eff6ff' },
  concrete: { bar: '#b45309', bg: '#fffbeb' },
  welding: { bar: '#be123c', bg: '#fff1f2' },
  general: { bar: '#15803d', bg: '#f0fdf4' },
};

/** Journals list: the four site journals, each with its entries and photos. */
export function JournalsPage() {
  const { user, t } = useApp();
  const q = useLoad(() => api<JournalRow[]>('GET', '/journals'), []);
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState({ kind: 'incoming_control' as JournalKind, number: '', object: '' });
  const act = useAction();
  const canWrite = WRITERS.includes(user.role);
  const create = () =>
    act.run(() => api('POST', '/journals', f)).then((ok) => { if (ok) { setCreating(false); setF({ kind: f.kind, number: '', object: '' }); q.reload(); } });

  return (
    <>
      <PageHead back="/menu" title="Журналлар" sub="Ишлаб чиқариш ва сифат журналлари: киритиш ва суратлар" />
      {canWrite && !creating && (
        <button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Янги журнал</button>
      )}
      {creating && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Field label="Журнал тури">
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as JournalKind })}>
              {(Object.keys(JOURNAL_KINDS) as JournalKind[]).map((k) => <option key={k} value={k}>{JOURNAL_KINDS[k].title}</option>)}
            </select>
          </Field>
          <Field label="Журнал рақами"><input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
          <Field label="Объект"><input value={f.object} onChange={(e) => setF({ ...f, object: e.target.value })} /></Field>
          <div className="wide">
            <ErrorLine text={act.error} />
            <div className="row" style={{ margin: 0 }}>
              <button className="btn primary" disabled={act.busy}>{t('save')}</button>
              <button type="button" className="btn" onClick={() => setCreating(false)}>{t('cancel')}</button>
            </div>
          </div>
        </form>
      )}
      <Loaded q={q}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty />
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {rows.map((j) => (
                <a
                  key={j.id}
                  href={`#/journals/${j.id}`}
                  className="card"
                  style={{
                    display: 'block',
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '18px 20px',
                    marginBottom: 0,
                    textDecoration: 'none',
                    color: 'inherit',
                    borderLeft: `8px solid ${KIND_COLOR[j.kind].bar}`,
                    background: KIND_COLOR[j.kind].bg,
                  }}
                >
                  <strong style={{ display: 'block', fontSize: 19, color: KIND_COLOR[j.kind].bar, marginBottom: 6 }}>{JOURNAL_KINDS[j.kind].title}</strong>
                  <div style={{ fontSize: 16 }}>№ {j.number || '—'} · {j.object || '—'}</div>
                  <div style={{ fontSize: 16, marginTop: 4 }}>Ёзувлар: <b>{j.entries}</b> · Суратлар: <b>{j.photos}</b></div>
                </a>
              ))}
            </div>
          )
        }
      </Loaded>
    </>
  );
}

/** The whole journal as one Excel sheet: № п/п, page, then every field in the form's order. */
async function exportJournalExcel(j: JournalDetail) {
  const header = [{ value: '№ п/п', fontWeight: 'bold' as const }, { value: 'Саҳ.', fontWeight: 'bold' as const }, ...j.fields.map((f) => ({ value: f.label, fontWeight: 'bold' as const }))];
  const body = j.entries.map((e, i) => [
    { value: i + 1 },
    { value: e.page ?? null },
    ...j.fields.map((f) => {
      const v = e.data[f.key];
      if (v === null || v === undefined || v === '') return null;
      return typeof v === 'number' ? { value: v, type: Number, format: '#,##0.###' } : { value: String(v) };
    }),
  ]);
  const widths = [8, 8, ...j.fields.map((f) => (f.type === 'number' ? 14 : 24))];
  const name = `${JOURNAL_KINDS[j.kind].title} ${j.object} ${j.number}`.trim();
  await writeXlsxFile([header, ...body] as never, { columns: widths.map((width) => ({ width })), fileName: latinName(name, 'xlsx') });
}

/** One journal: quick entry, the entries table, and page photos. */
export function JournalPage({ id }: { id: number }) {
  const { user, t } = useApp();
  const q = useLoad(() => api<JournalDetail>('GET', `/journals/${id}`), [id]);
  const canWrite = WRITERS.includes(user.role);
  return (
    <Loaded q={q}>
      {(j) => <JournalBody j={j} canWrite={canWrite} reload={q.reload} t={t} />}
    </Loaded>
  );
}

function JournalBody({ j, canWrite, reload, t }: { j: JournalDetail; canWrite: boolean; reload: () => void; t: Tr }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [page, setPage] = useState('');
  const [photoPage, setPhotoPage] = useState('');
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const act = useAction();
  const photoAct = useAction();

  const save = () => {
    const data: Record<string, string | number | null> = {};
    for (const field of j.fields) data[field.key] = form[field.key] ?? null;
    return act.run(() => api('POST', `/journals/${j.id}/entries`, { page: page || null, data })).then((ok) => {
      if (ok) { setForm({}); setPage(''); reload(); }
    });
  };
  const removeEntry = (entryId: number) => act.run(() => api('DELETE', `/journals/entries/${entryId}`)).then(() => reload());
  const removePhoto = (photoId: number) => photoAct.run(() => api('DELETE', `/journals/photos/${photoId}`)).then(() => reload());

  const onPhoto = (file: File | undefined) => {
    setPhotoErr(null);
    if (!file) return;
    if (file.size > MAX_UPLOAD) { setPhotoErr('Сурат 1,9 MB дан катта'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      photoAct.run(() => api('POST', `/journals/${j.id}/photos`, {
        name: file.name, page: photoPage || null, data: reader.result as string,
      })).then((ok) => { if (ok) { setPhotoPage(''); reload(); } });
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <PageHead back="/journals" title={JOURNAL_KINDS[j.kind].title} sub={`№ ${j.number || '—'} · ${j.object || '—'}`} />

      {canWrite && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Саҳифа">
            <input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
          </Field>
          {j.fields.map((field) => (
            <Field key={field.key} label={field.label}>
              <input
                type={field.type === 'date' ? 'date' : 'text'}
                inputMode={field.type === 'number' ? 'decimal' : undefined}
                value={form[field.key] ?? ''}
                onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
              />
            </Field>
          ))}
          <div className="wide">
            <ErrorLine text={act.error} />
            <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          </div>
        </form>
      )}

      <div className="card stack">
        <div className="row" style={{ margin: 0, justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Ёзувлар</h2>
          <button className="btn" onClick={() => void exportJournalExcel(j)}>Excel</button>
        </div>
        {j.entries.length === 0 ? (
          <Empty />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="list">
              <thead>
                <tr>
                  <th>Саҳ.</th>
                  {j.fields.map((field) => <th key={field.key}>{field.label}</th>)}
                  {canWrite && <th />}
                </tr>
              </thead>
              <tbody>
                {j.entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.page ?? '—'}</td>
                    {j.fields.map((field) => <td key={field.key}>{e.data[field.key] ?? ''}</td>)}
                    {canWrite && (
                      <td><button className="btn" onClick={() => removeEntry(e.id)} disabled={act.busy}>×</button></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>Саҳифа суратлари</h2>
        {canWrite && (
          <div className="form">
            <Field label="Саҳифа">
              <input inputMode="numeric" value={photoPage} onChange={(e) => setPhotoPage(e.target.value)} />
            </Field>
            <Field label="Сурат юклаш" hint="JPG, PNG, WEBP · 1,9 MB гача">
              <input type="file" accept="image/*" onChange={(e) => onPhoto(e.target.files?.[0])} />
            </Field>
            <div className="wide">
              <ErrorLine text={photoErr ?? photoAct.error} />
            </div>
          </div>
        )}
        {j.photos.length === 0 ? (
          <Empty />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
            {j.photos.map((p) => (
              <div key={p.id} className="stack">
                <a href={`/api/journals/photos/${p.id}`} target="_blank" rel="noreferrer">
                  <img src={`/api/journals/photos/${p.id}`} alt={p.name} loading="lazy" style={{ width: '100%', borderRadius: 8 }} />
                </a>
                <div className="muted">Саҳ. {p.page ?? '—'}</div>
                {canWrite && <button className="btn" onClick={() => removePhoto(p.id)} disabled={photoAct.busy}>Ўчириш</button>}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
