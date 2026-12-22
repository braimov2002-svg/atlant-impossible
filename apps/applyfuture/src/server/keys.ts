// What the admin connects in the app itself, without opening Cloudflare: kept in the settings, sealed.
// A secret of the same name in Cloudflare goes before it.
import { openText, sealText } from './crypto';
import { all, parse, run, type Bindings } from './db';
import { putSetting } from './settings';

/** 'keys:mail': how mail is sent; 'keys:google': the sign-in with Google. */
type Row = 'keys:mail' | 'keys:google';
export type Keys = Pick<Bindings, 'GMAIL_USER' | 'GMAIL_PASSWORD' | 'RESEND_API_KEY' | 'MAIL_FROM' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>;

let kept: { db: D1Database; until: number; keys: Keys } | null = null;

async function read(env: Bindings): Promise<Keys> {
  const rows = await all<{ key: string; value: string }>(env.DB, `SELECT key, value FROM settings WHERE key IN ('keys:mail', 'keys:google')`);
  const parts = await Promise.all(rows.map(async (r) => parse<Keys>(await openText(env, parse(r.value, ''), r.key), {})));
  return Object.assign({}, ...parts);
}

/** The bindings together with what was connected here. The database is asked once a minute, or when it must be `fresh`. */
export async function withKeys(env: Bindings, fresh = false): Promise<Bindings> {
  const now = Date.now();
  if (fresh || kept?.db !== env.DB || kept.until < now) {
    const keys = await read(env).catch((err) => {
      // Without them mails wait and nobody signs in with Google; everything else goes on.
      console.error('keys', err);
      return {};
    });
    kept = { db: env.DB, until: now + 60_000, keys };
  }
  return { ...kept.keys, ...env };
}

export async function saveKeys(env: Bindings, row: Row, keys: Keys | null) {
  if (keys) await putSetting(env.DB, row, await sealText(env, JSON.stringify(keys), row));
  else await run(env.DB, 'DELETE FROM settings WHERE key = ?', row);
  kept = null;
}
