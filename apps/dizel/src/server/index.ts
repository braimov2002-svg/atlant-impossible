import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { sameOrigin, signedIn } from './auth';
import { omborLink } from './ombor';
import type { Env } from './db';
import auth from './routes/auth';
import settings from './routes/settings';
import corrections from './routes/corrections';
import counts from './routes/counts';
import entries from './routes/entries';
import imports from './routes/import';
import photos from './routes/photos';
import receipts from './routes/receipts';
import reports, { dashboard } from './routes/reports';
import petrol from './routes/petrol';
import refs from './routes/refs';
import users from './routes/users';

const app = new Hono<Env>().basePath('/api');

app.use(sameOrigin);
app.route('/auth', auth);

// Everything below needs a signed-in user.
app.use(signedIn);
app.use(omborLink);
app.route('/users', users);
app.route('/settings', settings);
app.route('/entries', entries);
app.route('/receipts', receipts);
app.route('/counts', counts);
app.route('/corrections', corrections);
app.route('/photos', photos);
app.route('/reports', reports);
app.route('/dashboard', dashboard);
app.route('/import', imports);
app.route('/', petrol);
app.route('/', refs);

app.notFound((c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: 'bad_json' }, 400);
  const msg = String((err as Error)?.message ?? err);
  // The database's free daily allowance is used up; it returns at midnight UTC.
  if (/exceeded|limit|quota/i.test(msg) && /D1|daily|row/i.test(msg)) return c.json({ error: 'quota' }, 503);
  console.error(err);
  return c.json({ error: 'server_error' }, 500);
});

export default app;
