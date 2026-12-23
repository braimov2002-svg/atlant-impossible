import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { University } from '../src/shared/catalog';
import { FILE_PART } from '../src/shared/limits';
import { CONSENT_VERSION, type Role } from '../src/shared/types';
import { hashPassword } from '../src/server/auth';
import type { Bindings } from '../src/server/db';
import { app } from '../src/server/index';
import { university } from './sample';

// A real database and password hashing take their time when all files run at once.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });

const root = fileURLToPath(new URL('..', import.meta.url));
export let env: Bindings;
let stop: () => Promise<void>;

export const FILE_KEY = btoa('0123456789abcdef0123456789abcdef');
export const PASSWORD = 'sinov-parol';

/** A fresh, empty database. `more` switches features on: { RESEND_API_KEY, MAIL_FROM, … }. `upTo`: as it was after that migration. */
export async function startDb(more: Partial<Bindings> = {}, upTo?: string) {
  const proxy = await getPlatformProxy<Bindings>({ configPath: `${root}wrangler.jsonc`, persist: false });
  env = { ...proxy.env, FILE_KEY, SETUP_CODE: 'birinchi-admin', ...more };
  stop = proxy.dispose;
  await migrate('0001', upTo);
}
/** From one migration to another, both included: '0004'. */
export async function migrate(from: string, to = '9999') {
  const files = readdirSync(`${root}migrations`).filter((f) => f.endsWith('.sql') && f.slice(0, 4) >= from && f.slice(0, 4) <= to).sort();
  const sql = files.map((f) => readFileSync(`${root}migrations/${f}`, 'utf8').replace(/--.*$/gm, '')).join('\n');
  const list = sql.split(/;[ \t]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
  await env.DB.batch(list.map((s) => env.DB.prepare(s)));
}
export const stopDb = () => stop?.();

/**
 * As the app does it (client/api.ts): the files of a form go ahead, piece by piece, and it carries
 * their numbers. When one is refused, that is the answer.
 */
async function ahead(raw: (method: string, path: string, body: Uint8Array, headers: Record<string, string>) => Promise<Response>, form: FormData, headers: Record<string, string>) {
  const out: Record<string, unknown> = {};
  for (const k of new Set(form.keys())) {
    const values: unknown[] = [];
    for (const v of form.getAll(k) as (string | File)[]) {
      if (typeof v === 'string') {
        values.push(v);
        continue;
      }
      const bytes = new Uint8Array(await v.arrayBuffer());
      const begun = await raw('POST', '/files', bytes.slice(0, FILE_PART), { 'x-name': encodeURIComponent(v.name), 'x-size': String(v.size), ...headers });
      if (!begun.ok) return begun;
      const { id } = (await begun.json()) as { id: number };
      for (let seq = 1; seq * FILE_PART < bytes.length; seq++) await raw('PUT', `/files/${id}/${seq}`, bytes.slice(seq * FILE_PART, (seq + 1) * FILE_PART), headers);
      values.push(id);
    }
    out[k] = values.length > 1 ? values : values[0];
  }
  return out;
}

/** A browser: remembers its cookies between calls. */
export function client() {
  const jar = new Map<string, string>();
  const raw = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> => {
    if (body instanceof FormData) {
      const form = await ahead(raw, body, headers);
      return form instanceof Response ? form : raw(method, path, form, headers);
    }
    const ready = body instanceof Uint8Array;
    const res = await app.request(
      `http://test/api${path}`,
      {
        method,
        headers: {
          ...(ready || body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : ready ? (body as BodyInit) : JSON.stringify(body),
        redirect: 'manual',
      },
      env,
    );
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [k, v] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)];
      if (!v || /max-age=0/i.test(line)) jar.delete(k);
      else jar.set(k, v);
    }
    return res;
  };
  const call = async (method: string, path: string, body?: unknown, headers?: Record<string, string>) => {
    const res = await raw(method, path, body, headers);
    return { status: res.status, body: (await res.json()) as any };
  };
  return Object.assign(call, { raw, jar });
}
export type Client = ReturnType<typeof client>;

// Hashing is slow on purpose; once is enough for all the test users.
let hashed: ReturnType<typeof hashPassword> | undefined;

