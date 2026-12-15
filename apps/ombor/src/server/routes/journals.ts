import { Hono } from 'hono';
import { only } from '../auth';
import { JOURNAL_KINDS, isJournalKind, type JournalField, type JournalKind } from '../../shared/journals';
import { all, bad, first, run, text, type Env } from '../db';

const app = new Hono<Env>();
// Writing: warehouse, foreman and master (administrators always). Reading: every signed-in user.
const writers = only('warehouse', 'foreman', 'master');

const MAX_PHOTO = 4_000_000; // bytes, before base64

/** Keeps only the fields of the journal kind, typed: numbers as numbers, everything else as text. */
function cleanData(kind: JournalKind, raw: unknown): Record<string, string | number | null> {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, string | number | null> = {};
  for (const field of JOURNAL_KINDS[kind].fields as JournalField[]) {
    const v = src[field.key];
    if (field.type === 'number') {
      const n = v === null || v === '' || v === undefined ? NaN : Number(String(v).replace(',', '.'));
      out[field.key] = Number.isFinite(n) ? n : null;
    } else {
      out[field.key] = text(v, field.type === 'date' ? 10 : 300) || null;
    }
  }
  return out;
}

const entryDate = (data: Record<string, string | number | null>) =>
  typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : null;

app.get('/', async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT j.id, j.kind, j.number, j.object, j.created_at,
            (SELECT count(*) FROM journal_entries e WHERE e.journal_id = j.id) AS entries,
            (SELECT count(*) FROM journal_photos p WHERE p.journal_id = j.id) AS photos
       FROM journals j ORDER BY j.kind, j.number, j.id`,
  );
  return c.json(rows);
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  if (!isJournalKind(b.kind)) bad('invalid:kind');
  const res = await run(
    c.env.DB,
    'INSERT INTO journals (kind, number, object, created_by) VALUES (?, ?, ?, ?)',
    b.kind, text(b.number, 40), text(b.object, 200), c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.get('/photos/:id', async (c) => {
  const row = await first<{ key: string; mime: string }>(
    c.env.DB, 'SELECT key, mime FROM journal_photos WHERE id = ?', Number(c.req.param('id')),
  );
  if (!row) bad('not_found', 404);
  const obj = await c.env.JOURNALS?.get(row!.key);
  if (!obj) bad('not_found', 404);
  return new Response(obj!.body, { headers: { 'content-type': row!.mime, 'cache-control': 'private, max-age=3600' } });
});

app.delete('/photos/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const row = await first<{ key: string }>(c.env.DB, 'SELECT key FROM journal_photos WHERE id = ?', id);
  if (!row) bad('not_found', 404);
  await c.env.JOURNALS?.delete(row!.key);
  await run(c.env.DB, 'DELETE FROM journal_photos WHERE id = ?', id);
  return c.json({ ok: true });
});

app.get('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ id: number; kind: string; number: string; object: string; created_at: string }>(
    c.env.DB, 'SELECT id, kind, number, object, created_at FROM journals WHERE id = ?', id,
  );
  if (!journal) bad('not_found', 404);
  const entries = await all<{ id: number; page: number | null; date: string | null; data: string }>(
    c.env.DB,
    'SELECT id, page, date, data FROM journal_entries WHERE journal_id = ? ORDER BY date, page, id',
    id,
  );
  const photos = await all(
    c.env.DB,
    'SELECT id, page, name, mime, size, created_at FROM journal_photos WHERE journal_id = ? ORDER BY page, id',
    id,
  );
  return c.json({
    ...journal,
    fields: JOURNAL_KINDS[(journal as { kind: JournalKind }).kind as JournalKind].fields,
    entries: entries.map((e) => ({ ...e, data: JSON.parse(e.data) })),
    photos,
  });
});

app.put('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const res = await run(
    c.env.DB,
    'UPDATE journals SET number = ?, object = ? WHERE id = ?',
    text(b.number, 40), text(b.object, 200), id,
  );
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const photos = await all<{ key: string }>(c.env.DB, 'SELECT key FROM journal_photos WHERE journal_id = ?', id);
  for (const p of photos) await c.env.JOURNALS?.delete(p.key);
  const res = await run(c.env.DB, 'DELETE FROM journals WHERE id = ?', id);
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.post('/:id/entries', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (!journal) bad('not_found', 404);
  const b = await c.req.json();
  const data = cleanData(journal!.kind as JournalKind, b.data);
  const page = b.page === undefined || b.page === null || b.page === '' ? null : Math.trunc(Number(b.page)) || null;
  const res = await run(
    c.env.DB,
    'INSERT INTO journal_entries (journal_id, page, date, data, created_by) VALUES (?, ?, ?, ?, ?)',
    id, page, entryDate(data), JSON.stringify(data), c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.put('/entries/:entryId', writers, async (c) => {
  const entryId = Number(c.req.param('entryId'));
  const row = await first<{ journal_id: number; kind: string }>(
    c.env.DB,
    'SELECT e.journal_id, j.kind FROM journal_entries e JOIN journals j ON j.id = e.journal_id WHERE e.id = ?',
    entryId,
  );
  if (!row) bad('not_found', 404);
  const b = await c.req.json();
  const data = cleanData(row!.kind as JournalKind, b.data);
  await run(c.env.DB, 'UPDATE journal_entries SET date = ?, data = ? WHERE id = ?', entryDate(data), JSON.stringify(data), entryId);
  return c.json({ ok: true });
});

app.delete('/entries/:entryId', writers, async (c) => {
  const res = await run(c.env.DB, 'DELETE FROM journal_entries WHERE id = ?', Number(c.req.param('entryId')));
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

/** A page photo: sent as base64 JSON, stored in R2 under the journal. */
app.post('/:id/photos', writers, async (c) => {
  const bucket = c.env.JOURNALS;
  if (!bucket) return c.json({ error: 'storage_not_configured' }, 503);
  const id = Number(c.req.param('id'));
  const journal = await first(c.env.DB, 'SELECT id FROM journals WHERE id = ?', id);
  if (!journal) bad('not_found', 404);
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  const page = b.page === undefined || b.page === null || b.page === '' ? null : Math.trunc(Number(b.page)) || null;
  const key = `journals/${id}/${crypto.randomUUID()}`;
  await bucket.put(key, bin, { httpMetadata: { contentType: m![1] } });
  const res = await run(
    c.env.DB,
    'INSERT INTO journal_photos (journal_id, page, name, key, mime, size) VALUES (?, ?, ?, ?, ?, ?)',
    id, page, text(b.name, 200), key, m![1], bin.length,
  );
  return c.json({ id: res.meta.last_row_id });
});

export default app;
