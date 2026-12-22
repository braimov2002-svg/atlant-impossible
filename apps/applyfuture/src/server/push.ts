// Web Push without contents: the message only wakes the app's service worker, which
// then asks this server (with the person's own session) what is new. So nothing
// personal ever passes through Google's or Apple's push servers.
import { all, run, type Bindings } from './db';
import { fromBase64Url, toBase64Url } from './crypto';
import { mailAddress } from './mail';

export const pushOn = (env: Bindings) => !!(env.VAPID_PUBLIC && env.VAPID_PRIVATE);

/** Only the browsers' own push services; an address of anything else is refused. */
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
export function pushEndpoint(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 1000) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname)) ? u.href : null;
  } catch {
    return null;
  }
}

const enc = new TextEncoder();
let key: { raw: string; key: Promise<CryptoKey> } | null = null;
function signingKey(env: Bindings) {
  if (key?.raw !== env.VAPID_PRIVATE) {
    const pub = fromBase64Url(env.VAPID_PUBLIC!); // 0x04, then x and y of 32 bytes each
    key = {
      raw: env.VAPID_PRIVATE!,
      key: crypto.subtle.importKey(
        'jwk',
        { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE!, x: toBase64Url(pub.slice(1, 33)), y: toBase64Url(pub.slice(33, 65)), ext: true },
        { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
      ),
    };
  }
  return key!.key;
}

async function vapid(env: Bindings, endpoint: string, now: number) {
  const part = (o: unknown) => toBase64Url(enc.encode(JSON.stringify(o)));
  const mail = mailAddress(env);
  const head = part({ typ: 'JWT', alg: 'ES256' });
  const claims = part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: mail ? `mailto:${mail}` : 'https://github.com' });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(env), enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${toBase64Url(new Uint8Array(sig))}, k=${env.VAPID_PUBLIC}`;
}

/**
 * Wakes the app on every device of these people. Devices that are gone are forgotten. One run
 * reaches 20 people: the others keep their mark (`notifications.push`) for `wakeWaiting`.
 */
export async function wake(env: Bindings, userIds: number[], now = Date.now()) {
  if (!pushOn(env) || !userIds.length) return;
  const ids = [...new Set(userIds)].slice(0, 20);
  const list = await all<{ endpoint: string; user_id: number }>(
    env.DB, 'SELECT s.endpoint, s.user_id FROM json_each(?) j JOIN push_subs s ON s.user_id = j.value ORDER BY j.key, s.created_at DESC', JSON.stringify(ids),
  );
  // 30 devices in one run (nobody has more than 10); whoever does not fit in keeps the mark too.
  const wait = new Set(list.slice(30).map((s) => s.user_id));
  const subs = list.filter((s) => !wait.has(s.user_id));
  await run(env.DB, 'UPDATE notifications SET push = 0 WHERE push = 1 AND user_id IN (SELECT value FROM json_each(?))', JSON.stringify(ids.filter((id) => !wait.has(id))));
  await Promise.all(
    subs.map(async ({ endpoint }) => {
      try {
        const res = await fetch(endpoint, { method: 'POST', headers: { ttl: '86400', urgency: 'high', authorization: await vapid(env, endpoint, now) } });
        if (res.status === 404 || res.status === 410) await run(env.DB, 'DELETE FROM push_subs WHERE endpoint = ?', endpoint);
        else if (!res.ok) console.error('push', res.status, new URL(endpoint).host);
      } catch (err) {
        console.error('push', err);
      }
    }),
  );
}

/** The next people whose devices have not been woken yet, whoever has waited longest first. After a day it is no news any more. */
export async function wakeWaiting(env: Bindings) {
  const rows = await all<{ user_id: number }>(
    env.DB, `SELECT user_id FROM notifications WHERE push = 1 AND read_at IS NULL AND created_at > datetime('now', '-1 day') GROUP BY user_id ORDER BY min(id) LIMIT 20`,
  );
  await wake(env, rows.map((r) => r.user_id));
}
