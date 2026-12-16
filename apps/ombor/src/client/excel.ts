import JSZip from 'jszip';
import writeXlsxFile from 'write-excel-file';
import type { Receipt, RequestDetail } from '../shared/types';
import { api, qs } from './api';
import { latinName } from './filename';
import type { Tr } from './i18n';
import { mapWorkbook, type Workbook } from './workbook';
import { readSheets } from './xlsx';

type Out = { value: string | number | Date | null; type?: unknown; format?: string; fontWeight?: 'bold'; backgroundColor?: string } | null;
const head = (labels: string[], fill?: string): Out[] =>
  labels.map((value) => ({ value, fontWeight: 'bold' as const, ...(fill ? { backgroundColor: fill } : {}) }));
/** Light blue, for the header row of the report tables. */
const HEADER_FILL = '#BDD7EE';
const day = (iso: string | null): Out =>
  iso ? { value: new Date(`${iso.slice(0, 10)}T00:00:00Z`), type: Date, format: 'dd.mm.yyyy' } : null;
const number = (value: number | null, format = '#,##0.00'): Out => (value === null ? null : { value, type: Number, format });
const save = (rows: Out[][], widths: number[], fileName: string) =>
  writeXlsxFile(rows as never, { columns: widths.map((width) => ({ width })), fileName });

/** One request as an Excel sheet. */
export async function exportRequest(id: number, t: Tr) {
  const r = await api<RequestDetail>('GET', `/requests/${id}`);
  const rows: Out[][] = [
    head([`${t('number')} ${r.number}`, '', `${t('object')}: ${r.object ?? ''}`, '', `${t('date')}:`]).concat([day(r.date)]),
    [],
    head(['№', t('item_name'), t('unit'), t('asked'), t('arrived'), t('left'), t('place'), t('work'), t('ordered_by'), t('spec'), t('executor')]),
    ...r.items.map((it, i): Out[] => [
      number(i + 1, '0'), { value: it.name }, { value: it.unit }, number(it.qty, '#,##0.###'), number(it.received, '#,##0.###'),
      number(Math.max(0, it.qty - it.received), '#,##0.###'), { value: it.place }, { value: it.work }, { value: it.ordered_by },
      { value: it.spec }, { value: it.executor },
    ]),
  ];
  await save(rows, [6, 44, 10, 12, 12, 12, 22, 22, 18, 18, 18], latinName(`Заявка ${r.number}`, 'xlsx'));
}

/** The receipts journal for a period, in the columns of the old workbook. */
export async function exportReceipts(filter: Record<string, string | number | null | undefined>, t: Tr, name: string) {
  const { rows } = await api<{ rows: Receipt[] }>('GET', `/receipts${qs({ ...filter, limit: 20000 })}`);
  const out: Out[][] = [
    head([t('date'), t('code'), t('object'), t('name'), t('unit'), t('qty'), t('price'), t('sum'), t('supplier'), t('buyer'),
      t('contract_no'), t('invoice_no'), t('vehicle'), t('vehicle_date'), t('note')]),
    ...rows.map((x): Out[] => [
      day(x.date), { value: x.code }, { value: x.object ?? '' }, { value: x.name }, { value: x.unit }, number(x.qty, '#,##0.###'),
      number(x.price), number(x.price === null ? null : x.qty * x.price), { value: x.supplier ?? '' }, { value: x.buyer },
      { value: x.contract_no }, { value: x.invoice_no }, { value: x.vehicle }, day(x.vehicle_date), { value: x.note },
    ]),
    [],
    [null, null, null, { value: t('total'), fontWeight: 'bold' as const }, null, null, null,
      number(rows.reduce((a, x) => a + x.qty * (x.price ?? 0), 0))],
  ];
  await save(out, [12, 18, 18, 44, 8, 10, 14, 16, 30, 16, 18, 14, 16, 12, 24], latinName(name, 'xlsx'));
}

/** Reads the old workbook in the browser. Throws 'bad_file' without a «Приход» sheet. */
export async function parseWorkbook(file: File): Promise<Workbook> {
  const sheets = readSheets(new Uint8Array(await file.arrayBuffer()), ['Приход', 'заявка']);
  if (!sheets['Приход']) throw new Error('bad_file');
  return mapWorkbook(sheets['Приход'], sheets['заявка'] ?? []);
}

