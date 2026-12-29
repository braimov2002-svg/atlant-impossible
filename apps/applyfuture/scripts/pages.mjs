// Reads official pages the way a polite visitor does: robots.txt first, one request at a time for each host with a pause between them.
// scripts/compare-pages.mjs uses it. What a site or the network refuses stays unread, and the reason is kept.
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import { hwpText } from './hwp.mjs';

const AGENT = 'Mozilla/5.0 (compatible; page-check/1.0)';
const PAUSE = 2500;
const LIMIT = 60_000;
const LARGEST = 80e6;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', zwnj: '', zwj: '', lrm: '', rlm: '', ndash: '–', mdash: '—', minus: '−', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', hellip: '…', bull: '•', middot: '·', euro: '€', pound: '£', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™', deg: '°', sect: '§', para: '¶', ordm: 'º', ordf: 'ª', sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', times: '×', divide: '÷', plusmn: '±', le: '≤', ge: '≥', ne: '≠', rarr: '→', larr: '←', uarr: '↑', darr: '↓', szlig: 'ß', aelig: 'æ', AElig: 'Æ', oslash: 'ø', Oslash: 'Ø', oelig: 'œ', OElig: 'Œ', iexcl: '¡', iquest: '¿', acute: '´', uml: '¨', cedil: '¸', num: '#', excl: '!', percnt: '%', lpar: '(', rpar: ')', comma: ',', period: '.', colon: ':', semi: ';', sol: '/', lowbar: '_', commat: '@', ast: '*', plus: '+', equals: '=', NewLine: '\n', Tab: '\t' };
const MARKS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030a', cedil: '\u0327', caron: '\u030c' };
const unescape = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z][a-z\d]*));?/gi, (all, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  if (code) return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  if (!name) return all;
  if (Object.hasOwn(NAMED, name)) return NAMED[name];
  const [, letter, mark] = /^([a-z])([a-z]+)$/i.exec(name) ?? [];
  return Object.hasOwn(MARKS, mark ?? '') ? (letter + MARKS[mark]).normalize('NFC') : all;
});
/** The words of a page, without its programs, styles and notes in the code. */
export const textOf = (html) => unescape(html
  .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
  .replace(/<(script|style|template|noscript|svg)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
  .replace(/<\/?[a-z!?](?:"[^"]*"|'[^']*'|[^'">])*>/gi, ' '));

/** Does robots.txt let us read this address? A rule for everybody counts, and so does one for the crawlers of our kind. */
export function allowed(robots, url) {
  const { pathname, search } = new URL(url);
  const path = pathname + search;
  const groups = [];
  let open = null;
  for (const raw of robots.split(/\r\n?|\n/)) {
    const [, key, value] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(raw) ?? [];
    if (!key) continue;
    const k = key.toLowerCase();
    const v = value.trim();
    if (k === 'user-agent') {
      if (!open || open.rules.length || open.delay) groups.push(open = { agents: [], rules: [], delay: 0 });
      open.agents.push(v.toLowerCase());
    } else if (open && (k === 'allow' || k === 'disallow')) open.rules.push([k === 'allow', v]);
    else if (open && k === 'crawl-delay') open.delay = Number(v) || 0;
  }
  const fits = (rule) => new RegExp(`^${rule.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$')}`).test(path);
  const of = (mine) => groups.filter((g) => g.agents.some(mine));
  const free = (list) => {
    const [best] = list.flatMap((g) => g.rules).filter(([, r]) => r && fits(r)).sort((a, b) => b[1].length - a[1].length || b[0] - a[0]);
    return !best || best[0];
  };
  const [all, ours] = [of((a) => a === '*'), of((a) => /claude|anthropic/.test(a))];
  return { ok: free(all) && free(ours), delay: Math.max(0, ...[...all, ...ours].map((g) => g.delay)) };
}

const why = (e) => {
  const list = [];
  for (let x = e; x; x = x.cause) list.push(x.name === 'TimeoutError' ? 'no answer in time' : `${x.code ?? ''} ${x.message ?? x}`.trim());
  const all = list.join(': ').replace(/\s+/g, ' ').slice(0, 200);
  return /tunnel|Proxy response|ERR_PROXY/i.test(all) ? `the network refuses this host (${all})` : all;
};
const get = (url, from) => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(LIMIT), headers: { ...(from && { referer: from }), 'user-agent': AGENT, accept: 'text/html,application/pdf,*/*;q=0.8', 'accept-language': 'en,ko;q=0.8,de;q=0.8,it;q=0.8' } });

/** The PDFs of a packed file: some offices put one guide in four languages into it. Of anything else, and of what would be too large unpacked, none. */
export function pdfsIn(body) {
  if (body.subarray(0, 4).toString('latin1') !== 'PK\x03\x04') return [];
  let room = LARGEST;
  try {
    const files = unzipSync(body, { filter: (f) => /\.pdf$/i.test(f.name) && (room -= f.originalSize) >= 0 });
    return Object.values(files).map((x) => Buffer.from(x)).filter((x) => x.subarray(0, 1024).includes('%PDF-'));
  } catch {
    return [];
  }
}

