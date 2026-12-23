// The database online already holds applications when a migration comes.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { FACT_TABLES } from '../src/shared/facts';
import { env, many, migrate, one, startDb, stopDb } from './helpers';

beforeAll(() => startDb({}, '0003'), 60_000);
afterAll(() => stopDb());

it('0004: the access to the universities\u2019 own sites is gone, everything else stays', async () => {
  const [url, login, secret] = ['url', 'login', 'secret'].map((x) => `portal_${x}`);
  const run = (sql: string, ...p: (string | number | null)[]) => env.DB.prepare(sql).bind(...p).run();
  await run(`INSERT INTO users (id, email, name, role, lang) VALUES (1, 'a@example.com', 'A', 'student', 'uz'), (2, 'b@example.com', 'B', 'staff', 'uz')`);
  await run(`INSERT INTO institutions (id, slug, country, name, city, type, website, data) VALUES (1, 'u', 'KR', 'U', 'Seoul', 'university', 'https://example.edu', '{}')`);
  const app = (id: number, uni: object, status: string) =>
    run(
      `INSERT INTO applications (id, user_id, university_id, program_code, status, uni, program, send_due, app_number, ${url}, ${login}, ${secret}) VALUES (?, 1, 1, ?, ?, ?, '{}', '2027-01-10', 'A-77', 'https://example.edu', 'malika', 'x')`,
      id, `p${id}`, status, JSON.stringify(uni),
    );
  await app(1, { name: 'U' }, 'preparing');
  await app(2, { name: 'U', submit: 'cabinet' }, 'preparing');
  for (const [id, note, doc] of [
    [1, `app_number,${url},${login},${secret},expected_on`, null], [2, `${secret}`, null], [3, `${url},${login}`, null], [4, 'courier,tracking', null], [5, '', 'passport'], [6, '', null],
  ] as const) await run(`INSERT INTO events (id, application_id, user_id, kind, note, doc) VALUES (?, 1, 2, 'edit', ?, ?)`, id, note, doc);
  await run(`INSERT INTO events (id, application_id, user_id, kind, note) VALUES (7, 1, 2, 'note', ?)`, `${url} yozildi`);
  await run(`INSERT INTO access_log (user_id, student_id, action, ref) VALUES (2, 1, 'portal_' || 'password', '1'), (2, 1, 'take', '1')`);

  await migrate('0004', '0004');

  const names = (await many<{ name: string }>('PRAGMA table_info(applications)')).map((x) => x.name);
  expect(names.filter((x) => x.startsWith('portal'))).toEqual([]);
  expect(await many('SELECT id, status, app_number, send_due FROM applications ORDER BY id')).toEqual([
    // Nobody of us submits the first one; the second goes to a partner.
    { id: 1, status: 'preparing', app_number: 'A-77', send_due: null }, { id: 2, status: 'preparing', app_number: 'A-77', send_due: '2027-01-10' },
  ]);
  expect(await many('SELECT id, note FROM events ORDER BY id')).toEqual([
    { id: 1, note: 'app_number,expected_on' }, { id: 4, note: 'courier,tracking' }, { id: 5, note: '' }, { id: 6, note: '' }, { id: 7, note: `${url} yozildi` },
  ]);
  expect(await many('SELECT action FROM access_log')).toEqual([{ action: 'take' }]);
  expect(await one('PRAGMA foreign_key_check')).toBeNull();
});

it('0005 comes after it: the applications stay as they are, and every institution is put together anew', async () => {
  const before = await many('SELECT * FROM applications ORDER BY id');
  await env.DB.prepare('UPDATE institutions SET data_rev = rev').run();
  await migrate('0005', '0005');
  expect(await many('SELECT * FROM applications ORDER BY id')).toEqual(before);
  expect(await one('SELECT data_rev FROM institutions')).toEqual({ data_rev: 0 });
  expect(await many('SELECT * FROM briefs')).toEqual([]);
  expect(await one('PRAGMA foreign_key_check')).toBeNull();
});

it('0006: every round goes by the day of arrival until somebody says that it is the postmark, and every institution is put together anew', async () => {
  await env.DB.prepare(`INSERT INTO programs (id, institution_id, code) VALUES (1, 1, 'x')`).run();
  await env.DB.prepare(`INSERT INTO intakes (program_id, term, docs_by) VALUES (1, '2027-03', '2027-01-06')`).run();
  await env.DB.prepare('UPDATE institutions SET data_rev = rev').run();
  await migrate('0006', '0006');
  expect(await one('SELECT term, docs_by, postmark FROM intakes')).toEqual({ term: '2027-03', docs_by: '2027-01-06', postmark: 0 });
  expect(await one('SELECT data_rev FROM institutions')).toEqual({ data_rev: 0 });
});

it('0007: nothing that is there already counts as checked by a program', async () => {
  await env.DB.prepare(`UPDATE programs SET state = 'confirmed', checked_at = '2026-12-01', checked_by = 2`).run();
  await migrate('0007');
  for (const t of FACT_TABLES) expect((await many<{ name: string }>(`PRAGMA table_info(${t})`)).map((x) => x.name), t).toContain('auto');
  expect(await one('SELECT state, checked_at, checked_by, auto FROM programs')).toEqual({ state: 'confirmed', checked_at: '2026-12-01', checked_by: 2, auto: 0 });
});
