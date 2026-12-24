import { useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { latinName } from '../filename';
import { JOURNAL_KINDS, canWriteJournal, type JournalField, type JournalKind } from '../../shared/journals';
import { api } from '../api';
import type { Tr } from '../i18n';
import { ErrorLine, Empty, Field, Icon, Loaded, PageHead, Suggest, useAction, useApp, useLoad } from '../ui';

type JournalRow = { id: number; kind: JournalKind; number: string; object: string; created_at: string; entries: number; photos: number };
type Entry = { id: number; page: number | null; date: string | null; data: Record<string, string | number | null> };
type Photo = { id: number; page: number | null; name: string; mime: string; size: number; created_at: string };
type JournalDetail = { id: number; kind: JournalKind; number: string; object: string; fields: JournalField[]; entries: Entry[]; photos: Photo[] };

const MAX_UPLOAD = 1_900_000;
const WRITERS = ['admin', 'warehouse', 'foreman', 'master', 'boss'];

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
  const canWrite = WRITERS.includes(user.role) && !user.director;
  const create = () =>
    act.run(() => api('POST', '/journals', f)).then((ok) => { if (ok) { setCreating(false); setF({ kind: f.kind, number: '', object: '' }); q.reload(); } });
  const objects = useLoad(() => api<{ id: number; name: string; active: number }[]>('GET', '/objects'), []);
  const [objectId, setObjectId] = useState('');
  const attach = () =>
    act.run(() => api<{ created: number }>('POST', '/journals/attach', { object_id: Number(objectId) })).then((ok) => {
      if (ok) { setObjectId(''); q.reload(); }
    });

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
              {(Object.keys(JOURNAL_KINDS) as JournalKind[]).filter((k) => canWriteJournal(user.role, !!user.director, k)).map((k) => <option key={k} value={k}>{JOURNAL_KINDS[k].title}</option>)}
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
      {user.role === 'admin' && (
        <div className="card form">
          <Field label="Объектни бириктириш">
            <select value={objectId} onChange={(e) => setObjectId(e.target.value)}>
              <option value="">— объектни танланг —</option>
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <div className="wide">
            <ErrorLine text={act.error} />
            <button className="btn primary" disabled={!objectId || act.busy} onClick={() => void attach()}>
              Бириктириш — 4 журнал очилади
            </button>
          </div>
        </div>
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
  const y = iso.slice(0, 4);
  const m = Number(iso.slice(5, 7));
  if (kind === 'day') return iso;
  if (kind === 'month') return `${y}-${String(m).padStart(2, '0')}`;
  if (kind === 'quarter') return `${y} · ${Math.ceil(m / 3)}-чорак`;
  if (kind === 'year') return y;
  // ISO week: Monday-based, week 1 contains the first Thursday.
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-Н${String(week).padStart(2, '0')}`;
}

type XlsxCell = string | number | Date | null | Record<string, unknown>;
type Sheet = { name: string; rows: XlsxCell[][]; columns: { width: number }[] };

const thin = { borderStyle: 'thin' as const };
const headCell = (value: string) => ({ value, ...thin, fontWeight: 'bold' as const, backgroundColor: '#e5e7eb', wrap: true, align: 'center' as const, alignVertical: 'center' as const });
const sumCell = (value: number | string) => ({ value, ...thin, fontWeight: 'bold' as const, backgroundColor: '#f3f4f6' });

/** One entry value as an Excel cell: numbers as numbers, dates as dates, the rest as wrapped text. */
function fieldCell(field: JournalField, v: string | number | null | undefined): XlsxCell {
  if (v === null || v === undefined || v === '') return { value: '', ...thin };
  if (field.type === 'number') {
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    if (Number.isFinite(n)) return { value: n, type: Number, format: '#,##0.###', ...thin };
  }
  if (field.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return { value: new Date(`${v}T00:00:00`), type: Date, format: 'dd.mm.yyyy', ...thin };
  }
  return { value: String(v), wrap: true, alignVertical: 'top' as const, ...thin };
}

const numberOf = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const sortEntries = (list: Entry[]) =>
  [...list].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.page ?? 0) - (b.page ?? 0) || a.id - b.id);

/** The journal as a printed form: title, object, header row, numbered entries, totals. Optionally grouped by period. */
function formSheet(j: JournalDetail, name: string, groupBy: PeriodKind | null): Sheet {
  const numeric = j.fields.filter((f) => f.type === 'number');
  const cols = j.fields.length + 2;
  const rows: XlsxCell[][] = [
    [{ value: `${JOURNAL_KINDS[j.kind].title.toUpperCase()} № ${j.number || '—'}`, span: cols, fontWeight: 'bold', fontSize: 14, align: 'center' }],
    [{ value: j.object || '—', span: cols, align: 'center' }],
    ['№ п/п', 'Саҳ.', ...j.fields.map((f) => f.label)].map(headCell),
  ];
  const totals = (list: Entry[]) => {
    const sums: XlsxCell[] = numeric.length ? j.fields.map((f) => {
      if (f.type !== 'number') return { value: '', ...thin };
      const total = list.reduce((acc, e) => acc + (numberOf(e.data[f.key]) ?? 0), 0);
      return sumCell(Math.round(total * 1000) / 1000);
    }) : [];
    return sums;
  };
  const entries = sortEntries(j.entries);
  let n = 0;
  if (groupBy === null) {
    for (const e of entries) {
      n += 1;
      rows.push([{ value: n, ...thin }, { value: e.page ?? '', ...thin }, ...j.fields.map((f) => fieldCell(f, e.data[f.key]))]);
    }
    if (entries.length) rows.push([sumCell('ЖАМИ'), sumCell(''), ...totals(entries)]);
  } else {
    const groups = new Map<string, Entry[]>();
    for (const e of entries) groups.set(periodKey(e.date, groupBy), [...(groups.get(periodKey(e.date, groupBy)) ?? []), e]);
    for (const [key, list] of groups) {
      rows.push([{ value: key, span: cols, fontWeight: 'bold', backgroundColor: '#f3f4f6', ...thin }]);
      for (const e of list) {
        n += 1;
        rows.push([{ value: n, ...thin }, { value: e.page ?? '', ...thin }, ...j.fields.map((f) => fieldCell(f, e.data[f.key]))]);
      }
      rows.push([sumCell('Жами'), sumCell(''), ...totals(list)]);
    }
    if (entries.length) rows.push([sumCell('ЖАМИ'), sumCell(''), ...totals(entries)]);
  }
  const columns = [{ width: 7 }, { width: 7 }, ...j.fields.map((f) => ({ width: f.type === 'number' ? 16 : f.type === 'date' ? 13 : 26 }))];
  return { name, rows, columns };
}

/** Title sheet: journal identity and the date of this report. */
function titulSheet(j: JournalDetail): Sheet {
  const line = (label: string, value: XlsxCell) => [{ value: label, ...thin, fontWeight: 'bold' as const }, { value, ...thin }];
  return {
    name: 'Титул',
    columns: [{ width: 30 }, { width: 48 }],
    rows: [
      [{ value: 'Журнал титули', span: 2, fontWeight: 'bold', fontSize: 14, align: 'center' }],
      line('Журнал тури', JOURNAL_KINDS[j.kind].title),
      line('Журнал рақами', j.number || '—'),
      line('Объект', j.object || '—'),
      line('Ёзувлар сони', j.entries.length),
      line('Суратлар сони (архив)', j.photos.length),
      line('Ҳисобот санаси', new Date()),
      ...(j.photos.length ? [[{ value: 'Суратлар рўйхати', span: 2, fontWeight: 'bold' as const, ...thin }]] : []),
      ...j.photos.map((ph, i) => [{ value: `${i + 1}. ${ph.name}`, span: 2, ...thin }]),
    ],
  };
}

/** Excel report: the printed form first, then the title sheet, then the same entries by day, week, month, quarter and year. */
async function exportJournalExcel(j: JournalDetail) {
  const sheets: Sheet[] = [formSheet(j, 'Jadval', null), titulSheet(j), ...PERIODS.map((p) => formSheet(j, p.title, p.kind))];
  await writeXlsxFile(sheets.map((s) => s.rows) as never, {
    sheets: sheets.map((s) => s.name),
    columns: sheets.map((s) => s.columns) as never,
    fileName: latinName(`${JOURNAL_KINDS[j.kind].title} ${j.object} ${j.number}`.trim(), 'xlsx'),
  });
}

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Stores photos in a journal one by one. Repeated photos (same content) are skipped by the server.
 *  With `read`, each photo is read by the vision model and written as an entry (date and fields from the paper);
 *  a photo that cannot be read is counted and the rest go on. */
async function uploadPhotos(journalId: number, files: File[], page: string | null, onProgress: (done: number) => void, read = false) {
  let added = 0;
  let duplicates = 0;
  let skipped = 0;
  let entries = 0;
  let unreadable = 0;
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const isImage = /^image\//.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isImage || file.size > MAX_UPLOAD) {
      skipped += 1;
    } else if (read) {
      const data = await readDataUrl(file);
      try {
        await api('POST', `/journals/${journalId}/photos/read`, { name: file.name, page, data });
        entries += 1;
      } catch {
        unreadable += 1;
      }
    } else {
      const data = await readDataUrl(file);
      const res = await api<{ id: number; duplicate: boolean }>('POST', `/journals/${journalId}/photos`, { name: file.name, page, data });
      if (res.duplicate) duplicates += 1; else added += 1;
    }
    onProgress(i + 1);
  }
  return { added, duplicates, skipped, entries, unreadable };
}

const summary = (r: { added: number; duplicates: number; skipped: number; entries: number; unreadable: number }) =>
  r.entries || r.unreadable
    ? `Ёзув яратилди: ${r.entries} · Ўқиб бўлмади: ${r.unreadable} · Ўтказиб юборилди: ${r.skipped}`
    : `Қўшилди: ${r.added} · Такрор (ўтказилди): ${r.duplicates} · Ўтказиб юборилди: ${r.skipped}`;

/** Electronic journal reports: pick one of the four journal kinds and download its Excel report. */
export function JournalReportsPage() {
  const q = useLoad(() => api<JournalRow[]>('GET', '/journals'), []);
  const act = useAction();
  const [target, setTarget] = useState('');
  const [archProgress, setArchProgress] = useState<string | null>(null);
  const [archMsg, setArchMsg] = useState<string | null>(null);
  const [archErr, setArchErr] = useState<string | null>(null);
  const archive = async (files: FileList | null) => {
    setArchErr(null);
    setArchMsg(null);
    if (!target) { setArchErr('Аввал журнални танланг'); return; }
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    try {
      const r = await uploadPhotos(Number(target), list, null, (done) => setArchProgress(`${done} / ${list.length}`));
      setArchMsg(summary(r));
      q.reload();
    } catch (e) {
      setArchErr(String((e as Error).message ?? e));
    }
    setArchProgress(null);
  };
  const download = (r: JournalRow) =>
    act.run(async () => {
      const detail = await api<JournalDetail>('GET', `/journals/${r.id}`);
      await exportJournalExcel(detail);
      return true;
    });

  return (
    <>
      <PageHead back="/menu" title="Электрон журнал хисобот" sub="Журнални танланг ва тайёр жадвал кўринишида Excel хисобот олинг" />
      <ErrorLine text={act.error} />
      <Loaded q={q}>
        {(rows) => (
          <div className="stack">
            <div className="card form">
              <Field label="Архив журнал">
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">— журнални танланг —</option>
                  {rows.map((r) => <option key={r.id} value={r.id}>{JOURNAL_KINDS[r.kind].title} · № {r.number || '—'} · {r.object || '—'}</option>)}
                </select>
              </Field>
              <Field label="Архив папка" hint={archProgress ? `Юкланмоқда: ${archProgress}` : 'Папкани ёки суратларни танланг · такрор суратлар автоматик ўтказилмайди'}>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  {...({ webkitdirectory: '' } as Record<string, string>)}
                  disabled={!target || archProgress !== null}
                  onChange={(e) => void archive(e.target.files)}
                />
              </Field>
              <div className="wide">
                <ErrorLine text={archErr ?? ""} />
                {archMsg && <div className="muted">{archMsg}</div>}
              </div>
            </div>
            {(Object.keys(JOURNAL_KINDS) as JournalKind[]).map((kind) => {
              const list = rows.filter((r) => r.kind === kind);
              const color = KIND_COLOR[kind];
              const cards = list.length ? list : [null];
              return cards.map((r, i) => (
                <div key={`${kind}-${r?.id ?? i}`} className="card stack" style={{ borderLeft: `8px solid ${color.bar}`, background: color.bg, padding: '18px 20px' }}>
                  <div style={{ fontWeight: 700, fontSize: 19 }}>{JOURNAL_KINDS[kind].title}</div>
                  {r ? (
                    <>
                      <div style={{ fontSize: 16 }}>№ {r.number || '—'} · {r.object || '—'}</div>
                      <div className="muted" style={{ fontSize: 16 }}>Ёзувлар: {r.entries} та · Суратлар: {r.photos} та</div>
                      <div className="row" style={{ margin: 0 }}>
                        <button className="btn primary" disabled={act.busy} onClick={() => void download(r)}>Excel хисобот</button>
                        <a className="btn" href={`/journals/${r.id}`}>Очиш</a>
                      </div>
                    </>
                  ) : (
                    <div className="muted" style={{ fontSize: 16 }}>Ҳали бу журнал яратилмаган</div>
                  )}
                </div>
              ));
            })}
          </div>
        )}
      </Loaded>
    </>
  );
}

/** One journal: quick entry, the entries table, and page photos. */
export function JournalPage({ id }: { id: number }) {
  const { user, t } = useApp();
  const q = useLoad(() => api<JournalDetail>('GET', `/journals/${id}`), [id]);
  const canWrite = WRITERS.includes(user.role);
  return (
    <Loaded q={q}>
      {(j) => <JournalBody j={j} canWrite={canWrite && canWriteJournal(user.role, !!user.director, j.kind)} reload={q.reload} t={t} />}
    </Loaded>
  );
}

function JournalBody({ j, canWrite, reload, t }: { j: JournalDetail; canWrite: boolean; reload: () => void; t: Tr }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [page, setPage] = useState('');
  const [photoPage, setPhotoPage] = useState('');
  const [aiRead, setAiRead] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const act = useAction();
  const photoAct = useAction();
  // Suggestion lists for the entry form: suppliers (with STIR), units and material names, concrete grades.
  const suppliers = useLoad(() => api<{ id: number; name: string; stir: string }[]>('GET', '/suppliers'), []);
  const names = useLoad(() => api<{ name: string; unit: string }[]>('GET', '/names'), []);
  const grades = useLoad(() => api<{ id: number; name: string }[]>('GET', '/concrete/grades'), []);
  const units = Array.from(new Set((names.data ?? []).map((n) => n.unit).filter(Boolean)));
  const materialOptions = Array.from(new Set([
    ...(names.data ?? []).map((n) => n.name),
    ...(j.kind === 'incoming_control' ? (grades.data ?? []).map((g) => g.name) : []),
  ]));
  const optionsFor = (key: string): string[] | null => {
    if (key === 'supplier') return (suppliers.data ?? []).map((s) => s.name);
    if (key === 'unit') return units;
    if (key === 'material') return materialOptions;
    if (key === 'grade') return (grades.data ?? []).map((g) => g.name);
    return null;
  };

  /** Sets one field; choosing a supplier fills its STIR automatically. */
  const setField = (key: string, value: string) =>
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'supplier') {
        const s = (suppliers.data ?? []).find((x) => x.name === value);
        if (s?.stir) next.supplier_stir = s.stir;
      }
      return next;
    });

  const save = () => {
    const data: Record<string, string | number | null> = {};
    for (const field of j.fields) data[field.key] = form[field.key] ?? null;
    return act.run(() => api('POST', `/journals/${j.id}/entries`, { page: page || null, data })).then((ok) => {
      if (ok) { setForm({}); setPage(''); reload(); }
    });
  };
  const removeEntry = (entryId: number) => act.run(() => api('DELETE', `/journals/entries/${entryId}`)).then(() => reload());
  const removePhoto = (photoId: number) => photoAct.run(() => api('DELETE', `/journals/photos/${photoId}`)).then(() => reload());

  /** Archive attach: uploads the chosen photos into this journal; repeated photos are skipped.
   *  With the AI switch on, each photo is read and written as an entry. */
  const onPhotos = async (files: FileList | null) => {
    setPhotoErr(null);
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    try {
      const r = await uploadPhotos(j.id, list, photoPage || null, (done) => setProgress(`${done} / ${list.length}`), aiRead);
      setPhotoErr(summary(r));
    } catch (e) {
      setPhotoErr(String((e as Error).message ?? e));
    }
    setProgress(null);
    setPhotoPage('');
    reload();
  };

  return (
    <>
      <PageHead back="/journals" title={JOURNAL_KINDS[j.kind].title} sub={`№ ${j.number || '—'} · ${j.object || '—'}`} />

      {canWrite && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Саҳифа">
            <input inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
          </Field>
          {j.fields.map((field) => {
            const options = optionsFor(field.key);
            return (
              <Field key={field.key} label={field.label}>
                {options ? (
                  <Suggest
                    id={`jf-${j.id}-${field.key}`}
                    value={form[field.key] ?? ''}
                    options={options}
                    onChange={(v) => setField(field.key, v)}
                  />
                ) : (
                  <input
                    type={field.type === 'date' ? 'date' : 'text'}
                    inputMode={field.type === 'number' ? 'decimal' : undefined}
                    value={form[field.key] ?? ''}
                    onChange={(e) => setField(field.key, e.target.value)}
                  />
                )}
              </Field>
            );
          })}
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
            <Field label="AI ўқиши" hint="Ёқилганда ҳар бир расм AI билан ўқилади: сана ва майдонлар расмдан олинади, ёзув автоматик яратилади">
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={aiRead} onChange={(e) => setAiRead(e.target.checked)} />
                Расмдан ёзув яратиш
              </label>
            </Field>
            <Field label="Архив бириктириш" hint={progress ? `Юкланмоқда: ${progress}` : 'Папкадаги барча суратларни бирданига танланг · JPG, PNG, WEBP · 1,9 MB гача'}>
              <input type="file" accept="image/*" multiple onChange={(e) => void onPhotos(e.target.files)} />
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
