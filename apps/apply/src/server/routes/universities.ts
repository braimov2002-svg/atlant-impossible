// The admin's side of the catalog: /admin/universities and /admin/catalog.
import { Hono } from 'hono';
import { checkUniversity, type University } from '../../shared/catalog';
import { tashkentToday } from '../../shared/dates';
import { logAccess, logStmt } from '../access';
import { refreshDrafts } from '../apps';
import { adminOnly } from '../auth';
import { all, bad, badWith, body, first, later, paramId, stamp, stmt, type Ctx, type Env } from '../db';
import { logOrUndo, undone } from './staff';

const app = new Hono<Env>();
// Named one by one: other routes are mounted at /admin too.
app.use('/universities/*', adminOnly);
app.use('/catalog/*', adminOnly);

/** The document as it was sent, if nothing is wrong with it. */
function clean(v: unknown): University {
  const problems = checkUniversity(v);
  if (problems.length) badWith('invalid_university', 400, { problems });
  return v as University;
}

const slugOf = async (c: Ctx, id: number) =>
  (await first<{ slug: string }>(c.env.DB, 'SELECT slug FROM universities WHERE id = ?', id))?.slug ?? bad('not_found', 404);

/** A change and its line in the log, both or neither. */
async function save(c: Ctx, ref: string, change: D1PreparedStatement) {
  try {
    return (await c.env.DB.batch([change, logOrUndo(c, 'catalog', { ref })]))[0];
  } catch (err) {
    const msg = String(err);
    if (/UNIQUE constraint failed: universities\.slug/.test(msg)) bad('slug_taken', 409);
    if (/FOREIGN KEY constraint failed/.test(msg)) bad('in_use', 409);
    // Deleted since we looked it up.
    if (undone(err)) bad('not_found', 404);
    throw err;
  }
}

app.get('/universities', async (c) => {
  const rows = await all<{ id: number; slug: string; name: string; country: string; city: string; active: number; checked_at: string; edited: number; programs: number; applications: number }>(
    c.env.DB,
    `SELECT u.id, u.slug, json_extract(u.data, '$.name') AS name, u.country, json_extract(u.data, '$.city') AS city, u.active, u.checked_at,
            u.edited_by IS NOT NULL AS edited, json_array_length(u.data, '$.programs') AS programs,
            (SELECT count(*) FROM applications a WHERE a.university_id = u.id) AS applications
       FROM universities u ORDER BY u.country, name`,
  );
  return c.json({ universities: rows.map((r) => ({ ...r, active: !!r.active, edited: !!r.edited })) });
});

app.get('/universities/:id', async (c) => {
  const row = await first<{ id: number; active: number; data: string; updated_at: string; edited_by: number | null; editor: string | null }>(
    c.env.DB,
    'SELECT u.id, u.active, u.data, u.updated_at, u.edited_by, e.name AS editor FROM universities u LEFT JOIN users e ON e.id = u.edited_by WHERE u.id = ?',
    paramId(c),
  );
  if (!row) return bad('not_found', 404);
  return c.json({
    id: row.id,
    active: !!row.active,
    data: JSON.parse(row.data) as University,
    updated_at: row.updated_at,
    edited_by: row.edited_by ? { id: row.edited_by, name: row.editor ?? '' } : null,
  });
});

app.post('/universities', async (c) => {
  const b = await body(c);
  const u = clean(b.data);
  const res = await save(
    c, `${u.slug}: added`,
    stmt(
      c.env.DB, 'INSERT INTO universities (slug, country, active, data, checked_at, edited_by) VALUES (?, ?, ?, ?, ?, ?)',
      u.slug, u.country, b.active === false ? 0 : 1, JSON.stringify(u), u.checked_at, c.get('user').id,
    ),
  );
  return c.json({ id: res.meta.last_row_id });
});

