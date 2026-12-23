// The catalog as students read it, open to everybody. The head tells which countries there are, what is
// searched and what is coming, and names every institution; the institutions themselves come by country, in
// short, and one by one with everything there is to say about them.
import { Hono } from 'hono';
import type { CountryInfo } from '../../shared/catalog';
import { fromColumns } from '../../shared/facts';
import { compileVisa, type StoredSource } from '../../shared/publish';
import { CONSENT_VERSION, REPORT_PARTS, type CatalogHead, type NewReport, type Place } from '../../shared/types';
import { limit } from '../access';
import { agreed, callerKey, currentUser, LAST, signedIn, studentOnly } from '../auth';
import type { FactDb } from '../catalog';
import { sha256 } from '../crypto';
import { all, bad, body, cut, first, longText, parse, run, stmt, text, triedSince, type Ctx, type Env } from '../db';
import { deliver, noticeStmt } from '../notices';
import { DEFAULTS, getSettings } from '../settings';

const app = new Hono<Env>();

/**
 * An answer everybody gets, kept as long as this copy of the Worker lives and for as long as nothing it is made
 * of changes. `state` is asked each time: one row that says how things stand. Its moments count whole seconds: as
 * long as the second of the last change is running another one may follow unseen, so until then no two are the same.
 */
