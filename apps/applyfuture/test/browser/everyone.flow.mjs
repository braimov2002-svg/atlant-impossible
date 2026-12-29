// For everybody: those who hear the pages, who use only the keys, who need large letters or large buttons. As far as a script
// can tell, that is WCAG 2.2, A and AA. Every route of src/client/app.tsx is gone through; a new one belongs into ROUTES.
import { readFileSync } from 'node:fs';
import { pdf as page } from './paper.mjs';
import { pdf, photo, sends } from '../../scripts/people.mjs';

const UNI = '/u/demo-hangang';
const ROUTES = {
  guest: [
    '/', '/study', '/study?countries=KR&group=c', '/study?q=zzzz', '/study/answers', '/study/answers?step=goals', '/study/answers?step=languages', '/study/answers?step=money', '/study/answers?step=papers', '/choose',
    UNI, `${UNI}/bachelor-en`, '/u/no-such-place', `${UNI}/nothing`, '/login', '/register', '/forgot', '/reset/nothing', '/setup',
    '/desktop-login', '/desktop-login?code=abc', '/desktop-login?error=google_denied', '/install', '/privacy', '/terms', '/nowhere',
  ],
  student: [
    '/study', '/study?group=c', '/study/answers', '/choose', UNI, `${UNI}/bachelor-en`, '/profile', '/profile/goals', '/profile/study', '/profile/certs', '/profile/person', '/profile/family',
    '/docs', '/docs?tab=mine', '/share', '/apps', '/requests', '/messages', '/notifications', '/settings', '/verify/nothing', '/welcome',
  ],
  staff: [
    '/staff', '/staff/queue', '/staff/queue?mine=1', '/staff/students', '/staff/messages', '/staff/requests', '/staff/more',
    '/staff/data', '/staff/data/KR', '/staff/data/queue', '/staff/data/reports', '/staff/data/log', '/staff/data/import', '/staff/data/preview', '/study', `${UNI}/bachelor-en`, '/settings', '/nowhere',
  ],
  admin: ['/staff', '/staff/data', '/staff/data/KR', '/staff/team', '/staff/log', '/staff/office'],
};
/** An application looks different in each of its states: a walk of its own goes through them. */
const STATES = ['/apps/:id', '/staff/queue/:id'];
/** One student, one institution: `pagesOf` finds out which. */
const ONE = ['/staff/students/:id', '/staff/data/u/:id'];
/** What opens on top of a page: where, and the button that opens it. */
const SHEETS = {
  guest: [[`${UNI}/bachelor-en`, '.pg-report'], ['/study/answers?step=languages', '[data-q=certs] .btn'], ['/study', '.rs-order .btn']],
  student: [['/docs', '.pa-next'], ['/settings', 'button.row >> nth=0'], ['/settings', '.btn.quiet'], ['/messages', '.page-head button.icon-btn']],
  admin: [['/staff/data/KR', '.dl-box .btn.quiet'], ['/staff/data/KR', '.dl-tools button.btn'], ['/staff/team', '.page button.btn']],
};

