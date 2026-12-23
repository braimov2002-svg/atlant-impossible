// Who hears what about the catalog, and how often: the answer to somebody who has found a mistake, and nothing of
// somebody who has not agreed to anything. (What a report needs, and who is told when a country opens: catalog-api.test.ts.)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseStudent } from '../src/server/accounts';
import type { DataReport } from '../src/shared/types';
import { does, draft, enters } from './desk';
import { client, env, holding, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: { id: number; c: Client }, staff: { id: number; c: Client };
let id: number;
beforeAll(async () => {
  await startDb();
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Dilnoza' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Javlon' });
  id = await enters(admin.c, draft('told', { name: 'DEMO Told' }));
}, 60_000);
afterAll(stopDb);
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

let nth = 0;
const student = (over: Partial<Parameters<typeof person>[0]> = {}) => person({ email: `student${++nth}@example.com`, name: `Student ${nth}`, ...over });
/** Somebody at an address of their own; answers the number of the report. */
const reports = async (c: Client, text = 'The price is another one', from = `203.0.113.${++nth % 250}`) => {
  const r = await c('POST', '/catalog/reports', { university: 'told', program: 'bachelor-en', part: 'price', text }, { 'cf-connecting-ip': from });
  if (r.status !== 200) throw new Error(JSON.stringify(r));
  return (await one('SELECT max(id) AS id FROM reports')).id as number;
};
const answers = (report: number, c = staff.c, over: object = {}) => c('POST', `/data/reports/${report}`, { state: 'fixed', answer: 'Thank you, it is right now.', ...over });
const OK = { status: 200, body: { ok: true } };
const heard = (who: number) => many(`SELECT params, link, mail FROM notifications WHERE user_id = ? AND kind = 'report' ORDER BY id`, who).then((list) => list.map((n) => ({ ...n, params: JSON.parse(n.params) })));

describe('the answer to a report', () => {
  it('reaches the student who wrote it: once, word for word, also by mail', async () => {
    const [s, other] = [await student(), await student()];
    const report = await reports(s.c);
    await reports(other.c);
    const words = "Rahmat!\nNarx endi to'g'ri: 4 500 000 KRW <b>😀</b>";
    expect(await answers(report, staff.c, { answer: words })).toEqual(OK);
    expect(await heard(s.id)).toEqual([{ params: { uni: 'DEMO Told', text: words }, link: '/u/told', mail: 1 }]);
    expect((await s.c('GET', '/notifications')).body.notifications.filter((n: { kind: string }) => n.kind === 'report')).toHaveLength(1);
    // Another answer is none: neither a correction nor the same once more.
    for (const [c, over] of [[staff.c, { answer: words }], [admin.c, { state: 'right', answer: 'No.' }]] as const) expect(await answers(report, c, over)).toEqual({ status: 409, body: { error: 'changed' } });
    // Unless only the word that it has arrived was lost: then it is one's own.
    expect(await answers(report, staff.c, { answer: words, tried: 3 })).toEqual(OK);
    for (const [c, over] of [[staff.c, { answer: 'Another one', tried: 3 }], [admin.c, { answer: words, tried: 3 }]] as const) expect(await answers(report, c, over)).toEqual({ status: 409, body: { error: 'changed' } });
    expect(await heard(s.id)).toHaveLength(1);
    expect(await heard(other.id)).toEqual([]);
    expect(await one('SELECT state, answer, answered_by FROM reports WHERE id = ?', report)).toEqual({ state: 'fixed', answer: words, answered_by: staff.id });
    expect(await one(`SELECT user_id, note FROM verification_log WHERE table_name = 'reports' AND row_id = ?`, report)).toEqual({ user_id: staff.id, note: `fixed: ${words}` });
  });

  it('has to be one', async () => {
    const report = await reports(client());
    for (const [over, error] of [[{ answer: '' }, 'required:answer'], [{ answer: ' \n ' }, 'required:answer'], [{ answer: null }, 'required:answer'], [{ state: 'open' }, 'invalid:state'], [{ state: undefined }, 'invalid:state']] as const) {
      expect(await answers(report, staff.c, over)).toEqual({ status: 400, body: { error } });
    }
    expect(await answers(999_999)).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(await one('SELECT state, answer FROM reports WHERE id = ?', report)).toEqual({ state: 'open', answer: '' });
  });

  it('is written down also where nobody can hear it: a guest, somebody who is blocked', async () => {
    const [blocked, before] = [await student(), await one(`SELECT count(*) AS n FROM notifications WHERE kind = 'report'`)];
    const list = [await reports(client()), await reports(blocked.c)];
    await sql('UPDATE users SET active = 0 WHERE id = ?', blocked.id);
    for (const r of list) expect(await answers(r)).toEqual(OK);
    expect(await one(`SELECT count(*) AS n FROM notifications WHERE kind = 'report'`)).toEqual(before);
    expect(await one(`SELECT count(*) AS n FROM reports WHERE id IN (?, ?) AND state = 'fixed'`, ...list)).toEqual({ n: 2 });
  });

  it('comes too late for a student who is no longer there: nothing of them is left to be answered', async () => {
    const s = await student({ name: 'Malika Karimova' });
    const report = await reports(s.c, 'This is Malika Karimova, the price is wrong');
    expect((await does(staff.c)<{ reports: DataReport[] }>('GET', '/data/reports')).reports.find((r) => r.id === report)!.student).toBe('Malika Karimova');
    await eraseStudent(env, s.id);
    expect(await answers(report)).toEqual({ status: 404, body: { error: 'not_found' } });
    for (const path of ['/data/reports', '/data/reports?state=done', `/data/institutions/${id}`, '/data/log']) expect(JSON.stringify(await does(staff.c)('GET', path)), path).not.toContain('Malika');
    expect(JSON.stringify(await many('SELECT params FROM notifications'))).not.toContain('Malika');
  });

  it('a hundred stand on a page, the oldest first; those that are answered, the latest first', async () => {
    await sql('DELETE FROM reports');
    await sql(`WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < 101) INSERT INTO reports (institution_id, text) SELECT ?, 'Report ' || n FROM k`, id);
    const page = async (q: string) => { const { reports: r, more } = await does(staff.c)<{ reports: DataReport[]; more: boolean }>('GET', `/data/reports${q}`); return [r.length, r[0]?.text, more]; };
    expect(await page('')).toEqual([100, 'Report 1', true]);
    expect(await page('?page=2')).toEqual([1, 'Report 101', false]);
    const all = (await many('SELECT id FROM reports ORDER BY id')).map((r) => r.id as number);
    for (const n of [4, 2]) {
      await answers(all[n]);
      await sql(`UPDATE reports SET answered_at = datetime('now', ?) WHERE id = ?`, `-${n} hours`, all[n]);
    }
    expect(await page('')).toEqual([99, 'Report 1', false]);
    expect(await page('?state=done')).toEqual([2, 'Report 3', false]);
    expect((await does(staff.c)('GET', '/data')).queue.reports).toBe(99);
    expect((await does(staff.c)('GET', `/data/institutions/${id}`)).reports).toHaveLength(99);
  });
});

