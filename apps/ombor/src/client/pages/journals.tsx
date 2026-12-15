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

type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year';
const PERIODS: { kind: PeriodKind; title: string }[] = [
  { kind: 'day', title: 'Кунлик' },
  { kind: 'week', title: 'Ҳафталик' },
  { kind: 'month', title: 'Ойлик' },
  { kind: 'quarter', title: 'Чораклик' },
  { kind: 'year', title: 'Йиллик' },
];

/** Period key of an ISO date (YYYY-MM-DD) for the given period kind; unknown dates go to "—". */
function periodKey(iso: string | null, kind: PeriodKind): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m] = [iso.slice(0, 4), Number(iso.slice(5, 7))];
  if (kind === 'day') return iso;
  if (kind === 'month') return `${y}-${String(m).padStart(2, '0')}`;
  if (kind === 'quarter') return `${y} · ${Math.ceil(m / 3)}-чорак`;
  if (kind === 'year') return y;
  // ISO week: Monday-based, week 1 contains the first Thursday.
  const d = new Date(`${iso}T00:00:00Z`);
  const dayNum = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dayNum + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-Н${String(week).padStart(2, '0')}`;
}

/** Excel: the journal in five sheets (daily, weekly, monthly, quarterly, yearly). Each period gets a subtotal row, a grand total at the end. */
async function exportJournalExcel(j: JournalDetail) {
  const numeric = j.fields.filter((f) => f.type === 'number');
  const headerLabels = ['№ п/п', 'Саҳ.', ...j.fields.map((f) => f.label)];
  const columns = [8, 8, ...j.fields.map((f) => (f.type === 'number' ? 14 : 24))].map((width) => ({ width }));
  const bold = (value: string | number) => ({ value, fontWeight: 'bold' as const });
  const sheetRows: unknown[][] = [];
  const sheetNames: string[] = [];
  const sheetColumns: { width: number }[][] = [];
  const name = `${JOURNAL_KINDS[j.kind].title} ${j.object} ${j.number}`.trim();

  for (const period of PERIODS) {
    const groups = new Map<string, JournalDetail['entries']>();
    const sorted = [...j.entries].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.page ?? 0) - (b.page ?? 0) || a.id - b.id);
    for (const e of sorted) {
      const k = periodKey(e.date, period.kind);
      groups.set(k, [...(groups.get(k) ?? []), e]);
    }
    const rows: unknown[][] = [headerLabels.map(bold)];
    const grand = new Map<string, number>();
    let n = 0;
    for (const [key, list] of groups) {
      rows.push([bold(`${key}`), ...headerLabels.slice(1).map(() => null)]);
      const sums = new Map<string, number>();
      for (const e of list) {
        n += 1;
        rows.push([
          { value: n },
          { value: e.page ?? null },
          ...j.fields.map((f) => {
            const v = e.data[f.key];
            if (v === null || v === undefined || v === '') return null;
            return typeof v === 'number' ? { value: v, type: Number, format: '#,##0.###' } : { value: String(v) };
          }),
        ]);
        for (const f of numeric) {
          const v = e.data[f.key];
          if (typeof v === 'number') sums.set(f.key, (sums.get(f.key) ?? 0) + v);
        }
      }
      rows.push([bold('Жами'), null, ...j.fields.map((f) => (sums.has(f.key) ? { value: sums.get(f.key)!, type: Number, format: '#,##0.###', fontWeight: 'bold' as const } : null))]);
      for (const [k2, v] of sums) grand.set(k2, (grand.get(k2) ?? 0) + v);
    }
    rows.push([bold('ЖАМИ'), null, ...j.fields.map((f) => (grand.has(f.key) ? { value: grand.get(f.key)!, type: Number, format: '#,##0.###', fontWeight: 'bold' as const } : null))]);
    sheetRows.push(rows);
    sheetNames.push(period.title);
    sheetColumns.push(columns);
  }
  await writeXlsxFile(sheetRows as never, { sheets: sheetNames, columns: sheetColumns as never, fileName: latinName(name, 'xlsx') });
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
