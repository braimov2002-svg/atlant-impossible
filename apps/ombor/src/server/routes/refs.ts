import { Hono } from 'hono';
import { only } from '../auth';
import { all, bad, cached, first, lc, need, run, text, type Env } from '../db';

const app = new Hono<Env>();

// Objects with what was requested and received for each: the "folders".
app.get('/objects', async (c) =>
  c.json(
    await cached(c.env.DB, 'objects', async () => {
      const db = c.env.DB;
      const objects = await all<{ id: number; name: string; prefix: string; active: number }>(
        db, 'SELECT id, name, prefix, active FROM objects ORDER BY active DESC, name',
      );
      // One walk over each table instead of four lookups per object.
      const req = await all<{ object_id: number; n: number; open: number }>(
        db, `SELECT object_id, count(*) AS n, sum(status != 'received') AS open FROM requests GROUP BY object_id`,
      );
      const rec = await all<{ object_id: number; n: number; sum: number }>(
        db, 'SELECT object_id, count(*) AS n, coalesce(sum(qty * price), 0) AS sum FROM receipts GROUP BY object_id',
      );
      const r = new Map(req.map((x) => [x.object_id, x]));
      const x = new Map(rec.map((y) => [y.object_id, y]));
      return objects.map((o) => ({
        ...o,
        requests: r.get(o.id)?.n ?? 0,
        open_requests: r.get(o.id)?.open ?? 0,
        receipts: x.get(o.id)?.n ?? 0,
        sum: x.get(o.id)?.sum ?? 0,
      }));
    }),
  ),
);

app.post('/objects', only('boss'), async (c) => {
  const b = await c.req.json();
  const name = need(b.name, 'name', 200);
  if (await first(c.env.DB, 'SELECT 1 FROM objects WHERE name_lc = ?', lc(name))) bad('name_taken', 409);
  const res = await run(
    c.env.DB, 'INSERT INTO objects (name, name_lc, prefix) VALUES (?, ?, ?)', name, lc(name), text(b.prefix, 20) || 'АС',
  );
  return c.json({ id: res.meta.last_row_id });
});

app.put('/objects/:id', only('boss'), async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const name = need(b.name, 'name', 200);
  if (await first(c.env.DB, 'SELECT 1 FROM objects WHERE name_lc = ? AND id != ?', lc(name), id)) bad('name_taken', 409);
  const res = await run(
    c.env.DB, 'UPDATE objects SET name = ?, name_lc = ?, prefix = ?, active = ? WHERE id = ?',
    name, lc(name), text(b.prefix, 20) || 'АС', b.active === false || b.active === 0 ? 0 : 1, id,
  );
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

// Two spellings of one object: move everything into `into` and drop this one.
app.post('/objects/:id/merge', only('boss'), async (c) => {
  const id = Number(c.req.param('id'));
  const into = Number((await c.req.json()).into);
  if (!into || into === id || !(await first(c.env.DB, 'SELECT 1 FROM objects WHERE id = ?', into))) bad('invalid:object');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE requests SET object_id = ? WHERE object_id = ?').bind(into, id),
    c.env.DB.prepare('UPDATE receipts SET object_id = ? WHERE object_id = ?').bind(into, id),
    c.env.DB.prepare('DELETE FROM objects WHERE id = ?').bind(id),
  ]);
  return c.json({ ok: true });
});

app.get('/suppliers', async (c) =>
  c.json(await cached(c.env.DB, 'suppliers', () => all(c.env.DB, 'SELECT id, name, stir FROM suppliers ORDER BY name'))),
);

// Every material name already used, with its unit. The browser keeps the
// list and filters it while the person types, so typing costs no queries.
app.get('/names', async (c) =>
  c.json(
    await cached(
      c.env.DB, 'names',
      () => all(
        c.env.DB,
        `SELECT name, max(unit) AS unit FROM (
           SELECT name, unit FROM receipts UNION ALL SELECT name, unit FROM request_items)
          GROUP BY name ORDER BY name`,
      ),
      { maxAge: 3600 },
    ),
  ),
);

export default app;
