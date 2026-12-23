// The data desk: how facts come in, who may confirm them, and what students see of it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataInstitution } from '../src/shared/types';
// @ts-expect-error a script without types
import { movedFile } from '../scripts/calendar.mjs';
// @ts-expect-error a script without types
import { demoFiles, enters, opens } from '../scripts/invent.mjs';
import { env, person, startDb, stopDb, type Client } from './helpers';

let admin: Client;
/** As the scripts call it: throws unless all went well. */
const does = (c: Client) => async (method: string, path: string, body?: unknown) => {
  const r = await c(method, path, body);
  if (r.status !== 200) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
});
afterAll(stopDb);

describe('the whole way', () => {
  it('from a draft file to what students read', async () => {
    const all = does(admin);
    await opens(all);
    for (const f of demoFiles()) await enters(all, movedFile(f));
    const { body } = await admin('GET', '/catalog/KR');
    expect(body.universities.map((u: { slug: string }) => u.slug)).toEqual(['demo-haedong', 'demo-hangang']);
    const d = (await admin('GET', '/data')).body;
    expect(d.queue).toEqual({ drafts: 0, old: 0, reports: 0 });
    const head = (await admin('GET', '/catalog')).body;
    expect(head.places).toHaveLength(4);
    expect(env).toBeTruthy();
  });

  it('counts what only waits for an administrator to publish it', async () => {
    const italy = async () => (await does(admin)('GET', '/data')).countries.find((k: { code: string }) => k.code === 'IT');
    expect(await italy()).toMatchObject({ published: 1, ready: 0 });
    await env.DB.prepare(`UPDATE institutions SET state = 'draft' WHERE country = 'IT'`).run();
    expect(await italy()).toMatchObject({ published: 0, ready: 1 });
    await env.DB.prepare(`UPDATE accreditations SET state = 'draft' WHERE institution_id IN (SELECT id FROM institutions WHERE country = 'IT')`).run();
    expect(await italy()).toMatchObject({ published: 0, ready: 0 });
  });
});