/** The guide that a page shows inside itself: the university builder "K2Web" names its file in a hidden field. */
export const shownIn = (html, url) => {
  const [field] = /<input[^>]*\bid=["']pdfFilePath["'][^>]*>/i.exec(html) ?? [];
  const at = /\bvalue=["']([^"']+)["']/i.exec(field ?? '')?.[1];
  const to = at && new URL(at.replace(/&amp;/g, '&'), url);
  return to && to.origin === new URL(url).origin ? to.href : null;
};

export class Refused extends Error {}
/** Reads the pages of one host after the other. `visit(url)`: { url, status, kind, text, html? } or an error that says why not. */
export class Reader {
  #robots = new Map();
  #next = new Map();
  /** Hosts that did not answer: they get more time between two requests. */
  #tired = new Set();

  async #turn(host, delay = 0) {
    const wait = (this.#next.get(host) ?? 0) - Date.now();
    this.#next.set(host, Math.max(Date.now(), this.#next.get(host) ?? 0) + Math.max(this.#tired.has(host) ? 6 * PAUSE : PAUSE, Math.min(delay, 60) * 1000));
    if (wait > 0) await sleep(wait);
  }
  /** The rules of a host, read once. No answer or a broken one means: do not read. */
  async rules(url) {
    const { origin, host } = new URL(url);
    if (!this.#robots.has(origin)) this.#robots.set(origin, (async () => {
      let at = `${origin}/robots.txt`;
      for (let hop = 0; hop < 5; hop++) {
        await this.#turn(new URL(at).host);
        const r = await get(at);
        const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
        if (to) { at = new URL(to, at).href; await r.body?.cancel(); continue; }
        // 401 and 403: the rules are there, and we are not let near them. That is no yes.
        if (r.status >= 500 || [401, 403, 429].includes(r.status)) throw new Refused(`robots.txt of ${host}: ${r.status}`);
        const text = r.ok ? await r.text() : '';
        return /^\s*</.test(text) ? '' : text;
      }
      return '';
    })().catch((e) => { throw e instanceof Refused ? e : new Refused(`robots.txt of ${host}: ${why(e)}`); }));
    return this.#robots.get(origin);
  }
  async may(url) {
    const a = allowed(await this.rules(url), url);
    if (!a.ok) throw new Refused('robots.txt asks not to read this page');
    return a;
  }

  async visit(start, from) {
    let url = start;
    for (let hop = 0; hop < 6; hop++) {
      const { delay } = await this.may(url);
      await this.#turn(new URL(url).host, delay);
      let r, body;
      try {
        r = await get(url, from);
        const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
        if (to) { await r.body?.cancel(); url = new URL(to, url).href; continue; }
        if (Number(r.headers.get('content-length')) > LARGEST) throw new Refused('the file is too large');
        body = Buffer.from(await r.arrayBuffer());
      } catch (e) {
        if (e instanceof Refused) throw e;
        this.#tired.add(new URL(url).host);
        throw new Error(why(e));
      }
      if (r.headers.get('cf-mitigated') || (r.status === 403 && /challenge|captcha/i.test(body.toString('latin1')))) throw new Refused(`the site asks for a proof of being a person (${r.status})`);
      if (!r.ok) throw Object.assign(new Error(`the site answers ${r.status}`), { status: r.status });
      if (body.subarray(0, 1024).includes('%PDF-')) {
        const { text, ocr } = await pdfText(body);
        if (text.replace(/\s/g, '').length < 200) throw new Refused('its words are drawn as pictures, and could not be recognised');
        return { url, kind: 'pdf', body, text, ocr };
      }
      if (/^\x89PNG|^\xff\xd8\xff/.test(body.subarray(0, 4).toString('latin1'))) {
        const text = await pictureText(body);
        if (text.replace(/\s/g, '').length < 200) throw new Refused('its words are drawn as pictures, and could not be recognised');
        return { url, kind: 'picture', body, text, ocr: true };
      }
      const packed = pdfsIn(body);
      if (packed.length) {
        const all = [];
        for (const one of packed) all.push(await pdfText(one));
        const text = all.map((x) => x.text).join('\n\n');
        if (text.replace(/\s/g, '').length < 200) throw new Refused('its words are drawn as pictures, and could not be recognised');
        return { url, kind: 'pdf', body, text, ocr: all.some((x) => x.ocr) };
      }
      const hwp = hwpText(body);
      if (hwp && hwp.replace(/\s/g, '').length >= 200) return { url, kind: 'hwp', body, text: hwp };
      if (body[0] === 0xd0 && body[1] === 0xcf || body.subarray(0, 2).toString() === 'PK') throw new Refused(`a file of a kind that is not read here (${body[0] === 0xd0 ? 'an old office file, or an HWP file that is locked' : 'a packed or new office file'})`);
      const head = body.subarray(0, 4096).toString('latin1');
      const set = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
      let html;
      try { html = new TextDecoder(set).decode(body); } catch { html = body.toString('utf8'); }
      const guide = !from && shownIn(html, url);
      const inside = guide && (await this.visit(guide, url));
      // What was copied out of a guide made of pictures counts for that guide: its file is kept, not the page around it.
      return { url, kind: 'html', body: inside?.ocr ? inside.body : body, html, text: `${textOf(html)}${inside && inside.kind !== 'html' ? `\n\n${inside.text}` : ''}`, ...(inside?.ocr && { ocr: true }) };
    }
    throw new Error('it leads from one address to the next');
  }

  /** The same page in a browser, for one that programs put together. It loads only from its own site, by the same rules; no pictures, no films. */
  async render(browser, url) {
    const { delay } = await this.may(url);
    await this.#turn(new URL(url).host, delay);
    const own = new URL(url).hostname.replace(/^www\./, '');
    // All of the page in one tall window and nothing that moves: some numbers stand at half of what they say until somebody scrolls to them.
    const context = await browser.newContext({ locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1280, height: 12_000 } });
    try {
      const page = await context.newPage();
      await page.route('**/*', async (route) => {
        const q = route.request();
        if (!/^https?:/.test(q.url())) return route.continue();
        if (!`.${new URL(q.url()).hostname}`.endsWith(`.${own}`) || /^(image|media|font|stylesheet|ping|websocket)$/.test(q.resourceType())) return route.abort();
        return this.may(q.url()).then(() => route.continue(), () => route.abort()).catch(() => {});
      });
      const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: LIMIT });
      if (!r?.ok()) throw new Error(`the site answers ${r?.status()} to a browser`);
      await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
      // Numbers may count up before the eye ("1 %" on the way to "10 %"): the page is read when it says the same twice, or not at all.
      let was = textOf(await page.content());
      for (let n = 0; ; n++) {
        await page.waitForTimeout(500);
        const now = textOf(await page.content());
        if (now === was) return { url: page.url(), text: now };
        if (n === 20) throw new Error('the page does not come to rest');
        was = now;
      }
    } finally {
      await context.close();
    }
  }
}

