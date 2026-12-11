import { Hono } from 'hono';
import { bad, run, type Env } from '../db';

/** The colours a person may change. The logo and the pictures are never part of the theme. */
export const THEME_KEYS = ['bg', 'card', 'ink', 'accent'] as const;
const HEX = /^#[0-9a-f]{6}$/i;

const app = new Hono<Env>();

// Saves the signed-in user's colours. An empty object resets to the default look.
app.put('/', async (c) => {
  const me = c.get('user');
  const b = await c.req.json();
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('bad_theme');
  const out: Record<string, string> = {};
  for (const k of THEME_KEYS) {
    const v = (b as Record<string, unknown>)[k];
    if (v === undefined) continue;
    if (typeof v !== 'string' || !HEX.test(v)) bad('bad_color');
    out[k] = (v as string).toLowerCase();
  }
  await run(c.env.DB, 'UPDATE users SET theme = ? WHERE id = ?', JSON.stringify(out), me.id);
  return c.json({ theme: out });
});

export default app;
