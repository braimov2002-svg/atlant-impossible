import { Hono } from 'hono';
import { only } from '../auth';
import { JOURNAL_KINDS, canReadJournal, canWriteJournal, isJournalKind, signerOf, type JournalField, type JournalKind } from '../../shared/journals';
import { all, bad, first, run, text, type Env } from '../db';
import { syncIncoming } from './concrete';
import { PHOTO_MODEL } from '../photo';
import { journalReadPrompt, parseJournalReadings } from '../journal_read';

const app = new Hono<Env>();
// Writing: warehouse, foreman, section head and project head (administrators always); which journal each may open is checked per kind.
const writers = only('warehouse', 'foreman', 'master', 'boss');
type Who = { get: (k: 'user') => { role: string; director?: number | boolean | null } };
const whoRole = (c: Who) => c.get('user').role;
const whoDirector = (c: Who) => !!c.get('user').director;
const forbid = (ok: boolean) => { if (!ok) bad('forbidden', 403); };
const mayRead = (c: Who, kind: string) => canReadJournal(whoRole(c), whoDirector(c), kind);
const mayWrite = (c: Who, kind: string) => canWriteJournal(whoRole(c), whoDirector(c), kind);

const MAX_PHOTO = 1_900_000; // bytes; photos live in a D1 row, which holds up to ~2 MB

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
  const rows = await all<{ kind: string }>(
    c.env.DB,
    `SELECT j.id, j.kind, j.number, j.object, j.created_at,
            (SELECT count(*) FROM journal_entries e WHERE e.journal_id = j.id) AS entries,
            (SELECT count(*) FROM journal_photos p WHERE p.journal_id = j.id) AS photos
       FROM journals j ORDER BY j.kind, j.number, j.id`,
  );
  return c.json(rows.filter((r) => mayRead(c, r.kind)));
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  if (!isJournalKind(b.kind)) bad('invalid:kind');
  forbid(mayWrite(c, b.kind));
  const res = await run(
    c.env.DB,
    'INSERT INTO journals (kind, number, object, created_by) VALUES (?, ?, ?, ?)',
    b.kind, text(b.number, 40), text(b.object, 200), c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

/** Attach an object: creates its four journals (one of each kind, number 1) unless they already exist. */
app.post('/attach', only('admin'), async (c) => {
  const b = await c.req.json();
  const objectId = Number(b.object_id);
  if (!Number.isInteger(objectId) || objectId <= 0) return bad('invalid:object');
  const obj = await first<{ name: string }>(c.env.DB, 'SELECT name FROM objects WHERE id = ?', objectId);
  if (!obj) return bad('not_found', 404);
  const kinds = Object.keys(JOURNAL_KINDS) as JournalKind[];
  let created = 0;
  for (const kind of kinds) {
    const res = await run(
      c.env.DB,
      `INSERT INTO journals (kind, number, object, created_by)
       SELECT ?, '1', ?, ? WHERE NOT EXISTS (SELECT 1 FROM journals WHERE kind = ? AND object = ?)`,
      kind, obj.name, c.get('user').id, kind, obj.name,
    );
    created += res.meta.changes ?? 0;
  }
  return c.json({ object: obj.name, created });
});

app.get('/photos/:id', async (c) => {
  const row = await first<{ mime: string; data: ArrayBuffer; kind: string }>(
    c.env.DB,
    'SELECT p.mime, p.data, j.kind FROM journal_photos p JOIN journals j ON j.id = p.journal_id WHERE p.id = ?',
    Number(c.req.param('id')),
  );
  if (!row || !row!.data) bad('not_found', 404);
  forbid(mayRead(c, row!.kind));
  return new Response(row!.data, { headers: { 'content-type': row!.mime, 'cache-control': 'private, max-age=3600' } });
});

app.delete('/photos/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const owner = await first<{ kind: string }>(
    c.env.DB, 'SELECT j.kind FROM journal_photos p JOIN journals j ON j.id = p.journal_id WHERE p.id = ?', id,
  );
  if (owner) forbid(mayWrite(c, owner.kind));
  const res = await run(c.env.DB, 'DELETE FROM journal_photos WHERE id = ?', id);
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.get('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ id: number; kind: string; number: string; object: string; created_at: string }>(
    c.env.DB, 'SELECT id, kind, number, object, created_at FROM journals WHERE id = ?', id,
  );
  if (!journal) bad('not_found', 404);
  forbid(mayRead(c, journal!.kind));
  // The incoming control journal takes every concrete delivery of its object: rows missing here are filled in on opening.
  if (journal!.kind === 'incoming_control') await syncIncoming(c.env.DB);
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
    // The entry date lives in its own column; the form and table read it from data.
    entries: entries.map((e) => ({ ...e, data: { ...JSON.parse(e.data), date: e.date } })),
    photos,
  });
});

