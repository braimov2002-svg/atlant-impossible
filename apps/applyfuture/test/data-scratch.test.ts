import { appendFileSync } from 'node:fs';
import { afterAll, beforeAll, it } from 'vitest';
import { env, startDb, stopDb } from './helpers';
beforeAll(async () => { await startDb(); }, 60_000);
afterAll(stopDb);
it('clock', async () => {
  const r = await env.DB.prepare(`SELECT datetime('now') AS sql, date('now', '+5 hours', '-6 months') AS half`).first();
  appendFileSync('/tmp/claude-0/s/623922825385/scratchpad/plan.log', `${new Date().toISOString()} ${JSON.stringify(r)}\n`);
});
