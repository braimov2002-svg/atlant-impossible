// End-to-end check of the built site: node apps/dizel/test/smoke.mjs
// Builds, runs `wrangler dev` on an empty local database, creates the first
// account in the browser, adds a machine and a driver, then signs in as the
// driver on a phone-sized screen and saves a day's entry.
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// A browser already on the machine, when there is one (the cloud sessions have it here).
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 8799;
const site = `http://127.0.0.1:${port}`;
const state = mkdtempSync(join(tmpdir(), 'dizel-smoke-'));
const shots = process.env.SMOKE_SHOTS; // a folder: save screenshots there too

const sh = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });
sh('npx vite build --logLevel warn');
sh(`npx wrangler d1 migrations apply dizel --local --persist-to ${state}`);

const server = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', state], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
});
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

async function ready() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${site}/api/auth/state`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`wrangler dev did not start:\n${log}`);
}

const ok = (cond, what) => {
  if (!cond) throw new Error(`FAIL: ${what}`);
  console.log(`ok - ${what}`);
};

let browser;
try {
  await ready();
  browser = await chromium.launch(existsSync(CHROME) ? { executablePath: CHROME } : {});

  // The first visit creates the chief mechanic.
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await desk.goto(site);
  await desk.fill('input[name=name]', 'Бош механик');
  await desk.fill('input[name=login]', 'mech');
  await desk.fill('input[name=password]', 'secret123');
  if (shots) await desk.screenshot({ path: join(shots, 'setup-desktop.png') });
  await desk.click('button[type=submit]');
  await desk.waitForSelector('.shell');
  ok(true, 'first account signs in');

  // A driver with a password and his machine, through the screens' own API.
  const api = desk.request;
  const drv = await (await api.post(`${site}/api/users`, { data: { login: 'drv', name: 'Синов Ҳайдовчи', role: 'driver', password: 'secret123' } })).json();
  ok(drv.id > 0, 'driver account created');
  const obj = await (await api.post(`${site}/api/objects`, { data: { name: 'Синов объекти' } })).json();
  const mac = await (await api.post(`${site}/api/machines`, { data: { name: 'Экскаватор 210', meter: 'hours', norm: 12, start_meter: 1000, driver_ids: [drv.id] } })).json();
  ok(obj.id > 0 && mac.id > 0, 'object and machine created');

  // The driver, on a phone.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const phone = await ctx.newPage();
  await phone.goto(site);
  if (shots) await phone.screenshot({ path: join(shots, 'login-phone.png') });
  await phone.fill('input[name=login]', 'drv');
  await phone.fill('input[name=password]', 'secret123');
  await phone.click('button[type=submit]');
  await phone.waitForSelector('form.driver-form');
  ok(true, 'driver lands on his form');
  await phone.waitForFunction(() => document.querySelector('input[name=meter_start]')?.value === '1000', null, { timeout: 10000 }).catch(() => {});
  ok((await phone.inputValue('input[name=meter_start]')) === '1000', 'start reading is filled in from the machine');
  await phone.fill('input[name=meter_end]', '1008');
  await phone.fill('input[name=hours]', '8');
  await phone.fill('input[name=qty]', '95');
  await phone.selectOption('select[name=object_id]', String(obj.id));
  if (shots) await phone.screenshot({ path: join(shots, 'driver-phone.png'), fullPage: true });
  await phone.click('button[type=submit]');
  await phone.waitForSelector('.my-entries .entry');
  const text = await phone.textContent('.my-entries');
  ok(/95/.test(text) && /Экскаватор 210/.test(text), 'the saved entry shows under «my last entries»');
  if (shots) await phone.screenshot({ path: join(shots, 'driver-saved-phone.png'), fullPage: true });

  // Stays signed in: a reload keeps the driver in.
  await phone.reload();
  await phone.waitForSelector('form.driver-form');
  ok(true, 'still signed in after a reload');

  if (shots) {
    await desk.goto(`${site}/#/menu`);
    await desk.waitForSelector('.shell');
    await desk.screenshot({ path: join(shots, 'menu-desktop.png') });
  }
  console.log('PASS');
} catch (e) {
  console.error(e.message ?? e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  // wrangler starts its own child processes: stop the whole group.
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
  rmSync(state, { recursive: true, force: true });
}
