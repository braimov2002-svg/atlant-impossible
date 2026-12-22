// Turns the university files into SQL: node scripts/seed-catalog.mjs [--skip-bad] [file or folder …] > seed.sql
// A university an admin has edited stays as it is. A file with problems stops everything;
// with --skip-bad it is only left out.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUniversity } from '../src/shared/catalog.ts';

/** D1 takes no longer statement, in bytes. */
const LONGEST = 100_000;
const root = fileURLToPath(new URL('../catalog', import.meta.url));
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);

const args = process.argv.slice(2);
const skip = args.includes('--skip-bad');
const given = args.filter((a) => a !== '--skip-bad');
const files = (given.length ? given : [root]).flatMap(walk);

const quote = (s) => `'${s.replaceAll("'", "''")}'`;
// The same rule as in src/server/routes/universities.ts (import): unless the facts differ, what
// our staff have confirmed stays as it is, and otherwise only a later day counts.
const insert = (u) =>
  `INSERT INTO universities (slug, country, data, checked_at) VALUES (${[u.slug, u.country, JSON.stringify(u), u.checked_at].map(quote).join(', ')}) ` +
  `ON CONFLICT(slug) DO UPDATE SET country = excluded.country, data = excluded.data, checked_at = excluded.checked_at, updated_at = datetime('now') ` +
  `WHERE universities.edited_by IS NULL AND (json_remove(universities.data, '$.checked_at', '$.checked_by') <> json_remove(excluded.data, '$.checked_at', '$.checked_by') ` +
  `OR (universities.checked_at < excluded.checked_at AND json_extract(universities.data, '$.checked_by') IS NULL));`;

const lines = [];
const slugs = new Map();
let bad = 0;
let long = 0;
for (const file of files) {
  let problems;
  let line = '';
  try {
    const u = JSON.parse(readFileSync(file, 'utf8'));
    problems = checkUniversity(u);
    if (slugs.has(u?.slug)) problems.push(`slug: "${u.slug}" is in ${slugs.get(u.slug)} too`);
    if (!problems.length) {
      slugs.set(u.slug, file);
      line = insert(u);
    }
  } catch (e) {
    problems = [e.message];
  }
  const size = Buffer.byteLength(line);
  if (problems.length) bad++;
  else if (size > LONGEST) {
    long++;
    problems.push(`too long for the database: ${size} bytes, at most ${LONGEST}`);
  } else lines.push(line);
  if (problems.length) console.error([`✗ ${file}`, ...problems].join('\n    '));
}

if (!files.length) console.error('No university files here');
else console.error(`${lines.length} universities, ${bad + long} ${skip ? 'left out' : 'with problems'}`);
if (lines.length && !long && (!bad || skip)) console.log(lines.join('\n'));
else process.exitCode = 1;
