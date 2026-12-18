import { Hono } from 'hono';
import { bad, batch, first, run, type Env } from '../db';
import { entryById } from './entries';

const MAX_BYTES = 5 * 1024 * 1024;
const PART = 512 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

const app = new Hono<Env>();

/** Drivers add photos to their own entries; staff with a right over the record add to any. */
async function mayAttach(db: D1Database, user: Env['Variables']['user'], target: string, rid: number) {
  if (target === 'entry') {
    const e = await entryById(db, rid);
    if (!e) bad('not_found', 404);
    if (user.role === 'driver' ? e!.driver_id !== user.id : !user.caps.some((c) => c === 'approve' || c === 'issue' || c === 'corrections')) {
      bad('forbidden', 403);
    }
  } else if (target === 'receipt') {
    if (!user.caps.includes('receipts')) bad('forbidden', 403);
    if (!(await first(db, 'SELECT 1 FROM receipts WHERE id = ?', rid))) bad('not_found', 404);
  } else bad('not_found', 404);
}

app.post('/:target/:id', async (c) => {
  const target = c.req.param('target');
  const rid = Number(c.req.param('id'));
  await mayAttach(c.env.DB, c.get('user'), target, rid);
  const file = (await c.req.parseBody())['file'];
  if (!(file instanceof File)) return bad('required:file');
  const mime = TYPES.has(file.type) ? file.type : /\.(jpe?g)$/i.test(file.name) ? 'image/jpeg' : /\.png$/i.test(file.name) ? 'image/png' : '';
  if (!mime) bad('file_type');
  if (file.size === 0 || file.size > MAX_BYTES) bad('file_size');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const db = c.env.DB;
  const r = await run(db, 'INSERT INTO photos (target, target_id, mime, size, created_by) VALUES (?, ?, ?, ?, ?)', target, rid, mime, bytes.length, c.get('user').id);
  const pid = r.meta.last_row_id;
  const parts: D1PreparedStatement[] = [];
  for (let i = 0, seq = 0; i < bytes.length; i += PART, seq++) {
    parts.push(db.prepare('INSERT INTO photo_parts (photo_id, seq, data) VALUES (?, ?, ?)').bind(pid, seq, bytes.subarray(i, i + PART)));
  }
  await batch(db, parts);
  return c.json({ id: pid });
});

app.get('/of/:target/:id', async (c) => {
  const rows = await c.env.DB.prepare('SELECT id FROM photos WHERE target = ? AND target_id = ? ORDER BY id')
    .bind(c.req.param('target'), Number(c.req.param('id'))).all<{ id: number }>();
  return c.json(rows.results.map((r) => r.id));
});

app.get('/:id', async (c) => {
  const pid = Number(c.req.param('id'));
  const p = await first<{ mime: string; target: string; target_id: number }>(c.env.DB, 'SELECT mime, target, target_id FROM photos WHERE id = ?', pid);
  if (!p) bad('not_found', 404);
  const u = c.get('user');
  if (u.role === 'driver') {
    const e = p!.target === 'entry' ? await entryById(c.env.DB, p!.target_id) : null;
    if (!e || e.driver_id !== u.id) bad('forbidden', 403);
  }
  const parts = await c.env.DB.prepare('SELECT data FROM photo_parts WHERE photo_id = ? ORDER BY seq').bind(pid).all<{ data: ArrayBuffer | number[] }>();
  const chunks = parts.results.map((r) => new Uint8Array(r.data as ArrayBuffer));
  const out = new Uint8Array(chunks.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const ch of chunks) out.set(ch, (o += ch.length) - ch.length);
  return new Response(out, { headers: { 'content-type': p!.mime, 'cache-control': 'private, max-age=86400' } });
});

export default app;
