import { describe, expect, it } from 'vitest';
import { consumption, countGap, periodRange, stock, timesheet, whoTook, type CalcEntry } from '../src/shared/calc';

const r = (date: string, qty: number, created_at = `${date} 10:00:00`) => ({ date, qty, created_at });

describe('stock', () => {
  it('without counts reports received, issued and diff only', () => {
    expect(stock([r('2026-12-01', 1000)], [r('2026-12-02', 300)], [])).toEqual({ received: 1000, issued: 300, diff: 700, known: null });
  });

  it('after a count: counted plus later receipts minus later issues', () => {
    const s = stock(
      [r('2026-12-01', 1000), r('2026-12-05', 500)],
      [r('2026-12-02', 300), r('2026-12-03', 100, '2026-12-03 09:00:00'), r('2026-12-03', 50, '2026-12-03 18:00:00')],
      [{ id: 1, ...r('2026-12-03', 640, '2026-12-03 12:00:00') }],
    );
    expect(s.known).toEqual({ date: '2026-12-03', counted: 640, balance: 640 + 500 - 50 });
  });

  it('the latest count wins', () => {
    const s = stock([], [], [{ id: 1, ...r('2026-12-03', 10) }, { id: 2, ...r('2026-12-04', 7) }]);
    expect(s.known!.counted).toBe(7);
  });
});

describe('countGap', () => {
  it('is negative on loss', () => expect(countGap(100, 92)).toBe(-8));
});

describe('periodRange', () => {
  it('day, week (Mon–Sun), month, quarter, year', () => {
    expect(periodRange('day', '2026-12-18')).toEqual({ from: '2026-12-18', to: '2026-12-18' });
    expect(periodRange('week', '2026-12-18')).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(periodRange('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodRange('quarter', '2026-11-03')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(periodRange('year', '2026-06-30')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

const e = (o: Partial<CalcEntry>): CalcEntry => ({
  kind: 'driver', status: 'approved', product_id: 1, product_kind: 'fuel' as const, driver_id: 7, recipient: '', machine_id: 3, object_id: 1,
  date: '2026-12-01', meter_start: null, meter_end: null, hours: null, qty: 0, ...o,
});

describe('whoTook', () => {
  it('groups approved quantities by driver or recipient, machine and product', () => {
    const rows = whoTook([
      e({ qty: 50 }), e({ qty: 30 }), e({ qty: 10, status: 'pending' }),
      e({ driver_id: null, machine_id: null, recipient: 'Генератор', qty: 20, kind: 'issue' }),
      e({ product_id: 2, product_kind: 'oil', qty: 4 }),
    ]);
    expect(rows).toEqual([
      { driver_id: 7, recipient: '', machine_id: 3, product_id: 1, qty: 80, count: 2 },
      { driver_id: 7, recipient: '', machine_id: 3, product_id: 2, qty: 4, count: 1 },
      { driver_id: null, recipient: 'Генератор', machine_id: null, product_id: 1, qty: 20, count: 1 },
    ]);
  });
});

describe('consumption', () => {
  const machines = [{ id: 3, meter: 'hours' as const, norm: 12 }, { id: 4, meter: 'km' as const, norm: 35 }];
  it('per hour and per 100 km, over when above norm, fuel only', () => {
    const rows = consumption([
      e({ meter_start: 100, meter_end: 110, qty: 130 }),
      e({ product_id: 2, product_kind: 'oil', qty: 5 }),
      e({ machine_id: 4, meter_start: 1000, meter_end: 1200, qty: 60 }),
    ], machines);
    expect(rows).toEqual([
      { machine_id: 3, qty: 130, work: 10, rate: 13, norm: 12, over: true },
      { machine_id: 4, qty: 60, work: 200, rate: 30, norm: 35, over: false },
    ]);
  });
  it('rate null with no readings', () => {
    expect(consumption([e({ qty: 20 })], machines)[0]).toMatchObject({ work: 0, rate: null, over: false });
  });
});

describe('timesheet', () => {
  it('splits 1–15 and 16–31 and by object', () => {
    const rows = timesheet([
      e({ date: '2026-11-03', hours: 9, object_id: 1 }),
      e({ date: '2026-11-03', hours: 1, object_id: 2 }),
      e({ date: '2026-11-20', hours: 8, object_id: 2 }),
      e({ date: '2026-12-01', hours: 5 }),
      e({ date: '2026-11-05', hours: 4, status: 'rejected' }),
    ], '2026-11');
    expect(rows).toHaveLength(1);
    expect(rows[0].days[2]).toBe(10);
    expect(rows[0].days[19]).toBe(8);
    expect(rows[0]).toMatchObject({ driver_id: 7, first: 10, second: 8, total: 18, byObject: { 1: 9, 2: 9 } });
  });
});
