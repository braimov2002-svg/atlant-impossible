import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { sameOrigin, signedIn } from './auth';
import { bad, type Env } from './db';
import auth from './routes/auth';
import contracts from './routes/contracts';
import expenses from './routes/expenses';
import invoices from './routes/invoices';
import dashboard from './routes/dashboard';
import files from './routes/files';
import imports from './routes/import';
import payments from './routes/payments';
import receipts from './routes/receipts';
import contractor from './routes/contractor';
import subcontractor from './routes/subcontractor';
import reports from './routes/reports';
import concrete from './routes/concrete';
import refs from './routes/refs';
import requests from './routes/requests';
import theme from './routes/theme';
import users from './routes/users';
import journals from './routes/journals';
import rentals from './routes/rentals';
import music from './routes/music';
import meals from './routes/meals';
import dieselExport from './routes/diesel-export';

const app = new Hono<Env>().basePath('/api');

app.use(sameOrigin);
app.route('/auth', auth);
// Дизел учун махфий токен билан ўқиш: сессия талаб қилинмайди.
app.route('/', dieselExport);

// Everything below needs a signed-in user.
app.use(signedIn);

/**
 * The ПТО role sees only the reports: object, subcontractor and contractor reports (their stock, movements, acts
 * and loads), the journal data for the journal reports, and its own theme. Everything else is refused, and so is
 * every write.
 */
const PTO_READS: RegExp[] = [
  /^\/(objects|dashboard\/badges)$/,
  /^\/reports\//,
  /^\/(subcontractor|contractor)\/(subcontractors|contractors|objects|stock|movements|acts|loads)(\/\d+)?$/,
  /^\/journals(\/\d+)?$/,
];
app.use(async (c, next) => {
  if (c.get('user')?.role === 'pto') {
    const path = new URL(c.req.url).pathname.replace(/^\/api/, '');
    const theme = c.req.method === 'PUT' && path === '/theme';
    const read = c.req.method === 'GET' && PTO_READS.some((r) => r.test(path));
    if (!theme && !read) bad('forbidden', 403);
  }
  await next();
});
app.route('/users', users);
app.route('/requests', requests);
app.route('/payments', payments);
app.route('/receipts', receipts);
app.route('/contractor', contractor);
app.route('/subcontractor', subcontractor);
app.route('/reports', reports);
app.route('/concrete', concrete);
app.route('/journals', journals);
app.route('/rentals', rentals);
app.route('/music', music);
app.route('/meals', meals);
app.route('/theme', theme);
app.route('/dashboard', dashboard);
app.route('/import', imports);
app.route('/contracts', contracts);
app.route('/expenses', expenses);
app.route('/invoices', invoices);
app.route('/', files);
app.route('/', refs);

app.notFound((c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: 'bad_json' }, 400);
  // The database's free daily allowance is used up; it returns at midnight UTC.
  if (/exceeded|limit|quota/i.test(String((err as Error)?.message ?? err)) && /D1|daily|row/i.test(String((err as Error)?.message ?? err))) {
    return c.json({ error: 'quota' }, 503);
  }
  console.error(err);
  return c.json({ error: 'server_error' }, 500);
});

export default app;