/** Runs inside the page: what somebody would stumble over, a line for each. */
function stumbles({ touch, letters }) {
  for (const a of document.getAnimations()) try { a.finish(); } catch { /* one without an end */ }
  const out = new Set();
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
  const style = (e, part) => getComputedStyle(e, part);
  const flat = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const css = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? `.${e.className.trim().replace(/\s+/g, '.')}` : '');
  const say = (what, e, words = e.getAttribute('aria-label') || e.textContent || e.placeholder) => void out.add(`${what}: ${css(e.parentElement)} > ${css(e)} "${flat(words).slice(0, 40)}"`);
  const shows = (e, o) => e.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true, ...o });
  const all = (what) => [...root.querySelectorAll(what)].filter((e) => shows(e) && !e.closest('[aria-hidden=true], [inert]'));

  // --- words that are cut off, or lie on others
  const texts = [];
  const tree = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tree.nextNode(); n; n = tree.nextNode()) if (flat(n.data) && !n.parentElement.closest('script, style, select, svg, .logo, .sr, .skip') && shows(n.parentElement, { opacityProperty: true }) && style(n.parentElement).clipPath === 'none') texts.push(n);
  const scrolls = (e) => e !== document.body && /auto|scroll/.test(style(e).overflow);
  /** What it moves with: a bar that stays where it is, or a part that scrolls by itself. */
  const home = (e) => (e === root || e === document.body || /fixed|sticky/.test(style(e).position) || scrolls(e) ? e : home(e.parentElement));
  const lines = texts.flatMap((n) => {
    const e = n.parentElement;
    const range = document.createRange();
    range.selectNodeContents(n);
    const at = home(e);
    // A line that ends in dots ends where its box does.
    const dots = style(e).textOverflow === 'ellipsis' ? e.getBoundingClientRect() : null;
    return [...range.getClientRects()].filter((r) => r.width > 1).map((r) => (dots ? new DOMRect(r.left, r.top, Math.min(r.right, dots.right) - r.left, r.height) : r)).map((r) => {
      if (!scrolls(at) && (r.left < -1 || r.right > innerWidth + 1)) say('outside the screen', e, n.data);
      for (let x = e; x !== at; x = x.parentElement) {
        const s = style(x);
        if (!/hidden|clip/.test(s.overflow) || s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') continue;
        const box = x.getBoundingClientRect();
        if (box.width > 1 && (r.right > box.right + 1 || r.left < box.left - 1 || r.bottom > box.bottom + 4)) say('cut off', e, n.data);
      }
      return { n, e, r, at };
    });
  }).sort((a, b) => a.r.top - b.r.top);
  lines.forEach((a, i) => {
    for (let j = i + 1; j < lines.length && lines[j].r.top < a.r.bottom; j++) {
      const b = lines[j];
      const wide = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const high = Math.min(a.r.bottom, b.r.bottom) - b.r.top;
      if (a.n !== b.n && a.at === b.at && wide > 2 && high > Math.min(a.r.height, b.r.height) * 0.35) say(`lies on "${flat(b.n.data).slice(0, 20)}"`, a.e, a.n.data);
    }
  });
  // A number, and what was chosen from a list, are seen whole in their field.
  const pen = document.createElement('canvas').getContext('2d');
  for (const e of all(letters ? 'input[inputmode]' : 'input[inputmode], select')) {
    const s = style(e);
    const text = e.selectedOptions ? e.selectedOptions[0]?.text ?? '' : e.value;
    pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    if (pen.measureText(text).width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1) say('does not fit its field', e, text);
  }
  if (letters) return [...out];

  // --- what is read out
  const heads = all('h1, h2, h3, h4, h5');
  if (root === document.body) {
    if (heads.filter((h) => h.tagName === 'H1').length !== 1) out.add(`headings of the first level: ${heads.filter((h) => h.tagName === 'H1').length}`);
    if (document.querySelectorAll('main').length !== 1) out.add('not one main part');
    if (!document.title.trim() || !document.documentElement.lang) out.add('no title or no language');
  }
  heads.reduce((was, h) => {
    const level = Number(h.tagName[1]);
    if (was && level > was + 1) say(`a heading of level ${level} below one of level ${was}`, h);
    if (!flat(h.textContent)) say('an empty heading', h);
    return level;
  }, 0);
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) out.add(`twice: #${id}`);
  for (const by of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) for (const e of all(`[${by}]`)) for (const id of e.getAttribute(by).split(' ')) if (id && !ids.includes(id)) say(`${by} leads nowhere`, e);
  /** The words in it that are read out: of a picture its own. */
  const spoken = (n, seen) => [...n.childNodes].map((x) => (x.nodeType === 3 ? x.data : x.nodeType !== 1 || x.ariaHidden === 'true' || style(x).display === 'none' || (seen && x.matches('.sr, .count')) ? '' : `${x.getAttribute('aria-label') ?? x.getAttribute('alt') ?? ''} ${spoken(x, seen)}`)).join(style(n).display === 'inline' ? '' : ' ');
  const PRESSED = 'a[href], button, input, select, textarea, summary, [role=tab], [role=switch], [role=menuitem], [tabindex="0"]';
  const controls = all(PRESSED);
  for (const e of controls) {
    const label = e.getAttribute('aria-label');
    const name = label || (e.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim() || [...(e.labels ?? [])].map((l) => l.textContent).join(' ') || spoken(e);
    if (!flat(name)) say('has no name', e);
    const has = flat(name).toLowerCase();
    // Whoever speaks to the phone says what stands on the button.
    if (label && e.matches('a, button')) for (const word of flat(spoken(e, true)).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []) if (!has.includes(word)) say(`"${word}" is not in its name`, e);
    if (e.matches('a, button') && e.querySelector('a, button, input, select')) say('a button in a button', e);
  }
  for (const e of root.querySelectorAll('[aria-hidden=true]')) if ([e, ...e.querySelectorAll(PRESSED)].some((x) => x.matches(PRESSED) && x.tabIndex >= 0 && shows(x))) say('can be pressed, but not be heard', e);
  for (const e of all('svg:not([aria-label])')) say('a picture without words', e);
  for (const e of all('img:not([alt]), iframe:not([title])')) say('a picture without words', e);
  for (const e of all('[aria-invalid=true]')) if (!(e.getAttribute('aria-describedby') ?? '').split(' ').some((id) => flat(document.getElementById(id)?.textContent))) say('does not say what is wrong', e);
  for (const e of all('ul, ol')) if ([...e.children].some((x) => !x.matches('li'))) say('in a list, but not of it', e);
  for (const e of all('dl')) if ([...e.children].some((x) => !x.matches('dt, dd, div'))) say('in a list, but not of it', e);
  for (const e of all('table')) if (!e.querySelector('th')) say('a table without heads', e);
  for (const e of all('[role=tablist], [role=menu], [role=group], fieldset, dialog')) if (!e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !flat(e.querySelector('legend')?.textContent)) say('has no name', e);
  for (const n of texts) {
    const lang = n.parentElement.closest('[lang]')?.lang;
    if ((/\p{Script=Cyrillic}/u.test(n.data) && lang !== 'ru') || (/\p{Script=Hangul}/u.test(n.data) && lang !== 'ko')) say('another language', n.parentElement);
  }

  // --- what can be told from its ground: 4.5, and 3 for large letters, pictures and edges
  const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => {
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = colour;
    ink.fillRect(0, 0, 1, 1);
    return [...ink.getImageData(0, 0, 1, 1).data];
  };
  const over = ([r, g, b, a], on, o) => [r, g, b].map((v, i) => on[i] + ((v - on[i]) * a * o) / 255);
  const light = (x) => x.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0.05);
  const contrast = (e, colour) => {
    const up = [];
    for (let x = e; x; x = x === root ? null : x.parentElement) up.unshift(style(x));
    let o = 1;
    const on = up.reduce((was, s) => over(rgba(s.backgroundColor), was, (o *= s.opacity)), over(rgba(style(document.documentElement).backgroundColor), [255, 255, 255], 1));
    const [a, b] = [light(on), light(over(rgba(colour), on, o))];
    return Math.max(a, b) / Math.min(a, b);
  };
  const off = (e) => e.closest(':disabled, [aria-disabled=true], label:has(:disabled)');
  const pale = (e, colour, least, what) => !off(e) && contrast(e, colour) < least && say(`${what} is pale, ${contrast(e, colour).toFixed(1)}`, e);
  for (const e of new Set(texts.map((n) => n.parentElement))) {
    const s = style(e);
    pale(e, s.color, parseFloat(s.fontSize) >= (s.fontWeight >= 700 ? 18.66 : 24) ? 3 : 4.5, 'the text');
  }
  for (const e of controls) {
    const s = style(e);
    if (e.placeholder) pale(e, style(e, '::placeholder').color, 4.5, 'the example');
    if (e.matches('input:not([type=checkbox], [type=radio], [type=file]), select, textarea')) pale(e.parentElement, s.borderTopColor, 3, 'the edge of a field');
    else if (e.querySelector('svg') && !flat(e.textContent)) pale(e, s.color, 3, 'the picture');
  }

  // --- what a finger finds: 44 px, a mouse 24. A word inside a sentence is as high as its line.
  const was = scrollY;
  for (const e of controls) {
    const s = style(e);
    if (off(e) || e.matches('.skip') || s.clipPath !== 'none' || (s.display === 'inline' && flat(e.parentElement.textContent).length > flat(e.textContent).length + 3 && !/flex|grid/.test(style(e.parentElement).display))) continue;
    const box = e.matches('input') && s.opacity === '0' ? e.closest('label') ?? e : e;
    box.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = [...box.getClientRects()].sort((a, b) => b.width - a.width)[0];
    const [x, y] = [Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), r.top + r.height / 2];
    const mine = (dx, dy) => {
      const at = document.elementFromPoint(x + dx, y + dy);
      return !!at && (box.contains(at) || (!!e.labels && [...e.labels].includes(at.closest('label'))));
    };
    if (!mine(0, 0)) { if (y > 0 && y < innerHeight) say('something lies over it', e); continue; }
    const reach = (dx, dy) => { let n = 0; while (n < 44 && mine(dx * (n + 1), dy * (n + 1))) n++; return n; };
    const [wide, high] = [reach(1, 0) + reach(-1, 0) + 1, reach(0, 1) + reach(0, -1) + 1];
    if (Math.min(wide, high) < (touch ? 43 : 24)) say(`${wide} x ${high} px are small`, e);
  }
  scrollTo(0, was);
  return [...out];
}