const kept = new Map<string, { version: string; body: Uint8Array }>();
/** A longer one is not kept, and never as a whole in our hands: a Worker has 128 MB for everything. */
const SHORT = 4_000_000;
const FRESH = (at: string) => `CASE WHEN ${at} >= datetime('now') THEN random() END`;
/** `key`: under which it is kept; null – not worth it, a single row is soon read. */
async function answer(c: Ctx, key: string | null, state: object | null, make: (version: string) => AsyncGenerator<string>) {
  const version = (await sha256(JSON.stringify([state, DEFAULTS]))).slice(0, 16);
  const etag = `"${version}"`;
  // Handed over with the answer: set on `c` they would go out with an error too, and browsers would keep it.
  const headers = { etag, 'cache-control': 'public, max-age=60, stale-while-revalidate=86400' };
  // A compressed answer comes back with the weak form, W/"…".
  const known = (c.req.header('if-none-match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''));
  if (known.includes(etag)) return c.body(null, 304, headers);
  const told = { ...headers, 'content-type': 'application/json' };
  const have = key === null ? undefined : kept.get(key);
  if (have?.version === version) return c.body(have.body as Uint8Array<ArrayBuffer>, 200, told);

  const parts = make(version);
  const utf8 = new TextEncoder();
  const read: Uint8Array[] = [];
  let [size, done] = [0, false];
  /** The beginning is waited for: whatever fails there is still told as an error. */
  while (!done && size <= SHORT) {
    const part = await parts.next();
    done = !!part.done;
    if (!part.done) size += read[read.push(utf8.encode(part.value)) - 1].length;
  }
  if (done) {
    const body = new Uint8Array(await new Blob(read as BlobPart[]).arrayBuffer());
    if (key !== null) {
      kept.delete(key);
      kept.set(key, { version, body });
      // A few countries are enough to remember; the longest unused goes first.
      if (kept.size > 6) kept.delete(kept.keys().next().value!);
    }
    return c.body(body, 200, told);
  }
  return c.body(new ReadableStream<Uint8Array>({
    async pull(to) {
      const part = read.length ? { done: false, value: read.shift()! } : await parts.next().then((p) => ({ done: p.done, value: p.done ? undefined : utf8.encode(p.value) }));
      if (part.value) to.enqueue(part.value);
      else to.close();
    },
  }), 200, told);
}

const HEAD = `
  SELECT (SELECT count(*) || ':' || max(updated_at) FROM countries) AS countries, (SELECT count(*) || ':' || sum(active) || ':' || max(updated_at) FROM institutions) AS places,
         (SELECT count(*) || ':' || coalesce(max(updated_at), '') FROM country_visa_rules) AS visa, (SELECT ${FRESH(`max(updated_at)`)} FROM institutions) AS f1, (SELECT ${FRESH('max(updated_at)')} FROM countries) AS f2,
         (SELECT ${FRESH('max(updated_at)')} FROM country_visa_rules) AS f3, (SELECT json_group_object(key, value) FROM settings WHERE key IN ('rates', 'rates_on', 'rules')) AS settings`;

app.get('/', async (c) => {
  const db = c.env.DB;
  return answer(c, '', await first<object>(db, HEAD), async function* (version) {
    const [[countries, visa, sources, places], { rates, rates_on, rules }] = await Promise.all([
      db.batch([
        stmt(db, `SELECT * FROM countries WHERE state <> 'hidden' ORDER BY state = 'open' DESC, wave, name_en`),
        stmt(db, `SELECT * FROM country_visa_rules WHERE state <> 'draft' ORDER BY id`),
        stmt(db, 'SELECT id, country, url, title, kind FROM sources WHERE institution_id IS NULL'),
        stmt(db, 'SELECT id, slug, name, name_local, aliases, city, country, kind, type FROM institutions WHERE active = 1 ORDER BY country, name COLLATE NOCASE'),
      ]),
      getSettings(db),
    ]);
    const unis = (places.results as (Omit<Place, 'aliases'> & { aliases: string })[]).map((p): Place => ({ ...p, aliases: parse<string[]>(p.aliases, []) }));
    const head: CatalogHead = {
      version, rates, rates_on, rules, places: unis,
      countries: (countries.results as Record<string, string & number & null>[]).map((k): CountryInfo => ({
        code: k.code, name: { uz: k.name_uz, ru: k.name_ru, en: k.name_en }, currency: k.currency as CountryInfo['currency'], zone: k.time_zone, state: k.state as unknown as CountryInfo['state'],
        list: k.list_url && k.list_count !== null && k.list_checked_at ? { name: k.list_name, url: k.list_url, count: k.list_count, at: k.list_checked_at } : null,
        entered: unis.filter((u) => u.country === k.code).length,
        ...compileVisa(
          (visa.results as FactDb[]).filter((r) => r.country === k.code).map((r) => ({ id: r.id, row: fromColumns('country_visa_rules', r), state: r.state, source_id: r.source_id, checked_at: r.checked_at, auto: !!r.auto, replaces_id: r.replaces_id })),
          (sources.results as (StoredSource & { country: string })[]).filter((s) => s.country === k.code),
        ),
      })),
    };
    yield JSON.stringify(head);
  });
});

// --- "tell me when it opens" -----------------------------------------------------

const watch = new Hono<Env>();
watch.use(signedIn, studentOnly);
watch.get('/', async (c) => c.json({ countries: (await all<{ country: string }>(c.env.DB, 'SELECT country FROM country_watch WHERE user_id = ? ORDER BY created_at', c.get('user').id)).map((r) => r.country) }));
/** One that is open already can be waited for as well, as long as none of its institutions is shown. */
watch.put('/:country', agreed, async (c) => {
  const res = await first(
    c.env.DB,
    `INSERT INTO country_watch (user_id, country) SELECT ?, k.code FROM countries k WHERE k.code = ? AND (k.state = 'soon' OR (k.state = 'open' AND NOT EXISTS (SELECT 1 FROM institutions i WHERE i.country = k.code AND i.active = 1)))
     ON CONFLICT DO UPDATE SET created_at = created_at RETURNING country`,
    c.get('user').id, c.req.param('country'),
  );
  if (!res) bad('not_found', 404);
  return c.json({ ok: true });
});
watch.delete('/:country', async (c) => {
  await run(c.env.DB, 'DELETE FROM country_watch WHERE user_id = ? AND country = ?', c.get('user').id, c.req.param('country'));
  return c.json({ ok: true });
});
app.route('/notify', watch);

// --- "something is wrong here" -----------------------------------------------------

app.post('/reports', async (c) => {
  const db = c.env.DB;
  const b = (await body(c)) as Partial<Record<keyof NewReport, unknown>>;
  if (!(REPORT_PARTS as readonly unknown[]).includes(b.part)) bad('invalid:part');
  const words = longText(b.text, 1000);
  if (words.length < 3) bad('required:text');
  await limit(db, await callerKey(c, 'report'), 10, 24 * 60);
  const place = await first<{ id: number; name: string }>(db, 'SELECT id, name FROM institutions WHERE slug = ? AND active = 1', text(b.university, 60));
  if (!place) return bad('not_found', 404);
  const since = triedSince(b);
  if (since && (await first(db, `SELECT 1 FROM reports WHERE institution_id = ? AND program_code = ? AND part = ? AND text = ? AND created_at >= datetime('now', ?)`, place.id, text(b.program, 60), b.part as string, words, since))) return c.json({ ok: true });
  const me = await currentUser(c);
  // Strangers have as many addresses as they like; the database takes 100,000 rows a day from all of us together.
  if (!me) await limit(db, 'report', 200, 24 * 60);
  if ((await run(db, 'SELECT 1')).meta.size_after > LAST) bad('full', 503);
  const staff = await all<{ id: number }>(db, `SELECT id FROM users WHERE active = 1 AND role IN ('staff', 'admin')`);
  await db.batch([
    stmt(db, 'INSERT INTO reports (institution_id, program_code, part, text, user_id) VALUES (?, ?, ?, ?, ?)', place.id, text(b.program, 60), b.part as string, words, me?.role === 'student' && me.consent_version === CONSENT_VERSION ? me.id : null),
    // In the app only: a mail for each would let anybody fill our boxes.
    ...staff.map((s) => noticeStmt(db, { to: s.id, kind: 'new_report', params: { uni: place.name, text: cut(words, 200) }, link: `/staff/data/reports`, mail: false })),
  ]);
  await deliver(c, staff.map((s) => s.id));
  return c.json({ ok: true });
});

// --- one country -------------------------------------------------------------------

/** So many documents at a time; more only where a country would else take more than forty questions to the database. */
const AT_ONCE = 20;
app.get('/:country', async (c) => {
  const db = c.env.DB;
  const country = c.req.param('country');
  const state = await first<{ state: string | null; places: string }>(
    db, `SELECT k.state, count(i.id) || ':' || coalesce(sum(i.rev), 0) || ':' || coalesce(sum(i.data_rev), 0) || ':' || coalesce(max(i.updated_at), '') AS places, ${FRESH('max(i.updated_at)')} AS f1
           FROM countries k LEFT JOIN institutions i ON i.country = k.code AND i.active = 1 WHERE k.code = ? AND k.state <> 'hidden' GROUP BY k.code`,
    country,
  );
  if (!state) return bad('not_found', 404);
  return answer(c, country, { country, ...state }, async function* (version) {
    const most = Math.max(AT_ONCE, Math.ceil(parseInt(state.places) / 40));
    let rows: { id: number; data: string; name: string }[];
    let last: (typeof rows)[number] | undefined;
    do {
      rows = await all(
        db,
        `SELECT i.id, i.name, coalesce(b.data, i.data) AS data FROM institutions i LEFT JOIN briefs b ON b.institution_id = i.id
          WHERE i.country = ?1 AND i.active = 1 ${last ? 'AND i.name >= ?3 COLLATE NOCASE AND (i.name > ?3 COLLATE NOCASE OR i.id > ?4)' : ''} ORDER BY i.name COLLATE NOCASE, i.id LIMIT ?2`,
        country, most, ...(last ? [last.name, last.id] : []),
      );
      // Joined as they are: parsing and writing every document again would double the work.
      const told = rows.map((r) => `{"id":${r.id},${r.data.slice(1)}`).join();
      if (!last) yield `{"version":"${version}","universities":[${told}`;
      else if (told) yield `,${told}`;
      last = rows.at(-1);
    } while (rows.length === most);
    yield ']}';
  });
});

// --- one institution ---------------------------------------------------------------

app.get('/:country/:slug', async (c) => {
  const db = c.env.DB;
  const state = await first<{ id: number }>(
    db, `SELECT i.id, i.rev, i.data_rev, i.updated_at, ${FRESH('i.updated_at')} AS f1
           FROM institutions i JOIN countries k ON k.code = i.country AND k.state <> 'hidden' WHERE i.country = ? AND i.slug = ? AND i.active = 1`,
    c.req.param('country'), c.req.param('slug'),
  );
  if (!state) return bad('not_found', 404);
  return answer(c, null, state, async function* (version) {
    const row = await first<{ data: string }>(db, 'SELECT data FROM institutions WHERE id = ?', state.id);
    if (!row) return bad('not_found', 404);
    yield `{"version":"${version}","university":{"id":${state.id},${row.data.slice(1)}}`;
  });
});

export default app;
