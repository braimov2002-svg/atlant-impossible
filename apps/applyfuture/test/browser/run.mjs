// Walks through the app like a person: a real browser, on a phone and on a computer.
//   node apps/applyfuture/scripts/demo.mjs --port 8790 --web 5174 --dir <folder> --fresh --many     (leave it running)
//   node apps/applyfuture/test/browser/run.mjs --web 5174 [--only papers,account] [--flow "a forgotten password|somebody leaves"] [--size phone,desktop] [--jobs 2] [--shots <folder>]
// --browser webkit             in the engine of Safari, which everything on an iPhone uses (or firefox), if Playwright has it here
// --app http://127.0.0.1:8790  the pages believe they are in the app for iPhone and Android: they speak to this server as to
//                              another site, with a key instead of cookies, and a stand-in for the phone notes what it is given
// Every *.flow.mjs here gives { 'what somebody does': async (t) => { … } }. A flow makes the
// people it needs (t.student()), so it may run again and again, next to others.
// It also fails when a page throws, writes an error into the console, is refused something
// by the server that was not announced with t.allow(…), or is wider than the screen.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hands, openPlaces, profileOf } from '../../scripts/people.mjs';

const playwright = createRequire(import.meta.url)('playwright');
const here = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const site = opt('app', '');
const web = `http://${site ? 'localhost' : '127.0.0.1'}:${opt('web', '5173')}`;
const only = opt('only', '').split(',').filter(Boolean);
const named = new RegExp(opt('flow', ''));
const sizes = opt('size', 'phone,desktop').split(',');
const shots = opt('shots', '');
const engine = opt('browser', 'chromium');
const SIZES = { phone: [390, 844], small: [360, 640], tablet: [820, 1180], desktop: [1440, 900] };
const PASSWORD = 'namuna-parol';
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';
if (shots) mkdirSync(shots, { recursive: true });

// Without a window Firefox thinks that there is no mouse, and the pages take the computer for a phone: 6 is «fine, and can hover».
const MOUSE = { 'ui.primaryPointerCapabilities': 6, 'ui.allPointerCapabilities': 6 };
const browser = await playwright[engine].launch(engine === 'firefox' && sizes.includes('desktop') ? { firefoxUserPrefs: MOUSE } : engine === 'chromium' && existsSync(CHROME) ? { executablePath: CHROME } : {});
/** What an engine remarks by itself although all is well: a key it does not know, a request, a font or a piece of code that ended with its page (one that is really missing leaves the walk without its page). */
const REMARKS = { webkit: /"interactive-widget" not recognized|due to access control checks|Importing a module script failed/, firefox: /downloadable font: download failed|error loading dynamically imported module/ }[engine];
let last = Date.now() % 1e9;

/**
 * The way to the server for one person with --app: it adds the address they come from. The browser itself
 * must not, it would have to ask the server first whether it may.
 */
async function doorOf(ip) {
  const door = createServer((req, res) => {
    const on = request(site + req.url, { method: req.method, headers: { ...req.headers, 'cf-connecting-ip': ip } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    on.on('error', () => res.destroy());
    req.pipe(on);
  });
  door.keepAliveTimeout = 0; // closed after five idle seconds, a connection could end just as the walk asks again on it: ECONNRESET
  await new Promise((open) => door.listen(0, '127.0.0.1', open));
  return door;
}

/** What opens over a page shows what it holds. Engines do not agree on the height of a column that has none of its own. */
function pressedFlat() {
  setInterval(() => {
    for (const sheet of document.querySelectorAll('dialog[open]')) {
      const body = sheet.querySelector('.sheet-body');
      if (!body || body.clientHeight + 4 > Math.min(body.scrollHeight, 200) || sheet.offsetHeight > innerHeight * 0.85 || sheet.dataset.told) continue;
      sheet.dataset.told = 'yes';
      console.error(`${location.pathname}: a sheet shows ${body.clientHeight} of ${body.scrollHeight} px although there is room: ${sheet.querySelector('h2')?.innerText}`);
    }
    for (const list of document.querySelectorAll('.chat-list')) {
      if (!list.clientHeight || list.clientHeight > 100 || list.scrollHeight < list.clientHeight + 40 || innerHeight < 600 || list.dataset.told) continue;
      list.dataset.told = 'yes';
      console.error(`${location.pathname}: a conversation shows ${list.clientHeight} of ${list.scrollHeight} px`);
    }
  }, 300);
}

/** Only Chromium writes down which error it was; the others say «%o». */
function inWords() {
  addEventListener('pageshow', () => (window.leaving = false)); // `guided` below: a page that was kept comes back as it was left
  const say = console.error.bind(console);
  console.error = (first, ...rest) => {
    const words = rest.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : typeof x === 'object' ? '' : String(x)));
    say([String(first).replace(/%[osc]/g, () => words.shift() ?? ''), ...words].join(' ').trim());
  };
}

