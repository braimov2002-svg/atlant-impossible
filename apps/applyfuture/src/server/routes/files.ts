// A file goes ahead of the form that uses it, piece by piece. When the line breaks, only the piece
// that was on its way is sent again; the form with its number may come twice; and no single request
// has much to do: on the free plan each has ten milliseconds.
import { Hono } from 'hono';
import { FILE_MAX, FILE_PART } from '../../shared/limits';
import { limit, lookedAfter } from '../access';
import { callerKey } from '../auth';
import { all, bad, first, paramId, type Ctx, type Env } from '../db';
import { beginFile, dropFiles, FREE, putPart, type FileRow } from '../files';

const app = new Hono<Env>();

/** What students may upload from one place in a day, in KB: accounts cost nothing, and a stranger with many of them would leave no room for the others. */
const MAX_DAY = 200 * 1024;
/** So large may the free database become with the papers of strangers. The rest is for our staff and whoever they look after. */
const MAX_STRANGERS = 360 * 1024 * 1024;

async function piece(c: Ctx) {
  // Too big for a piece: not even read.
  if (Number(c.req.header('content-length')) > FILE_PART) bad('file_big', 413);
  return new Uint8Array(await c.req.arrayBuffer());
}
/** The name comes as a header: an address with it would stand in logs, and names of files say who somebody is. */
function named(c: Ctx) {
  try {
    return decodeURIComponent(c.req.header('x-name') ?? '');
  } catch {
    return '';
  }
}

// The first piece. The file is the sender's own until a form says what it is for.
app.post('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const size = Number(c.req.header('x-size'));
  if (!Number.isSafeInteger(size) || size < 0) bad('bad_form');
  if (size > FILE_MAX) bad('file_big', 413);
  const head = await piece(c);
  await limit(db, `upload:${me.id}`, me.role === 'student' ? 60 : 600, 60);
  if (me.role === 'student' && !c.env.FILES) {
    if (c.get('size') > MAX_STRANGERS && !(await lookedAfter(c))) bad('no_room', 503);
    await limit(db, await callerKey(c, 'bytes'), MAX_DAY, 24 * 60, { by: Math.ceil(size / 1024), code: 'day_full' });
  }
  // What was given up on the way makes room for the next one.
  await dropFiles(c.env, await all<FileRow>(
    db, `SELECT id, parts, store FROM files f WHERE user_id = ?1 AND uploaded_by = ?1 AND created_at < datetime('now', '-3 hours') AND ${FREE}`, me.id,
  ));
  const f = await beginFile(c.env, { owner: me.id, by: me.id, name: named(c), size, head });
  try {
    await putPart(c.env, f, 0, head);
  } catch (err) {
    await dropFiles(c.env, [f]);
    throw err;
  }
  return c.json({ id: f.id });
});

app.put('/:id/:seq{[0-9]+}', async (c) => {
  const f = await first<FileRow>(
    c.env.DB, `SELECT id, user_id, name, mime, size, parts, store FROM files f WHERE id = ? AND uploaded_by = ? AND ${FREE}`, paramId(c), c.get('user').id,
  );
  if (!f) return bad('file_gone', 409);
  await putPart(c.env, f, Number(c.req.param('seq')), await piece(c));
  return c.json({ ok: true });
});

export default app;
