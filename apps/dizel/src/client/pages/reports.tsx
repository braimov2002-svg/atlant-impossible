import { useState } from 'react';
import { periodRange, type Period } from '../../shared/calc';
import type { Obj } from '../../shared/types';
import { api, qs } from '../api';
import { saveExcel, type XCell } from '../excel';
import type { Key } from '../i18n';
import { ErrorLine, Icon, Loaded, PageHead, fmtDate, fmtQty, productName, today, useAction, useApp, useLoad, useRoute, whoLabel } from '../ui';

type Tab = 'who' | 'use' | 'timesheet';
export type Range = { from: string; to: string };

interface WhoRow { driver_id: number | null; recipient: string; machine_id: number | null; product_id: number; qty: number; count: number;
  driver: string; position: string; machine: string; product: string; product_ru: string; unit: string }
interface UseRow { machine_id: number; qty: number; work: number; rate: number | null; norm: number | null; over: boolean; machine: string; plate: string; meter: 'hours' | 'km' }
interface OtherRow { machine_id: number; machine: string; product: string; product_ru: string; unit: string; qty: number }
interface Sheet { month: string; objects: Obj[]; rows: { driver_id: number; days: number[]; first: number; second: number; total: number;
  byObject: Record<number, number>; name: string; position: string; contract: string; machines: string[] }[] }

const PERIODS: (Period | 'custom')[] = ['day', 'week', 'month', 'quarter', 'year', 'custom'];
export const stamp = (r: Range) => (r.from === r.to ? fmtDate(r.from) : `${fmtDate(r.from)} – ${fmtDate(r.to)}`);
const file = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '_');

/** Reports for any day, week, month, quarter or year, each downloadable as Excel. */
export function ReportsPage() {
  const { t } = useApp();
  const route = useRoute();
  const [tab, setTab] = useState<Tab>(() => {
    const v = new URLSearchParams(route.split('?')[1] ?? '').get('tab');
    return v === 'use' || v === 'timesheet' ? v : 'who';
  });
  const tabs: [Tab, Key][] = [['who', 'r_who'], ['use', 'r_use'], ['timesheet', 'r_sheet']];
  return (
    <>
      <PageHead back="/" title={t('reports')} />
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''}
            onClick={() => { setTab(k); history.replaceState(null, '', `#/reports?tab=${k}`); }}>{t(l)}</button>
        ))}
      </div>
      {tab === 'timesheet' ? <Timesheet /> : <PeriodReport tab={tab} />}
    </>
  );
}

export function PeriodPicker({ onChange }: { onChange: (r: Range) => void }) {
  const { t } = useApp();
  const [period, setPeriod] = useState<Period | 'custom'>('month');
  const [anchor, setAnchor] = useState(today());
  const [custom, setCustom] = useState<Range>(periodRange('month', today()));
  const apply = (p: Period | 'custom', a: string, c: Range) => onChange(p === 'custom' ? c : periodRange(p, a));
  return (
    <div className="card filters period">
      <div className="seg" role="group">
        {PERIODS.map((p) => (
          <button key={p} type="button" className={period === p ? 'active' : ''} onClick={() => { setPeriod(p); apply(p, anchor, custom); }}>{t(`p_${p}` as Key)}</button>
        ))}
      </div>
      {period === 'custom' ? (
        <>
          <label>{t('from')}<input type="date" value={custom.from} onChange={(e) => { const c = { ...custom, from: e.target.value }; setCustom(c); apply(period, anchor, c); }} /></label>
          <label>{t('to')}<input type="date" value={custom.to} onChange={(e) => { const c = { ...custom, to: e.target.value }; setCustom(c); apply(period, anchor, c); }} /></label>
        </>
      ) : (
        <label>{t('date')}<input type="date" value={anchor} onChange={(e) => { if (!e.target.value) return; setAnchor(e.target.value); apply(period, e.target.value, custom); }} /></label>
      )}
    </div>
  );
}

export function ExcelButton({ onClick }: { onClick: () => Promise<void> }) {
  const { t } = useApp();
  const act = useAction();
  return (
    <>
      <button className="btn accent excel" disabled={act.busy} onClick={() => void act.run(onClick)}><Icon name="download" size={18} /> {t('to_excel')}</button>
      <ErrorLine text={act.error} />
    </>
  );
}

