import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBase64Url } from '../src/server/crypto';
import { DEFAULTS, putSetting } from '../src/server/settings';
import { checkUniversity, type Program, type University } from '../src/shared/catalog';
import { addDays, tashkentToday } from '../src/shared/dates';
import type { Catalog, UniRequest } from '../src/shared/types';
import { addUniversity, client, env, many, meanwhile, one, person, startDb, stopDb, withDb, type Client } from './helpers';
import { program, university } from './sample';

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  await startDb({
    VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
  });
}, 60_000);
afterAll(() => stopDb());

let n = 0;
const guest = client();
let admin: { id: number; c: Client };
let staff: { id: number; c: Client };
beforeAll(async () => {
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
});
const student = (over: { name?: string; manager?: number } = {}) => person({ email: `s${++n}@example.com`, name: 'Malika Karimova', ...over });

/** A document with a slug of its own. */
const doc = (over: Partial<University> = {}) => university({ slug: `u${++n}`, name: `University ${n}`, ...over });
const uni = (over: Partial<University> = {}) => addUniversity(doc(over));
const hide = (id: number, active = 0) => env.DB.prepare('UPDATE universities SET active = ? WHERE id = ?').bind(active, id).run();
const stored = async (key: string | number) => {
  const row = await one(`SELECT id, country, active, data, checked_at, edited_by, updated_at FROM universities WHERE ${typeof key === 'number' ? 'id' : 'slug'} = ?`, key);
  return row && { ...row, data: JSON.parse(row.data) as University };
};
/** An application that stands at `status`, however it got there. */
async function application(user: number, universityId: number, status: string, close: string | null = null, term = '2027-09', level: Program['level'] = 'bachelor') {
  const r = await env.DB.prepare(`INSERT INTO applications (user_id, university_id, program_code, term, major, status, uni, program, close_on) VALUES (?, ?, 'bachelor-en', ?, ?, ?, '{}', ?, ?)`)
    .bind(user, universityId, term, String(++n), status, JSON.stringify(program({ level })), close)
    .run();
  return r.meta.last_row_id;
}
const catalog = async () => (await guest('GET', '/catalog')).body as Catalog;
/** As if the last change in the catalog had been made at `at`, not just now. */
const changedAt = (at: string, id?: number) => env.DB.prepare(`UPDATE universities SET updated_at = ? ${id ? 'WHERE id = ?' : ''}`).bind(...(id ? [at, id] : [at])).run();
const notices = async (to: number, kind: string) =>
  (await many('SELECT params, link FROM notifications WHERE user_id = ? AND kind = ? ORDER BY id', to, kind)).map((r) => ({ params: JSON.parse(r.params), link: r.link }));
const logged = async (action: string, by = admin.id) => (await many('SELECT ref FROM access_log WHERE user_id = ? AND action = ? ORDER BY id', by, action)).map((r) => r.ref);

/** The SQL that `work` sends to the database. */
async function sqlOf(work: () => Promise<unknown>) {
  const seen: string[] = [];
  await withDb((db) => ({ prepare: (sql: string) => (seen.push(sql), db.prepare(sql)) }), work);
  return seen;
}
/** Whose phone `work` wakes, when everybody has one. */
async function woken(work: () => Promise<unknown>) {
  await env.DB.prepare(`INSERT INTO push_subs (endpoint, user_id) SELECT 'https://fcm.googleapis.com/' || id, id FROM users`).run();
  const ids: number[] = [];
  vi.stubGlobal('fetch', async (url: string) => (ids.push(Number(url.split('/').pop())), new Response(null, { status: 201 })));
  try {
    await work();
  } finally {
    vi.unstubAllGlobals();
    await env.DB.prepare('DELETE FROM push_subs').run();
  }
  return ids;
}
/** `work` at half past one in the night of 1 February in Tashkent; in UTC it is still 31 January. */
async function atNight<T>(work: () => Promise<T>) {
  vi.useFakeTimers({ now: new Date('2027-01-31T20:30:00Z'), toFake: ['Date'] });
  try {
    return await work();
  } finally {
    vi.useRealTimers();
  }
}