/** Runs inside the page: the one that has the focus. Null: it is on its way out of the page. */
function focused() {
  const e = document.activeElement;
  const same = e === window.stopped;
  window.stopped = e;
  if (!e || e === document.body) return null;
  // Firefox stops at whatever scrolls, to move it with the arrows.
  if (!e.matches('a, button, input, select, textarea, summary, [tabindex]')) return { same, again: !!e.dataset.stopped || !(e.dataset.stopped = 'yes'), ring: true, free: 5 };
  const box = (e.matches('input') && getComputedStyle(e).opacity === '0' && e.closest('label')) || e;
  const r = box.getBoundingClientRect();
  const free = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.2], [0.1, 0.8], [0.9, 0.8]].filter(([x, y]) => {
    const at = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
    return at && (box.contains(at) || at.contains(box));
  }).length;
  let ring = e.tabIndex < 0; // a heading somebody was led to: nothing to press
  for (let x = e, n = 0; x && n < 4; x = x.parentElement, n++) for (const part of [null, '::before', '::after']) {
    const s = getComputedStyle(x, part);
    ring ||= (!part || s.content !== 'none') && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2;
  }
  const again = !!e.dataset.stopped;
  e.dataset.stopped = 'yes';
  return { same, again, ring, free, words: `${e.tagName.toLowerCase()}.${e.className} "${(e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent).replace(/\s+/g, ' ').trim().slice(0, 40)}"` };
}