/**
 * Through Playwright the engines of Safari and Firefox do not always tell that a page has loaded, or go back after a reload,
 * although they do both well in the hands of a person. Here the page itself is asked. What is still loading gives way to a new address.
 * (The WebKit of Playwright 1.56 besides lost for good whatever was opened after pushState and then «back» or a reload, two bare pages as well. That of 1.66 does not.)
 */
function guided(page) {
  // Asked anew each time: a question that was put before the page changed may be left without an answer for good.
  const loaded = async ({ timeout = 10_000 } = {}) => {
    const ask = () => Promise.race([page.evaluate(() => !window.leaving && document.readyState === 'complete').catch(() => false), new Promise((done) => setTimeout(done, 1000, false))]);
    for (const till = Date.now() + timeout; !(await ask()); await new Promise((done) => setTimeout(done, 100))) {
      if (Date.now() > till) throw new Error(`the page did not load in ${timeout / 1000} s: ${page.url()} (${await stood()})`);
    }
  };
  // What the browser told of its way there, for the message: did it ask the server at all, was it answered, and does the page still speak?
  const told = [];
  const tell = (what) => (told.push([Date.now(), what]), told.length > 12 && told.shift());
  const main = (r) => { try { return r.isNavigationRequest() && r.frame() === page.mainFrame(); } catch { return false; } };
  page.on('request', (r) => main(r) && tell('asked'));
  page.on('response', (r) => main(r.request()) && tell(`answered ${r.status()}`));
  page.on('requestfailed', (r) => main(r) && tell(`failed: ${r.failure()?.errorText}`));
  page.on('framenavigated', (f) => f === page.mainFrame() && tell('arrived'));
  page.on('domcontentloaded', () => tell('read'));
  page.on('load', () => tell('loaded'));
  page.on('crash', () => tell('crashed'));
  const stood = async () => {
    const now = Date.now();
    const says = await Promise.race([page.evaluate(() => `${document.readyState}, leaving ${window.leaving}, ${location.pathname}`).catch((e) => e.message.split('\n')[0]), new Promise((done) => setTimeout(done, 2000, 'no word from the page'))]);
    return `${told.map(([at, what]) => `${what} ${((now - at) / 1000).toFixed(1)} s ago`).join(', ') || 'nothing was told'}; now: ${says}`;
  };
  const goto = page.goto.bind(page);
  const again = async (act, tries = 4) => {
    try {
      return await act();
    } catch (e) {
      if (!tries || !/interrupted|NS_BINDING_ABORTED|was detached/.test(e.message)) throw e;
      await page.waitForTimeout(400);
      return again(act, tries - 1);
    }
  };
  /** The page leaves by itself: once a page has gone back, Safari's engine never answers Playwright's own way of leaving it. */
  const leaves = async (url, o) => {
    await page.evaluate((to) => ((window.leaving = true), to ? location.assign(to) : location.reload()), url).catch(() => {});
    await loaded(o).catch(async (e) => {
      await page.evaluate(() => (window.leaving = false)).catch(() => {}); // asked before leaving, and stayed
      throw e;
    });
  };
  page.goto = async (url, o) => {
    if (page.url().startsWith(new URL(url).origin)) return leaves(url, o?.timeout && { timeout: o.timeout });
    await again(() => goto(url, { ...o, waitUntil: 'commit' }));
    await loaded(o?.timeout && { timeout: o.timeout });
  };
  page.reload = (o) => leaves('', o);
  for (const [name, by] of [['goBack', -1], ['goForward', 1]]) page[name] = async () => (await page.evaluate((n) => history.go(n), by).catch(() => {}), await page.waitForTimeout(150), await loaded());
}