describe('the catalog', () => {
  it('the catalog is public and answers 304', async () => {
    const sent = doc({ name: 'Ochiq "Universitet"', about: { uz: "O'zbekcha\nikki qator", ru: 'Две строки', en: '두 줄' } });
    const id = await addUniversity(sent);
    await changedAt('2026-01-01 00:00:00');
    const res = await guest.raw('GET', '/catalog');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=86400');
    const got = (await res.json()) as Catalog;
    expect(Object.keys(got).sort()).toEqual(['rates', 'rates_on', 'rules', 'stats', 'universities', 'version']);
    expect(got.universities.find((u) => u.id === id)).toEqual({ id, ...sent });
    expect(got).toMatchObject({ rates: DEFAULTS.rates, rates_on: DEFAULTS.rates_on, rules: DEFAULTS.rules });

    const etag = res.headers.get('etag')!;
    expect(etag).toBe(`"${got.version}"`);
    for (const tag of [etag, `W/${etag}`, `"another", W/${etag}`]) {
      const again = await guest.raw('GET', '/catalog', undefined, { 'if-none-match': tag });
      expect(again.status).toBe(304);
      expect(await again.text()).toBe('');
      expect(again.headers.get('etag')).toBe(etag);
      expect(again.headers.get('cache-control')).toContain('public');
    }
    expect((await guest.raw('GET', '/catalog', undefined, { 'if-none-match': '"another"' })).status).toBe(200);
  });

  it('the documents are read once for everybody, until something changes', async () => {
    const u = doc();
    const id = await addUniversity(u);
    await changedAt('2026-01-01 00:00:00');
    const reads = (sql: string[]) => sql.filter((q) => /\bid, data\b/.test(q)).length;
    let etag = '';
    expect(reads(await sqlOf(async () => (etag = (await guest.raw('GET', '/catalog')).headers.get('etag')!)))).toBe(1);
    for (const tag of [etag, '"another"']) {
      const sql = await sqlOf(() => guest.raw('GET', '/catalog', undefined, { 'if-none-match': tag }));
      expect(sql).toHaveLength(1);
      expect(sql[0]).not.toMatch(/\bdata\b/);
    }
    await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Daegu' } });
    await changedAt('2026-01-01 00:00:01', id);
    expect((await catalog()).universities.find((x) => x.id === id)!.city).toBe('Daegu');
  });

  it('an answer that failed is not kept, neither by us nor by a browser', async () => {
    const id = await uni();
    const usedUp = (db: D1Database) => ({
      prepare(sql: string) {
        if (/\bid, data\b/.test(sql)) throw new Error("Your account has exceeded D1's free tier daily row read limit.");
        return db.prepare(sql);
      },
    });
    const res = await withDb(usedUp, () => guest.raw('GET', '/catalog'));
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('etag')).toBeNull();
    expect((await catalog()).universities.some((u) => u.id === id)).toBe(true);
  });

  it('looking for a new version reads few rows, also with many answers', async () => {
    // Every visitor asks; after 5 million rows in a day the free database answers nobody.
    const [s, id] = [await student(), await uni()];
    await env.DB.prepare(
      `WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < 200)
       INSERT INTO applications (user_id, university_id, program_code, status, uni, program) SELECT ?, ?, 'bachelor-en', 'rejected', '{}', '{"level":"bachelor"}' FROM k`,
    ).bind(s.id, id).run();
    const [state] = await sqlOf(catalog);
    const { meta } = await env.DB.prepare(state).all();
    const { most } = await one('SELECT 2 * (SELECT count(*) FROM applications) + 2 * (SELECT count(*) FROM universities) + 10 AS most');
    expect(meta.rows_read).toBeLessThan(most);
    expect((await catalog()).stats[`${id}:bachelor`]).toEqual({ answers: 200, accepted: 0 });
  });

  it('is sorted by country, then by name', async () => {
    const [zeta, alfa, omega] = [await uni({ country: 'PL', name: 'Zeta' }), await uni({ country: 'PL', name: 'Alfa' }), await uni({ country: 'HU', name: 'Omega' })];
    const ids = (await catalog()).universities.map((u) => u.id);
    expect(ids.filter((id) => [zeta, alfa, omega].includes(id))).toEqual([omega, alfa, zeta]);
  });

  it('inactive universities are hidden', async () => {
    const id = await uni();
    for (let i = 0; i < 5; i++) await application((await student()).id, id, 'accepted');
    expect((await catalog()).stats[`${id}:bachelor`]).toEqual({ answers: 5, accepted: 5 });
    await hide(id);
    const without = await catalog();
    expect(without.universities.some((u) => u.id === id)).toBe(false);
    expect(without.stats[`${id}:bachelor`]).toBeUndefined();
    await hide(id, 1);
    expect((await catalog()).universities.some((u) => u.id === id)).toBe(true);
  });

  it('counts the answers our students received', async () => {
    const [id, quiet] = [await uni(), await uni()];
    for (const status of ['draft', 'submitted', 'sent', 'waitlist', 'withdrawn', 'accepted', 'enrolled', 'declined', 'rejected', 'rejected']) {
      await application((await student()).id, id, status);
    }
    await application((await student()).id, quiet, 'review');
    // A language course takes almost everybody: that says nothing about the bachelor's.
    for (const status of ['accepted', 'enrolled']) await application((await student()).id, id, status, null, '2027-09', 'language');
    const { stats } = await catalog();
    expect(stats[`${id}:bachelor`]).toEqual({ answers: 5, accepted: 3 });
    // Two would tell the world how two people fared, whatever number our staff find enough for "safe".
    expect(stats[`${id}:language`]).toBeUndefined();
    await putSetting(env.DB, 'rules', { safe_count: 1 });
    expect((await catalog()).stats).toMatchObject({ [`${id}:bachelor`]: { answers: 5 } });
    expect((await catalog()).stats[`${id}:language`]).toBeUndefined();
    await putSetting(env.DB, 'rules', { safe_count: 6 });
    expect((await catalog()).stats[`${id}:bachelor`]).toBeUndefined();
    await env.DB.prepare(`DELETE FROM settings WHERE key = 'rules'`).run();
    expect(stats[`${quiet}:bachelor`]).toBeUndefined();
  });

  it('whatever shows gives a new version, and nothing else does', async () => {
    const s = await student();
    const u = doc();
    const [id, other] = [await addUniversity(u), await uni()];
    const app = await application(s.id, id, 'draft');
    for (let i = 0; i < 5; i++) await application((await student()).id, id, 'accepted');
    await changedAt('2026-01-01 00:00:00');
    let last = (await catalog()).version;
    const changes = async (work: () => Promise<unknown>) => {
      await work();
      const { version } = await catalog();
      const differs = version !== last;
      last = version;
      return differs;
    };
    const set = (status: string) => env.DB.prepare('UPDATE applications SET status = ? WHERE id = ?').bind(status, app).run();
    expect(await changes(async () => {})).toBe(false);
    expect(await changes(() => putSetting(env.DB, 'org', { phone: '+998 00 000 00 00' }))).toBe(false);
    expect(await changes(() => set('review'))).toBe(false);
    expect(await changes(() => set('rejected'))).toBe(true);
    expect(await changes(() => set('accepted'))).toBe(true);
    expect(await changes(() => putSetting(env.DB, 'rates', { KRW: 1399 }))).toBe(true);
    expect(await changes(() => putSetting(env.DB, 'rates_on', '2026-12-21'))).toBe(true);
    expect(await changes(() => putSetting(env.DB, 'rules', { safe_rate: 99 }))).toBe(true);
    expect(await changes(() => hide(other))).toBe(true);
    expect(await changes(() => admin.c('DELETE', `/admin/universities/${other}`))).toBe(true);
    expect(
      await changes(async () => {
        await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Daegu' } });
        await changedAt('2026-01-01 00:00:01', id);
      }),
    ).toBe(true);
    expect(await changes(async () => {})).toBe(false);
    expect(await catalog()).toMatchObject({ rates: { ...DEFAULTS.rates, KRW: 1399 }, rates_on: '2026-12-21', rules: { ...DEFAULTS.rules, safe_rate: 99 } });
  });

  it('two changes within one second are two versions', async () => {
    const u = doc();
    const id = await addUniversity(u);
    const versions = [];
    for (const city of ['Busan', 'Daegu', 'Ulsan', 'Jeonju']) {
      await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city } });
      versions.push((await catalog()).version);
    }
    expect(new Set(versions).size).toBe(4);
  });
});