/** Sends the workbook to the server in parts; returns how much was new. */
export async function uploadWorkbook(w: Workbook, progress: (done: number, total: number) => void) {
  const total = w.requests.length + w.receipts.length;
  let done = 0;
  let requests = 0;
  let receipts = 0;
  await api('POST', '/import/objects', { objects: w.objects });
  for (let i = 0; i < w.requests.length; i += 25) {
    const part = w.requests.slice(i, i + 25);
    requests += (await api('POST', '/import/requests', { requests: part })).created;
    progress((done += part.length), total);
  }
  for (let i = 0; i < w.receipts.length; i += 200) {
    const part = w.receipts.slice(i, i + 200);
    receipts += (await api('POST', '/import/receipts', { rows: part })).created;
    progress((done += part.length), total);
  }
  await api('POST', '/import/finish');
  return { requests, receipts };
}

export type StockReportRow = {
  firm: string; object: string; name: string; unit: string; incoming: number; outgoing: number; balance: number; sum_in: number;
};

/** Save a blob as a file download. */
function download(blob: Blob, fileName: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * write-excel-file has no autofilter, so the filter is added to the written workbook: an `autoFilter`
 * element on the sheet and the `_FilterDatabase` name that Excel expects next to it.
 * `ref` is the header row plus the data rows, e.g. 3..10 for columns A..H.
 */
async function withAutoFilter(blob: Blob, sheet: string, ref: string): Promise<Blob> {
  const zip = await JSZip.loadAsync(blob);
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const sheetXml = await zip.file(sheetPath)!.async('string');
  zip.file(sheetPath, sheetXml.replace('</sheetData>', `</sheetData><autoFilter ref="${ref}"/>`));
  const abs = ref.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
  const wbXml = await zip.file('xl/workbook.xml')!.async('string');
  const name = `<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${sheet}'!${abs}</definedName>`;
  zip.file('xl/workbook.xml', wbXml.replace('<definedNames/>', `<definedNames>${name}</definedNames>`));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** The stock report (subcontractor or contractor) for a period, as one sheet with a total row and a filter on the table. */
export async function exportStockReport(rows: StockReportRow[], t: Tr, firmLabel: string, from: string, to: string, name: string) {
  const sheet = 'Hisobot';
  const headerRow = 3;
  const out: Out[][] = [
    head([t('rep_period_title'), '', `${from} — ${to}`]),
    [],
    head([firmLabel, t('sub_object'), t('sub_material'), t('unit'), t('rep_in'), t('rep_out'), t('rep_balance'), t('rep_sum')], HEADER_FILL),
    ...rows.map((r): Out[] => [
      { value: r.firm }, { value: r.object }, { value: r.name }, { value: r.unit },
      number(r.incoming, '#,##0.###'), number(r.outgoing, '#,##0.###'), number(r.balance, '#,##0.###'), number(r.sum_in),
    ]),
    [],
    [null, null, null, null, null, null, { value: t('rep_total'), fontWeight: 'bold' as const },
      number(rows.reduce((a, r) => a + r.sum_in, 0))],
  ];
  const blob = (await writeXlsxFile(out as never, {
    sheet,
    columns: [30, 30, 40, 10, 12, 12, 12, 18].map((width) => ({ width })),
  })) as Blob;
  // The table is the header row and the data rows; the total row below it stays out of the filter.
  const filtered = await withAutoFilter(blob, sheet, `A${headerRow}:H${headerRow + rows.length}`);
  download(filtered, latinName(name, 'xlsx'));
}

export type ObjectReportRow = {
  date: string; name: string; unit: string; qty: number; price: number | null; sum: number; contract_no: string;
  supplier: string | null; buyer: string; received_by: string | null; ordered_by: string | null; request_number: string | null; request_date: string | null;
  request_created_at: string | null; requested_by: string | null;
};

/** One object's incoming goods for a period: contract, supplier, buyer and who made the request, and when. */
export async function exportObjectReport(rows: ObjectReportRow[], t: Tr, object: string, from: string, to: string, headWarehouse: string, manager: string, concrete: { date: string; grade: string; qty: number; supplier: string | null; firm: string | null }[] = []) {
  const out: Out[][] = [
    head([object, '', `${t('rep_period_title')}: ${from} — ${to}`]),
    head([`${t('rep_head_warehouse')}: ${headWarehouse}`, '', `${t('rep_manager')}: ${manager}`]),
    [],
    head([t('date'), t('item_name'), t('unit'), t('qty'), t('price'), t('sum'), t('contract_no'), t('supplier'), t('buyer'),
      t('rep_received_by'), t('number'), t('rep_request_date'), t('rep_requested_by'), t('rep_foreman')]),
    ...rows.map((r): Out[] => [
      day(r.date), { value: r.name }, { value: r.unit }, number(r.qty, '#,##0.###'), number(r.price), number(r.sum),
      { value: r.contract_no }, { value: r.supplier ?? '' }, { value: r.buyer }, { value: r.received_by ?? '' }, { value: r.request_number ?? '' },
      day(r.request_date), { value: r.requested_by ?? '' }, { value: r.ordered_by ?? '' },
    ]),
    [],
    [null, null, null, null, { value: t('rep_total'), fontWeight: 'bold' as const },
      number(rows.reduce((a, r) => a + r.sum, 0))],
  ];
  await save(out, [12, 44, 10, 10, 14, 16, 18, 30, 18, 18, 14, 14, 22, 22], latinName(`${object} ${from} ${to}`, 'xlsx'));
}

export type ConcreteRow = { date: string; grade: string; qty: number; supplier: string | null; firm: string | null; object: string | null; invoice_number: string | null };

/** The concrete journal for a period: each delivery in m³, then the total per grade. */
/** Sum m³ into a two-level map: outer key (day or month), inner key (the row's detail columns). */
const addTo = (map: Map<string, Map<string, { grade: string; object: string; supplier: string; firm: string; qty: number }>>, outer: string, r: ConcreteRow) => {
  const inner = map.get(outer) ?? new Map();
  const key = [r.grade, r.object ?? '', r.supplier ?? '', r.firm ?? ''].join('\u0001');
  const cur = inner.get(key) ?? { grade: r.grade, object: r.object ?? '', supplier: r.supplier ?? '', firm: r.firm ?? '', qty: 0 };
  cur.qty += r.qty;
  inner.set(key, cur);
  map.set(outer, inner);
};

/** Two sheets in one file: daily (date, grade, object, supplier, firm) and monthly (same columns by month, with monthly totals). */
export async function exportConcrete(rows: ConcreteRow[], t: Tr, from: string, to: string) {
  const daily = new Map<string, Map<string, { grade: string; object: string; supplier: string; firm: string; qty: number }>>();
  const monthly = new Map<string, Map<string, { grade: string; object: string; supplier: string; firm: string; qty: number }>>();
  for (const r of rows) {
    const d = r.date.slice(0, 10);
    addTo(daily, d, r);
    addTo(monthly, d.slice(0, 7), r);
  }
  const sortDetail = (m: Map<string, { grade: string; object: string; supplier: string; firm: string; qty: number }>) =>
    [...m.values()].sort((a, b) =>
      a.grade.localeCompare(b.grade) || a.object.localeCompare(b.object) || a.supplier.localeCompare(b.supplier) || a.firm.localeCompare(b.firm));
  const total = rows.reduce((a, r) => a + r.qty, 0);
  const title: Out[] = [{ value: `${t('concrete_title')}: ${from} — ${to}`, fontWeight: 'bold' as const }];
  const cols = [t('concrete_grade'), t('object'), t('supplier'), t('concrete_firm'), t('concrete_m3')];

  const dailyRows: Out[][] = [
    title,
    [],
    head([t('date'), ...cols]),
    ...[...daily.keys()].sort().flatMap((d) =>
      sortDetail(daily.get(d)!).map((x): Out[] => [
        day(d), { value: x.grade }, { value: x.object }, { value: x.supplier }, { value: x.firm }, number(x.qty, '#,##0.###'),
      ])),
    [],
    [null, null, null, null, { value: t('total'), fontWeight: 'bold' as const }, number(total, '#,##0.###')],
  ];

  const monthlyRows: Out[][] = [
    title,
    [],
    head([t('concrete_month'), ...cols]),
    ...[...monthly.keys()].sort().flatMap((m): Out[][] => {
      const items = sortDetail(monthly.get(m)!);
      const sum = items.reduce((a, x) => a + x.qty, 0);
      return [
        ...items.map((x): Out[] => [
          { value: m }, { value: x.grade }, { value: x.object }, { value: x.supplier }, { value: x.firm }, number(x.qty, '#,##0.###'),
        ]),
        [{ value: `${m} ${t('total')}`, fontWeight: 'bold' as const }, null, null, null, null, number(sum, '#,##0.###')],
      ];
    }),
    [],
    [null, null, null, null, { value: t('total'), fontWeight: 'bold' as const }, number(total, '#,##0.###')],
  ];

  const widths = [14, 34, 24, 30, 30, 14];
  await writeXlsxFile([dailyRows, monthlyRows] as never, {
    sheets: [t('concrete_daily'), t('concrete_monthly')],
    columns: [widths.map((width) => ({ width })), widths.map((width) => ({ width }))],
    fileName: latinName(`АС бетон ${from} ${to}`, 'xlsx'),
  } as never);
}
