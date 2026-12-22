import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { agreed, sameOrigin, signedIn } from './auth';
import { hourly } from './daily';
import type { Bindings, Env } from './db';
import { SECURITY } from './headers';
import { onEmail } from './inbox';
import admin from './routes/admin';
import applications from './routes/applications';
import auth from './routes/auth';
import catalog from './routes/catalog';
import documents from './routes/documents';
import favorites from './routes/favorites';
import letters from './routes/letters';
import messages from './routes/messages';
import notifications from './routes/notifications';
import profile from './routes/profile';
import requests, { staffRequests } from './routes/requests';
import staff from './routes/staff';
import universities, { staffUniversities } from './routes/universities';

export const app = new Hono<Env>().basePath('/api');

app.use(async (c, next) => {
  await next();
  for (const [k, v] of Object.entries(SECURITY)) if (!c.res.headers.has(k)) c.res.headers.set(k, v);
  // Answers are personal unless a route says otherwise.
  if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'private, no-store');
});
app.use(sameOrigin);

// Open to everyone: signing in, and the list of universities (GET /catalog).
app.route('/auth', auth);
app.route('/catalog', catalog);

// Everything below needs a signed-in user who has agreed to the privacy text.
app.use(signedIn, agreed);
app.route('/profile', profile);
app.route('/documents', documents);
app.route('/applications', applications);
app.route('/favorites', favorites);
app.route('/requests', requests);
app.route('/messages', messages);
app.route('/staff/requests', staffRequests);
app.route('/staff/universities', staffUniversities);
app.route('/staff', staff);
app.route('/admin', universities); // /admin/universities, /admin/catalog
app.route('/admin', admin);
app.route('/', letters);
app.route('/', notifications);

app.notFound((c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.res ?? c.json({ error: err.message }, err.status);
  const msg = String((err as Error)?.message ?? err);
  if (/maximum DB size/i.test(msg)) return c.json({ error: 'no_room' }, 503);
  // The database's free daily allowance is used up; it returns at midnight UTC.
  if (/exceeded|limit|quota/i.test(msg) && /D1|daily|row/i.test(msg)) return c.json({ error: 'quota' }, 503);
  console.error(err);
  return c.json({ error: 'server_error' }, 500);
});

export default {
  fetch: app.fetch,
  scheduled: (ctl, env, ctx) => ctx.waitUntil(hourly(env, new Date(ctl.scheduledTime))),
  email: (message, env) => onEmail(message, env),
} satisfies ExportedHandler<Bindings>;
