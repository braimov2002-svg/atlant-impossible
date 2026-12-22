// Checks every university file: node scripts/check-catalog.mjs [file or folder …]
// Prints what is wrong and ends with an error if anything is.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUniversity } from '../src/shared/catalog.ts';

const root = fileURLToPath(new URL('../catalog', import.meta.url));
const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);

const files = (process.argv.length > 2 ? process.argv.slice(2) : [root]).flatMap(walk);
const slugs = new Map();
let bad = 0;
let programs = 0;
for (const file of files) {
  let problems;
  let u;
  try {
    u = JSON.parse(readFileSync(file, 'utf8'));
    problems = checkUniversity(u);
    if (u.slug !== basename(file, '.json')) problems.push(`slug "${u.slug}" is not the file's name`);
    if (u.country?.toLowerCase() !== basename(dirname(file))) problems.push(`country ${u.country} is not the folder's name`);
    if (slugs.has(u.slug)) problems.push(`the same slug is in ${slugs.get(u.slug)}`);
    if (!u.programs?.length) problems.push('no programs: nobody can apply there, leave the file out');
    slugs.set(u.slug, file);
    programs += u.programs?.length ?? 0;
  } catch (e) {
    problems = [String(e.message)];
  }
  if (problems.length) {
    bad++;
    console.log(`✗ ${file}`);
    for (const p of problems) console.log(`    ${p}`);
  }
}
console.log(`${files.length} universities, ${programs} programs, ${bad} with problems`);
process.exit(bad ? 1 : 0);
