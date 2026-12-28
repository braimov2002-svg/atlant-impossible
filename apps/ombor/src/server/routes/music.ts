import { Hono } from 'hono';
import { only } from '../auth';
import { bad, first, run, text, type Env } from '../db';

const app = new Hono<Env>();
const admins = only('boss');
const MAX_AUDIO = 25_000_000; // bytes; large files go to R2, small ones stay in the row when R2 is off
const MAX_DB_AUDIO = 1_900_000; // when R2 is not bound, the file stays in the row
const MIMES = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/flac'];

/** Whether the background music is on the system, and where it comes from. */
app.get('/', async (c) => {
  const row = await first<{ name: string; mime: string; url: string; has: number }>(
    c.env.DB, "SELECT name, mime, url, (data IS NOT NULL OR storage = 'r2') AS has FROM music WHERE id = 1",
  );
  return c.json({ name: row?.name ?? '', has_file: !!row?.has, url: row?.url ?? '', file_url: row?.has ? '/api/music/file' : '' });
});

app.get('/file', async (c) => {
  const row = await first<{ mime: string; data: ArrayBuffer | null; storage: string }>(
    c.env.DB, 'SELECT mime, data, storage FROM music WHERE id = 1',
  );
  if (!row) bad('not_found', 404);
  if (row!.storage === 'r2') {
    const obj = c.env.MUSIC ? await c.env.MUSIC.get('music') : null;
    if (!obj) bad('not_found', 404);
    return new Response(obj!.body, { headers: { 'content-type': row!.mime, 'cache-control': 'private, max-age=3600' } });
  }
  if (!row!.data) bad('not_found', 404);
  return new Response(row!.data, { headers: { 'content-type': row!.mime, 'cache-control': 'private, max-age=3600' } });
});

/** Sets the music: an uploaded file (data URL) or an external https link. Only one of them is kept. */
app.put('/', admins, async (c) => {
  const b = await c.req.json();
  if (typeof b.url === 'string' && b.url.trim()) {
    const url = b.url.trim();
    if (!/^https:\/\//.test(url)) bad('invalid:url');
    if (c.env.MUSIC) await c.env.MUSIC.delete('music');
    await run(c.env.DB, "UPDATE music SET url = ?, data = NULL, mime = '', name = '', storage = 'db', size = 0, updated_at = datetime('now') WHERE id = 1", url.slice(0, 500));
    return c.json({ ok: true });
  }
  const m = typeof b.data === 'string' ? /^data:(audio\/[a-z0-9.+-]+);base64,(.+)$/i.exec(b.data) : null;
  if (!m || !MIMES.includes(m![1].toLowerCase())) bad('invalid:audio');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_AUDIO) bad('audio_too_large');
  const name = text(b.name, 200);
  const mime = m![1].toLowerCase();
  if (c.env.MUSIC) {
    await c.env.MUSIC.put('music', bin, { httpMetadata: { contentType: mime } });
    await run(c.env.DB, "UPDATE music SET name = ?, mime = ?, data = NULL, url = '', storage = 'r2', size = ?, updated_at = datetime('now') WHERE id = 1", name, mime, bin.length);
  } else {
    if (bin.length > MAX_DB_AUDIO) bad('audio_too_large');
    await c.env.DB.prepare(
      "UPDATE music SET name = ?, mime = ?, data = ?, url = '', storage = 'db', size = ?, updated_at = datetime('now') WHERE id = 1",
    ).bind(name, mime, bin, bin.length).run();
  }
  return c.json({ ok: true });
});

app.delete('/', admins, async (c) => {
  if (c.env.MUSIC) await c.env.MUSIC.delete('music');
  await run(c.env.DB, "UPDATE music SET name = '', mime = '', data = NULL, url = '', storage = 'db', size = 0, updated_at = datetime('now') WHERE id = 1");
  return c.json({ ok: true });
});

export default app;