/** The stand-in for the phone around the pages (src/client/phone.ts). It outlives them, as a real one does. */
async function phoneAround(ctx, ip) {
  const door = await doorOf(ip);
  ctx.on('close', () => (door.close(), door.closeAllConnections()));
  const it = { site: `http://127.0.0.1:${door.address().port}`, safe: {}, handed: [], browsed: [], themes: [] };
  const does = {
    get: (name) => it.safe[name] ?? null,
    set: (name, value) => void (value === null ? delete it.safe[name] : (it.safe[name] = value)),
    browse: (url) => void it.browsed.push(url),
    hand: (name, keep, base64) => (it.handed.push({ name, keep, bytes: Buffer.from(base64, 'base64') }), keep),
    look: (theme) => void it.themes.push(theme),
  };
  await ctx.exposeFunction('phoneDoes', (what, ...rest) => does[what](...rest));
  await ctx.addInitScript(({ site, platform }) => {
    if (window !== window.top || location.protocol === 'about:') return; // a letter inside the page, or no page at all
    const base64 = (file) => new Promise((done) => {
      const r = new FileReader();
      r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1));
      r.readAsDataURL(file);
    });
    const does = window.phoneDoes;
    window.applyFuturePhone = {
      platform, version: localStorage.getItem('test_version') ?? '1.0.0', site,
      get: (name) => does('get', name),
      set: (name, value) => does('set', name, value),
      browse: (url) => does('browse', url),
      hand: async (file, name, keep) => does('hand', name, keep, await base64(file)),
      look: (theme) => does('look', theme),
      ready: () => {},
      onLink: (fn) => void (window.phoneLink = fn),
      onBack: (fn) => void (window.phoneBack = fn),
      onShared: (fn) => void (window.phoneShared = fn),
    };
  }, { site: it.site, platform: engine === 'webkit' ? 'ios' : 'android' });
  return it;
}

