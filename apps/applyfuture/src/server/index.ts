import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { FILE_MAX } from '../shared/limits';
import { agreed, phoneApp, sameOrigin, signedIn } from './auth';
import { hourly } from './daily';
import { bad, type Bindings, type Env } from './db';
import { SECURITY } from './headers';
import { onEmail } from './inbox';
import { withKeys } from './keys';
import admin from './routes/admin';
import applications from './routes/applications';
import auth from './routes/auth';
import catalog from './routes/catalog';
import data from './routes/data';
import documents from './routes/documents';
import favorites from './routes/favorites';
import files from './routes/files';
import letters from './routes/letters';
import messages from './routes/messages';
import notifications from './routes/notifications';
import profile from './routes/profile';
import requests, { staffRequests } from './routes/requests';
import staff from './routes/staff';

export const app = new Hono<Env>().basePath('/api');

app.use(async (c, next) => {
  await next();
  for (const [k, v] of Object.entries(SECURITY)) if (!c.res.headers.has(k)) c.res.headers.set(k, v);
  // Answers are personal unless a route says otherwise.
  if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'private, no-store');
});
app.use(phoneApp, sameOrigin);
// A Worker has 128 MB for everybody it answers at the time, and Cloudflare lets 100 through.
app.use(bodyLimit({ maxSize: FILE_MAX, onError: () => bad('file_big', 413) }));
// Only these say whether mail and Google are there, or use them at once; `deliver` asks for itself, in the background.
app.use('/auth/*', async (c, next) => {
  c.env = await withKeys(c.env);
  await next();
});
app.use('/admin/*', async (c, next) => {
  // The admin sees at once what they have just connected or taken off.
  c.env = await withKeys(c.env, true);
  await next();
});

// Open to everyone: signing in, and the catalog (/catalog/notify asks for a student itself).
app.route('/auth', auth);
app.route('/catalog', catalog);

// Everything below needs a signed-in user who has agreed to the privacy text.
app.use(signedIn, agreed);
app.route('/profile', profile);
app.route('/files', files);
app.route('/documents', documents);
app.route('/applications', applications);
app.route('/favorites', favorites);
app.route('/requests', requests);
app.route('/messages', messages);
app.route('/staff/requests', staffRequests);
app.route('/data', data);
app.route('/staff', staff);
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
  // Files sent from another app are taken by public/sw.js. Before the app was ever opened it is not there: the documents page then asks for them.
  fetch: (request, env, ctx) => (new URL(request.url).pathname === '/share' ? Response.redirect(new URL('/docs?shared=1', request.url).href, 303) : app.fetch(request, env, ctx)),
  scheduled: (ctl, env, ctx) => ctx.waitUntil(withKeys(env).then((all) => hourly(all, new Date(ctl.scheduledTime)))),
  email: async (message, env) => onEmail(message, await withKeys(env)),
} satisfies ExportedHandler<Bindings>;