app.put('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const owner = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (owner) forbid(mayWrite(c, owner.kind));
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
  const owner = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (owner) forbid(mayWrite(c, owner.kind));
  const res = await run(c.env.DB, 'DELETE FROM journals WHERE id = ?', id);
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.post('/:id/entries', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (!journal) bad('not_found', 404);
  forbid(mayWrite(c, journal!.kind));
  const b = await c.req.json();
  const data = cleanData(journal!.kind as JournalKind, b.data);
  // Whoever writes the entry signs it, unless a signature was typed.
  if (!data.signer) data.signer = signerOf(c.get('user').name) || null;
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
  forbid(mayWrite(c, row!.kind));
  const b = await c.req.json();
  const data: Record<string, string | number | null> = cleanData(row!.kind as JournalKind, b.data);
  // A row made from a concrete delivery keeps its link, so the sync does not write it a second time.
  const prev = await first<{ data: string }>(c.env.DB, 'SELECT data FROM journal_entries WHERE id = ?', entryId);
  const link = prev ? JSON.parse(prev.data).concrete_id : undefined;
  if (typeof link === 'number') data.concrete_id = link;
  if (!data.signer) data.signer = signerOf(c.get('user').name) || null;
  await run(c.env.DB, 'UPDATE journal_entries SET date = ?, data = ? WHERE id = ?', entryDate(data), JSON.stringify(data), entryId);
  return c.json({ ok: true });
});

app.delete('/entries/:entryId', writers, async (c) => {
  const entryId = Number(c.req.param('entryId'));
  const owner = await first<{ kind: string }>(
    c.env.DB, 'SELECT j.kind FROM journal_entries e JOIN journals j ON j.id = e.journal_id WHERE e.id = ?', entryId,
  );
  if (owner) forbid(mayWrite(c, owner.kind));
  const res = await run(c.env.DB, 'DELETE FROM journal_entries WHERE id = ?', entryId);
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

/** A page photo: sent as base64 JSON, stored in D1 next to the journal (no separate bucket needed). */
app.post('/:id/photos', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (!journal) bad('not_found', 404);
  forbid(mayWrite(c, journal!.kind));
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  // Content hash: the same photo sent twice is not stored again.
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bin));
  const hash = Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('');
  const dup = await first<{ id: number }>(c.env.DB, 'SELECT id FROM journal_photos WHERE journal_id = ? AND key = ?', id, hash);
  if (dup) return c.json({ id: dup.id, duplicate: true });
  const page = b.page === undefined || b.page === null || b.page === '' ? null : Math.trunc(Number(b.page)) || null;
  const res = await c.env.DB.prepare(
    'INSERT INTO journal_photos (journal_id, page, name, key, mime, size, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, page, text(b.name, 200), hash, m![1], bin.length, bin).run();
  return c.json({ id: res.meta.last_row_id, duplicate: false });
});

/**
 * Reads one photo of a paper journal page with the vision model and writes it as an entry:
 * the date and the fields come from the paper, the photo is kept next to the entry.
 */
app.post('/:id/photos/read', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const journal = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM journals WHERE id = ?', id);
  if (!journal) bad('not_found', 404);
  forbid(mayWrite(c, journal!.kind));
  const kind = journal!.kind as JournalKind;
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: journalReadPrompt(kind) },
        { type: 'image_url', image_url: { url: b.data } },
      ],
    }],
    max_tokens: 1500,
  });
  const answer: string = typeof ai?.response === 'string' ? ai.response : '';
  const rows = parseJournalReadings(answer, kind);
  if (rows.length === 0) bad('unreadable', 400);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bin));
  const hash = Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('');
  const page = b.page === undefined || b.page === null || b.page === '' ? null : Math.trunc(Number(b.page)) || null;
  const entryIds: number[] = [];
  let firstDate: string | null = null;
  for (const row of rows) {
    const data = cleanData(kind, row);
    if (!data.signer) data.signer = signerOf(c.get('user').name) || null;
    const date = entryDate(data);
    firstDate = firstDate ?? date;
    const res = await run(
      c.env.DB,
      'INSERT INTO journal_entries (journal_id, page, date, data, created_by) VALUES (?, ?, ?, ?, ?)',
      id, page, date, JSON.stringify(data), c.get('user').id,
    );
    entryIds.push(res.meta.last_row_id);
  }
  const photo = await c.env.DB.prepare(
    'INSERT INTO journal_photos (journal_id, page, name, key, mime, size, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, page, text(b.name, 200), hash, m![1], bin.length, bin).run();
  return c.json({ entry_ids: entryIds, photo_id: photo.meta.last_row_id, date: firstDate, rows: rows.length });
});

export default app;
