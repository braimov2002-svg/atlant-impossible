// What a student keeps and asks for in the catalog: hearts, and universities that are not in it yet.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toBase64Url } from '../src/server/crypto';
import type { University } from '../src/shared/catalog';
import type { UniRequest } from '../src/shared/types';
import { addUniversity, client, env, many, meanwhile, one, person, startDb, stopDb, type Client } from './helpers';

const guest = client();
let admin: { id: number; c: Client };
let staff: { id: number; c: Client };
beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  await startDb({
    VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
  });
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
}, 60_000);
afterAll(() => stopDb());

let n = 0;
const student = (over: { name?: string; manager?: number } = {}) => person({ email: `s${++n}@example.com`, name: 'Malika Karimova', ...over });
const uni = (over: Partial<University> = {}) => addUniversity({ slug: `u${++n}`, name: `University ${n}`, ...over });
const hide = (id: number) => env.DB.prepare('UPDATE institutions SET active = 0 WHERE id = ?').bind(id).run();
const notices = async (to: number, kind: string) =>
  (await many('SELECT params, link FROM notifications WHERE user_id = ? AND kind = ? ORDER BY id', to, kind)).map((r) => ({ params: JSON.parse(r.params), link: r.link }));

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
    expect((await s.c('GET', '/favorites')).body).toEqual({ ids: [], away: 1 });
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
  const ask = async (c: Client, more = {}) => (await c('POST', '/requests', { name: 'Baltic Medical', ...more })).body.id as number;
  const mine = async (c: Client) => (await c('GET', '/requests')).body.requests as UniRequest[];
  const answer = (id: number, more = {}) => staff.c('POST', `/staff/requests/${id}`, { status: 'done', answer: "Qo'shdik", ...more });

  it('a request goes to the student\'s manager, or to the admins', async () => {
    const s = await student({ manager: staff.id });
    let id = 0;
    expect(await woken(async () => (id = await ask(s.c, { name: '  Baltic   Medical ', country: 'PL', note: 'Tibbiyot\nkerak' })))).toEqual([staff.id]);
    expect(await mine(s.c)).toEqual([
      { id, name: 'Baltic Medical', country: 'PL', note: 'Tibbiyot\nkerak', status: 'open', answer: '', university: null, created_at: expect.any(String), answered_at: null },
    ]);
    const told = { params: { name: 'Baltic Medical', student: 'Malika Karimova' }, link: '/staff/requests' };
    expect(await notices(staff.id, 'new_request')).toEqual([told]);
    expect(await notices(admin.id, 'new_request')).toEqual([]);
    await ask((await student()).c);
    expect(await notices(admin.id, 'new_request')).toEqual([told]);
    expect(await notices(staff.id, 'new_request')).toHaveLength(1);
  });

  it('needs a name', async () => {
    const s = await student();
    expect(await s.c('POST', '/requests', { name: '  ', country: 'PL' })).toEqual({ status: 400, body: { error: 'required:name' } });
    expect((await s.c('POST', '/requests', [])).body.error).toBe('bad_json');
    expect(await mine(s.c)).toEqual([]);
  });

  it('asked once more because no answer came, it waits once', async () => {
    const s = await student();
    const id = await ask(s.c, { name: 'Lodz Film School' });
    expect(await ask(s.c, { name: 'Lodz  Film School ', note: 'Is there a grant?', tried: 3 })).toBe(id);
    expect(await one('SELECT count(*) n, max(note) note FROM requests WHERE user_id = ?', s.id)).toEqual({ n: 1, note: 'Is there a grant?' });
    expect(await ask(s.c, { name: 'Lodz University', tried: 3 })).toBeGreaterThan(id);
    expect(await mine(s.c)).toHaveLength(2);
    expect((await notices(admin.id, 'new_request')).filter((x) => x.params.name === 'Lodz Film School')).toHaveLength(1);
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
    const added = await uni({ slug: 'baltic-medical', name: 'Baltic Medical University', country: 'PL' });
    const [first, second] = [await ask(s.c), await ask(s.c, { name: 'Nomalum' })];
    expect(await answer(first, { answer: " Qo'shdik.\nKatalogda bor. ", university_id: added })).toEqual({ status: 200, body: { ok: true } });
    expect(await woken(() => answer(second, { status: 'declined', answer: "Litsenziyasi yo'q" }))).toEqual([s.id]);

    const [b, a] = await mine(s.c);
    expect(a).toMatchObject({ id: first, status: 'done', answer: "Qo'shdik.\nKatalogda bor.", university: { id: added, slug: 'baltic-medical', name: 'Baltic Medical University' }, answered_at: expect.any(String) });
    expect(b).toMatchObject({ id: second, status: 'declined', answer: "Litsenziyasi yo'q", university: null });
    expect(await notices(s.id, 'request')).toEqual([
      { params: { name: 'Baltic Medical', text: "Qo'shdik.\nKatalogda bor." }, link: '/u/baltic-medical' },
      { params: { name: 'Nomalum', text: "Litsenziyasi yo'q" }, link: '/requests' },
    ]);
    expect(await one('SELECT answered_by FROM requests WHERE id = ?', first)).toEqual({ answered_by: staff.id });

    await hide(added);
    expect((await mine(s.c))[1].university).toBeNull();
    expect((await admin.c('DELETE', `/data/institutions/${added}`)).status).toBe(200);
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
    expect((await list('?status=open')).map((r) => r.student)).toEqual([{ id: s.id, name: 'Malika Karimova', lang: 'uz' }, { id: other.id, name: 'Sardor Aliyev', lang: 'uz' }]);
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