/** Writes a user straight into the database. Password: PASSWORD. */
export async function addUser(o: { email: string; name?: string; role?: Role; lang?: string; consent?: boolean; verified?: boolean; manager?: number }): Promise<number> {
  const { hash, salt } = await (hashed ??= hashPassword(PASSWORD));
  const res = await env.DB.prepare(
    `INSERT INTO users (email, name, find, role, lang, pass_hash, pass_salt, consent_at, consent_version, email_verified, manager_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?)`,
  )
    .bind(
      o.email, o.name ?? o.email.split('@')[0], `${(o.name ?? '').toLowerCase()} ${o.email}`, o.role ?? 'student', o.lang ?? 'uz', hash, salt,
      o.consent === false ? null : CONSENT_VERSION, o.verified === false ? 0 : 1, o.manager ?? null,
    )
    .run();
  return res.meta.last_row_id;
}

/** A signed-in browser for a user made with addUser (the session is written directly, without /auth/login). */
export async function signIn(userId: number): Promise<Client> {
  const c = client();
  const { randomToken, sha256 } = await import('../src/server/crypto');
  const token = randomToken();
  await env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))`).bind(await sha256(token), userId).run();
  c.jar.set('apply_s', token);
  return c;
}
/** addUser + signIn. */
export async function person(o: Parameters<typeof addUser>[0]): Promise<{ id: number; c: Client }> {
  const id = await addUser(o);
  return { id, c: await signIn(id) };
}

/**
 * Puts a university students see into the catalog, with the document as it is given here; answers its id. Of the
 * rows a document is put together from there is only what keeps it visible: tests of those go through /data.
 */
export async function addUniversity(over: Partial<University> = {}): Promise<number> {
  const u = university(over);
  const [{ meta }] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO institutions (slug, country, name, name_local, city, kind, type, website, submit, aliases, data, checked_at, state, active, data_rev)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now', '+5 hours'), 'published', 1, 1)`,
    ).bind(u.slug, u.country, u.name, u.name_local ?? '', u.city, u.kind, u.type, u.website, u.submit, JSON.stringify(u.aliases), JSON.stringify(u)),
    env.DB.prepare(`UPDATE countries SET state = 'open' WHERE code = ?`).bind(u.country),
    env.DB.prepare(`INSERT INTO accreditations (institution_id, body, state, checked_at) SELECT id, 'Ministry', 'confirmed', date('now', '+5 hours') FROM institutions WHERE slug = ?`).bind(u.slug),
    env.DB.prepare(`INSERT INTO programs (institution_id, code, state, checked_at) SELECT id, 'only-to-be-seen', 'confirmed', date('now', '+5 hours') FROM institutions WHERE slug = ?`).bind(u.slug),
  ]);
  return meta.last_row_id;
}

/** The smallest file that passes as a PDF, made `size` bytes long. */
export function pdf(size = 200, name = 'hujjat.pdf') {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = (i * 31) % 251;
  bytes.set(new TextEncoder().encode('%PDF-1.4\n'));
  return new File([bytes], name, { type: 'application/pdf' });
}
/** A form with files, for POST /documents and letters. */
export function upload(fields: Record<string, string | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}
export const one = <T = any>(sql: string, ...p: (string | number | null)[]) => env.DB.prepare(sql).bind(...p).first<T>();
export const many = async <T = any>(sql: string, ...p: (string | number | null)[]) => (await env.DB.prepare(sql).bind(...p).all<T>()).results;

/** Does `work` with a database that behaves differently in `over`. */
export async function withDb<T>(over: (db: D1Database) => object, work: () => Promise<T>) {
  const db = env.DB;
  env.DB = { prepare: (sql: string) => db.prepare(sql), batch: (list: D1PreparedStatement[]) => db.batch(list), ...over(db) } as D1Database;
  try {
    return await work();
  } finally {
    env.DB = db;
  }
}
/** `work` in a database that already holds `mb` MB, by what it tells wherever the server looks at that. */
export const holding = <T>(mb: number, work: () => Promise<T>) =>
  withDb((db) => {
    const told = <R extends D1Result>(r: R) => ({ ...r, meta: { ...r.meta, size_after: mb * 1024 * 1024 } });
    const wrap = (s: D1PreparedStatement): object => ({
      bind: (...p: unknown[]) => wrap(s.bind(...p)), first: () => s.first(), all: () => s.all().then(told), run: () => s.run().then(told),
    });
    return { prepare: (sql: string) => (/^SELECT 1$|^INSERT INTO files|FROM sessions s JOIN users/.test(sql) ? wrap(db.prepare(sql)) : db.prepare(sql)) };
  }, work);
/** `work`, while somebody else does `other` after it has read and right before it writes. */
export const meanwhile = <T>(other: () => Promise<unknown>, work: () => Promise<T>) =>
  withDb(
    (db) => ({
      batch: async (list: D1PreparedStatement[]) => {
        env.DB = db;
        await other();
        return db.batch(list);
      },
    }),
    work,
  );