describe('favourites', () => {
  it('are kept once, however often the heart is pressed', async () => {
    const s = await student();
    const [a, b] = [await uni(), await uni()];
    for (const id of [a, a, b]) expect(await s.c('PUT', `/favorites/${id}`)).toEqual({ status: 200, body: { ok: true } });
    expect((await s.c('GET', '/favorites')).body.ids.sort()).toEqual([a, b].sort());
    for (const id of [a, a, 999999]) expect(await s.c('DELETE', `/favorites/${id}`)).toEqual({ status: 200, body: { ok: true } });
    expect((await s.c('GET', '/favorites')).body).toEqual({ ids: [b] });
  });

  it('only of universities that can be seen', async () => {
    const s = await student();
    const id = await uni();
    await s.c('PUT', `/favorites/${id}`);
    await hide(id);
    expect((await s.c('GET', '/favorites')).body).toEqual({ ids: [] });
    for (const path of [id, 999999, 'abc']) expect(await s.c('PUT', `/favorites/${path}`)).toEqual({ status: 404, body: { error: 'not_found' } });
  });

  it('belong to one student', async () => {
    const [mine, other] = [await student(), await student()];
    const id = await uni();
    await mine.c('PUT', `/favorites/${id}`);
    await other.c('DELETE', `/favorites/${id}`);
    expect((await other.c('GET', '/favorites')).body).toEqual({ ids: [] });
    expect((await mine.c('GET', '/favorites')).body).toEqual({ ids: [id] });
    expect((await staff.c('GET', '/favorites')).status).toBe(403);
    expect((await guest('GET', '/favorites')).status).toBe(401);
  });
});

