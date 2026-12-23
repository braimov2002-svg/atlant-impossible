// What time alone does to the catalog: the hourly and the daily run (src/server/daily.ts). Nobody can move the clock
// of the database, so whatever has to be old is written so.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { renew } from '../src/server/catalog';
import { dailyJobs, hourly } from '../src/server/daily';
import { putSetting } from '../src/server/settings';
import { addMonths } from '../src/shared/dates';
import { columnsOf, FACT_TABLES } from '../src/shared/facts';
import type { CatalogCountry, CatalogHead, DataGroup, DataPlace } from '../src/shared/types';
import { checks, day, detailOf, does, draft, enters, ofTable, programme, rowsOf, TERM, TODAY, watched } from './desk';
import { client, env, many, one, person, startDb, stopDb, type Client } from './helpers';

const guest = client();
let admin: Client, staff: Client;
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  // Else the daily run asks the bank for them.
  await putSetting(env.DB, 'rates_auto', false);
}, 60_000);
afterAll(stopDb);

const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const morning = () => dailyJobs(env, TODAY, new Date());
/** One in the morning in Tashkent. */
const night = () => hourly(env, new Date(`${TODAY}T20:07:00Z`));
const NOW = `date('now', '+5 hours')`;
const HALF = `date('now', '+5 hours', '-6 months')`;
const LONGER = `date('now', '+5 hours', '-6 months', '-1 day')`;
const LAST = addMonths(TODAY, -1).slice(0, 7);
const NEXT = addMonths(`${TERM}-01`, 6).slice(0, 7);
let n = 0;
const student = async () => ({ ...(await person({ email: `student${++n}@example.com` })) });
const told = async (kind: string) => (await many('SELECT user_id, params, link FROM notifications WHERE kind = ? ORDER BY id', kind)).map((x) => ({ ...x, params: JSON.parse(x.params) }));
/** Whether students see it: in the head, and in its country. Both have a new version whenever that changes. */
async function shown(id: number) {
  const [head, korea] = [(await guest('GET', '/catalog')).body as CatalogHead, (await guest('GET', '/catalog/KR')).body as CatalogCountry];
  return { is: [head.places.some((p) => p.id === id), korea.universities.some((u) => u.id === id)], versions: [head.version, korea.version] };
}