/** What a flow gets: people with their own browsers. */
function tools(size, trouble) {
  const [width, height] = SIZES[size];
  const allowed = [];
  const people = [];
  const phone = width < 900;

  async function browserOf(name, lang = 'uz') {
    // Everyone comes from an address of their own, or the server would count them as one.
    const n = ++last;
    const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const ctx = await browser.newContext({
      viewport: { width, height }, hasTouch: phone, ...(engine !== 'firefox' && { isMobile: phone }),
      ...(engine === 'chromium' && { permissions: ['clipboard-read', 'clipboard-write'] }),
      ...(!site && { extraHTTPHeaders: { 'cf-connecting-ip': ip } }),
    });
    const around = site ? await phoneAround(ctx, ip) : undefined;
    // Not in frames without a storage of their own (letters).
    await ctx.addInitScript((l) => { try { localStorage.getItem('apply_lang') ?? localStorage.setItem('apply_lang', l); } catch { /* fine */ } }, lang);
    await ctx.addInitScript(pressedFlat);
    if (engine !== 'chromium') await ctx.addInitScript(inWords);
    // Only Chromium lets a test read what was copied.
    if (engine !== 'chromium') await ctx.addInitScript(() => {
      let copied = '';
      if (navigator.clipboard) Object.assign(navigator.clipboard, { writeText: async (x) => void (copied = x), readText: async () => copied });
    });
    ctx.setDefaultTimeout(10_000);
    // A file saved meanwhile must not reload the page under somebody's hands.
    await ctx.routeWebSocket(/./, () => {});
    const page = await ctx.newPage();
    if (engine !== 'chromium') guided(page);
    if (engine !== 'chromium') {
      // By default the question is asked each time the window is drawn, and a window behind another one is not drawn here: ask by the clock.
      const ask = page.waitForFunction.bind(page);
      page.waitForFunction = (what, arg, options) => ask(what, arg, { polling: 100, ...options });
    }
    if (engine === 'webkit') {
      // What the page puts off by a microtask when a field gets the focus from here is done only with its next event, and that is
      // the text itself: it was drawn over by the old value in about one form of seventeen. Under a person's keys it is done at once.
      const field = Object.getPrototypeOf(page.locator('input'));
      field.filled ??= field.fill;
      field.fill = async function (value, options) {
        await this.focus(options);
        await this.evaluate(() => new Promise((done) => setTimeout(done)));
        await this.filled(value, options);
      };
    }
    const say = (what) => !allowed.some((a) => a.test(what)) && !REMARKS?.test(what) && trouble.push(`${name}: ${what}`);
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && say(m.text()));
    page.on('pageerror', (e) => say(String(e)));
    page.on('response', (r) => r.status() >= 400 && say(`${r.status()} ${r.request().method()} ${r.url().replace(around?.site ?? web, '')}`));
    const ready = async () => {
      // A page that has loaded may not have drawn anything yet, not even that it waits.
      await page.waitForFunction(() => document.fonts.status === 'loaded' && document.querySelector('#root')?.childElementCount !== 0 && !document.querySelector('.splash:not(.still), .skeleton'), null, { timeout: 15_000 });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 0) say(`${new URL(page.url()).pathname} is ${wide}px wider than the screen`);
    };
    const p = {
      name, page, ctx, ready,
      /** Only with --app: what the phone keeps and was given ({ site, safe, handed, browsed, themes }). */
      around,
      /** Opens an address of the app and waits until everything is there. */
      open: async (path) => (await page.goto(web + path, { waitUntil: 'load' }), await ready()),
      /** The server directly, signed in as this person. */
      api: async (method, path, data, headers) => {
        const key = around?.safe.key;
        const res = await ctx.request.fetch(`${around?.site ?? web}/api${path}`, { method, headers: { origin: web, ...(key && { authorization: `Bearer ${key}` }), ...headers }, ...(data ? { data } : {}) });
        const out = await res.json().catch(() => ({}));
        if (around && out.key) Object.assign(around.safe, { key: out.key, mark: out.mark });
        if (!res.ok()) throw new Error(`${method} ${path} → ${res.status()} ${JSON.stringify(out)}`);
        return out;
      },
      /** Presses the button, link, tab or choice with this name (text or /pattern/). */
      press: async (label, o = {}) => {
        const by = ['button', 'link', 'tab', 'radio', 'checkbox', 'menuitem', 'switch', 'option'].map((role) => page.getByRole(role, { name: label, exact: typeof label === 'string', ...o }));
        const all = by.slice(1).reduce((a, b) => a.or(b), by[0]).filter({ visible: true });
        if (engine !== 'chromium') await page.bringToFront(); // a window behind another one draws nothing, and nothing in it comes to rest
        await all.first().click();
      },
      /** Does what gives the person a file, and says which: a browser saves it, the app hands it to the phone. */
      file: async (act) => {
        if (!around) {
          const [d] = await Promise.all([page.waitForEvent('download'), act()]);
          return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
        }
        const had = around.handed.length;
        await act();
        for (let i = 0; i < 100 && around.handed.length === had; i++) await page.waitForTimeout(100);
        if (around.handed.length === had) throw new Error('no file was handed to the phone');
        return around.handed.at(-1);
      },
      /** Who is signed in here, to be the same person elsewhere: as(await other.session()). */
      session: async () => around?.safe.key ?? (await ctx.cookies()),
      as: async (session) => (around ? void (around.safe.key = session) : ctx.addCookies(session)),
      type: (label, value) => page.getByLabel(label).filter({ visible: true }).first().fill(value),
      /** Waits until these words can be seen. */
      sees: (text) => page.getByText(text).filter({ visible: true }).first().waitFor(),
      /** What goes away with a change goes a moment later; what may not be there at all is still there after three seconds. */
      seesNot: async (text) => {
        await page.waitForTimeout(150);
        for (let i = 0; await page.getByText(text).filter({ visible: true }).count(); i++) {
          if (i === 30) throw new Error(`"${text}" should not be there`);
          await page.waitForTimeout(100);
        }
      },
      /** On a phone the parts of a programme's page are lines that open by a press: opens these, or all of them. */
      unfold: async (...ids) => {
        await page.locator('#sources').waitFor();
        for (const line of await page.locator('details.pg-fold:not([open])').all().then((all) => Promise.all(all.map((d) => d.getAttribute('id'))))) {
          if (!ids.length || ids.includes(line)) await page.locator(`#${line} > summary`).click();
        }
      },
      at: async (path) => {
        const is = (u) => (path instanceof RegExp ? path.test(u.pathname + u.search) : u.pathname === path);
        if (engine === 'chromium') return page.waitForURL(is);
        // Asked by the clock, an address that the page itself replaces at once (/login?error=…, /staff/queue) is missed: it is also heard of as it comes.
        let heard;
        const comes = new Promise((done) => page.on('framenavigated', (heard = (f) => f === page.mainFrame() && is(new URL(f.url())) && done())));
        const stands = page.waitForFunction(([words, flags]) => (flags === null ? location.pathname === words : new RegExp(words, flags).test(location.pathname + location.search)), path instanceof RegExp ? [path.source, path.flags] : [path, null]);
        await Promise.race([stands, comes]).finally(() => page.off('framenavigated', heard));
      },
    };
    people.push(p);
    return p;
  }

  /** The whole catalog as the screens put it together: the head, and the institutions of every open country. */
  async function catalog(p) {
    const head = await p.api('GET', '/catalog');
    const lists = await Promise.all(head.countries.filter((k) => k.state === 'open').map((k) => p.api('GET', `/catalog/${k.code}`)));
    return { ...head, universities: lists.flatMap((l) => l.universities) };
  }

  return {
    size, phone, web, engine, app: !!site, people, PASSWORD, hands, openPlaces, catalog, profileOf,
    /** A refusal or console error that belongs to the flow: t.allow(/409 POST/). */
    allow: (what) => void allowed.push(what),
    check: (ok, what) => {
      if (!ok) throw new Error(what);
    },
    /** For what comes true a little later: the screen shows an answer before the server has it. */
    async until(ask, what) {
      for (let i = 0; !(await ask()); i++) {
        if (i === 100) throw new Error(what);
        await new Promise((ok) => setTimeout(ok, 100));
      }
    },
    guest: (lang) => browserOf('guest', lang),
    /** Somebody new. `profile`: true – filled in, or sections to change in it. */
    async student({ name = 'Malika Karimova', profile, lang = 'uz' } = {}) {
      const p = await browserOf('student', lang);
      p.email = `t${++last}-${Math.random().toString(36).slice(2, 7)}@example.com`;
      p.person = name;
      await p.api('POST', '/auth/register', { email: p.email, password: PASSWORD, name, lang, consent: true });
      const [given, surname] = name.toUpperCase().split(' ');
      if (profile) await p.api('PATCH', '/profile', profileOf(surname, given, profile === true ? {} : profile));
      return p;
    },
    /** One of the demo's own staff, who has agreed to the terms. */
    async member(role = 'staff', lang = 'uz') {
      const p = await browserOf(role, lang);
      p.email = { staff: 'xodim@example.com', other: 'xodim2@example.com', admin: 'admin@example.com' }[role];
      p.free = free[role] ??= [];
      const kept = p.free.pop();
      if (kept) await p.as(kept);
      if (!kept || !(await p.api('GET', '/auth/state')).user) await p.api('POST', '/auth/login', { email: p.email, password: PASSWORD });
      await p.api('POST', '/auth/consent', {});
      await p.api('POST', '/auth/me', { lang });
      // Others walk with the same account at the same time, in a language of their own: here it stays the one asked for.
      let mine = lang;
      p.page.on('request', (r) => {
        if (r.method() === 'POST' && r.url().endsWith('/api/auth/me')) mine = r.postDataJSON()?.lang ?? mine;
      });
      await p.ctx.route('**/api/auth/state', async (route) => {
        const res = await route.fetch().catch(() => null);
        if (!res) return route.abort();
        const state = await res.json().catch(() => null);
        return route.fulfill(state?.user ? { response: res, json: { ...state, user: { ...state.user, lang: mine } } } : { response: res });
      });
      return p;
    },
    /**
     * An application of this student at the first open university where our team submits it; `by`: 'student' – where they do it
     * themselves, '' – at any; `term`: for this start and not the next one; `sent`: with all papers, handed in.
     */
    async application(student, { sent = false, papers = sent, nth = 0, by = 'us', term } = {}) {
      const place = openPlaces((await catalog(student)).universities, 'bachelor', by)[nth];
      const { id } = await student.api('POST', '/applications', { university_id: place.university_id, program_code: place.program_code, term });
      if (papers) await hands(student.api, id, student.person);
      if (sent) await student.api('POST', `/applications/${id}/submit`);
      return { id, ...place };
    },
  };
}