describe('requests', () => {
  const ask = async (c: Client, more = {}) => (await c('POST', '/requests', { name: 'Riga Stradins', ...more })).body.id as number;
  const mine = async (c: Client) => (await c('GET', '/requests')).body.requests as UniRequest[];
  const answer = (id: number, more = {}) => staff.c('POST', `/staff/requests/${id}`, { status: 'done', answer: "Qo'shdik", ...more });

  it('a request goes to the student\'s manager, or to the admins', async () => {
    const s = await student({ manager: staff.id });
    let id = 0;
    expect(await woken(async () => (id = await ask(s.c, { name: '  Riga   Stradins ', country: 'LV', note: 'Tibbiyot\nkerak' })))).toEqual([staff.id]);
    expect(await mine(s.c)).toEqual([
      { id, name: 'Riga Stradins', country: 'LV', note: 'Tibbiyot\nkerak', status: 'open', answer: '', university: null, created_at: expect.any(String), answered_at: null },
    ]);
    const told = { params: { name: 'Riga Stradins', student: 'Malika Karimova' }, link: '/staff/requests' };
    expect(await notices(staff.id, 'new_request')).toEqual([told]);
    expect(await notices(admin.id, 'new_request')).toEqual([]);
    await ask((await student()).c);
    expect(await notices(admin.id, 'new_request')).toEqual([told]);
    expect(await notices(staff.id, 'new_request')).toHaveLength(1);
  });

  it('needs a name', async () => {
    const s = await student();
    expect(await s.c('POST', '/requests', { name: '  ', country: 'LV' })).toEqual({ status: 400, body: { error: 'required:name' } });
    expect((await s.c('POST', '/requests', [])).body.error).toBe('bad_json');
    expect(await mine(s.c)).toEqual([]);
  });

  it('at most ten open ones, and staff hear nothing of the eleventh', async () => {
    const s = await student();
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(await ask(s.c));
    const before = (await notices(admin.id, 'new_request')).length;
    expect(await s.c('POST', '/requests', { name: 'Yana bitta' })).toEqual({ status: 409, body: { error: 'too_many_requests' } });
    expect(await mine(s.c)).toHaveLength(10);
    expect(await notices(admin.id, 'new_request')).toHaveLength(before);
    expect(await ask((await student()).c)).toBeGreaterThan(0);
    await answer(ids[0]);
    // There is room for one again, and two come at the same time.
    expect(await meanwhile(() => ask(s.c), () => s.c('POST', '/requests', { name: 'Yana bitta' }))).toEqual({ status: 409, body: { error: 'too_many_requests' } });
    expect((await mine(s.c)).filter((r) => r.status === 'open')).toHaveLength(10);
  });

  it('asking and taking back in turns does not flood the staff', async () => {
    const s = await student();
    await env.DB.prepare(`INSERT INTO attempts (key, n, until) VALUES (?, 29, datetime('now', '+1 day'))`).bind(`request:${s.id}`).run();
    const id = await ask(s.c);
    await s.c('DELETE', `/requests/${id}`);
    expect(await s.c('POST', '/requests', { name: 'Yana bitta' })).toEqual({ status: 429, body: { error: 'too_many' } });
  });

  it('counts among what one connection may write in a day', async () => {
    const s = await student();
    await env.DB.prepare('DELETE FROM attempts').run();
    await ask(s.c, { note: 'ў'.repeat(1000) });
    expect(await one(`SELECT n FROM attempts WHERE key LIKE 'words:%'`)).toEqual({ n: 2 });
    await env.DB.prepare(`UPDATE attempts SET n = 5000 WHERE key LIKE 'words:%'`).run();
    expect(await s.c('POST', '/requests', { name: 'Yana bitta' })).toEqual({ status: 429, body: { error: 'day_full' } });
    expect(await ask((await student({ manager: staff.id })).c)).toBeGreaterThan(0);
    await env.DB.prepare('DELETE FROM attempts').run();
  });

  it('can be taken back only while open, and only by its student', async () => {
    const [s, other] = [await student(), await student()];
    const [open, done] = [await ask(s.c), await ask(s.c)];
    await answer(done);
    expect(await mine(other.c)).toEqual([]);
    for (const id of [open, done, 999999]) expect(await other.c('DELETE', `/requests/${id}`)).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(await s.c('DELETE', `/requests/${done}`)).toEqual({ status: 409, body: { error: 'changed' } });
    expect(await s.c('DELETE', `/requests/${open}`)).toEqual({ status: 200, body: { ok: true } });
    expect((await mine(s.c)).map((r) => r.id)).toEqual([done]);
    expect((await staff.c('GET', '/requests')).status).toBe(403);
  });

  it('a request is answered and the student is told', async () => {
    const s = await student();
    const added = await uni({ slug: 'riga-stradins', name: 'Riga Stradins University', country: 'LV' });
    const [first, second] = [await ask(s.c), await ask(s.c, { name: 'Nomalum' })];
    expect(await answer(first, { answer: " Qo'shdik.\nKatalogda bor. ", university_id: added })).toEqual({ status: 200, body: { ok: true } });
    expect(await woken(() => answer(second, { status: 'declined', answer: "Litsenziyasi yo'q" }))).toEqual([s.id]);

    const [b, a] = await mine(s.c);
    expect(a).toMatchObject({ id: first, status: 'done', answer: "Qo'shdik.\nKatalogda bor.", university: { id: added, slug: 'riga-stradins', name: 'Riga Stradins University' }, answered_at: expect.any(String) });
    expect(b).toMatchObject({ id: second, status: 'declined', answer: "Litsenziyasi yo'q", university: null });
    expect(await notices(s.id, 'request')).toEqual([
      { params: { name: 'Riga Stradins', text: "Qo'shdik.\nKatalogda bor." }, link: '/u/riga-stradins' },
      { params: { name: 'Nomalum', text: "Litsenziyasi yo'q" }, link: '/requests' },
    ]);
    expect(await one('SELECT answered_by FROM requests WHERE id = ?', first)).toEqual({ answered_by: staff.id });

    await hide(added);
    expect((await mine(s.c))[1].university).toBeNull();
    expect((await admin.c('DELETE', `/admin/universities/${added}`)).status).toBe(200);
    expect((await mine(s.c))[1]).toMatchObject({ id: first, status: 'done', university: null });
  });

  it('two of us do not answer the same request twice', async () => {
    const s = await student();
    const id = await ask(s.c);
    expect((await answer(id, { was: '' })).status).toBe(200);
    expect(await answer(id, { answer: 'Boshqa javob', was: '' })).toEqual({ status: 409, body: { error: 'changed' } });
    // The same once more: only the answer of the server was lost on the way.
    expect((await answer(id, { was: '' })).status).toBe(200);
    expect(await notices(s.id, 'request')).toHaveLength(1);
    // Whoever has read the old one may correct it.
    expect((await answer(id, { answer: 'Boshqa javob', was: "Qo'shdik" })).status).toBe(200);
    expect(await mine(s.c)).toMatchObject([{ answer: 'Boshqa javob' }]);
  });

  it('an answer needs words, a real decision and a university that can be seen', async () => {
    const s = await student();
    const id = await ask(s.c);
    const hidden = await uni();
    await hide(hidden);
    for (const [more, error] of [
      [{ answer: ' ' }, 'required:answer'],
      [{ status: 'open' }, 'invalid:status'],
      [{ status: undefined }, 'invalid:status'],
      [{ university_id: 999999 }, 'invalid:university_id'],
      [{ university_id: hidden }, 'invalid:university_id'],
      [{ university_id: 'abc' }, 'invalid:university_id'],
    ] as const) {
      expect(await answer(id, more)).toEqual({ status: 400, body: { error } });
    }
    expect((await answer(999999)).status).toBe(404);
    expect((await mine(s.c))[0].status).toBe('open');
    expect(await notices(s.id, 'request')).toEqual([]);
  });

  it('answering again changes the answer and tells the student only of a change', async () => {
    const s = await student();
    const [id, a, b] = [await ask(s.c), await uni(), await uni()];
    // From step to step one thing is different; a declined request has no university.
    const steps: [string, string, number | null, number | null][] = [
      ['declined', 'Topilmadi', null, null],
      ['declined', 'Hali topilmadi', a, null],
      ['done', 'Hali topilmadi', null, null],
      ['done', 'Hali topilmadi', a, a],
      ['done', 'Hali topilmadi', b, b],
      ['done', 'Topildi', b, b],
    ];
    for (const [i, [status, text, university_id, kept]] of steps.entries()) {
      for (const words of [text, ` ${text} `]) expect(await answer(id, { status, answer: words, university_id })).toEqual({ status: 200, body: { ok: true } });
      expect(await notices(s.id, 'request')).toHaveLength(i + 1);
      expect((await mine(s.c))[0]).toMatchObject({ status, answer: text, university: kept && { id: kept } });
    }
  });

  it('the same answer given twice at once is told once', async () => {
    const s = await student();
    const id = await ask(s.c);
    expect(await woken(async () => expect(await meanwhile(() => answer(id), () => answer(id))).toEqual({ status: 200, body: { ok: true } }))).toEqual([s.id]);
    expect(await notices(s.id, 'request')).toHaveLength(1);
  });

  it('nobody is told of an answer to a request that was just taken back', async () => {
    const s = await student();
    const id = await ask(s.c);
    expect(await meanwhile(() => s.c('DELETE', `/requests/${id}`), () => answer(id))).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(await mine(s.c)).toEqual([]);
    expect(await notices(s.id, 'request')).toEqual([]);
  });

  it('staff see everyone\'s, the longest waiting first', async () => {
    await env.DB.prepare('DELETE FROM requests').run();
    const [s, other] = [await student(), await student({ name: 'Sardor Aliyev', manager: admin.id })];
    const [a, b, c, d] = [await ask(s.c), await ask(other.c), await ask(s.c), await ask(other.c)];
    await answer(c);
    await answer(b, { status: 'declined' });
    await env.DB.prepare(`UPDATE requests SET answered_at = datetime('now', '-1 day') WHERE id = ?`).bind(c).run();
    const list = async (query = '') => (await staff.c('GET', `/staff/requests${query}`)).body.requests as UniRequest[];
    expect((await list()).map((r) => r.id)).toEqual([a, d]);
    expect((await list('?status=open')).map((r) => r.student)).toEqual([{ id: s.id, name: 'Malika Karimova' }, { id: other.id, name: 'Sardor Aliyev' }]);
    expect((await list('?status=done')).map((r) => r.id)).toEqual([c]);
    expect((await list('?status=declined')).map((r) => r.id)).toEqual([b]);
    expect((await list('?status=all')).map((r) => r.id)).toEqual([a, d, b, c]);
    expect((await staff.c('GET', '/staff/requests?status=nope')).body.error).toBe('invalid:status');
    // A long list goes on on the next page, and says so.
    await env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 299) INSERT INTO requests (user_id, name) SELECT ?, 'x' FROM n`).bind(other.id).run();
    const pages = await Promise.all(['', '?page=2', '?status=all&page=2'].map(async (query) => (await staff.c('GET', `/staff/requests${query}`)).body));
    expect(pages.map((p) => [p.requests.length, p.more])).toEqual([[300, true], [1, false], [3, false]]);
    expect(pages[2].requests.map((r: UniRequest) => r.id)).toEqual([expect.any(Number), b, c]);
    for (const [method, path] of [['GET', ''], ['POST', `/${a}`]]) {
      expect((await s.c(method, `/staff/requests${path}`, method === 'POST' ? { status: 'done', answer: 'x' } : undefined)).status).toBe(403);
    }
  });
});

describe('the university editor', () => {
  it('only admin edits', async () => {
    const s = await student();
    const u = doc();
    const id = await addUniversity(u);
    const calls: [string, string, unknown?][] = [
      ['GET', '/admin/universities'],
      ['GET', `/admin/universities/${id}`],
      ['POST', '/admin/universities', { data: doc() }],
      ['PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Busan' } }],
      ['DELETE', `/admin/universities/${id}`],
      ['POST', '/admin/catalog/import', { universities: [doc()] }],
      ['GET', '/admin/catalog/export'],
    ];
    const before = await one('SELECT count(*) AS n, max(id) AS last FROM universities');
    for (const [method, path, body] of calls) {
      expect((await s.c(method, path, body)).body).toEqual({ error: 'forbidden' });
      expect((await staff.c(method, path, body)).body).toEqual({ error: 'forbidden' });
      expect((await guest(method, path, body)).body).toEqual({ error: 'unauthorized' });
    }
    expect(await one('SELECT count(*) AS n, max(id) AS last FROM universities')).toEqual(before);
    expect((await stored(id))!.data).toEqual(u);
  });

  it('lists all of them with what the admin needs to know', async () => {
    const u = doc({ country: 'LT', name: 'Vilnius', city: 'Vilnius', programs: [program(), program({ code: 'master-en', level: 'master' })] });
    const id = await addUniversity(u);
    const hidden = (await admin.c('POST', '/admin/universities', { data: doc({ country: 'LT', name: 'Alytus' }), active: false })).body.id;
    await application((await student()).id, id, 'draft');
    await application((await student()).id, id, 'rejected');
    const { universities } = (await admin.c('GET', '/admin/universities')).body;
    expect(universities.filter((x: { country: string }) => x.country === 'LT')).toEqual([
      expect.objectContaining({ id: hidden, name: 'Alytus', active: false, edited: true }),
      { id, slug: u.slug, name: 'Vilnius', name_local: u.name_local, aliases: u.aliases, country: 'LT', city: 'Vilnius', active: true, checked_at: '2026-12-22', edited: false, programs: 2, applications: 2 },
    ]);
  });

  it('adds one, and it is in the catalog', async () => {
    const u = doc({ checked_at: '2026-12-20' });
    const res = await admin.c('POST', '/admin/universities', { data: u });
    expect(res).toEqual({ status: 200, body: { id: expect.any(Number) } });
    expect(await admin.c('GET', `/admin/universities/${res.body.id}`)).toEqual({
      status: 200,
      body: { id: res.body.id, active: true, data: u, updated_at: expect.any(String), edited_by: { id: admin.id, name: 'Admin' } },
    });
    expect(await stored(u.slug)).toMatchObject({ country: 'KR', checked_at: '2026-12-20' });
    expect((await catalog()).universities.some((x) => x.id === res.body.id)).toBe(true);
    expect(await logged('catalog')).toContain(`${u.slug}: added`);

    const quiet = await admin.c('POST', '/admin/universities', { data: doc(), active: false });
    expect((await catalog()).universities.some((x) => x.id === quiet.body.id)).toBe(false);
  });

  it('a bad document is refused with its problems', async () => {
    const u = doc();
    const id = await addUniversity(u);
    expect((await admin.c('POST', '/admin/universities', { data: doc({ programs: [] }) })).body).toEqual({ error: 'invalid_university', problems: ['programs: at least one'] });
    const bad = { ...u, city: '', tuition: 5, programs: [program({ fields: [] })] };
    const problems = ['tuition: unknown field', 'city: missing', 'programs[0].fields: at least one'];
    expect(await admin.c('PUT', `/admin/universities/${id}`, { data: bad })).toEqual({ status: 400, body: { error: 'invalid_university', problems } });
    expect(await admin.c('POST', '/admin/universities', { data: { ...bad, slug: 'yangi' } })).toEqual({ status: 400, body: { error: 'invalid_university', problems } });
    expect((await admin.c('POST', '/admin/universities', {})).body).toEqual({ error: 'invalid_university', problems: ['not an object'] });
    expect((await stored(id))!.data).toEqual(u);
    expect(await stored('yangi')).toBeNull();
  });

  it('a short name in the address belongs to one university', async () => {
    const [a, b] = [doc(), doc()];
    const id = await addUniversity(a);
    await addUniversity(b);
    const before = await logged('catalog');
    expect(await admin.c('POST', '/admin/universities', { data: doc({ slug: b.slug }) })).toEqual({ status: 409, body: { error: 'slug_taken' } });
    expect(await admin.c('PUT', `/admin/universities/${id}`, { data: { ...a, slug: b.slug } })).toEqual({ status: 409, body: { error: 'slug_taken' } });
    expect((await stored(id))!.data).toEqual(a);
    expect(await logged('catalog')).toEqual(before);
  });

  it('a change is marked with who made it, and drafts get the new closing day', async () => {
    const u = doc();
    const id = await addUniversity(u);
    await changedAt('2026-01-01 00:00:00', id);
    const draft = await application((await student()).id, id, 'draft', '2027-05-28');
    const [intake] = program().intakes;
    const next = { ...u, country: 'JP' as const, city: 'Osaka', checked_at: '2026-12-21', programs: [program({ intakes: [{ ...intake, close: '2027-06-10' }] })] };
    expect(await admin.c('PUT', `/admin/universities/${id}`, { data: next })).toEqual({ status: 200, body: { ok: true } });
    const now = (await stored(id))!;
    expect(now).toMatchObject({ country: 'JP', active: 1, data: next, checked_at: '2026-12-21', edited_by: admin.id });
    expect(now.updated_at > '2026-01-01 00:00:00').toBe(true);
    expect(await one('SELECT close_on FROM applications WHERE id = ?', draft)).toEqual({ close_on: '2027-06-10' });
    expect(await logged('catalog')).toContain(`${u.slug}: changed`);
  });

  it('whoever saves or confirms what somebody else has changed meanwhile is told so', async () => {
    const u = doc();
    const id = await addUniversity(u);
    await changedAt('2026-01-01 00:00:00', id);
    const was = (await admin.c('GET', `/admin/universities/${id}`)).body.updated_at;
    expect((await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Busan' }, was })).status).toBe(200);
    const before = await logged('catalog');
    const changed = { status: 409, body: { error: 'changed' } };
    expect(await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Daegu' }, was })).toEqual(changed);
    expect(await staff.c('POST', `/staff/universities/${id}/checked`, { was })).toEqual(changed);
    expect((await stored(id))!.data).toEqual({ ...u, city: 'Busan' });
    expect(await logged('catalog')).toEqual(before);
    const now = (await admin.c('GET', `/admin/universities/${id}`)).body.updated_at;
    expect((await staff.c('POST', `/staff/universities/${id}/checked`, { was: now })).status).toBe(200);
  });

  it('hiding one does not cut it off from new catalog files', async () => {
    const u = doc();
    const id = await addUniversity(u);
    await admin.c('PUT', `/admin/universities/${id}`, { data: u, active: false });
    expect(await stored(id)).toMatchObject({ active: 0, edited_by: null });
    // The new file changes it, and it stays hidden.
    expect((await admin.c('POST', '/admin/catalog/import', { universities: [{ ...u, city: 'Incheon' }] })).body).toMatchObject({ updated: 1 });
    expect(await stored(id)).toMatchObject({ active: 0, edited_by: null, data: { city: 'Incheon' } });
    await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Busan' } });
    expect(await stored(id)).toMatchObject({ active: 0, edited_by: admin.id });
    await admin.c('PUT', `/admin/universities/${id}`, { data: { ...u, city: 'Busan' }, active: true });
    expect(await stored(id)).toMatchObject({ active: 1, edited_by: admin.id });
  });

  it('a program may go although an application uses it: that one has its own copy', async () => {
    const id = await uni();
    const sent = await application((await student()).id, id, 'sent');
    expect((await admin.c('PUT', `/admin/universities/${id}`, { data: doc({ programs: [program({ code: 'boshqa' })] }) })).status).toBe(200);
    expect(JSON.parse((await one('SELECT program FROM applications WHERE id = ?', sent)).program)).toEqual(program());
  });

  it('everybody of our staff may confirm the data, and nobody else', async () => {
    const id = await addUniversity(doc({ checked_at: '2026-10-01' }));
    const path = `/staff/universities/${id}/checked`;
    expect((await (await student()).c('POST', path)).body).toEqual({ error: 'forbidden' });
    expect((await guest('POST', path)).body).toEqual({ error: 'unauthorized' });
    expect((await stored(id))!.checked_at).toBe('2026-10-01');
    for (const who of [staff, admin]) expect((await who.c('POST', path)).status).toBe(200);
  });

  it('"still right" sets who and today in both places and nothing else', async () => {
    const u = doc({ checked_at: '2026-10-01' });
    const id = await addUniversity(u);
    await changedAt('2026-01-01 00:00:00');
    await catalog();
    const today = '2027-02-01';
    expect(await atNight(() => staff.c('POST', `/staff/universities/${id}/checked`))).toEqual({ status: 200, body: { ok: true, checked_at: today } });
    const now = (await stored(id))!;
    expect(now).toMatchObject({ checked_at: today, edited_by: null });
    expect(now.data).toEqual({ ...u, checked_at: today, checked_by: 'staff' });
    expect(checkUniversity(now.data)).toEqual([]);
    expect((await catalog()).universities.find((x) => x.id === id)!.checked_at).toBe(today);
    expect(await logged('catalog', staff.id)).toContain(`${u.slug}: checked`);
  });

  it('one that applications point to cannot be deleted', async () => {
    const s = await student();
    const u = doc();
    const id = await addUniversity(u);
    const app = await application(s.id, id, 'withdrawn');
    await s.c('PUT', `/favorites/${id}`);
    expect(await admin.c('DELETE', `/admin/universities/${id}`)).toEqual({ status: 409, body: { error: 'in_use' } });
    expect(await stored(id)).not.toBeNull();
    expect(await logged('catalog')).not.toContain(`${u.slug}: deleted`);

    await env.DB.prepare('DELETE FROM applications WHERE id = ?').bind(app).run();
    expect(await admin.c('DELETE', `/admin/universities/${id}`)).toEqual({ status: 200, body: { ok: true } });
    expect(await stored(id)).toBeNull();
    expect(await one('SELECT count(*) AS n FROM favorites WHERE user_id = ?', s.id)).toEqual({ n: 0 });
    expect(await logged('catalog')).toContain(`${u.slug}: deleted`);
  });

  it('knows nothing of a university that is not there', async () => {
    const before = await logged('catalog');
    for (const id of [999999, 'abc']) {
      for (const [method, path, body] of [['GET', '/admin/universities/ID'], ['PUT', '/admin/universities/ID', { data: doc() }], ['POST', '/staff/universities/ID/checked'], ['DELETE', '/admin/universities/ID']] as const) {
        expect(await admin.c(method, path.replace('ID', String(id)), body)).toEqual({ status: 404, body: { error: 'not_found' } });
      }
    }
    expect(await logged('catalog')).toEqual(before);
  });

  it('a change that comes too late is refused and not in the log', async () => {
    const before = await logged('catalog');
    for (const [method, path] of [['PUT', '/admin/universities/ID'], ['POST', '/staff/universities/ID/checked'], ['DELETE', '/admin/universities/ID']]) {
      const u = doc();
      const id = await addUniversity(u);
      const gone = () => env.DB.prepare('DELETE FROM universities WHERE id = ?').bind(id).run();
      const late = () => admin.c(method, path.replace('ID', String(id)), method === 'PUT' ? { data: { ...u, city: 'Busan' } } : undefined);
      expect(await meanwhile(gone, late)).toEqual({ status: 404, body: { error: 'not_found' } });
    }
    expect(await logged('catalog')).toEqual(before);
  });
});

describe('import and export', () => {
  const load = (universities: unknown) => admin.c('POST', '/admin/catalog/import', { universities });

  it('import adds new ones and keeps edited ones', async () => {
    const [fresh, changed, same, edited] = [doc(), doc(), doc(), doc()];
    await Promise.all([changed, same].map((u) => addUniversity(u)));
    const id = await addUniversity(edited);
    const draft = await application((await student()).id, (await stored(changed.slug))!.id, 'draft', '2027-05-28');
    await admin.c('PUT', `/admin/universities/${id}`, { data: { ...edited, city: 'Busan' } });
    const [intake] = program().intakes;
    const next = { ...changed, city: 'Daegu', programs: [program({ intakes: [{ ...intake, close: '2027-06-10' }] })] };
    await changedAt('2026-01-01 00:00:00');
    expect(await load([fresh, next, same, { ...edited, city: 'Incheon' }])).toEqual({ status: 200, body: { added: 1, updated: 1, same: 1, kept: 1, problems: [] } });
    expect(await stored(fresh.slug)).toMatchObject({ active: 1, data: fresh, edited_by: null });
    expect((await stored(changed.slug))!.data).toEqual(next);
    expect((await stored(changed.slug))!.updated_at > '2026-01-01 00:00:00').toBe(true);
    expect((await stored(same.slug))!.updated_at).toBe('2026-01-01 00:00:00');
    expect((await stored(edited.slug))!.data.city).toBe('Busan');
    expect(await one('SELECT close_on FROM applications WHERE id = ?', draft)).toEqual({ close_on: '2027-06-10' });
    expect(await logged('catalog')).toContain('import: 4');
    expect((await load([fresh, next, same])).body).toEqual({ added: 0, updated: 0, same: 3, kept: 0, problems: [] });
  });

  it('import leaves out what has problems and names it', async () => {
    const good = doc();
    const res = await load([good, { ...doc({ slug: 'yomon' }), city: '' }, 5, { ...good, city: 'Busan' }]);
    expect(res.body).toEqual({
      added: 1, updated: 0, same: 0, kept: 0,
      problems: [
        { slug: 'yomon', problems: ['city: missing'] },
        { slug: '#3', problems: ['not an object'] },
        { slug: good.slug, problems: ['slug: is in the list twice'] },
      ],
    });
    expect((await stored(good.slug))!.data).toEqual(good);
    expect(await stored('yomon')).toBeNull();
  });

  it('import takes a list of 1 to 300', async () => {
    for (const list of [undefined, {}, [], Array(301).fill(doc())]) expect(await load(list)).toEqual({ status: 400, body: { error: 'invalid:universities' } });
  });

  it('import brings a later day, but does not take back what our staff confirmed', async () => {
    const u = doc({ checked_at: '2026-10-01' });
    const id = await addUniversity(u);
    expect((await load([{ ...u, checked_at: '2026-09-01' }])).body).toMatchObject({ updated: 0, same: 1 });
    expect((await load([{ ...u, checked_at: '2026-11-01' }])).body).toMatchObject({ updated: 1, same: 0 });
    expect(await stored(id)).toMatchObject({ checked_at: '2026-11-01', data: { checked_at: '2026-11-01' } });

    await staff.c('POST', `/staff/universities/${id}/checked`);
    const later = addDays(tashkentToday(), 1);
    for (const day of ['2026-11-01', later]) expect((await load([{ ...u, checked_at: day }])).body).toMatchObject({ updated: 0, same: 1 });
    expect(await stored(id)).toMatchObject({ checked_at: tashkentToday(), data: { checked_by: 'staff' } });
    // Other facts: nobody of ours has looked at these.
    const other = { ...u, city: 'Busan', checked_at: later };
    expect((await load([other])).body).toMatchObject({ updated: 1, same: 0 });
    expect((await stored(id))!.data).toEqual(other);
  });

  it('a student whose draft goes on to the next start is told right away', async () => {
    const today = tashkentToday();
    const shut = { term: addDays(today, 100).slice(0, 7), close: addDays(today, -20), sure: true };
    const next = { term: addDays(today, 300).slice(0, 7), close: addDays(today, 200), sure: true };
    const edit = (id: number, data: University) => admin.c('PUT', `/admin/universities/${id}`, { data });
    for (const bring of [edit, (_: number, data: University) => load([data])]) {
      const [s, u] = [await student(), doc({ programs: [program({ intakes: [shut] })] })];
      const id = await addUniversity(u);
      const draft = await application(s.id, id, 'draft', shut.close, shut.term);
      expect(await woken(() => bring(id, { ...u, programs: [program({ intakes: [shut, next] })] }))).toEqual([s.id]);
      expect(await one('SELECT term FROM applications WHERE id = ?', draft)).toEqual({ term: next.term });
      expect(await notices(s.id, 'intake')).toHaveLength(1);
    }
  });

  it('export is a file with all of them, and import reads it again', async () => {
    const hidden = doc();
    await hide(await addUniversity(hidden));
    const res = await atNight(() => admin.c.raw('GET', '/admin/catalog/export'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="catalog-2027-02-01.json"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const file = (await res.json()) as { exported_at: string; universities: University[] };
    expect(file.exported_at).toBe('2027-01-31 20:30:00');
    expect(file.universities).toHaveLength((await one('SELECT count(*) AS n FROM universities')).n);
    expect(file.universities.find((u) => u.slug === hidden.slug)).toEqual(hidden);
    expect(await logged('export')).toEqual(['catalog']);
    expect((await admin.c('POST', '/admin/catalog/import', file)).body).toMatchObject({ added: 0, updated: 0, problems: [] });
  });
});

describe('the seed script', () => {
  const script = fileURLToPath(new URL('../scripts/seed-catalog.mjs', import.meta.url));
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'apply-seed-'));
    mkdirSync(join(dir, 'kr'));
  });
  afterEach(() => rmSync(dir, { recursive: true }));
  const file = (u: Partial<University>, name = u.slug) => writeFileSync(join(dir, 'kr', `${name}.json`), JSON.stringify(u, null, 2));
  const seed = (...more: string[]) => spawnSync(process.execPath, [script, dir, ...more], { encoding: 'utf8' });
  const apply = (sql: string) => env.DB.batch(sql.trim().split('\n').map((line) => env.DB.prepare(line)));

  it('adds and updates universities, and never touches what an admin edited', async () => {
    const [a, b] = [doc({ name: "O'zbekiston; -- 'universiteti'", about: { uz: 'Bir\nikki', ru: 'Привет', en: '안녕' } }), doc()];
    writeFileSync(join(dir, 'FORMAT.md'), '# not a university');
    file(a);
    file(b);
    const first = seed();
    expect(first.status).toBe(0);
    expect(first.stdout.trim().split('\n')).toHaveLength(2);
    await apply(first.stdout);
    expect(await stored(a.slug)).toMatchObject({ country: 'KR', active: 1, data: a, checked_at: a.checked_at, edited_by: null });

    const { id } = (await stored(b.slug))!;
    await admin.c('PUT', `/admin/universities/${id}`, { data: { ...b, city: 'Busan' } });
    await changedAt('2026-01-01 00:00:00', (await stored(a.slug))!.id);
    await apply(first.stdout);
    expect((await stored(b.slug))!.data.city).toBe('Busan');
    expect((await stored(a.slug))!.updated_at).toBe('2026-01-01 00:00:00');

    file({ ...a, country: 'JP', city: 'Osaka', checked_at: '2026-12-23' });
    file({ ...b, city: 'Incheon' });
    await apply(seed().stdout);
    const now = (await stored(a.slug))!;
    expect(now).toMatchObject({ country: 'JP', checked_at: '2026-12-23', data: { city: 'Osaka' } });
    expect(now.updated_at > '2026-01-01 00:00:00').toBe(true);
    expect((await stored(b.slug))!.data.city).toBe('Busan');
  });

  it('brings a later day, but does not take back what our staff confirmed', async () => {
    const u = doc({ checked_at: '2026-10-01' });
    const bring = async (more: Partial<University>) => {
      file({ ...u, ...more });
      await apply(seed().stdout);
      return (await stored(u.slug))!;
    };
    const { id } = await bring({});
    expect((await bring({ checked_at: '2026-09-01' })).checked_at).toBe('2026-10-01');
    expect(await bring({ checked_at: '2026-11-01' })).toMatchObject({ checked_at: '2026-11-01', data: { checked_at: '2026-11-01' } });
    await staff.c('POST', `/staff/universities/${id}/checked`);
    const later = addDays(tashkentToday(), 1);
    for (const day of ['2026-11-01', later]) expect(await bring({ checked_at: day })).toMatchObject({ checked_at: tashkentToday(), data: { checked_by: 'staff' } });
    expect((await bring({ city: 'Busan', checked_at: later })).data).toEqual({ ...u, city: 'Busan', checked_at: later });
  });

  it('stops at files with problems and lists them; --skip-bad goes on without them', () => {
    const good = doc();
    file(good);
    file({ ...doc(), city: '' }, 'yomon');
    file(good, 'yana');
    writeFileSync(join(dir, 'kr', 'buzuq.json'), '{ "slug": ');
    const stopped = seed();
    expect(stopped).toMatchObject({ status: 1, stdout: '' });
    for (const part of ['yomon.json', 'city: missing', 'buzuq.json', 'yana.json', 'slug: ']) expect(stopped.stderr).toContain(part);
    const skipped = seed('--skip-bad');
    expect(skipped.status).toBe(0);
    expect(skipped.stdout.trim().split('\n')).toHaveLength(1);
    expect(skipped.stdout).toContain(`'${good.slug}'`);
    for (const part of ['yomon.json', 'buzuq.json', 'yana.json']) expect(skipped.stderr).toContain(part);
  });

  it('refuses a statement longer than the database takes, counted in bytes', () => {
    const majors = Array.from({ length: 80 }, () => '가'.repeat(120));
    file(doc({ programs: ['a', 'b', 'c', 'd'].map((code) => program({ code, majors })) }), 'uzun');
    for (const more of [[], ['--skip-bad']]) {
      const res = seed(...more);
      expect(res).toMatchObject({ status: 1, stdout: '' });
      expect(res.stderr).toContain('uzun.json');
    }
  });

  it('a folder without universities is an error, not an empty file', () => {
    expect(seed()).toMatchObject({ status: 1, stdout: '', stderr: expect.stringContaining('No university files') });
  });
});
