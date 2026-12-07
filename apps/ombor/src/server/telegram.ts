// Notifications to the owner's Telegram chat. Does nothing unless the bot token secret is set.
// Failures are written to the Worker log (visible with `wrangler tail`), never to the user.
const CHAT_ID = '5001673248';

type Notifier = { env: { TELEGRAM_BOT_TOKEN?: string }; executionCtx?: { waitUntil(p: Promise<unknown>): void } };

/** Sends a message in the background; a failure never breaks the request that triggered it. */
export function notify(c: Notifier, text: string) {
  const token = c.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('telegram: TELEGRAM_BOT_TOKEN is not set');
    return;
  }
  const send = fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT_ID, text }),
  }).then(
    async (r) => {
      if (!r.ok) console.log('telegram: send failed', r.status, await r.text());
    },
    (e) => console.log('telegram: request error', String(e)),
  );
  try {
    c.executionCtx?.waitUntil(send);
  } catch {
    // No execution context (tests): the request is simply not awaited.
  }
}

/** Object name for a message: the object the record belongs to, or a dash when none. */
export async function objectName(db: D1Database, id: number | null): Promise<string> {
  if (!id) return '—';
  const row = await db.prepare('SELECT name FROM objects WHERE id = ?').bind(id).first<{ name: string }>();
  return row?.name ?? '—';
}