/** Runs inside the page, after the keys have gone through it: what can be pressed, and they have not come to. Of cards one is a stop, the last whose buttons they came to.
 * A line that came in meanwhile, above where the keys already were, is not missed: only what stood there at the start counts. */
const missed = (whole) => [...([...document.querySelectorAll('dialog[open]')].at(-1) ?? document).querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')]
  .filter((e) => whole || (document.activeElement.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING)) // a page longer than the round: only as far as the keys have come
  .filter((e) => e.tabIndex >= 0 && !e.disabled && !e.dataset.stopped && !!e.dataset.here && !(e.matches('article') && e.querySelector('[data-stopped]')) && e.checkVisibility({ visibilityProperty: true }) && !(e.type === 'radio' && document.querySelector(`[name="${e.name}"][data-stopped]`)))
  .map((e) => `the keys do not come to it: ${e.tagName.toLowerCase()}.${e.className} "${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)}"`);

/** Opens one page after the other and gathers what `look` finds there; the same thing on several pages is said once. */
async function through(t, p, paths, look) {
  const found = new Map();
  for (const path of paths) {
    await p.open(path);
    // Not while a link is still being looked up.
    await p.page.waitForFunction(() => !document.querySelector("#main :is(.spin, [aria-busy='true'])"));
    for (const x of await look(path)) found.set(x, [...(found.get(x) ?? []), path]);
  }
  t.check(!found.size, [`${found.size} in all`, ...[...found].map(([x, at]) => `${x}, on ${at.slice(0, 2).join(', ')}${at.length > 2 ? ` and ${at.length - 2} more` : ''}`)].join('\n'));
}
/** Everything a page can show is there: the lines that open, and both themes. */
async function look(t, p) {
  await p.page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  const found = await p.page.evaluate(stumbles, { touch: t.phone });
  await p.page.emulateMedia({ colorScheme: 'dark' });
  // A colour on its way from one theme to the other is not one that anybody reads.
  await p.page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter((x) => x instanceof CSSTransition).map((x) => x.finished)), new Promise((done) => setTimeout(done, 1000))]).then(() => null));
  found.push(...(await p.page.evaluate(stumbles, { touch: t.phone })).map((x) => `${x} (dark)`));
  await p.page.emulateMedia({ colorScheme: 'light' });
  return [...new Set(found.map((x) => (found.includes(x.replace(' (dark)', '')) ? x.replace(' (dark)', '') : x)))];
}
/** The two pages that are closed to those who are in: as whoever they are for sees them. */
const opened = (p) => p.page.route('**/api/auth/state', async (route) => {
  const response = await route.fetch();
  const state = await response.json();
  const at = new URL(p.page.url()).pathname;
  await route.fulfill({ response, json: { ...state, features: { ...state.features, setup: at === '/setup' }, user: state.user && { ...state.user, consent: at !== '/welcome' } } });
});
/** A dead link is refused, and says so; and no program is there that could be opened. */
const dead = (t) => t.allow(/^40\d (GET|POST) \/api\/(auth\/(reset|verify)|catalog)|applyfuture:/);

