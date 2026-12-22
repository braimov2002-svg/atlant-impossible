import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { emptyProfile } from '../src/shared/profile';
import type { ProfileInfo } from '../src/shared/types';
import { client, env, FILE_KEY, many, one, PASSWORD, person, startDb, stopDb, type Client } from './helpers';
import { student as full } from './sample';

beforeAll(() => startDb(), 60_000);
afterAll(() => stopDb());

let n = 0;
const student = async (name = 'talaba') => {
  const email = `p${++n}@example.com`;
  return { ...(await person({ email, name })), email };
};
const get = async (c: Client) => (await c('GET', '/profile')).body as ProfileInfo;
async function save(c: Client, sections: unknown) {
  const res = await c('PATCH', '/profile', sections);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as ProfileInfo;
}
let waiting = false;
afterEach(() => expect(waiting, 'before() never had its turn').toBe(false));
/** Does `first` right before the next batch of the server, `times` in a row, as if another request had been faster. */
function before(first: () => Promise<unknown>, times = 1) {
  const db = env.DB;
  waiting = true;
  const watched: D1Database = new Proxy(db, {
    get(target, key) {
      if (key === 'batch') {
        return async (list: D1PreparedStatement[]) => {
          if (times-- > 0) {
            env.DB = db;
            await first();
            waiting = times > 0;
            if (waiting) env.DB = watched;
          }
          return db.batch(list);
        };
      }
      const v = Reflect.get(target, key);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  env.DB = watched;
}

describe('the profile', () => {
  it('is empty at first and says what to fill in', async () => {
    const s = await student();
    const info = await get(s.c);
    expect(info).toMatchObject({ profile: emptyProfile(), percent: 0, problems: {}, updated_at: null });
    expect(info.missing).toContain('person.passport_no');
    expect(await one('SELECT 1 FROM profiles WHERE user_id = ?', s.id)).toBeNull();
  });

  it('the passport number is not readable in the database', async () => {
    const s = await student();
    const { person: me, family } = full();
    await save(s.c, { person: me, family });
    const rows = JSON.stringify([await many('SELECT * FROM profiles'), await many('SELECT * FROM users')]);
    for (const secret of ['FA1234567', '2008-04-12', 'Chilonzor', 'ALISHER']) expect(rows).not.toContain(secret);
    expect((await get(s.c)).profile).toMatchObject({ person: { passport_no: 'FA1234567' }, family: { father_name: 'KARIMOV ALISHER' } });
  });

  it('changes only what was sent and answers the whole of it', async () => {
    const s = await student();
    const { school, goals, certs } = full();
    await save(s.c, { school, certs });
    await save(s.c, { goals });
    const info = await save(s.c, { school: { city: 'Samarqand' } });
    expect(info.profile).toEqual({ ...emptyProfile(), school: { ...school, city: 'Samarqand' }, goals, certs });
    expect(info.missing).not.toContain('school.name');
    expect(info.missing).toContain('person.surname');
    expect(info).toEqual(await get(s.c));
    expect(await one('SELECT percent, updated_at FROM profiles WHERE user_id = ?', s.id)).toEqual({ percent: info.percent, updated_at: info.updated_at });
  });

  it('the same once more is no change', async () => {
    const s = await student();
    const { goals } = full();
    await save(s.c, { goals });
    const then = '2026-01-02 03:04:05';
    await env.DB.prepare('UPDATE profiles SET updated_at = ? WHERE user_id = ?').bind(then, s.id).run();
    expect((await save(s.c, { goals })).updated_at).toBe(then);
    expect((await save(s.c, { goals: { level: 'master' } })).updated_at).not.toBe(then);
  });

  it('is saved even when something is typed wrong, and says what', async () => {
    const s = await student();
    const info = await save(s.c, { person: { surname: 'Каримова', passport_no: 'fa 12' }, school: { grade: 7 } });
    expect(info.problems).toEqual({ 'person.surname': 'latin', 'person.passport_no': 'passport', 'school.grade': 'grade' });
    expect(await get(s.c)).toEqual(info);
    expect(info.profile).toMatchObject({ person: { surname: 'КАРИМОВА', passport_no: 'FA12' }, school: { grade: 7 } });
  });

  it('belongs to one student and is not for staff', async () => {
    const [a, b] = [await student(), await student()];
    await save(a.c, { school: { name: '17-maktab' } });
    expect((await get(b.c)).profile).toEqual(emptyProfile());
    const staff = await person({ email: 'staff@example.com', role: 'staff' });
    for (const c of [staff.c, (await person({ email: 'admin@example.com', role: 'admin' })).c]) {
      expect(await c('GET', '/profile')).toEqual({ status: 403, body: { error: 'forbidden' } });
      expect(await c('PATCH', '/profile', { school: { name: 'X' } })).toEqual({ status: 403, body: { error: 'forbidden' } });
    }
    expect((await client()('GET', '/profile')).status).toBe(401);
  });

  it('takes nothing but an object', async () => {
    const s = await student();
    for (const wrong of [[1], 'x', null]) expect(await s.c('PATCH', '/profile', wrong)).toEqual({ status: 400, body: { error: 'bad_json' } });
    expect((await save(s.c, { person: 'x', certs: 5, id: 99, percent: 100 })).profile).toEqual(emptyProfile());
  });

  it('personal details are not stored without the key', async () => {
    const s = await student();
    env.FILE_KEY = undefined;
    try {
      expect(await s.c('PATCH', '/profile', { person: { given: 'Malika', surname: 'Karimova' } })).toEqual({ status: 503, body: { error: 'storage_off' } });
      expect(await one('SELECT name FROM users WHERE id = ?', s.id)).toEqual({ name: 'talaba' });
      expect((await save(s.c, { school: { name: '17-maktab' } })).profile.school.name).toBe('17-maktab');
    } finally {
      env.FILE_KEY = FILE_KEY;
    }
  });
});

describe('the name of the account', () => {
  const user = (id: number) => one('SELECT name, find FROM users WHERE id = ?', id);

  it('follows the passport once both names are there, and the phone can be searched', async () => {
    const s = await student('malika');
    await save(s.c, { person: { given: 'malika', phone: '90 123 45 67' } });
    expect(await user(s.id)).toEqual({ name: 'malika', find: `malika ${s.email} 998901234567` });
    await save(s.c, { person: { surname: 'karimova' } });
    expect(await user(s.id)).toEqual({ name: 'Malika Karimova', find: `malika karimova ${s.email} 998901234567` });
    await save(s.c, { person: { phone: '+82 10 1234 5678' } });
    expect((await user(s.id)).find).toBe(`malika karimova ${s.email} 821012345678`);
  });

  it('stays when other things are saved', async () => {
    const s = await student();
    await save(s.c, { person: full().person });
    await env.DB.prepare(`UPDATE users SET name = 'Malika K.' WHERE id = ?`).bind(s.id).run();
    await save(s.c, { goals: { level: 'master' } });
    expect((await user(s.id)).name).toBe('Malika K.');
  });
});

describe('at the same moment', () => {
  it('quick saves of different sections do not lose each other', async () => {
    // Also the very first ones, when there is no row yet.
    for (let round = 0; round < 3; round++) {
      const s = await student();
      const all = full();
      await Promise.all([save(s.c, { person: all.person }), save(s.c, { family: all.family }), save(s.c, { school: all.school }), save(s.c, { goals: all.goals })]);
      expect((await get(s.c)).profile).toEqual({ ...all, certs: [], extra: full({ extra: {} }).extra });
      await Promise.all([save(s.c, { person: { address: 'Samarqand' } }), save(s.c, { certs: all.certs }), save(s.c, { extra: all.extra })]);
      expect((await get(s.c)).profile).toEqual({ ...all, person: { ...all.person, address: 'Samarqand' } });
    }
  });

  it('one that lands between reading and writing is kept', async () => {
    const s = await student();
    before(() => save(s.c, { family: { mother_name: 'Nodira' } }));
    expect((await save(s.c, { school: { name: '17-maktab' } })).profile).toMatchObject({ school: { name: '17-maktab' }, family: { mother_name: 'NODIRA' } });
    before(() => save(s.c, { person: { given: 'Malika' } }));
    const info = await save(s.c, { person: { surname: 'Karimova' } });
    expect(info.profile.person).toMatchObject({ given: 'MALIKA', surname: 'KARIMOVA' });
    expect(await get(s.c)).toEqual(info);
    expect(await one('SELECT name FROM users WHERE id = ?', s.id)).toEqual({ name: 'Malika Karimova' });
  });

  it('gives up when others are faster five times', async () => {
    const s = await student();
    let i = 0;
    before(() => save(s.c, { school: { name: `${++i}-maktab` } }), 5);
    expect(await s.c('PATCH', '/profile', { school: { city: 'Samarqand' } })).toEqual({ status: 409, body: { error: 'changed' } });
    expect((await get(s.c)).profile.school).toMatchObject({ name: '5-maktab', city: '' });
  });

  it('a new name for the account is not undone by saving something else', async () => {
    const s = await student('malika');
    before(() => s.c('POST', '/auth/me', { name: 'Nodira Umarova' }));
    await save(s.c, { person: { phone: '90 123 45 67' } });
    expect(await one('SELECT name, find FROM users WHERE id = ?', s.id)).toEqual({ name: 'Nodira Umarova', find: `nodira umarova ${s.email} 998901234567` });
  });

  it('nothing is written back into an account that was erased meanwhile', async () => {
    // Also the very first save, when there is no row yet.
    for (const filled of [false, true]) {
      const s = await student();
      if (filled) await save(s.c, { person: full().person });
      before(async () => expect((await s.c('POST', '/auth/delete', { password: PASSWORD })).status).toBe(200));
      expect(await s.c('PATCH', '/profile', { person: { given: 'Nodira', surname: 'Umarova', phone: '90 765 43 21' } })).toEqual({ status: 404, body: { error: 'not_found' } });
      expect(await one('SELECT name, find FROM users WHERE id = ?', s.id)).toEqual({ name: '', find: '' });
      expect(await one('SELECT 1 FROM profiles WHERE user_id = ?', s.id)).toBeNull();
    }
  });
});
