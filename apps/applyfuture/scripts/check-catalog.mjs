// Checks draft files before anybody imports them (catalog/FORMAT.md says how they are written):
//   node scripts/check-catalog.mjs [--texts <folder>] [file or folder …]        without a path: catalog/drafts
// --texts  a folder with the text of the pages, <folder>/<slug or country>/<source>.txt: every quote has to stand there word for word.
// Prints what is wrong; figures and days that do not stand in their own quote, for a second look; what a student would
// still find undetermined. Ends with an error if anything is wrong.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/shared/publish.ts';
import { isCountryDraft, PROGRAM_TABLES, readCountryDraft, readDraft } from '../src/shared/facts.ts';
import { plain, stands, unquoted } from './quotes.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--texts');
const [, texts] = at < 0 ? [] : args.splice(at, 2);
if (at >= 0 && !texts) throw new Error('--texts: which folder?');
const root = fileURLToPath(new URL('../catalog/drafts', import.meta.url));
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);
const files = (args.length ? args : [root]).flatMap(walk);

function misquoted(name, facts) {
  const pages = {};
  return facts.flatMap(({ where, row, source }) => {
    if (!row.quote) return [];
    pages[source] ??= [`${source}.txt`].map((f) => join(texts, name, f)).filter(existsSync).map((f) => plain(readFileSync(f, 'utf8')))[0] ?? null;
    if (pages[source] === null) return [`${where}: no text of the page "${source}" to compare with`];
    return stands(row.quote, pages[source]) ? [] : [`${where}: the quote is not on the page "${source}": ${row.quote.slice(0, 90)}`];
  });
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
