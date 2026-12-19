import { Hono } from 'hono';
import { all, type Env } from '../db';

// Дизел иловаси учун: Омбор субподряд ҳисобидаги дизел қаторларини бир сўровда беради.
// Фақат ўқиш. Дизел бу маълумотни ўз сервери орқали, махфий токен билан сўрайди.
const app = new Hono<Env>();

const DIESEL_LINES = `
  SELECT m.id, m.date, m.qty, s.name AS sub, o.name AS object
    FROM subcontractor_movements m
    JOIN subcontractor_objects o ON o.id = m.object_id
    JOIN subcontractors s ON s.id = o.subcontractor_id
   WHERE m.kind = 'in' AND m.qty > 0
     AND (m.name_lc LIKE '%диз%' OR m.name_lc LIKE '%солярк%' OR m.name_lc LIKE '%dizel%' OR m.name_lc LIKE '%diesel%')`;

/** Сравнение без раннего выхода, чтобы по времени нельзя было угадать токен. */
const sameToken = (given: string, secret: string) => {
  let diff = given.length ^ secret.length;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ (secret.charCodeAt(i % secret.length) || 0);
  return diff === 0;
};

app.get('/export/diesel-lines', async (c) => {
  const secret = c.env.DIESEL_EXPORT_TOKEN;
  if (!secret) return c.json({ error: 'not found' }, 404); // экспорт ёқилмаган
  const header = c.req.header('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!given || !sameToken(given, secret)) return c.json({ error: 'unauthorized' }, 401);
  const rows = await all(c.env.DB, DIESEL_LINES);
  return c.json(rows);
});

export default app;