/** Sessions of our staff that no flow uses at the moment: the server lets the same person sign in only so many times an hour. */
const free = {};
const flows = [];
/** Those that enter, publish and delete institutions go last: the others count what is in the catalog. */
const CHANGE = ['data', 'desklists', 'facts'];
for (const file of readdirSync(here).filter((f) => f.endsWith('.flow.mjs')).sort()) {
  const area = file.replace('.flow.mjs', '');
  if (only.length && !only.includes(area)) continue;
  const all = (await import(pathToFileURL(join(here, file)))).default;
  // Some walks are only for the app, some only for the browser: run.app = true, false.
  for (const size of sizes) for (const [name, run] of Object.entries(all)) if (named.test(name) && (run.app ?? !!site) === !!site) flows.push({ area, name, run, size });
}

let failed = 0;
const began = Date.now();
const next = async (flows) => {
  for (let f = flows.shift(); f; f = flows.shift()) {
    const trouble = [];
    const t = tools(f.size, trouble);
    const start = Date.now();
    try {
      const limit = f.run.limit ?? 90_000; // the long ones say so themselves
      await Promise.race([f.run(t), new Promise((_, no) => setTimeout(() => no(new Error(`took longer than ${limit / 1000} s`)), limit).unref())]);
      for (const p of t.people) if (p.page.url() !== 'about:blank') await p.ready();
    } catch (e) {
      const line = String(e?.stack ?? '').match(/[\w-]+\.flow\.mjs:\d+/)?.[0]; // where in the walk it stopped
      trouble.unshift(`${line ? `${line} ` : ''}${String(e?.message ?? e).split('\n').slice(0, 6).join('\n      ')}`);
    }
    if (trouble.length) {
      failed++;
      if (shots) for (const [i, p] of t.people.entries()) await p.page.screenshot({ path: join(shots, `${f.area}-${f.name.replace(/\W+/g, '-').slice(0, 40)}-${f.size}-${i}.png`) }).catch(() => {});
    }
    console.log(`${trouble.length ? '✗' : '✓'} ${f.area}, ${f.size}: ${f.name} (${((Date.now() - start) / 1000).toFixed(1)} s)${[...new Set(trouble)].slice(0, 6).map((x) => `\n    ${x}`).join('')}`);
    for (const p of t.people) if (p.free) await p.session().then((s) => p.free.push(s), () => {});
    // What a walk answers itself may still be under way: left alone, that would end all the others with it.
    await Promise.all(t.people.map(async (p) => {
      for (const x of [p.ctx, ...p.ctx.pages()]) await x.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
      await p.ctx.close();
    }));
  }
};
for (const last of [false, true]) {
  const round = flows.filter((f) => CHANGE.includes(f.area) === last);
  await Promise.all(Array.from({ length: Number(opt('jobs', '2')) }, () => next(round)));
}
await browser.close();
console.log(`${failed ? `${failed} failed` : 'all passed'} in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(failed ? 1 : 0);
