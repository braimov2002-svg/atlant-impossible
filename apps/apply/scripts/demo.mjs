// The whole app on this computer, filled with invented people: for trying things out
// and for screenshots.
//   node apps/apply/scripts/demo.mjs [--port 8787] [--web 5173] [--dir <folder>] [--fresh] [--empty]
// --port  the server's port;  --web  also starts the pages with live reload on this port
// --dir   where the data live (default .wrangler/demo-<port>);  --fresh  starts anew
// --empty only the admin and the catalog, no students
// Ctrl+C stops everything. Every person gets the password below.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const has = (name) => args.includes(`--${name}`);
const PORT = Number(opt('port', 8787));
const WEB = opt('web') && Number(opt('web'));
const DIR = resolve(opt('dir', join(root, `.wrangler/demo-${PORT}`)));
const API = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'namuna-parol';

const run = (cmd, a, o = {}) => {
  const r = spawnSync(cmd, a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, ...o });
  if (r.status !== 0) throw new Error(`${cmd} ${a.join(' ')}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
};
const wrangler = (...a) => run('npx', ['wrangler', ...a, '--config', join(DIR, 'wrangler.json')]);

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
config.vars = { FILE_KEY: Buffer.from('atlant-apply-namuna-kaliti-32bay').toString('base64'), SETUP_CODE: 'namuna' };
writeFileSync(join(DIR, 'wrangler.json'), JSON.stringify(config, null, 2));
const state = ['--persist-to', join(DIR, 'state')];
const sql = (text) => {
  const file = join(DIR, 'run.sql');
  writeFileSync(file, text);
  wrangler('d1', 'execute', 'apply', '--local', ...state, '--yes', '--file', file);
};
wrangler('d1', 'migrations', 'apply', 'apply', '--local', ...state);
sql(run('node', ['scripts/seed-catalog.mjs', '--skip-bad']));

const children = [];
const start = (cmd, a, env = {}) => {
  const p = spawn(cmd, a, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', ...env }, detached: true });
  const log = join(DIR, `${a[0]}.log`);
  writeFileSync(log, '');
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => writeFileSync(log, d, { flag: 'a' }));
  children.push(p);
  return log;
};
const stop = () => {
  for (const p of children) {
    try {
      process.kill(-p.pid);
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

const log = start('npx', ['wrangler', 'dev', '--config', join(DIR, 'wrangler.json'), '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 1000), ...state]);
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
  return async (method, path, body) => {
    const form = body instanceof FormData;
    const res = await fetch(`${API}/api${path}`, {
      method, redirect: 'manual',
      headers: { origin: API, ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(form || !body ? {} : { 'content-type': 'application/json' }) },
      body: form ? body : body && JSON.stringify(body),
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

/** A real one-page PDF that says what it is. */
function pdf(title, name) {
  const esc = (s) => s.replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '\\$&');
  const text = `BT /F1 22 Tf 60 760 Td (${esc(title)}) Tj /F1 13 Tf 0 -36 Td (${esc(name)}) Tj 0 -22 Td (Namuna hujjat, haqiqiy emas) Tj ET 60 700 475 2 re f`;
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => {
    const pos = out.length;
    out += `${i + 1} 0 obj\n${p}\nendobj\n`;
    return pos;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new File([out], `${title.toLowerCase().replace(/\W+/g, '-')}.pdf`, { type: 'application/pdf' });
}
const photo = () => new File([readFileSync(join(root, 'public/icon-512.png'))], 'rasm.png', { type: 'image/png' });
const send = (who, fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return who('POST', '/documents', f);
};

const made = existsSync(join(DIR, 'people.json')) ? JSON.parse(readFileSync(join(DIR, 'people.json'), 'utf8')) : await fill();

async function fill() {
  const admin = browser('admin');
  await admin('POST', '/auth/setup', { code: 'namuna', name: 'Aziza Rahimova', email: 'admin@example.com', password: PASSWORD, lang: 'uz' });
  await admin('PUT', '/admin/settings', { org: { name: 'Namuna Study', phone: '+998901112233', telegram: 'namuna_study', email: 'info@example.com', address: "Toshkent, Navoiy ko'chasi 1", hours: 'Dushanba–shanba, 9:00–18:00' } });
  const people = { password: PASSWORD, admin: 'admin@example.com' };
  const save = () => (writeFileSync(join(DIR, 'people.json'), JSON.stringify(people)), people);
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
  const { universities } = await admin('GET', '/catalog');
  const today = new Date().toISOString().slice(0, 10);
  const open = (p) => p.intakes.some((n) => (n.close ? n.close > today : `${n.term}-01` > today));
  /** Universities with an open programme of this level, Korean ones first. */
  const pick = (level) =>
    universities.flatMap((u) => u.programs.filter((p) => p.level === level && open(p)).slice(0, 1).map((p) => ({ university_id: u.id, program_code: p.code, country: u.country }))).sort((a, b) => (a.country === 'KR' ? 0 : 1) - (b.country === 'KR' ? 0 : 1));
  const profile = (surname, given, over = {}) => ({
    person: {
      surname, given, native_name: '', birth_date: '2008-04-12', gender: 'f', birth_place: 'TASHKENT', passport_no: 'FA1234567', passport_issued: '2024-02-01', passport_expires: '2034-01-31',
      phone: '+998901234567', telegram: 'namuna', region: 'Toshkent shahri', address: 'Tashkent, Chilonzor 5, 12',
    },
    family: { father_name: `${surname.replace(/A$/, '')} ALISHER`, father_job: 'Muhandis', mother_name: `${surname} NODIRA`, mother_job: "O'qituvchi", father_phone: '+998901234568', mother_phone: '', sponsor: 'parents' },
    school: { name: 'School No. 17', city: 'Tashkent', end_year: 2026, years: 11, finished: true, grade: 4.6, scale: '5' },
    certs: [{ test: 'ielts', score: 6.5, date: '2026-10-10', number: '26UZ001234' }],
    goals: { level: 'bachelor', countries: ['KR'], fields: ['it', 'business'], teach: ['en'], budget: 6000, term: '' },
    ...over,
  });
  /** Puts in every document the application still lacks. */
  const hands = async (who, id, name) => {
    const { items } = await who('GET', `/applications/${id}`);
    for (const i of items) {
      if (i.staff || i.later || !i.required || !['missing', 'expired'].includes(i.state)) continue;
      await send(who, { type: i.type, part: i.part, ...(i.langs ? { lang: i.langs[0] } : {}), file: i.type === 'photo' ? photo() : pdf(`${i.type.replaceAll('_', ' ')}${i.part === 'main' ? '' : ` (${i.part})`}`, name) });
    }
  };
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const STEPS = {
    submitted: [], preparing: ['preparing'], sent: ['preparing', 'sent'], review: ['preparing', 'sent', 'review'],
    fix: ['fix'], interview: ['preparing', 'sent', 'review', 'interview'], accepted: ['preparing', 'sent', 'review', 'accepted'], rejected: ['preparing', 'sent', 'review', 'rejected'], waitlist: ['preparing', 'sent', 'review', 'waitlist'],
  };
  const MORE = {
    preparing: {}, sent: { number: '2027-08412', portal_url: 'https://example.edu/apply', portal_login: 'namuna', portal_password: 'maxfiy-parol', expected_on: day(45) }, review: {},
    interview: { interview_at: `${day(6)} 05:00:00`, interview_place: 'https://example.com/zoom' }, accepted: { offer_until: day(12) }, waitlist: {},
    rejected: { note: "Bu mavsumda joylar tugagan. Kuzgi qabulga qayta topshirsa bo'ladi." }, fix: { note: "Attestat ilovasi o'qilmayapti: yangi, tiniq skan yuklang." },
  };
  /** An application brought to `status` by the staff, the way it really goes. */
  const applies = async (who, name, where, status) => {
    const { id } = await who('POST', '/applications', { university_id: where.university_id, program_code: where.program_code });
    if (status === 'draft') return id;
    await hands(who, id, name);
    const { blocks } = await who('GET', `/applications/${id}`);
    if (blocks.length) return console.log(`  ${name}: ${where.program_code} stays a draft (${blocks})`), id;
    await who('POST', `/applications/${id}/submit`);
    for (const s of STEPS[status]) await staff('POST', `/applications/${id}/status`, { status: s, ...MORE[s] });
    return id;
  };

  const all = pick('bachelor');
  // Has everything and is somewhere on every part of the way.
  const malika = await registers('talaba@example.com', 'Malika Karimova');
  people.student = 'talaba@example.com';
  await malika('PATCH', '/profile', profile('KARIMOVA', 'MALIKA'));
  for (const [i, s] of ['review', 'accepted', 'fix', 'submitted', 'draft'].entries()) if (all[i]) await applies(malika, 'Malika Karimova', all[i], s);
  for (const u of all.slice(5, 8)) await malika('PUT', `/favorites/${u.university_id}`);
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
  const REST = [['Sardor Nazarov', 'preparing'], ['Kamola Ergasheva', 'submitted'], ['Otabek Rustamov', 'interview'], ['Zarina Hamidova', 'waitlist'], ['Farrux Qodirov', 'rejected'], ['Laylo Mirzayeva', 'accepted']];
  for (const [i, [name, status]] of REST.entries()) {
    const [given, surname] = name.toUpperCase().split(' ');
    const b = await registers(`${given.toLowerCase()}@example.com`, name);
    await b('PATCH', '/profile', profile(surname, given));
    if (all.length) await applies(b, name, all[(i * 3 + 1) % all.length], status);
  }
  // Everything has happened in the last minute; spread it over the past weeks.
  sql(`UPDATE events SET created_at = datetime(created_at, '-' || ((SELECT count(*) FROM events e WHERE e.application_id = events.application_id AND e.id > events.id) * 6 + 1) || ' days');
UPDATE applications SET created_at = coalesce((SELECT min(e.created_at) FROM events e WHERE e.application_id = applications.id), created_at);`);
  return save();
}

let web = '';
if (WEB) {
  start('npx', ['vite', '--port', String(WEB), '--strictPort', '--host', '127.0.0.1'], { API });
  web = `http://127.0.0.1:${WEB}`;
  await ready(web);
}
console.log(`READY\nserver ${API}${web && `\npages  ${web}`}`);
for (const [k, v] of Object.entries(made)) console.log(`${k.padEnd(15)} ${v}`);
