import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import app from '../src/server/index';

const root = fileURLToPath(new URL('..', import.meta.url));
export let env: { DB: D1Database; OMBOR: D1Database };
let stop: () => Promise<void>;

/** A signed-in browser: remembers its cookie between calls. */
export function client() {
  let cookie = '';
  const raw = async (method: string, path: string, body?: unknown) => {
    const form = body instanceof FormData;
    const res = await app.request(
      `http://test/api${path}`,
      {
        method,
        headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      },
      env,
    );
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  const json = async (method: string, path: string, body?: unknown) => {
    const res = await raw(method, path, body);
    return { status: res.status, body: (await res.json()) as any };
  };
  return Object.assign(json, { raw });
}
export type Client = ReturnType<typeof client>;

export async function startDb() {
  const proxy = await getPlatformProxy<{ DB: D1Database; OMBOR: D1Database }>({ configPath: `${root}wrangler.jsonc`, persist: false });
  env = proxy.env;
  stop = proxy.dispose;
  const files = readdirSync(`${root}migrations`).filter((f) => f.endsWith('.sql')).sort();
  const sql = files.map((f) => readFileSync(`${root}migrations/${f}`, 'utf8').replace(/--.*$/gm, '')).join('\n');
  for (const stmt of sql.split(/;[ \t]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
}
export const stopDb = () => stop?.();

export const today = () => new Date().toISOString().slice(0, 10);
