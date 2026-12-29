// Opens the page of every fact of the draft files again, today, and says which facts still stand there word for word:
//   NODE_USE_ENV_PROXY=1 node scripts/compare-pages.mjs --out <folder> [--again] [--judge] [file or folder …]      without a path: catalog/drafts
// <folder>/results/<slug or country>.json gets one line for each row (scripts/auto-check.mjs brings them into the app), <folder>/pages keeps what was
// read today: started again, it goes on where it stopped. --again: try once more what could not be read, or not in a browser; --judge: read nothing, only compare.
// `ocr` in a line: the page is a picture of its text, and its letters were recognised by tesseract.
// A row is ok only if nothing speaks against it. When in doubt it is not, and waits for a person. The files are never changed.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tashkentToday } from '../src/shared/dates.ts';
import { isCountryDraft, lacksProof, PROGRAM_TABLES, readCountryDraft, readDraft, topicOf } from '../src/shared/facts.ts';
import { doubts } from './proof.mjs';
import { partsOf, plain } from './quotes.mjs';
import { Reader, Refused } from './pages.mjs';

/** " | " in a quote is the border between two cells of a table: no word, and a page read as text has none there. */
const bare = (s) => s.replace(/[|ㅣ│]/g, ' ');
/** Stars, bullets and small raised letters are not recognised in a picture: there only words, figures and what stands inside a figure count. */
const words = (s) => plain(bare(s)).replace(/(?<!\d)[.,:]|[.,:](?!\d)|[^\p{L}\d%€$₩.,:]/gu, '');
/** A page as it is compared: { text, ocr, gaps }; `gaps`: where a word begins, or two figures side by side would look like one. */
export function pageOf({ text, ocr = false }) {
  if (ocr) return { text: words(text), ocr };
  let all = '';
  const gaps = new Set();
  for (const word of bare(text).split(/\s+/)) { gaps.add(all.length); all += plain(word); }
  return { text: all, ocr, gaps };
}
/** "500 EUR" does not stand in "1,500 EUR": a figure at the edge of a quote has to end there on the page too. */
function whole(part, { text, gaps }) {
  const cut = (at) => !gaps.has(at) && (/\d\d/.test(text.slice(at - 1, at + 1)) || (!gaps.has(at - 1) && /\d[.,]\d/.test(text.slice(at - 2, at + 1))) || (!gaps.has(at + 1) && /\d[.,]\d/.test(text.slice(at - 1, at + 2))));
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) if (!cut(at) && !cut(at + part.length)) return true;
  return false;
}
export function stands(quote, page) {
  const parts = partsOf(bare(quote)).map(page.ocr ? words : plain);
  // Nothing but ornaments leaves no word to look for.
  return parts.some(Boolean) && parts.every((part) => (page.gaps ? whole(part, page) : page.text.includes(part)));
}
/** A register may hold several lists, also one of institutions that did not pass: the name has to stand in the list whose heading is quoted, and be the whole name ("X (branch)" is not X). */
export function listed(quote, page) {
  const parts = partsOf(bare(quote)).map(page.ocr ? words : plain);
  const { text, gaps } = page;
  // Letters recognised in a picture show neither where a name nor where a list ends.
  if (!gaps) return false;
  const letter = (at) => /[\p{L}\d]/u.test(text[at] ?? '');
  const alone = (part, at) => (gaps.has(at) || !letter(at - 1)) && text[at + part.length] !== '(' && (gaps.has(at + part.length) || !letter(at + part.length));
  const next = (n, from) => {
    if (n === parts.length) return true;
    for (let at = text.indexOf(parts[n], from); at >= 0; at = text.indexOf(parts[n], at + 1)) {
      if (n && (at - from > 2000 || /[□■◇◆]/.test(text.slice(from, at)))) return false;
      if ((n < parts.length - 1 || alone(parts[n], at)) && next(n + 1, at + parts[n].length)) return true;
    }
    return false;
  };
  return next(0, 0);
}
/** "#fees" is a place on a page; "#/fees" is a page of its own, on sites that put their pages together in the browser. */
export const address = (url) => (/#!?\//.test(url) ? url : url.replace(/#.*$/, ''));

/** Every row of a file, with its page. */
export function rowsOf(raw) {
  const country = isCountryDraft(raw);
  const { draft, problems } = country ? readCountryDraft(raw) : readDraft(raw);
  if (problems.length) throw new Error(problems.join('\n'));
  const row = (table, program) => (x) => ({ table, program, row: x.row, page: draft.sources[x.source] });
  return country
    ? { slug: draft.country, country: draft.country, names: [], rows: draft.rules.map(row('country_visa_rules', null)) }
    : {
      slug: draft.institution.slug, country: draft.institution.country, names: [draft.institution.name, draft.institution.name_local].filter(Boolean),
      rows: [...draft.accreditations.map(row('accreditations', null)), ...draft.programs.flatMap((p) => [row('programs', p.row.code)(p), ...PROGRAM_TABLES.flatMap((t) => p.facts[t].map(row(t, p.row.code)))])],
    };
}

/** `pages`: by address, `pageOf` and `moved`, or { error }. */
export function judge({ slug, country, names, rows }, pages, day) {
  const quotes = Map.groupBy(rows.filter((x) => x.row.said), (x) => address(x.page.url));
  const reason = ({ table, row, page }) => {
    const at = address(page.url);
    const read = pages.get(at);
    if (!read || read.error) return `page not read: ${read?.error ?? 'not tried'}`;
    if (!row.said) {
      // What a page does not say proves nothing where the page is no longer the one that was read.
      const others = quotes.get(at) ?? [];
      if (others.length ? !others.some((x) => stands(x.row.quote, read)) : read.moved || read.text.length < 200) return 'the page is no longer the one that was read';
      return '';
    }
    const lacks = lacksProof(table, page.kind);
    if (lacks) return `no proof from a page of this kind (${lacks})`;
    if (!row.quote) return 'no quote';
    if (!stands(row.quote, read)) return read.ocr ? 'the page is a picture, and the quote was not recognised in it' : 'the quote is not in the text of the page';
    if (table === 'accreditations' && !listed(row.quote, read)) return 'the name does not stand in the list that is quoted';
    return doubts(table, row, { country, names, page: read.text })[0] ?? '';
  };
  return {
    slug, checked_at: day,
    rows: rows.map((x) => {
      const why = reason(x);
      return { table: x.table, program: x.program, key: topicOf(x.table, x.row), ok: !why, why, url: x.page.url, ...(pages.get(address(x.page.url))?.ocr ? { ocr: true } : {}) };
    }),
  };
}

/**
 * A guide made of pictures may have been copied out page by page by somebody who did not know what is expected there: `at`/*.txt.
 * It counts for the very file it was copied from: `at`/of keeps the fingerprint (sha256) of that file.
 */
export function copied(at, raw) {
  if (!existsSync(join(at, 'of')) || !existsSync(raw) || readFileSync(join(at, 'of'), 'utf8').trim() !== createHash('sha256').update(readFileSync(raw)).digest('hex')) return '';
  return readdirSync(at).filter((f) => f.endsWith('.txt')).sort().map((f) => `\n\n${readFileSync(join(at, f), 'utf8')}`).join('');
}

const root = fileURLToPath(new URL('../catalog/drafts', import.meta.url));
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name) && !!args.splice(args.indexOf(name), 1);
  const at = args.indexOf('--out');
  const [, out] = at < 0 ? [] : args.splice(at, 2);
  if (!out) throw new Error('--out: which folder?');
  const [again, only] = [flag('--again'), flag('--judge')];
  const kept = join(out, 'pages');
  for (const d of [kept, join(out, 'results')]) mkdirSync(d, { recursive: true });
  const day = tashkentToday();
  const files = (args.length ? args : [root]).flatMap(walk).map((f) => rowsOf(JSON.parse(readFileSync(f, 'utf8'))));

  const wanted = Map.groupBy(files.flatMap((f) => f.rows), (x) => address(x.page.url));
  const keptAt = (url) => join(kept, `${createHash('sha256').update(url).digest('hex').slice(0, 24)}.json`);
  const load = (url) => {
    const p = existsSync(keptAt(url)) && JSON.parse(readFileSync(keptAt(url), 'utf8'));
    return p && p.day === day ? p : null;
  };
  if (!only) await readAll([...wanted.keys()].filter((url) => { const p = load(url); return !p || (again && (p.error || p.undrawn)); }), wanted, (url, { body, ...page }) => {
    if (body) writeFileSync(keptAt(url).replace(/json$/, 'raw'), body);
    writeFileSync(keptAt(url), JSON.stringify({ address: url, day, ...page }));
  });

  const pages = new Map([...wanted.keys()].map((url) => {
    const p = load(url);
    return [url, p && (p.error ? p : { moved: p.moved, ...pageOf(p.ocr ? { ...p, text: p.text + copied(join(out, 'read', basename(keptAt(url), '.json')), keptAt(url).replace(/json$/, 'raw')) } : p) })];
  }));
  const total = {};
  for (const f of files) {
    const result = judge(f, pages, day);
    writeFileSync(join(out, 'results', `${f.slug}.json`), JSON.stringify(result, null, 1));
    const bad = result.rows.filter((r) => !r.ok);
    console.log(`${f.slug}: ${result.rows.length - bad.length} ok, ${bad.length} not`);
    for (const r of bad) total[r.why] = (total[r.why] ?? 0) + 1;
  }
  for (const [why, n] of Object.entries(total).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)}  ${why}`);
}

/** Each host has its own queue; a few of them go at the same time. */
async function readAll(urls, wanted, keep) {
  const reader = new Reader();
  const queues = [...Map.groupBy(urls, (u) => new URL(u).host).values()].sort((a, b) => b.length - a.length);
  let browser;
  const chromium = async () => {
    // One page can bring it down: the next one gets a new one.
    if (browser && !(await browser).isConnected()) browser = undefined;
    return (browser ??= createRequire(import.meta.url)('playwright').chromium.launch({
      handleSIGTERM: false, handleSIGINT: false,
      executablePath: process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium', ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}),
    }));
  };
  let done = 0;
  const one = async (url) => {
    const read_at = new Date().toISOString();
    try {
      const p = await reader.visit(url);
      const moved = new URL(p.url).pathname !== new URL(url).pathname;
      const missing = (text) => { const t = pageOf({ text, ocr: p.ocr }); return wanted.get(url).filter((x) => x.row.said && !stands(x.row.quote ?? '', t)).length; };
      let { text } = p;
      let seen = '';
      let undrawn = false;
      // Something is not there: programs may put it on the page only in a browser.
      if (p.kind === 'html' && /<script/i.test(p.html) && (missing(text) || pageOf({ text }).text.length < 200)) {
        try {
          const drawn = await reader.render(await chromium(), p.url);
          text += `\n\n${drawn.text}`;
          seen = ', in a browser too';
        } catch (e) {
          undrawn = true;
          seen = `, not in a browser: ${String(e.message).split('\n')[0]}`;
        }
      }
      keep(url, { read_at, url: p.url, moved, kind: p.kind, undrawn, ocr: p.ocr, text, body: p.body });
      console.log(`${++done}/${urls.length} ${url}: ${pageOf({ text }).text.length} signs${p.ocr ? ' recognised in pictures' : ''}${seen}, ${missing(text)} quotes missing`);
    } catch (e) {
      keep(url, { read_at, error: e.message, refused: e instanceof Refused });
      console.log(`${++done}/${urls.length} ${url}: ${e.message}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, async () => { for (let q; (q = queues.shift());) for (const url of q) await one(url); }));
  await (await browser)?.close();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
