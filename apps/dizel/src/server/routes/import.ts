import { Hono } from 'hono';
import { meterFor } from '../../shared/drivers-sheet';
import { can } from '../auth';
import { first, lc, run, text, type Env } from '../db';

const app = new Hono<Env>();
app.use(can('import'));

/** Drivers, their machines and the objects from the «Водители» sheet. Running it again adds nothing new. */
app.post('/drivers', async (c) => {
  const db = c.env.DB;
  const b = await c.req.json();
  const out = { drivers_added: 0, machines_added: 0, objects_added: 0 };
  for (const o of (Array.isArray(b.objects) ? b.objects : []).slice(0, 100)) {
    const name = text(o, 120);
    if (!name) continue;
    const r = await run(db, 'INSERT OR IGNORE INTO objects (name, name_lc) VALUES (?, ?)', name, lc(name));
    out.objects_added += r.meta.changes;
  }
  const drivers = (Array.isArray(b.drivers) ? b.drivers : []).slice(0, 500);
  // The sheet names the kind of vehicle, not the vehicle: when several drivers share it, each gets his own machine.
  const shared = new Map<string, number>();
  for (const d of drivers) {
    const m = lc(text(d?.machine, 120));
    if (m) shared.set(m, (shared.get(m) ?? 0) + 1);
  }
  for (const d of drivers) {
    const name = text(d?.name, 80);
    if (!name) continue;
    const position = text(d.position, 120);
    const contract = text(d.contract, 120);
    let user = await first<{ id: number }>(db, `SELECT id FROM users WHERE name_lc = ?`, lc(name));
    if (user) {
      await run(db, 'UPDATE users SET position = ?, contract = ? WHERE id = ?', position, contract, user.id);
    } else {
      // A login is made up; the person cannot sign in until a manager sets a password.
      const r = await run(
        db, `INSERT INTO users (login, name, name_lc, role, position, contract) VALUES (?, ?, ?, 'driver', ?, ?)`,
        `new-${crypto.randomUUID()}`, name, lc(name), position, contract,
      );
      user = { id: r.meta.last_row_id };
      await run(db, 'UPDATE users SET login = ? WHERE id = ?', `d${user.id}`, user.id);
      out.drivers_added++;
    }
    const kind = text(d.machine, 120);
    if (!kind) continue;
    // Someone already on a machine keeps it (a manager may have renamed it or added its number plate).
    if (await first(db, 'SELECT 1 FROM machine_drivers WHERE user_id = ?', user.id)) continue;
    const machine = (shared.get(lc(kind)) ?? 0) > 1 ? `${kind} (${name.split(' ')[0]})` : kind;
    let m = await first<{ id: number }>(db, 'SELECT id FROM machines WHERE name_lc = ?', lc(machine));
    if (!m) {
      const r = await run(db, 'INSERT INTO machines (name, name_lc, meter) VALUES (?, ?, ?)', machine, lc(machine), meterFor(kind));
      m = { id: r.meta.last_row_id };
      out.machines_added++;
    }
    await run(db, 'INSERT OR IGNORE INTO machine_drivers (machine_id, user_id) VALUES (?, ?)', m.id, user.id);
  }
  return c.json(out);
});

export default app;