describe('what is kept of whom', () => {
  it('somebody who has not agreed to our text yet: nothing', async () => {
    const s = await student({ consent: false });
    await sql(`UPDATE countries SET state = 'soon' WHERE code = 'JP'`);
    expect(await s.c('PUT', '/catalog/notify/JP')).toEqual({ status: 403, body: { error: 'consent' } });
    expect(await many('SELECT * FROM country_watch WHERE user_id = ?', s.id)).toEqual([]);
    // What is wrong is wrong, whoever says it: it comes in as from a guest.
    expect(await one('SELECT user_id, text FROM reports WHERE id = ?', await reports(s.c))).toEqual({ user_id: null, text: 'The price is another one' });
  });

  it('guests, however many addresses they have, cannot fill the desk; whoever is signed in is still heard', async () => {
    await sql('DELETE FROM attempts');
    const s = await student();
    let n = 0;
    const said = async () => (await client()('POST', '/catalog/reports', { university: 'told', part: 'other', text: 'x'.repeat(1000) }, { 'cf-connecting-ip': `198.51.100.${n++ % 250}` })).status;
    const all = await Promise.all(Array.from({ length: 220 }, said));
    expect([200, 429].map((x) => all.filter((y) => y === x).length)).toEqual([200, 20]);
    await reports(s.c, 'And this one is real');
  }, 60_000);

  it('when the database is nearly full, what is left of it is for the work', async () => {
    const [s, before] = [await student(), await one('SELECT count(*) AS n FROM reports')];
    await sql('DELETE FROM attempts');
    await holding(461, async () => {
      for (const c of [client(), s.c]) expect(await c('POST', '/catalog/reports', { university: 'told', part: 'other', text: 'Wrong' })).toEqual({ status: 503, body: { error: 'full' } });
      expect(await s.c('PUT', '/catalog/notify/JP')).toEqual({ status: 503, body: { error: 'full' } });
    });
    expect(await one('SELECT count(*) AS n FROM reports')).toEqual(before);
    await holding(459, () => reports(s.c));
  });
});
