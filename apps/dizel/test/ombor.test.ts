import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { syncOmbor } from '../src/server/ombor';
import { client, env, startDb, stopDb } from './helpers';

const head = client();

// The part of the Ombor database the link reads: the subcontract warehouse.
const OMBOR_SQL = [
  `CREATE TABLE subcontractors (id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_lc TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE subcontractor_objects (id INTEGER PRIMARY KEY, subcontractor_id INTEGER NOT NULL, name TEXT NOT NULL, name_lc TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE subcontractor_movements (id INTEGER PRIMARY KEY, object_id INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL,
     name TEXT NOT NULL, name_lc TEXT NOT NULL, unit TEXT NOT NULL, qty REAL NOT NULL, price REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '')`,
  `INSERT INTO subcontractors VALUES (1, 'Flootech', 'flootech', 1)`,
  `INSERT INTO subcontractor_objects VALUES (5, 1, 'Balton Trading Asia', 'balton trading asia', 1)`,
  `INSERT INTO subcontractor_movements VALUES (329, 5, 'in', '2026-12-16', 'Дизелный топлива EVRO-5', 'дизелный топлива evro-5', 'литр', 50, 23927, 'Excel')`,
  `INSERT INTO subcontractor_movements VALUES (379, 5, 'in', '2026-12-17', 'Дизелный топлива EVRO-5', 'дизелный топлива evro-5', 'литр', 100, 23248, '')`,
  `INSERT INTO subcontractor_movements VALUES (380, 5, 'in', '2026-12-17', 'Цемент М400', 'цемент м400', 'кг', 500, 1000, '')`,
  `INSERT INTO subcontractor_movements VALUES (381, 5, 'out', '2026-12-17', 'Дизелный топлива EVRO-5', 'дизелный топлива evro-5', 'литр', 30, 0, '')`,
];

const linked = async () => {
  const receipts = ((await head('GET', '/receipts')).body as any[]).filter((r) => r.supplier === 'Flootech');
  const issues = ((await head('GET', '/entries?limit=5000')).body as any[]).filter((e) => e.recipient?.startsWith('Flootech'));
  return { receipts, issues };
};

beforeAll(async () => {
  await startDb();
  for (const s of OMBOR_SQL) await env.OMBOR.prepare(s).run();
  await head('POST', '/auth/setup', { login: 'boss', name: 'Бош омбор мудири', password: 'secret1' });
}, 60_000);
afterAll(() => stopDb());

describe('diesel written in the Ombor subcontract warehouse', () => {
  it('comes in as a receipt and an issue of the same litres', async () => {
    await syncOmbor(env);
    const { receipts, issues } = await linked();
    expect(receipts.map((r) => [r.date, r.qty]).sort()).toEqual([['2026-12-16', 50], ['2026-12-17', 100]]);
    expect(issues.map((e) => [e.date, e.qty, e.status, e.object]).sort()).toEqual([
      ['2026-12-16', 50, 'approved', 'Balton Trading Asia'],
      ['2026-12-17', 100, 'approved', 'Balton Trading Asia'],
    ]);
    expect(receipts.every((r) => r.price === null)).toBe(true);
  });

  it('counting starts early enough for the diesel written before the first sign-in', async () => {
    expect((await head('GET', '/settings')).body.start_date).toBe('2026-12-16');
  });

  it('is not written twice', async () => {
    await syncOmbor(env);
    const { receipts, issues } = await linked();
    expect([receipts.length, issues.length]).toEqual([2, 2]);
  });

  it('follows a change and a deletion in Ombor', async () => {
    await env.OMBOR.prepare('UPDATE subcontractor_movements SET qty = 120 WHERE id = 379').run();
    await env.OMBOR.prepare('DELETE FROM subcontractor_movements WHERE id = 329').run();
    await syncOmbor(env);
    const { receipts, issues } = await linked();
    expect(receipts.map((r) => r.qty)).toEqual([120]);
    expect(issues.map((e) => e.qty)).toEqual([120]);
  });

  it('a new line appears when the app is opened', async () => {
    await env.OMBOR.prepare(`INSERT INTO subcontractor_movements VALUES (400, 5, 'in', '2026-12-18', 'Дизел', 'дизел', 'литр', 40, 0, '')`).run();
    await env.DB.prepare(`UPDATE settings SET value = '0' WHERE key = 'ombor_synced_at'`).run();
    const { receipts } = await linked();
    expect(receipts.map((r) => r.qty).sort()).toEqual([120, 40]);
  });

  it('does nothing when Ombor has no subcontract tables', async () => {
    await expect(syncOmbor({ DB: env.DB, OMBOR: undefined })).resolves.toBe(0);
  });
});