function PeriodReport({ tab }: { tab: 'who' | 'use' }) {
  const { t, lang } = useApp();
  const [range, setRange] = useState<Range>(periodRange('month', today()));
  const [object, setObject] = useState('');
  const objects = useLoad(() => api<Obj[]>('GET', '/objects'), []);
  const who = useLoad(() => (tab === 'who' ? api<{ rows: WhoRow[] }>('GET', `/reports/who${qs({ ...range, object_id: object })}`) : Promise.resolve(null)), [tab, range.from, range.to, object]);
  const use = useLoad(() => (tab === 'use' ? api<{ rows: UseRow[]; other: OtherRow[] }>('GET', `/reports/consumption${qs(range)}`) : Promise.resolve(null)), [tab, range.from, range.to]);
  const pname = (r: { product: string; product_ru: string }) => productName({ name: r.product, name_ru: r.product_ru }, lang);
  const whoOf = (r: WhoRow) => whoLabel(r.driver || r.recipient, [r.machine]);
  const objName = objects.data?.find((o) => String(o.id) === object)?.name;

  const whoExcel = (rows: WhoRow[]) => saveExcel(
    `${file(t('r_who'))}_${range.from}_${range.to}.xlsx`,
    `${t('company')} — ${t('r_who')} — ${stamp(range)}${objName ? ` — ${objName}` : ''}`,
    [t('n'), t('full_name'), t('machine'), t('position_col'), t('product'), t('qty'), t('unit'), t('times')],
    rows.map((r, i) => [i + 1, r.driver || r.recipient, r.machine, r.position, pname(r), r.qty, r.unit, r.count]),
    [5, 32, 22, 26, 24, 12, 8, 8],
  );
  const useExcel = (d: { rows: UseRow[]; other: OtherRow[] }) => {
    const rows: XCell[][] = d.rows.map((r, i) => [i + 1, r.machine, r.plate, r.work, r.meter === 'km' ? 'км' : 'мч', r.qty, r.rate, r.norm,
      r.over ? { value: t('yes'), bold: true, fill: '#ffd0d0' } : '']);
    if (d.other.length) {
      rows.push([], [{ value: t('oils_by_machine'), bold: true, span: 9 }]);
      d.other.forEach((o, i) => rows.push([i + 1, o.machine, '', '', '', o.qty, null, null, `${pname(o)}, ${o.unit}`]));
    }
    return saveExcel(`${file(t('r_use'))}_${range.from}_${range.to}.xlsx`, `${t('company')} — ${t('r_use')} — ${stamp(range)}`,
      [t('n'), t('machine'), t('plate'), t('work'), t('meter'), `${t('kind_fuel')}, л`, t('rate'), t('norm'), t('over_norm')], rows, [5, 26, 12, 10, 6, 12, 12, 10, 24]);
  };

  return (
    <>
      <PeriodPicker onChange={setRange} />
      {tab === 'who' && (
        <div className="row">
          <select aria-label={t('object')} value={object} onChange={(e) => setObject(e.target.value)}>
            <option value="">{t('object')}: {t('all')}</option>
            {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      )}
      <p className="muted">{stamp(range)}</p>
      {tab === 'who' && (
        <Loaded q={who}>
          {(d) => d && (
            <>
              <ExcelButton onClick={() => whoExcel(d.rows)} />
              {d.rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
                <div className="card flush tbl-wrap">
                  <table className="tbl">
                    <thead><tr><th>{t('n')}</th><th>{t('driver')}</th><th>{t('product')}</th><th className="num">{t('qty')}</th><th className="num">{t('times')}</th></tr></thead>
                    <tbody>
                      {d.rows.map((r, i) => (
                        <tr key={i}>
                          <td data-l={t('n')}>{i + 1}</td>
                          <td data-l={t('driver')}><b>{whoOf(r)}</b>{r.position && <><br /><small className="muted">{r.position}</small></>}</td>
                          <td data-l={t('product')}>{pname(r)}</td>
                          <td data-l={t('qty')} className="num"><b>{fmtQty(r.qty)}</b> {r.unit}</td>
                          <td data-l={t('times')} className="num">{r.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Loaded>
      )}
      {tab === 'use' && (
        <Loaded q={use}>
          {(d) => d && (
            <>
              <ExcelButton onClick={() => useExcel(d)} />
              {d.rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
                <div className="card flush tbl-wrap">
                  <table className="tbl">
                    <thead><tr><th>{t('machine')}</th><th className="num">{t('work')}</th><th className="num">{t('kind_fuel')}</th><th className="num">{t('rate')}</th><th className="num">{t('norm')}</th></tr></thead>
                    <tbody>
                      {d.rows.map((r) => (
                        <tr key={r.machine_id} className={r.over ? 'flag' : ''}>
                          <td data-l={t('machine')}><b>{r.machine}</b> {r.plate && <span className="plate">{r.plate}</span>}</td>
                          <td data-l={t('work')} className="num">{fmtQty(r.work)} {r.meter === 'km' ? 'км' : 'мч'}</td>
                          <td data-l={t('kind_fuel')} className="num">{fmtQty(r.qty)} л</td>
                          <td data-l={t('rate')} className={`num${r.over ? ' neg' : ''}`}>{r.rate === null ? '—' : `${fmtQty(r.rate)} ${r.meter === 'km' ? 'л/100км' : 'л/мч'}`}</td>
                          <td data-l={t('norm')} className="num">{fmtQty(r.norm)}{r.over && <> <Icon name="warn" size={14} /></>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {d.other.length > 0 && (
                <>
                  <h2 className="section">{t('oils_by_machine')}</h2>
                  <div className="card flush list">
                    {d.other.map((o, i) => (
                      <div key={i} className="line"><span><b>{o.machine}</b> · {pname(o)}</span><b>{fmtQty(o.qty)} {o.unit}</b></div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </Loaded>
      )}
    </>
  );
}

/** The monthly timesheet in the layout of the company's «Водители» sheet. */
function Timesheet() {
  const { t } = useApp();
  const [month, setMonth] = useState(today().slice(0, 7));
  const q = useLoad(() => api<Sheet>('GET', `/reports/timesheet?month=${month}`), [month]);
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const cell = (v: number) => (v ? fmtQty(v) : '');
  const excel = (s: Sheet) => saveExcel(
    `Tabel_${s.month}.xlsx`,
    `${t('company')} — ${t('r_sheet')} — ${s.month}`,
    [t('n'), t('position_col'), t('full_name'), t('machine'), t('contract'), ...days.map(String), t('half1'), t('half2'), t('total'), ...s.objects.map((o) => o.name)],
    s.rows.map((r, i) => [
      i + 1, r.position, r.name, r.machines.join(', '), r.contract, ...r.days.map((d) => d || null),
      r.first, r.second, { value: r.total, bold: true }, ...s.objects.map((o) => r.byObject[o.id] ?? null),
    ]),
    [5, 24, 28, 20, 16, ...days.map(() => 4.5), 9, 9, 9, ...s.objects.map(() => 12)],
  );
  return (
    <>
      <div className="card filters">
        <label>{t('month')}<input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
      </div>
      <Loaded q={q}>
        {(s) => (
          <>
            <ExcelButton onClick={() => excel(s)} />
            {s.rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
              <div className="card flush sheet-wrap">
                <table className="timesheet">
                  <thead>
                    <tr>
                      <th>{t('n')}</th><th className="name">{t('full_name')}</th>
                      {days.map((d) => <th key={d} className="d">{d}</th>)}
                      <th>{t('half1')}</th><th>{t('half2')}</th><th>{t('total')}</th>
                      {s.objects.map((o) => <th key={o.id}>{o.name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {s.rows.map((r, i) => (
                      <tr key={r.driver_id}>
                        <td>{i + 1}</td>
                        <td className="name"><b>{r.name}</b><br /><small>{r.machines.join(', ') || r.position}</small>{r.contract && <><br /><small className="muted">{r.contract}</small></>}</td>
                        {r.days.map((v, j) => <td key={j} className="d">{cell(v)}</td>)}
                        <td>{cell(r.first)}</td><td>{cell(r.second)}</td><td><b>{cell(r.total)}</b></td>
                        {s.objects.map((o) => <td key={o.id}>{cell(r.byObject[o.id] ?? 0)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
