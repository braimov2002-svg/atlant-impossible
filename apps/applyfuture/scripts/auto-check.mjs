// Brings what a program has found on the official pages into the app: rows it agrees with count as checked, marked as checked by a program and not by a person.
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/auto-check.mjs apply <database name> [--publish] <result file or folder …>
//   … node scripts/auto-check.mjs undo <database name> <slug, or code of a country …>
// --publish  also publishes an institution that has its recognition and a programme confirmed; one that a person has hidden stays hidden
// --local <folder>  the database of a demo on this computer (scripts/demo.mjs --dir) instead of the one online
// A result: {"slug","checked_at":"YYYY-MM-DD","rows":[{"table","program","key","ok","why"}]}; `key` is `topicOf` in src/shared/facts.ts, and the
// slug of a country's file is its code. Only rows that are still drafts and say what catalog/drafts says are turned; doing it again changes nothing (src/server/auto.ts).
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { onlineDb, serverModule, walk } from './import-drafts.mjs';

const DRAFTS = fileURLToPath(new URL('../catalog/drafts', import.meta.url));
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Answers how many files could not be used. `drafts`: the folder with the draft files. */
export async function applyFiles(db, files, { publish = false, drafts = DRAFTS, say = console.log } = {}) {
  const { applyAuto } = await serverModule('src/server/auto.ts');
  const all = walk(drafts).map((path) => ({ path, data: json(path) }));
  let bad = 0;
  for (const file of files) {
    const refuse = (...why) => (bad++, say([`✗ ${file}`, ...why].join('\n    ')));
    const result = json(file);
    const draft = all.find(({ data }) => (data.slug ? data.slug === result.slug : data.country === String(result.slug).toUpperCase()));
    if (!draft) { refuse(`no draft file for "${result.slug}"`); continue; }
    // A result names its rows and not their values: a file changed since then may say what nobody has compared.
    if (statSync(draft.path).mtimeMs > statSync(file).mtimeMs) { refuse(`${draft.path} has changed since the check: check it again`); continue; }
    const r = await applyAuto(db, draft.data, result, publish);
    if (r.problems.length) { refuse(...r.problems); continue; }
    const out = { published: ', published', already: ', published before', person: ', stays hidden: a person has hidden it', blocked: `, not published: lacks ${r.blocks.join(', ')}` }[r.publish] ?? '';
    say([`${r.slug}: ${r.done} checked by the program, ${r.already} were before, ${r.left.length} left as they are${out}`, ...r.left.map((x) => `${x.at}: ${x.why}`)].join('\n    '));
  }
  return bad;
}

export async function undoAll(db, slugs, say = console.log) {
  const { undoAuto } = await serverModule('src/server/auto.ts');
  let bad = 0;
  for (const slug of slugs) {
    const r = await undoAuto(db, slug);
    if (r.problems.length) bad++;
    say(r.problems.length ? `✗ ${slug}: ${r.problems.join()}` : `${slug}: ${r.rows} rows are drafts again${r.hidden ? ', hidden' : ''}`);
  }
  return bad;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--local');
  const [, folder] = at < 0 ? [] : args.splice(at, 2);
  if (at >= 0 && !folder) throw new Error('--local: which folder?');
  const publish = args.includes('--publish');
  const [command, name, ...rest] = args.filter((x) => x !== '--publish');
  if (!['apply', 'undo'].includes(command) || !name || !rest.length) throw new Error('apply <database name> [--publish] <result files …>, or undo <database name> <slug …>');
  let db, stop;
  if (folder) {
    const { getPlatformProxy } = await import('wrangler');
    const proxy = await getPlatformProxy({ configPath: join(resolve(folder), 'wrangler.json'), persist: { path: join(resolve(folder), 'state/v3') } });
    [db, stop] = [proxy.env.DB, proxy.dispose];
  } else db = await onlineDb(name);
  try {
    process.exitCode = (command === 'apply' ? await applyFiles(db, rest.flatMap(walk), { publish }) : await undoAll(db, rest)) ? 1 : 0;
  } finally {
    await stop?.();
  }
}
