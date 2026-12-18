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

  // The first visit creates the head of the warehouse (the top role).
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await desk.goto(site);
  await desk.fill('input[name=name]', 'Бош омбор мудири');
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

  // The keeper writes 50 l for the driver; the driver's form then shows it and does not ask again.
  const kp = await (await api.post(`${site}/api/users`, { data: { login: 'keep', name: 'Синов Омборчи', role: 'keeper', password: 'secret123' } })).json();
  ok(kp.id > 0, 'keeper account created');
  const kctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const kpage = await kctx.newPage();
  await kpage.goto(site);
  await kpage.fill('input[name=login]', 'keep');
  await kpage.fill('input[name=password]', 'secret123');
  await kpage.click('button[type=submit]');
  await kpage.waitForSelector('.shell');
  await kpage.goto(`${site}/#/issue`);
  await kpage.waitForSelector('form.issue-form');
  await kpage.selectOption('select[name=driver_id]', String(drv.id));
  await kpage.fill('input[name=qty]', '50');
  await kpage.selectOption('select[name=object_id]', String(obj.id));
  if (shots) await kpage.screenshot({ path: join(shots, 'issue-desktop.png') });
  await kpage.click('form.issue-form button[type=submit]');
  await kpage.waitForSelector('.issue-done');
  ok(true, 'keeper wrote 50 l for the driver');
  // The Расход page sums it by object, by who took it and by machine.
  await kpage.reload();
  await kpage.waitForSelector('.out-groups');
  const groups = await kpage.$$eval('.out-groups section', (ss) => ss.map((x) => x.textContent ?? ''));
  ok(groups.length === 3 && groups.every((g) => g.includes('50')) && groups[0].includes('Синов объекти'), 'расход is summed by object, by who and by machine');
  if (shots) await kpage.screenshot({ path: join(shots, 'out-desktop.png'), fullPage: true });
  await phone.reload();
  await phone.waitForFunction(() => document.querySelector('input[name=qty]')?.value === '50', null, { timeout: 10000 }).catch(() => {});
  ok((await phone.getAttribute('input[name=qty]', 'readonly')) !== null && (await phone.inputValue('input[name=qty]')) === '50',
    'driver form shows the 50 l already written, read-only');

  // The head of the warehouse approves the driver's entry from the home screen.
  await desk.goto(`${site}/#/`);
  await desk.reload();
  await desk.waitForSelector('.pending .approve').catch(async (e) => {
    if (shots) await desk.screenshot({ path: join(shots, 'fail-home.png'), fullPage: true });
    throw e;
  });
  if (shots) await desk.screenshot({ path: join(shots, 'home-desktop.png'), fullPage: true });
  await desk.click('.pending .approve');
  await desk.waitForSelector('.pending .approve', { state: 'detached' });
  ok(true, 'head approved the entry from home');

  // The timesheet shows the driver's hours, and Excel downloads.
  await desk.goto(`${site}/#/reports?tab=timesheet`);
  await desk.waitForSelector('.timesheet td');
  const sheet = await desk.textContent('.timesheet');
  const cells = await desk.$$eval('.timesheet td', (tds) => tds.map((td) => td.textContent.trim()));
  ok(/Синов Ҳайдовчи/.test(sheet) && /Экскаватор 210/.test(sheet) && cells.includes('8'), 'timesheet shows the driver, the machine and 8 hours');
  if (shots) await desk.screenshot({ path: join(shots, 'timesheet-desktop.png') });
  const [download] = await Promise.all([desk.waitForEvent('download'), desk.click('button.excel')]);
  ok(/\.xlsx$/.test(download.suggestedFilename()), `Excel file downloads (${download.suggestedFilename()})`);

  // Petrol by fuel card: its own page, a car with a 200 l limit, a fill, and the two signs on home.
  await desk.goto(`${site}/#/petrol`);
  await desk.click('text=Автомобиль қўшиш');
  await desk.fill('input[name=car_name]', 'Cobalt');
  await desk.fill('input[name=plate]', '01 A 001 AA');
  ok((await desk.inputValue('input[name=month_limit]')) === '200', 'a new car gets a 200 l monthly limit');
  await desk.click('form button.primary');
  await desk.waitForSelector('select[name=car_id]');
  await desk.selectOption('select[name=car_id]', { label: 'Cobalt · 01 A 001 AA' });
  await desk.fill('input[name=qty]', '45');
  await desk.click('form button.big-btn');
  await desk.waitForSelector('.car :text("45 л")');
  const car = await desk.textContent('.car');
  ok(/155/.test(car) && /45 л/.test(car), 'the car shows 45 l used, 155 l left and the last fill');
  if (shots) await desk.screenshot({ path: join(shots, 'petrol-desktop.png'), fullPage: true });
  await desk.goto(`${site}/#/`);
  await desk.waitForSelector('.fuel-badge.petrol strong:has-text("45")');
  const badges = await desk.$$eval('.fuel-badge b', (bs) => bs.map((b) => b.textContent.trim()));
  ok(badges.join('|') === 'Дизел|Бензин', 'home shows the diesel and petrol signs');
  if (shots) await desk.screenshot({ path: join(shots, 'home-badges.png') });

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
