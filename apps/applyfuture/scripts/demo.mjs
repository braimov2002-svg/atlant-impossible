// The whole app on this computer, filled with invented people: for trying things out
// and for screenshots.
//   node apps/applyfuture/scripts/demo.mjs [--port 8787] [--web 5173] [--dir <folder>] [--fresh] [--many] [--empty]
// --port  the server's port;  --web  also starts the pages with live reload on this port
// --dir   where the data live (default .wrangler/demo-<port>);  --fresh  starts anew
// --still  the pages change only when they are opened anew, not while somebody (or a test) is using them
// --many  twenty more invented institutions;  --empty  only the admin and the catalog, no students
// Ctrl+C stops everything. Every person gets the password below.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { movedFile } from './calendar.mjs';
import { demoFiles, enters, manyFiles, opens } from './invent.mjs';
import { hands, openPlaces, profileOf as profile } from './people.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const has = (name) => args.includes(`--${name}`);
const PORT = Number(opt('port', 8787));
const WEB = opt('web') && Number(opt('web'));
const DIR = resolve(opt('dir', join(root, `.wrangler/demo-${PORT}`)));
const API = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'namuna-parol';

// Whoever has the port already would answer in our place: it would look as if this one were running.
for (const port of [PORT, WEB].filter(Boolean)) {
  const taken = await new Promise((is) => connect(port, '127.0.0.1').on('connect', () => is(true)).on('error', () => is(false)));
  if (!taken) continue;
  console.error(`Port ${port} is already in use: the demo runs in another window, or another program has it.`);
  process.exit(1);
}

/** The program of a package, started with this Node itself: Windows cannot start npx from here. */
const program = (name) => {
  const at = createRequire(import.meta.url).resolve(`${name}/package.json`);
  return join(dirname(at), JSON.parse(readFileSync(at, 'utf8')).bin[name]);
};
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const wrangler = (...a) => {
  const r = spawnSync(process.execPath, [program('wrangler'), ...a, '--config', join(DIR, 'wrangler.json')], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env });
  if (r.status !== 0) throw new Error(`wrangler ${a.join(' ')}\n${r.stdout}\n${r.stderr}`);
};

// --- the server ------------------------------------------------------------