const run = promisify(execFile);
/** The letters in all pictures (*.png) of a folder, recognised in several ways: one way after the other, each with its pages in order. */
async function recognised(dir, out) {
  const jobs = readdirSync(dir).filter((f) => f.endsWith('.png')).sort().flatMap((f) => [['eng', '3'], ['eng', '4'], ['eng', '6'], ['eng+kor', '3'], ['eng+kor', '6'], ['kor', '6']].map((how, n) => ({ f, how, n })));
  const read = [];
  await Promise.all(Array.from({ length: 3 }, async () => { for (let j; (j = jobs.shift());) (read[j.n] ??= {})[j.f] = await out('tesseract', [join(dir, j.f), '-', '-l', j.how[0], '--psm', j.how[1]]); }));
  return read.map((pages) => Object.keys(pages).sort().map((f) => pages[f]).join('\n')).join('\n\n');
}
/** A notice that is itself a picture. It is enlarged first: small letters are recognised badly. */
async function pictureText(body) {
  const dir = mkdtempSync(join(tmpdir(), 'page-'));
  const out = async (program, args) => (await run(program, args, { maxBuffer: 2e8, timeout: 300_000, env: { ...process.env, OMP_THREAD_LIMIT: '1' } })).stdout;
  try {
    if (!(await run('tesseract', ['--version']).catch(() => null))) return '';
    writeFileSync(join(dir, 'picture'), body);
    await out('convert', [join(dir, 'picture'), '-resize', '300%', '-colorspace', 'Gray', join(dir, 'p.png')]);
    return await recognised(dir, out);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/**
 * All three ways pdftotext reads a file: as it is set, block by block, and in the order it was written. A cell of several lines often stands
 * together only in the last. `ocr`: the letters are only drawn there, and tesseract has recognised them, also in several ways.
 */
export async function pdfText(body) {
  const dir = mkdtempSync(join(tmpdir(), 'page-'));
  const file = join(dir, 'page.pdf');
  const out = async (program, args) => (await run(program, args, { maxBuffer: 2e8, timeout: 300_000, env: { ...process.env, OMP_THREAD_LIMIT: '1' } })).stdout;
  try {
    writeFileSync(file, body);
    const texts = await Promise.all([['-layout'], [], ['-raw']].map((how) => out('pdftotext', [...how, '-enc', 'UTF-8', file, '-'])));
    const text = texts.join('\n\n');
    // Read as it is only if most of its pages have words: else they are drawn, or written in signs of its own.
    const words = texts[0].split('\f').slice(0, -1).map((page) => page.replace(/[^\p{L}\d]/gu, '').length);
    if (words.filter((n) => n >= 100).length * 2 >= words.length || !(await run('tesseract', ['--version']).catch(() => null))) return { text, ocr: false };
    await out('pdftoppm', ['-r', '300', '-gray', '-png', '-l', '80', file, join(dir, 'p')]);
    return { text: `${text}\n\n${await recognised(dir, out)}`, ocr: true };
  } finally {
    rmSync(dir, { recursive: true });
  }
}
