import { stock, type Stock } from '../shared/calc';
import { all, setting } from './db';

type Row = { product_id: number; date: string; qty: number; created_at: string };
type CountRow = Row & { id: number };

/** Stock of every product, counting only from the start date on. */
export async function stocks(db: D1Database): Promise<Map<number, Stock>> {
  const start = await setting(db, 'start_date');
  const [rec, out, cnt] = await Promise.all([
    all<Row>(db, 'SELECT product_id, date, qty, created_at FROM receipts WHERE date >= ?', start),
    all<Row>(db, `SELECT product_id, date, qty, created_at FROM entries WHERE status = 'approved' AND date >= ?`, start),
    all<CountRow>(db, 'SELECT id, product_id, date, qty, created_at FROM counts WHERE date >= ?', start),
  ]);
  const ids = new Set([...rec, ...out, ...cnt].map((r) => r.product_id));
  const of = <T extends Row>(rows: T[], p: number) => rows.filter((r) => r.product_id === p);
  return new Map([...ids].map((p) => [p, stock(of(rec, p), of(out, p), of(cnt, p))]));
}
