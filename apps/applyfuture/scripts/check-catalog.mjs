// Checks draft files before anybody imports them (catalog/FORMAT.md says how they are written):
//   node scripts/check-catalog.mjs [--texts <folder>] [file or folder …]        without a path: catalog/drafts
// --texts  a folder with the text of the pages, <folder>/<slug or country>/<source>.txt: every quote has to stand there word for word.
// Prints what is wrong; figures and days that do not stand in their own quote, for a second look; what a student would
// still find undetermined. Ends with an error if anything is wrong.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { anyScore, TESTS } from '../src/shared/names.ts';
import { compile } from '../src/shared/publish.ts';
import { isCountryDraft, PROGRAM_TABLES, readCountryDraft, readDraft } from '../src/shared/facts.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--texts');
const [, texts] = at < 0 ? [] : args.splice(at, 2);
if (at >= 0 && !texts) throw new Error('--texts: which folder?');
const root = fileURLToPath(new URL('../catalog/drafts', import.meta.url));
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);
const files = (args.length ? args : [root]).flatMap(walk);

/** Line breaks, columns, soft hyphens and the control signs of a PDF do not count; the words and figures of a page do. */
const plain = (s) => s.normalize('NFKC').replace(/[\u0000-\u001f\u00ad\u200b-\u200f\ufeff]/g, '').replace(/[‘’ʼ`´]/g, "'").replace(/[“”„]/g, '"').replace(/[‐-―−]/g, '-').replace(/\s+/g, '').toLowerCase();
function misquoted(name, facts) {
  const pages = {};
  return facts.flatMap(({ where, row, source }) => {
    if (!row.quote) return [];
    pages[source] ??= [`${source}.txt`].map((f) => join(texts, name, f)).filter(existsSync).map((f) => plain(readFileSync(f, 'utf8')))[0] ?? null;
    if (pages[source] === null) return [`${where}: no text of the page "${source}" to compare with`];
    // " … " joins two places of the same page; what stands in [English: …] is our translation for the moderator.
    const parts = row.quote.replace(/\[English:[^\]]*\]/g, '').split(/\s*(?:…|\[\.\.\.\])\s*/).filter((x) => x.trim());
    return parts.length && parts.every((part) => pages[source].includes(plain(part))) ? [] : [`${where}: the quote is not on the page "${source}": ${row.quote.slice(0, 90)}`];
  });
}

const UNITS = { 만: 1e4, 천: 1e3, 억: 1e8, thousand: 1e3, million: 1e6 };
/** All figures of a text, however it writes thousands: "4,300,000", "4 300 000", "4.300.000", "430만". */
function figures(text) {
  const found = new Set();
  const add = (s) => found.add(Number(s));
  for (const [all] of text.matchAll(/\d{1,3}(?:[,. '’]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g)) {
    add(all.replace(/[,. '’]/g, ''));
    add(all.replace(',', '.'));
    all.split(/[,. '’]/).forEach(add);
  }
  for (const [, n, unit] of text.matchAll(/(\d[\d,.]*)\s*(만|천|억|thousand|million)/gi)) found.add(Math.round(Number(n.replace(/,/g, '')) * UNITS[unit.toLowerCase()]));
  ['one|first', 'two|second', 'three|third', 'four|fourth', 'five|fifth', 'six|sixth', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].forEach((w, i) => new RegExp(`\\b(${w})\\b`, 'i').test(text) && found.add(i + 1));
  return found;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Scores, sums and days of a row that its own quote does not show: mistyped, or proved elsewhere on the page. (0: "free", "no lowest score".) */
function unquoted({ row }) {
  if (!row.quote) return [];
  const quote = row.quote.normalize('NFKC');
  const known = figures(quote);
  const levels = row.test && (row.test.startsWith('cefr_') || row.test === 'jlpt' || TESTS[row.test]?.levels);
  const any = row.test && [row.min_total, row.min].some((n) => typeof n === 'number' && anyScore(row.test, n));
  const numbers = levels || any ? [] : [row.min_total, row.min, row.max, row.years, row.amount, row.amount_min, row.amount_max, ...Object.values(row.sections ?? {}), ...Object.values(row.on ?? {})];
  const days = ['opens', 'closes', 'docs_by', 'result_on', 'starts_on', 'valid_from', 'valid_until', 'issued_from'].map((k) => row[k]).filter((d) => typeof d === 'string');
  const shown = (day) => {
    const [, m, d] = day.split('-').map(Number);
    return known.has(d) && (known.has(m) || quote.toLowerCase().includes(MONTHS[m - 1])) || new RegExp(`(^|\\D)0?${m}[./-]\\s?0?${d}(?!\\d)`).test(quote);
  };
  return [...numbers.filter((n) => typeof n === 'number' && n && !known.has(n)), ...days.filter((d) => !shown(d))];
}

/** The document students would read if a moderator confirmed every row of the file today. */
function document({ institution, sources, accreditations, programs }) {
  const names = Object.keys(sources);
  let id = 0;
  const stored = (x) => ({ id: ++id, row: x.row, state: x.row.said ? 'confirmed' : 'unknown', source_id: names.indexOf(x.source) + 1, checked_at: sources[x.source]?.seen_at ?? '2026-01-01', replaces_id: null });
  return compile({
    institution, sources: names.map((n, i) => ({ id: i + 1, ...sources[n] })), accreditations: accreditations.map(stored),
    programs: programs.map((p) => ({ ...stored(p), facts: Object.fromEntries(PROGRAM_TABLES.map((t) => [t, p.facts[t].map(stored)])) })),
  });
}

const seen = new Map();
const sum = { institutions: 0, programs: 0, facts: 0, unsaid: 0, bad: 0 };
for (const file of files) {
  let problems = [];
  const open = [];
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    const folder = basename(dirname(resolve(file)));
    if (isCountryDraft(raw)) {
      const { draft, problems: found } = readCountryDraft(raw);
      problems = found;
      if (basename(file) !== 'country.json') problems.push('the file of a country is called country.json');
      if (draft.country.toLowerCase() !== folder) problems.push(`country ${draft.country} is not the folder's name`);
      if (texts) problems.push(...misquoted(draft.country, draft.rules.map((x, n) => ({ ...x, where: `country_visa_rules.${n}` }))));
      sum.facts += draft.rules.length;
    } else {
      const { draft, problems: found } = readDraft(raw);
      problems = found;
      const { slug, country } = draft.institution;
      if (slug !== basename(file, '.json')) problems.push(`slug "${slug}" is not the file's name`);
      if (String(country).toLowerCase() !== folder) problems.push(`country ${country} is not the folder's name`);
      if (seen.has(slug)) problems.push(`the same slug is in ${seen.get(slug)}`);
      seen.set(slug, file);
      const facts = [
        ...draft.accreditations.map((x, n) => ({ ...x, where: `accreditations.${n}` })),
        ...draft.programs.flatMap((p) => [{ ...p, where: p.row.code }, ...PROGRAM_TABLES.flatMap((t) => p.facts[t].map((x, n) => ({ ...x, where: `${p.row.code}.${t}.${n}` })))]),
      ];
      if (texts) problems.push(...misquoted(slug, facts));
      sum.institutions++;
      sum.programs += draft.programs.length;
      sum.facts += facts.length;
      sum.unsaid += facts.filter((x) => !x.row.said).length;
      for (const x of facts) for (const n of unquoted(x)) open.push(`${x.where}: ${n} is not in its quote`);
      if (!draft.accreditations.length) open.push('no proof of recognition: students see nothing of it until somebody has added one from the official register');
      if (!problems.length) {
        for (const p of document(draft).programs) {
          const lacks = [
            !p.intakes.some((i) => i.sure) && 'dates', p.routes.some((r) => r.kind === 'any' || r.proof.state !== 'confirmed') && 'language', !p.needs.some((n) => n.kind === 'education') && 'education',
            !p.fees.some((f) => f.kind === 'tuition' && f.min !== null) && 'price', !p.fees.some((f) => f.kind === 'application' && f.min !== null) && 'application fee',
            (!p.docs.length || p.unlisted) && 'papers', !p.apply_url && 'where to apply',
          ].filter(Boolean);
          if (lacks.length) open.push(`${p.code}: not determined: ${lacks.join(', ')}`);
        }
      }
    }
    if (JSON.stringify(raw).includes('"quote":null')) problems.push('quote null: a draft gives the words of its page, only the catalog itself may leave them out');
  } catch (e) {
    problems.push(String(e.message));
  }
  if (problems.length) sum.bad++;
  if (problems.length || open.length) console.log([`${problems.length ? '✗' : '·'} ${file}`, ...problems.map((x) => `✗ ${x}`), ...open].join('\n    '));
}
console.log(`${sum.institutions} institutions, ${sum.programs} programmes, ${sum.facts} facts (${sum.unsaid} the pages do not say), ${sum.bad} files with problems`);
process.exitCode = sum.bad ? 1 : 0;
