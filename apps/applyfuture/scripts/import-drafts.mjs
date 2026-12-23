// Brings draft files into the app that is online, where a moderator or scripts/auto-check.mjs compares them with their pages:
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/import-drafts.mjs <database name> [file or folder …]      without a path: catalog/drafts
// Nothing confirmed or written by a person is changed, and what a program has checked stays until the newer draft beside it is checked too;
// running it again adds only what is new (src/server/drafts.ts).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
export const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((n) => walk(join(p, n))) : p.endsWith('.json') ? [p] : []);

/** A module of the server itself, so that a file means the same whichever way it comes in. */
export async function serverModule(path) {
  const out = await build({ root, configFile: false, logLevel: 'silent', build: { ssr: join(root, path), write: false }, ssr: { noExternal: true } });
  const { code } = [out].flat()[0].output.find((x) => x.isEntry);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

/** As much of a D1 database as the function needs; `ask` sends one statement, or `{ batch }`, and gives the list of results. */
export function databaseBy(ask) {
  const statement = (sql, params) => ({
    sql, params,
    bind: (...p) => statement(sql, p),
    all: async () => (await ask({ sql, params }))[0],
    run: async () => (await ask({ sql, params }))[0],
    first: async () => (await ask({ sql, params }))[0].results[0] ?? null,
  });
  return { prepare: (sql) => statement(sql, []), batch: (list) => ask({ batch: list.map(({ sql, params }) => ({ sql, params })) }) };
}

/** Countries first: whoever looks at an institution wants its country's rules there. */
export async function importFiles(db, files, say = console.log) {
  const { importDraft } = await serverModule('src/server/drafts.ts');
  const c = { env: { DB: db }, get: () => ({ id: null }) };
  let bad = 0;
  for (const file of [...files].sort((a, b) => b.endsWith('country.json') - a.endsWith('country.json'))) {
    const r = await importDraft(c, JSON.parse(readFileSync(file, 'utf8')), 'ai');
    if (r.problems.length) bad++;
    say(r.problems.length ? [`✗ ${file}`, ...r.problems].join('\n    ') : `${r.slug}: ${r.added} new, ${r.changed} changed, ${r.same} as they were, ${r.kept} kept as our staff left them`);
  }
  return bad;
}

/** The database of this name that is online. */
export async function onlineDb(name) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!name || !account || !token) throw new Error('Which database? CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and its name are needed.');
  const call = async (path, body) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database${path}`, {
      method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.success) throw new Error(`Cloudflare: ${r.status} ${JSON.stringify(j.errors ?? '').slice(0, 300)}`);
    return j.result;
  };
  const id = (await call(`?name=${encodeURIComponent(name)}`)).find((d) => d.name === name)?.uuid;
  if (!id) throw new Error(`There is no database called ${name}`);
  return databaseBy((body) => call(`/${id}/query`, body));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [name, ...paths] = process.argv.slice(2);
  const db = await onlineDb(name);
  const drafts = join(root, 'catalog/drafts');
  const files = (paths.length ? paths : [drafts].filter(existsSync)).flatMap(walk);
  process.exitCode = (await importFiles(db, files)) ? 1 : 0;
  console.log(`${files.length} files read`);
}
