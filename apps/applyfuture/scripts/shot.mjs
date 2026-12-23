// Pictures of the running demo (scripts/demo.mjs --web 5173):
//   node apps/applyfuture/scripts/shot.mjs --web 5173 --as student --size phone,desktop --theme light,dark --lang en,uz --out /tmp/shots /apps /docs
// --as     student | new_student | no_certificate | staff | admin | nobody
// --size   phone (390×844), small (360×640), tablet (820×1180), desktop (1440×900), or any other as 1150x800; --full takes the whole page
// --browser webkit: as Safari and every iPhone draw it (or firefox), if Playwright has it here
// --click  a CSS selector or text=… to press before the picture (may repeat); --wait ms after that
// Says what went wrong on each page: errors in the console, refused requests, a page wider than the screen.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const playwright = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flags = { web: '5173', as: 'student', size: 'phone,desktop', theme: 'light', lang: 'en', out: '.', wait: '400', port: '', scale: '1', browser: 'chromium' };
const clicks = [];
const paths = [];
let full = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--full') full = true;
  else if (args[i] === '--click') clicks.push(args[++i]);
  else if (args[i].startsWith('--')) flags[args[i].slice(2)] = args[++i];
  else paths.push(args[i]);
}
const SIZES = { phone: [390, 844], small: [360, 640], tablet: [820, 1180], desktop: [1440, 900] };
const web = `http://127.0.0.1:${flags.web}`;
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';
const browser = await playwright[flags.browser].launch(flags.browser === 'chromium' && existsSync(CHROME) ? { executablePath: CHROME } : {});
mkdirSync(flags.out, { recursive: true });

const people = flags.port ? JSON.parse(readFileSync(join(root, `.wrangler/demo-${flags.port}/people.json`), 'utf8')) : { password: 'namuna-parol', student: 'talaba@example.com', new_student: 'yangi@example.com', no_certificate: 'sertifikatsiz@example.com', staff: 'xodim@example.com', admin: 'admin@example.com' };
let cookies = [];
let spoken = '';
if (flags.as !== 'nobody') {
  const ctx = await browser.newContext();
  const res = await ctx.request.post(`${web}/api/auth/login`, { data: { email: people[flags.as] ?? flags.as, password: people.password }, headers: { origin: web } });
  if (!res.ok()) throw new Error(`sign-in: ${res.status()} ${await res.text()}`);
  // Our staff have not agreed to the terms yet, and would be asked for it on every page.
  await ctx.request.post(`${web}/api/auth/consent`, { data: {}, headers: { origin: web } });
  cookies = await ctx.cookies();
  spoken = (await (await ctx.request.get(`${web}/api/auth/me`)).json()).user?.lang ?? '';
  await ctx.close();
}
const looks = flags.lang.split(',').flatMap((lang) => flags.size.split(',').flatMap((size) => flags.theme.split(',').map((theme) => ({ lang, size, theme }))));
for (const { lang, size, theme } of looks) {
  const [width, height] = SIZES[size] ?? size.split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(flags.scale), hasTouch: width < 900, ...(flags.browser !== 'firefox' && { isMobile: width < 900 }) });
  await ctx.addCookies(cookies);
  // Somebody signed in has their language in the account.
  if (cookies.length) await ctx.request.post(`${web}/api/auth/me`, { data: { lang }, headers: { origin: web } });
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('apply_lang', l); localStorage.setItem('apply_theme', t); } catch { /* a letter's frame has no storage */ } }, [lang, theme]);
  for (const path of paths) {
    const page = await ctx.newPage();
    const bad = [];
    page.on('console', (m) => m.type() === 'error' && !/"interactive-widget" not recognized/.test(m.text()) && bad.push(m.text())); // Safari's engine about a key for Android
    page.on('pageerror', (e) => bad.push(String(e)));
    page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url().replace(web, '')}`));
    await page.goto(web + path, { waitUntil: 'load' });
    await page.waitForFunction(() => document.fonts.status === 'loaded' && !document.querySelector('.splash, .skeleton'), null, { timeout: 15_000 }).catch(() => bad.push('still loading after 15 s'));
    for (const c of clicks) await page.locator(c).first().click({ timeout: 5000 }).catch((e) => bad.push(`click ${c}: ${String(e).split('\n')[0]}`));
    await page.waitForTimeout(Number(flags.wait));
    const wide = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= w) return '';
      const el = [...document.querySelectorAll('body *')].find((e) => e.getBoundingClientRect().right > w + 1 && getComputedStyle(e).position !== 'fixed');
      return `wider than the screen: ${el?.tagName}.${el?.className}`;
    });
    if (wide) bad.push(wide);
    const file = join(flags.out, `${path.replace(/^\//, '').replace(/[^\w.-]+/g, '-').slice(0, 80) || 'home'}-${flags.as}-${size}-${theme}-${lang}.png`);
    await page.screenshot({ path: file, fullPage: full, animations: 'disabled' });
    console.log(`${file}${bad.length ? `\n  ${[...new Set(bad)].join('\n  ')}` : ''}`);
    await page.close();
  }
  // The next one who uses this account finds it as it was.
  if (spoken) await ctx.request.post(`${web}/api/auth/me`, { data: { lang: spoken }, headers: { origin: web } });
  await ctx.close();
}
await browser.close();