const every = async (t, p, who) => {
  dead(t);
  await opened(p);
  await through(t, p, who === 'staff' ? await pagesOf(t, p, who) : ROUTES[who], () => look(t, p));
};
const sheets = async (t, p, who) => {
  const found = [];
  for (const [path, button] of SHEETS[who]) {
    await p.open(path);
    const at = p.page.locator(button).filter({ visible: true }).first();
    if (!(await at.count())) continue; // on a computer it stands beside the page
    await at.focus();
    await p.page.keyboard.press('Enter');
    const sheet = p.page.locator('dialog[open]').last();
    await sheet.waitFor().catch(() => t.check(false, `${path} ${button}: nothing opens`));
    await p.page.waitForTimeout(300);
    t.check(await sheet.evaluate((d) => d.contains(document.activeElement)), `${path} ${button}: the focus stays behind the sheet`);
    found.push(...(await look(t, p)).map((x) => `${x}, on ${path} ${button}`));
    await p.page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    t.check(await at.evaluate((b) => b === document.activeElement), `${path} ${button}: after Escape the focus is not on the button again`);
  }
  t.check(!found.length, [`${found.length} in all`, ...found].join('\n'));
};
/** Every page of theirs; for a student also the one that says how to submit an application oneself, for our staff a student and an institution. */
const pagesOf = async (t, p, who) => {
  if (who === 'staff') {
    const { students } = await p.api('GET', '/staff/students?q=talaba');
    const { institutions } = await p.api('GET', '/data/institutions?country=KR');
    const place = `/staff/data/u/${institutions.find((x) => x.slug === 'demo-hangang').id}`;
    return [...ROUTES.staff, `/staff/students/${students[0].id}`, place, `${place}?view=general`, `${place}?view=programs`];
  }
  if (who !== 'student') return ROUTES[who];
  const { id } = await t.application(p, { by: 'student', sent: true });
  await (await t.member()).api('POST', `/applications/${id}/status`, { status: 'preparing' });
  return [...ROUTES.student, `/apps/${id}`];
};
const day = (n) => new Date(Date.now() + n * 864e5 + 5 * 36e5).toISOString().slice(0, 10);
const long = (run, limit = 240_000) => Object.assign(run, { limit });
/** From stop to stop through every page of these people, with the keys alone. */
const stops = (people) => async (t) => {
  if (t.phone) return;
  for (const [who, p] of await people(t)) {
    dead(t);
    await opened(p);
    // The log grows while others are at work, and pushes away the line the keys are on: here it stands still.
    const log = new Map();
    await p.page.route('**/api/admin/log**', async (route) => {
      const at = route.request().url();
      if (!log.has(at)) log.set(at, await (await route.fetch()).text());
      await route.fulfill({ contentType: 'application/json', body: log.get(at) });
    });
    // What opens the program takes the keys from a browser that has no window.
    await through(t, p, (await pagesOf(t, p, who)).filter((x) => !x.includes('login?')), async () => {
      const found = [];
      await p.page.evaluate(() => document.querySelectorAll('a, button, input, select, textarea, summary, [tabindex]').forEach((e) => (e.dataset.here = 'yes')));
      // Some pages begin at their first field: the round goes on until a stop comes again.
      let n = 0;
      for (let out = 0, still = 0; n < 300 && out < (t.engine === 'firefox' ? 12 : 2); n++) { // Firefox goes through its own buttons too
        await p.page.keyboard.press('Tab');
        if (t.engine !== 'chromium') await p.page.waitForTimeout(30); // they scroll a moment later
        let at = await p.page.evaluate(focused);
        // On its way out of the page Firefox now and then stays at the last stop for one press more: the keys have not come round yet.
        if (at?.same && t.engine === 'firefox' && ++still < 5) continue;
        if (at?.again) break;
        // The more there is to do, the later: only what stays out of sight is hidden.
        for (let i = 0; at?.free < 3 && t.engine !== 'chromium' && i < 10; i++) {
          await p.page.waitForTimeout(100);
          at = await p.page.evaluate(focused);
        }
        // Of these two the keys leave the page at its end; a person comes back in at the top.
        if (!at && !out && t.engine !== 'chromium') {
          await p.page.evaluate(() => [...document.querySelectorAll('a[href], button')].find((e) => e.checkVisibility())?.focus());
          if ((await p.page.evaluate(focused))?.again) break;
        }
        if (!at) out++;
        else if (!at.ring) found.push(`no ring: ${at.words}`);
        else if (at.free < 3) found.push(`the focus is hidden: ${at.words}`);
      }
      return [...found, ...(await p.page.evaluate(missed, n < 300))];
    });
  }
};