app.put('/universities/:id', async (c) => {
  const id = paramId(c);
  const slug = await slugOf(c, id);
  const b = await body(c);
  const u = clean(b.data);
  await save(
    c, `${slug}: changed`,
    stmt(
      c.env.DB,
      // Only hidden or shown: the document is still ours, and a new catalog file may go on updating it.
      `UPDATE universities SET slug = ?1, country = ?2, active = coalesce(?3, active), checked_at = ?4,
              edited_by = CASE WHEN data = ?5 THEN edited_by ELSE ?6 END, data = ?5, updated_at = datetime('now') WHERE id = ?7`,
      u.slug, u.country, typeof b.active === 'boolean' ? Number(b.active) : null, u.checked_at, JSON.stringify(u), c.get('user').id, id,
    ),
  );
  await later(c, refreshDrafts(c.env, id));
  return c.json({ ok: true });
});

/** The admin has looked and the data are still right. */
app.post('/universities/:id/checked', async (c) => {
  const id = paramId(c);
  const today = tashkentToday();
  await save(
    c, `${await slugOf(c, id)}: checked`,
    stmt(c.env.DB, `UPDATE universities SET checked_at = ?1, data = json_set(data, '$.checked_at', ?1), updated_at = datetime('now') WHERE id = ?2`, today, id),
  );
  return c.json({ ok: true, checked_at: today });
});

/** Applications hold on to their university (REFERENCES without CASCADE); such a one can only be hidden. */
app.delete('/universities/:id', async (c) => {
  const id = paramId(c);
  await save(c, `${await slugOf(c, id)}: deleted`, stmt(c.env.DB, 'DELETE FROM universities WHERE id = ?', id));
  return c.json({ ok: true });
});

app.post('/catalog/import', async (c) => {
  const db = c.env.DB;
  const { universities: list } = await body(c);
  if (!Array.isArray(list) || !list.length || list.length > 300) return bad('invalid:universities');
  const good = new Map<string, University>();
  const problems: { slug: string; problems: string[] }[] = [];
  list.forEach((u, i) => {
    const found = checkUniversity(u);
    if (!found.length && good.has(u.slug)) found.push('slug: is in the list twice');
    if (found.length) problems.push({ slug: typeof u?.slug === 'string' && u.slug ? u.slug.slice(0, 60) : `#${i + 1}`, problems: found });
    else good.set(u.slug, u);
  });

  const count = { added: 0, updated: 0, same: 0, kept: 0 };
  if (good.size) {
    const [before, ...done] = await db.batch<{ slug: string; edited: number }>([
      stmt(db, 'SELECT slug, edited_by IS NOT NULL AS edited FROM universities'),
      // The same rule as in scripts/seed-catalog.mjs. The day alone does not count unless it is
      // later: an older file must not take back what the admin has confirmed since.
      ...[...good.values()].map((u) =>
        stmt(
          db,
          `INSERT INTO universities (slug, country, data, checked_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (slug) DO UPDATE SET country = excluded.country, data = excluded.data, checked_at = excluded.checked_at, updated_at = datetime('now')
           WHERE universities.edited_by IS NULL AND (universities.checked_at < excluded.checked_at
              OR json_remove(universities.data, '$.checked_at') <> json_remove(excluded.data, '$.checked_at'))`,
          u.slug, u.country, JSON.stringify(u), u.checked_at,
        ),
      ),
      logStmt(c, 'catalog', { ref: `import: ${good.size}` }),
    ]);
    const edited = new Map(before.results.map((r) => [r.slug, r.edited]));
    [...good.keys()].forEach((slug, i) => {
      const was = edited.get(slug);
      count[was === undefined ? 'added' : was ? 'kept' : done[i].meta.changes ? 'updated' : 'same']++;
    });
    if (count.updated) await later(c, refreshDrafts(c.env));
  }
  return c.json({ ...count, problems });
});

/** Everything, hidden ones too: a copy to keep, or to edit and import again. */
app.get('/catalog/export', async (c) => {
  const rows = await all<{ data: string }>(c.env.DB, 'SELECT data FROM universities ORDER BY country, slug');
  await logAccess(c, 'export', { ref: 'catalog' });
  return c.body(`{"exported_at":"${stamp()}","universities":[\n${rows.map((r) => r.data).join(',\n')}\n]}\n`, 200, {
    'content-type': 'application/json',
    'content-disposition': `attachment; filename="catalog-${tashkentToday()}.json"`,
  });
});

export default app;