describe('once a day', () => {
  it('what nobody has compared with its page for more than half a year, and what was said of a start that is over, is marked in every table; the rest stays as it is', async () => {
    const cases: [state: string, checked: string, term: string, then: string][] = [
      ['confirmed', HALF, '', 'confirmed'], ['unknown', HALF, '', 'unknown'], ['confirmed', LONGER, '', 'outdated'], ['unknown', LONGER, '', 'outdated'], ['draft', LONGER, '', 'draft'], ['outdated', NOW, '', 'outdated'],
      ['confirmed', NOW, TODAY.slice(0, 7), 'confirmed'], ['confirmed', NOW, LAST, 'outdated'], ['unknown', NOW, LAST, 'outdated'], ['draft', NOW, LAST, 'draft'],
    ];
    const recognised = { body: 'DEMO Ministry', source: 'register', quote: 'Recognised.' };
    const id = await enters(admin, draft('ages', { accreditations: cases.map(() => recognised), programs: cases.map((_, i) => programme(`p-${i}`)) }));
    await env.DB.batch(cases.map((_, i) => env.DB.prepare(`INSERT INTO country_visa_rules (country, kind, amount) VALUES ('KR', 'funds', ?)`).bind(i)));
    const ids = Object.fromEntries(await Promise.all(FACT_TABLES.map(async (t) => [t, (await many(`SELECT id FROM ${t} ORDER BY id`)).map((r) => r.id as number)])));
    const aged = (t: string) => cases.filter(([, , term]) => !term || columnsOf(t as never).includes('term'));
    for (const t of FACT_TABLES) {
      expect(ids[t]).toHaveLength(cases.length);
      await env.DB.batch(aged(t).map(([state, checked, term], i) => env.DB.prepare(`UPDATE ${t} SET state = ?, checked_at = ${checked}${term ? `, term = '${term}'` : ''}, updated_at = '2026-01-01 00:00:00' WHERE id = ?`).bind(state, ids[t][i])));
    }

    await morning();
    const rows = (t: string) => many(`SELECT id, state, updated_at FROM ${t} ORDER BY id`);
    // Whoever has one of them open at the desk has still seen what stands there.
    for (const t of FACT_TABLES) expect((await rows(t)).slice(0, aged(t).length), t).toMatchObject(aged(t).map(([, , , then], i) => ({ id: ids[t][i], state: then, updated_at: '2026-01-01 00:00:00' })));

    // From now on the lists of the desk count them so.
    const facts = rowsOf(await detailOf(staff, id));
    const place = (await does(staff)('GET', '/data/institutions?country=KR')).institutions.find((p: DataPlace) => p.id === id) as DataPlace;
    const soon = addMonths(TODAY, -5);
    const old = facts.filter((f) => f.state === 'outdated' || (f.state !== 'draft' && f.checked_at! < soon));
    expect(place).toMatchObject({ old: old.length, drafts: facts.filter((f) => f.state === 'draft').length, checked: facts.filter((f) => f.state !== 'draft').length - old.length });
    expect(old.length).toBeGreaterThan(40);

    // Another run finds nothing to write.
    let changes = 0;
    await watched({ after: (list, results) => list.forEach((x, i) => (changes += /UPDATE (institutions|\w+ SET state)/.test(x.sql) ? results[i].meta.changes : 0)) }, morning);
    expect(changes).toBe(0);
    await sql('DELETE FROM institutions WHERE id = ?', id);
    await sql('DELETE FROM country_visa_rules');
  });

  it('a recognition that ends within a month waits at the desk before the institution is gone', async () => {
    const id = await enters(admin, draft('ends', { name: 'DEMO Ends' }));
    const desk = async () => {
      await renew(env.DB, id);
      const place = (await does(staff)('GET', '/data/institutions?country=KR')).institutions.find((p: DataPlace) => p.id === id) as DataPlace;
      const groups = (await does(staff)('GET', '/data/queue?kind=old')).groups as DataGroup[];
      return { old: place.old, active: place.active, recognised: place.recognised, waits: groups.filter((g) => g.institution?.id === id).map((g) => [g.source?.kind, g.rows]) };
    };
    const all = ((await does(staff)('GET', '/data/institutions?country=KR')).institutions.find((p: DataPlace) => p.id === id) as DataPlace).checked;
    for (const [last, old, active] of [[day(45), 0, true], [day(20), 1, true], [TODAY, 1, true], [day(-1), 1, false], [null, 0, true]] as [string | null, number, boolean][]) {
      await sql('UPDATE accreditations SET valid_until = ? WHERE institution_id = ?', last, id);
      expect(await desk(), String(last)).toEqual({ old, active, recognised: active, waits: old ? [['register', 1]] : [] });
    }
    expect((await one('SELECT checked FROM institutions WHERE id = ?', id))!.checked).toBe(all);
    await sql('DELETE FROM institutions WHERE id = ?', id);
  });

  it('a closing day nobody has looked at for half a year is told as one that may have changed', async () => {
    const round = (term: string, closes: string) => ({ term, opens: day(-20), closes, source: 'guide', quote: `Until ${closes}` });
    const id = await enters(admin, draft('days', { name: 'DEMO Days', programs: [programme('it', { intakes: [round(TERM, day(15)), round(NEXT, day(200))] })] }));
    const [early, late] = [await student(), await student()];
    const applies = async (c: Client) => (await does(c)('POST', '/applications', { university_id: id, program_code: 'it' })).id as number;
    const app = await applies(early.c);
    const stored = (a: number) => one('SELECT term, close_on, close_sure FROM applications WHERE id = ?', a);
    expect(await stored(app)).toEqual({ term: TERM, close_on: day(15), close_sure: 1 });

    // Three days more than half a year: at the end of August the database counts from the first days of March.
    await sql(`UPDATE intakes SET checked_at = date(${HALF}, '-3 days')`);
    await sql('UPDATE institutions SET rev = rev + 1 WHERE id = ?', id);
    await renew(env.DB, id);
    await morning();
    expect(await stored(app)).toEqual({ term: TERM, close_on: day(15), close_sure: 0 });
    expect(await told('deadline')).toMatchObject([{ user_id: early.id, params: { uni: 'DEMO Days', about: 1 }, link: `/apps/${app}` }]);
    const a = await does(early.c)('GET', `/applications/${app}`);
    expect([a.close_sure, a.intakes]).toEqual([false, [{ term: NEXT, close: day(200), sure: false }]]);
    // Whoever begins only now hears nothing else.
    expect(await stored(await applies(late.c))).toMatchObject({ close_sure: 0 });

    await checks(staff, ofTable(await detailOf(staff, id), 'intakes'));
    expect(await stored(app)).toEqual({ term: TERM, close_on: day(15), close_sure: 1 });

    // Its page has moved: until it is read there again the day is not sure, and that is said at once.
    const now = await detailOf(staff, id);
    const page = now.sources.find((s) => s.id === ofTable(now, 'intakes')[0].source_id)!;
    await does(staff)('PATCH', `/data/sources/${page.id}`, { was: page, url: 'https://days.example/moved', moved: true });
    expect(await stored(app)).toEqual({ term: TERM, close_on: day(15), close_sure: 0 });
  });

  it('whoever has a draft at an institution that is no longer shown hears of it, once; nobody else does', async () => {
    const id = await enters(admin, draft('leaves', { name: 'DEMO Leaves' }));
    const [drafts, sent, likes, blocked] = [await student(), await student(), await student(), await student()];
    const app: Record<number, number> = {};
    for (const s of [drafts, sent, blocked]) app[s.id] = (await does(s.c)('POST', '/applications', { university_id: id, program_code: 'bachelor-en' })).id;
    await does(likes.c)('PUT', `/favorites/${id}`);
    await sql(`UPDATE applications SET status = 'sent', sent_at = datetime('now') WHERE id = ?`, app[sent.id]);
    await sql('UPDATE users SET active = 0 WHERE id = ?', blocked.id);
    const until = (last: string) => sql('UPDATE accreditations SET valid_until = ? WHERE institution_id = ?', last, id);

    await until(day(-1));
    await night();
    expect(await told('gone')).toEqual([]);
    for (let i = 0; i < 3; i++) await morning();
    expect(await told('gone')).toEqual([{ user_id: drafts.id, params: { uni: 'DEMO Leaves', hidden: 1 }, link: `/apps/${app[drafts.id]}` }]);
    expect((await does(drafts.c)('GET', `/applications/${app[drafts.id]}`)).shut).toBe('hidden');
    const stored = () => one('SELECT close_on, close_sure FROM applications WHERE id = ?', app[drafts.id]);
    expect(await stored()).toEqual({ close_on: null, close_sure: 0 });

    // It is back, and the draft with it.
    await until(day(365));
    await morning();
    expect(await stored()).toEqual({ close_on: day(60), close_sure: 1 });
    expect(await told('gone')).toHaveLength(1);
  });
});