export default {
  'every route of the app is gone through here': async (t) => {
    const table = readFileSync(new URL('../../src/client/app.tsx', import.meta.url), 'utf8');
    const listed = Object.values(ROUTES).flat().map((x) => x.split('?')[0]);
    const lost = [...table.matchAll(/^ {2}page\('([^']+)'/gm)].map(([, path]) => path).filter((path) => {
      const like = new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`);
      return ![...STATES, ...ONE].includes(path) && !listed.some((x) => like.test(x));
    });
    t.check(!lost.length, `not in the lists of this file: ${lost.join(', ')}`);
  },
  'somebody new: every page can be read, heard and pressed': long(async (t) => every(t, await t.guest('ru'), 'guest')),
  'a student: every page can be read, heard and pressed': long(async (t) => every(t, await t.student({ profile: true }), 'student')),
  'chosen universities, their papers, and sending what is ready: so can they': async (t) => {
    const s = await t.student({ profile: true });
    const places = t.openPlaces((await t.catalog(s)).universities).slice(0, 3);
    await s.open('/');
    await s.page.evaluate((v) => localStorage.setItem('apply_choice', JSON.stringify(v)), places.map((x) => ({ id: x.university_id, program: x.program_code })));
    await through(t, s, ['/choose', '/?way=1'], () => look(t, s));
    for (const nth of [0, 1]) await t.application(s, { papers: true, nth });
    await through(t, s, ['/docs', '/', '/apps'], () => look(t, s));
    await s.press('Tekshiruvga yuborish');
    await s.page.getByRole('dialog').locator('.ch-go').first().waitFor();
    const bad = await look(t, s);
    t.check(!bad?.length, `the sheet: ${JSON.stringify(bad)}`);
  },
  'a paper kept from the first field: its kind, the list on this device, and the question after signing up': async (t) => {
    const g = await t.guest();
    await g.open('/');
    await g.page.locator('.wy textarea').fill('IELTS 5, universitetni bitirganman');
    await g.page.locator('.wy button[type=submit]').click();
    await g.page.locator('.wy-result[aria-busy=false]').waitFor();
    const right = async (what) => {
      const bad = await look(t, g);
      t.check(!bad?.length, `${what}: ${JSON.stringify(bad)}`);
    };
    await g.page.locator('.wy input[type=file]').setInputFiles({ name: 'varaq.pdf', mimeType: 'application/pdf', buffer: page('Good morning, the weather is fine today and tomorrow.') });
    const box = g.page.locator('.wy-papers');
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check({ timeout: 60_000 });
    await box.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await box.getByText('Hujjat turini tanlang.').waitFor();
    await right('a kind that is missing');
    await box.getByLabel('Bu qaysi hujjat?').selectOption('language_cert');
    await box.getByLabel('Qaysi imtihon?').selectOption('ielts');
    await box.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await g.page.locator('.ch-held [data-held]').waitFor();
    // The word that it is kept lies over the foot of the page while it is there.
    await g.page.locator('.toast').first().waitFor();
    await g.page.locator('.toast').first().waitFor({ state: 'detached' });
    await right('the papers on this device');
    await g.open('/register');
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.type('Email', `e${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
    await g.type('Parol', t.PASSWORD);
    await g.page.getByRole('checkbox').check();
    await g.press('Ro‘yxatdan o‘tish');
    await g.page.locator('.ch-held.bring').waitFor();
    await right('the question after signing up');
  },
  'a student with an application: so can the pages that speak of it': async (t) => {
    const s = await t.student({ profile: true });
    const { slug, program_code } = await t.application(s);
    await through(t, s, [`/u/${slug}/${program_code}`, '/study', '/docs', '/docs?tab=mine'], () => look(t, s));
  },
  'an application in every state: the student and our staff can read, hear and press all of it': long(async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const m = await t.member('staff', 'ru');
    const { id } = await t.application(s, { by: 'student' });
    const step = (body) => m.api('POST', `/applications/${id}/status`, body);
    let at = 'preparing';
    const mark = (to, more) => async () => (await s.api('POST', `/applications/${id}/mark`, { from: at, to, ...more }), (at = to));
    const steps = {
      draft: () => {},
      full: () => t.hands(s.api, id, s.person),
      submitted: () => s.api('POST', `/applications/${id}/submit`),
      returned: () => step({ status: 'fix', note: 'The scan is cut off on the right' }),
      again: () => s.api('POST', `/applications/${id}/submit`),
      preparing: () => step({ status: 'preparing' }),
      sent: mark('sent', { number: 'A-2027' }),
      mailed: mark('mailed', { courier: 'DHL', tracking: 'AB 123' }),
      review: mark('review'),
      fix: mark('fix', { note: 'A bank statement in English' }),
      interview: mark('interview', { interview_at: `${day(9)}T06:00:00.000Z`, interview_place: 'Zoom' }),
      waitlist: mark('waitlist'),
      rejected: mark('rejected'),
      accepted: mark('accepted', { offer_until: day(20) }),
      enrolled: () => s.api('POST', `/applications/${id}/offer`, { accept: true }),
    };
    /** What the button of a state asks. */
    const asks = { draft: 'I have already submitted it', full: 'Send for checking', preparing: 'I have submitted it', sent: 'The university has answered', accepted: 'I have confirmed the place' };
    await through(t, { page: s.page, open: async (x) => (await steps[x](), s.open(`/apps/${id}`)) }, Object.keys(steps), async (x) => {
      const found = await look(t, s);
      if (asks[x]) {
        await s.press(asks[x]);
        await s.page.locator('dialog[open]').waitFor();
        found.push(...(await look(t, s)));
      }
      if (x === 'draft' || x === 'full') return found; // not a matter of ours yet
      await m.open(`/staff/queue/${id}`);
      return [...found, ...(await look(t, m)).map((y) => `the desk: ${y}`)];
    });
    await through(t, s, ['/', '/apps', '/notifications'], () => look(t, s));
    await through(t, m, ['/staff/queue', '/notifications'], () => look(t, m));
  }),
  'our staff: every page can be read, heard and pressed': long(async (t) => every(t, await t.member('staff', 'en'), 'staff')),
  'an administrator: every page can be read, heard and pressed': long(async (t) => every(t, await t.member('admin', 'ru'), 'admin')),
  'what opens on top of a page takes the focus, gives it back, and can be read, heard and pressed': long(async (t) => {
    await sheets(t, await t.guest('en'), 'guest');
    await sheets(t, await t.student({ profile: true, lang: 'ru' }), 'student');
    await sheets(t, await t.member('admin', 'en'), 'admin');
  }),

  'an empty form names what is missing, and the first of it has the focus': async (t) => {
    const p = await t.guest();
    await opened(p);
    await through(t, p, ['/login', '/register', '/setup'], async () => {
      await p.page.locator('form button[type=submit]').click();
      const first = p.page.locator('[aria-invalid=true]').first();
      await first.waitFor();
      await t.until(() => first.evaluate((e) => e === document.activeElement), 'the first wrong field has no focus');
      return look(t, p);
    });
  },

  'with letters twice as large on a phone all words are there, none on another': long(async (t) => {
    if (!t.phone || t.engine !== 'chromium') return; // only there a test can make the letters of the device larger
    for (const [who, p] of [['guest', await t.guest('ru')], ['student', await t.student({ profile: true, lang: 'en' })], ['staff', await t.member('staff', 'ru')], ['admin', await t.member('admin', 'ru')]]) {
      dead(t);
      await opened(p);
      const cdp = await p.ctx.newCDPSession(p.page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await through(t, p, await pagesOf(t, p, who), async () => {
        await p.page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
        return p.page.evaluate(stumbles, { letters: true });
      });
    }
  }),

  'somebody new: with the keys alone every stop can be seen, and nothing holds them': long(stops(async (t) => [['guest', await t.guest()]])),
  'a student: with the keys alone every stop can be seen, and nothing holds them': long(stops(async (t) => [['student', await t.student({ profile: true })]])),
  'our staff: with the keys alone every stop can be seen, and nothing holds them': long(stops(async (t) => [['staff', await t.member()], ['admin', await t.member('admin')]])),

  'the keys go on where the eye is: on a new page, on the way back, and when a line has gone': async (t) => {
    const s = await t.student({ profile: true });
    const on = (css) => t.until(() => s.page.evaluate((x) => !!document.activeElement?.matches(x), css), `the focus is not on ${css}`).catch(async (e) => {
      e.message += `, but on ${await s.page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160))}`;
      throw e;
    });
    await s.open('/study');
    const link = s.page.locator('.fr-title').nth(1);
    const to = await link.getAttribute('href');
    await link.focus();
    await s.page.keyboard.press('Enter');
    await s.at(new RegExp(`^${to}$`));
    await on('h1');
    await s.page.goBack();
    await on(`a[href="${to}"]`);
    if (!t.phone) {
      await s.page.getByRole('button', { name: 'Natijalarga o‘tish' }).press('Enter');
      await on('.fr-title');
    }

    await sends(s.api, { type: 'passport', part: 'main', file: pdf('Passport', 'MALIKA KARIMOVA') });
    await sends(s.api, { type: 'photo', part: 'main', file: photo() });
    await s.open('/docs?tab=mine');
    await s.page.locator('.pa-mine').first().focus();
    await s.page.keyboard.press('Enter');
    await s.press('Hujjatni o‘chirish');
    await on('dialog[open] *');
    await s.press('O‘chirish');
    await t.until(async () => (await s.page.locator('.pa-mine').count()) === 1, 'the document is still in the list');
    await on(t.phone ? '.pa-mine' : '#main h2');
  },

  'in the program for Windows Ctrl and a number open the places of the menu': async (t) => {
    if (t.phone) return;
    const s = await t.student({ profile: true });
    await s.ctx.addInitScript(() => (window.applyFuture = { platform: 'win32', version: '1.0.0', google() {}, notify() {}, badge() {}, look() {}, onOpen() {} }));
    await s.open('/study');
    const places = await s.page.locator('.nav-item').evaluateAll((all) => all.map((e) => [e.getAttribute('href'), e.getAttribute('aria-keyshortcuts')]));
    for (const [to, keys] of places) {
      await s.page.keyboard.press(keys);
      await s.at(new RegExp(`^${to}$`));
      await s.ready();
    }
    t.check(places.length === 7, `places of the menu: ${places.length}`);
  },
};