if (has('fresh')) rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
const config = JSON.parse(readFileSync(join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
delete config.$schema;
// The pages come from vite; without this the server would insist on a built site.
delete config.assets;
config.main = join(root, 'src/server/index.ts');
config.d1_databases[0].migrations_dir = join(root, 'migrations');
// Known to everyone: never use these anywhere but here.
config.vars = { FILE_KEY: Buffer.from('applyfuture-namuna-kaliti-32bayt').toString('base64'), SETUP_CODE: 'namuna' };
writeFileSync(join(DIR, 'wrangler.json'), JSON.stringify(config, null, 2));
const state = ['--persist-to', join(DIR, 'state')];
const sql = (text) => {
  const file = join(DIR, 'run.sql');
  writeFileSync(file, text);
  wrangler('d1', 'execute', 'applyfuture', '--local', ...state, '--yes', '--file', file);
};
wrangler('d1', 'migrations', 'apply', 'applyfuture', '--local', ...state);

const WINDOWS = process.platform === 'win32';
const children = [];
const start = (name, a, more = {}) => {
  // In a group of its own, it can be stopped with everything it has started itself. On Windows that would open another window.
  const p = spawn(process.execPath, [program(name), ...a], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, CLOUDFLARE_CF_FETCH_ENABLED: 'false', ...more }, detached: !WINDOWS });
  const log = join(DIR, `${name}.log`);
  writeFileSync(log, '');
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => writeFileSync(log, d, { flag: 'a' }));
  children.push(p);
  return log;
};
const stop = () => {
  for (const p of children) {
    try {
      WINDOWS ? spawnSync('taskkill', ['/pid', `${p.pid}`, '/T', '/F']) : process.kill(-p.pid);
    } catch {
      // Already gone.
    }
  }
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('uncaughtException', (err) => {
  console.error(err);
  stop();
});

const log = start('wrangler', ['dev', '--config', join(DIR, 'wrangler.json'), '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 1000), ...state]);
const ready = async (url) => {
  for (let i = 0; i < 120; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} does not answer:\n${readFileSync(log, 'utf8').slice(-3000)}`);
};
await ready(`${API}/api/auth/state`);

// --- people ----------------------------------------------------------------

/** A browser: remembers its cookies. */
function browser(name) {
  const jar = new Map();
  return async (method, path, body, headers = { 'content-type': 'application/json' }) => {
    const res = await fetch(`${API}/api${path}`, {
      method, redirect: 'manual',
      headers: { origin: API, ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(body && headers) },
      body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body),
    });
    for (const line of res.headers.getSetCookie()) {
      const [k, v] = line.split(';')[0].split(/=(.*)/);
      v ? jar.set(k, v) : jar.delete(k);
    }
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${name}: ${method} ${path} → ${res.status} ${JSON.stringify(out)}`);
    return out;
  };
}

const made = existsSync(join(DIR, 'people.json')) ? JSON.parse(readFileSync(join(DIR, 'people.json'), 'utf8')) : await fill();

async function fill() {
  const admin = browser('admin');
  await admin('POST', '/auth/setup', { code: 'namuna', name: 'Aziza Rahimova', email: 'admin@example.com', password: PASSWORD, lang: 'uz' });
  await admin('PUT', '/admin/settings', { org: { name: 'Namuna Study', phone: '+998901112233', telegram: 'namuna_study', email: 'info@example.com', address: "Toshkent, Navoiy ko'chasi 1", hours: { days: [1, 2, 3, 4, 5, 6], from: '09:00', to: '18:00' } } });
  const people = { password: PASSWORD, admin: 'admin@example.com' };
  const save = () => (writeFileSync(join(DIR, 'people.json'), JSON.stringify(people)), people);
  await opens(admin);
  // Not all of it is confirmed: something is left for whoever tries the data desk.
  const waits = (f) => f.table === 'language_routes' && f.row.kind === 'interview';
  for (const f of demoFiles()) await enters(admin, movedFile(f), { leave: f.slug === 'demo-haedong' ? waits : undefined });
  if (has('many')) for (const f of manyFiles()) await enters(admin, movedFile(f));
  if (has('empty')) return save();

  const joins = async (email, name, role) => {
    const { link } = await admin('POST', '/admin/team', { name, email, role });
    const b = browser(email);
    await b('POST', '/auth/reset', { token: link.split('/reset/')[1], password: PASSWORD });
    return b;
  };
  const staff = await joins('xodim@example.com', 'Jasur Toshmatov', 'staff');
  await joins('xodim2@example.com', 'Nigora Saidova', 'staff');
  people.staff = 'xodim@example.com';

  const registers = async (email, name) => {
    const b = browser(email);
    await b('POST', '/auth/register', { email, password: PASSWORD, name, lang: 'uz', consent: true });
    return b;
  };
  const universities = (await Promise.all(['KR', 'DE', 'IT'].map((k) => admin('GET', `/catalog/${k}`)))).flatMap((x) => x.universities);
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const STEPS = {
    submitted: [], preparing: ['preparing'], sent: ['preparing', 'sent'], review: ['preparing', 'sent', 'review'],
    fix: ['fix'], interview: ['preparing', 'sent', 'review', 'interview'], accepted: ['preparing', 'sent', 'review', 'accepted'], rejected: ['preparing', 'sent', 'review', 'rejected'], waitlist: ['preparing', 'sent', 'review', 'waitlist'],
  };
  const MORE = {
    preparing: {}, sent: { number: '2027-08412', expected_on: day(45) }, review: {},
    interview: { interview_at: `${day(6)} 05:00:00`, interview_place: 'https://example.com/zoom' }, accepted: { offer_until: day(12) }, waitlist: {},
    rejected: { note: "Bu mavsumda joylar tugagan. Kuzgi qabulga qayta topshirsa bo'ladi." }, fix: { note: "Attestat ilovasi o'qilmayapti: yangi, tiniq skan yuklang." },
  };
  /** An application brought to `status` the way it really goes: our staff check it; then they submit it to a partner, elsewhere the student does and marks what comes back. */
  const applies = async (who, name, where, status) => {
    const { id } = await who('POST', '/applications', { university_id: where.university_id, program_code: where.program_code });
    if (status === 'draft') return id;
    await hands(who, id, name);
    const { blocks } = await who('GET', `/applications/${id}`);
    if (blocks.length) return console.log(`  ${name}: ${where.program_code} stays a draft (${blocks})`), id;
    await who('POST', `/applications/${id}/submit`);
    if (STEPS[status][0] === 'preparing') {
      const { items } = await staff('GET', `/applications/${id}`);
      for (const doc of new Set(items.filter((i) => i.state === 'uploaded').map((i) => i.doc_id))) await staff('POST', `/documents/${doc}/review`, { status: 'verified' });
    }
    let from = 'submitted';
    for (const to of STEPS[status]) {
      if (where.by === 'student' && from !== 'submitted') await who('POST', `/applications/${id}/mark`, { from, to, ...MORE[to] });
      else await staff('POST', `/applications/${id}/status`, { status: to, ...MORE[to] });
      from = to;
    }
    return id;
  };

  const [own, ours] = ['student', 'us'].map((by) => openPlaces(universities, 'bachelor', by).map((x) => ({ ...x, by })));
  // Has everything and is somewhere on every part of the way, on both ways.
  const malika = await registers('talaba@example.com', 'Malika Karimova');
  people.student = 'talaba@example.com';
  await malika('PATCH', '/profile', profile('KARIMOVA', 'MALIKA'));
  for (const [i, s] of ['preparing', 'accepted', 'preparing', 'interview', 'draft', 'submitted'].entries()) if (own[i]) await applies(malika, 'Malika Karimova', own[i], s);
  for (const [i, s] of ['review', 'fix'].entries()) if (ours[i]) await applies(malika, 'Malika Karimova', ours[i], s);
  for (const u of own.slice(6, 9)) await malika('PUT', `/favorites/${u.university_id}`);
  await malika('POST', '/requests', { name: 'Dongseo University', country: 'KR', note: 'Dizayn yo‘nalishi bormi?' });
  await malika('POST', '/messages', { body: 'Assalomu alaykum! Apostilni qayerda qo‘ydirsam bo‘ladi?' });
  const { students } = await staff('GET', '/staff/students');
  await staff('POST', '/messages', { student_id: students.find((s) => s.name === 'Malika Karimova').id, body: 'Vaalaykum assalom! Eng qulayi — Davlat xizmatlari markazi, my.gov.uz orqali ham ariza berish mumkin.' });

  // Has just signed up: everything is empty.
  await registers('yangi@example.com', 'Bekzod Aliyev');
  people.new_student = 'yangi@example.com';
  // Has a profile but no certificate, and no papers yet.
  const dilnoza = await registers('sertifikatsiz@example.com', 'Dilnoza Yusupova');
  people.no_certificate = 'sertifikatsiz@example.com';
  await dilnoza('PATCH', '/profile', profile('YUSUPOVA', 'DILNOZA', { certs: [], no_certs: true, family: { father_name: '', mother_name: '' } }));
  // The rest fill the staff's lists.
  const REST = [
    ['Sardor Nazarov', 'preparing', ours], ['Kamola Ergasheva', 'submitted', own], ['Otabek Rustamov', 'interview', ours], ['Zarina Hamidova', 'waitlist', own],
    ['Farrux Qodirov', 'rejected', own], ['Laylo Mirzayeva', 'accepted', ours], ['Jamshid Umarov', 'sent', own],
  ];
  for (const [i, [name, status, places]] of REST.entries()) {
    const [given, surname] = name.toUpperCase().split(' ');
    const b = await registers(`${given.toLowerCase()}@example.com`, name);
    await b('PATCH', '/profile', profile(surname, given));
    if (places.length) await applies(b, name, places[(i * 3 + 1) % places.length], status);
  }
  // Everything has happened in the last minute; spread it over the past weeks.
  sql(`UPDATE events SET created_at = datetime(created_at, '-' || ((SELECT count(*) FROM events e WHERE e.application_id = events.application_id AND e.id > events.id) * 6 + 1) || ' days');
UPDATE applications SET created_at = coalesce((SELECT min(e.created_at) FROM events e WHERE e.application_id = applications.id), created_at),
  sent_at = (SELECT max(e.created_at) FROM events e WHERE e.application_id = applications.id AND e.status = 'sent');`);
  return save();
}

let web = '';
if (WEB) {
  start('vite', ['--port', String(WEB), '--strictPort', '--host', '127.0.0.1'], { API, ...(has('still') ? { STILL: '1' } : {}) });
  web = `http://127.0.0.1:${WEB}`;
  await ready(web);
}
console.log(`READY\nserver ${API}${web && `\npages  ${web}`}`);
for (const [k, v] of Object.entries(made)) console.log(`${k.padEnd(15)} ${v}`);
