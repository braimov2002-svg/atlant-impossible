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
  for (const d of (Array.isArray(b.drivers) ? b.drivers : []).slice(0, 500)) {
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
    const machine = text(d.machine, 120);
    if (!machine) continue;
    let m = await first<{ id: number }>(db, 'SELECT id FROM machines WHERE name_lc = ?', lc(machine));
    if (!m) {
      const r = await run(db, 'INSERT INTO machines (name, name_lc, meter) VALUES (?, ?, ?)', machine, lc(machine), meterFor(machine));
      m = { id: r.meta.last_row_id };
      out.machines_added++;
    }
    await run(db, 'INSERT OR IGNORE INTO machine_drivers (machine_id, user_id) VALUES (?, ?)', m.id, user.id);
  }
  return c.json(out);
});

export default app;