describe('every hour', () => {
  it('an institution is gone with its recognition: the night it runs out, or half a year after somebody has looked at it', async () => {
    const id = await enters(admin, draft('recognised'));
    const set = (column: string, to: string) => sql(`UPDATE accreditations SET ${column} = ${to} WHERE institution_id = ?`, id);
    for (const [column, over, good] of [['valid_until', `'${day(-1)}'`, `'${TODAY}'`], ['checked_at', LONGER, HALF]]) {
      const before = await shown(id);
      expect(before.is, column).toEqual([true, true]);
      await set(column, over);
      await night();
      const after = await shown(id);
      expect(after.is, column).toEqual([false, false]);
      expect(after.versions.map((v, i) => v === before.versions[i])).toEqual([false, false]);
      // Its last day is still a good one.
      await set(column, good);
      await night();
      expect((await shown(id)).is, column).toEqual([true, true]);
    }
  });

  it('a document that lags behind its rows is put together anew; one that cannot be does not keep the others waiting', async () => {
    const [broken, other] = [await enters(admin, draft('broken')), await enters(admin, draft('other'))];
    const lags = async (id: number) => (await one('SELECT data_rev < rev AS late FROM institutions WHERE id = ?', id)).late === 1;
    const city = async (id: number) => ((await guest('GET', '/catalog/KR')).body as CatalogCountry).universities.find((u) => u.id === id)!.city;
    // As when a Worker is stopped between the change and the document.
    for (const id of [broken, other]) await sql(`UPDATE institutions SET city = 'Busan', rev = rev + 1 WHERE id = ?`, id);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await watched({
      before: (list) => {
        if (list.some((x) => x.sql.startsWith('UPDATE institutions SET data =') && x.params.includes(broken))) throw new Error('D1_ERROR: string or blob too big: SQLITE_TOOBIG');
      },
      // Whose turn it is is left to chance.
    }, async () => { for (let i = 0; i < 60 && (await lags(other)); i++) await night(); });
    log.mockRestore();
    expect([await lags(broken), await lags(other)]).toEqual([true, false]);
    expect([await city(broken), await city(other)]).toEqual(['Seoul', 'Busan']);
    await night();
    expect([await lags(broken), await city(broken)]).toEqual([false, 'Busan']);
  });
});
