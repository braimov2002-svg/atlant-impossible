// «See it as a student»: from unconfirmed rows our staff see what students would see once somebody confirms them, and nobody else gets those rows.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accredited, isSolid } from '../src/shared/catalog';
import { findAll } from '../src/shared/find';
import { previewOf, previewVisa, recordOf, type Stored } from '../src/shared/publish';
import type { Catalog, CatalogCountry, CatalogHead, DataPlace, DataRows } from '../src/shared/types';
import { brings, confirm, day, detailOf, does, draft, looks, programme, rowsOf, TODAY } from './desk';
import { client, one, person, startDb, stopDb, type Client } from './helpers';
import { PEOPLE } from './people';

let admin: Client, staff: Client, student: Client;
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  student = (await person({ email: 'student@example.com' })).c;
});
afterAll(stopDb);

const rows = (id: number, c = staff): Promise<DataRows> => does(c)('GET', `/data/institutions/${id}/rows`);
const preview = async (id: number, today = TODAY) => previewOf(recordOf(await rows(id)), today);
const checks = async (id: number) => {
  const d = await detailOf(staff, id);
  for (const s of new Set(rowsOf(d).map((f) => f.source_id))) await looks(staff, s);
  const { done } = await confirm(staff, rowsOf(await detailOf(staff, id)).filter((f) => f.state === 'draft'));
  expect(done).toBeGreaterThan(0);
};

describe('the rows of an institution', () => {
  it('are for our staff only', async () => {
    const { id } = await brings(admin, draft('pv-rights'));
    for (const [who, status] of [[client(), 401], [student, 403], [staff, 200], [admin, 200]] as const) {
      const r = await who('GET', `/data/institutions/${id}/rows`);
      expect(r.status).toBe(status);
      if (status !== 200) expect(JSON.stringify(r.body)).not.toContain('pv-rights');
    }
    expect((await staff('GET', '/data/institutions/99999/rows')).status).toBe(404);
  });

  it('are read without changing anything', async () => {
    const { id } = await brings(admin, draft('pv-calm'));
    const before = await one('SELECT * FROM institutions WHERE id = ?', id);
    await preview(id);
    expect(await one('SELECT * FROM institutions WHERE id = ?', id)).toEqual(before);
    expect((await rows(id)).rev).toBe((await does(staff)<{ institutions: DataPlace[] }>('GET', '/data/institutions?country=KR')).institutions.find((x) => x.id === id)!.rev);
  });
});

describe('the preview', () => {
  it('of drafts is what students see once they are confirmed and published', async () => {
    const { id } = await brings(admin, draft('pv-same', { programs: [programme('one'), programme('two', { level: 'master' })] }));
    const before = await preview(id);
    expect(before.drafts).toBe(before.rows);
    await checks(id);
    await does(admin)('POST', `/data/institutions/${id}/state`, { state: 'published' });
    const seen = (await does(client())<CatalogCountry>('GET', '/catalog/KR')).universities.find((u) => u.slug === 'pv-same')!;
    expect({ ...before.university, id }).toEqual(seen);
    const after = await preview(id);
    expect(after.drafts).toBe(0);
    expect(after.university).toEqual(before.university);
    // Every programme leads to its row in the desk.
    const d = await detailOf(staff, id);
    expect(before.programs).toEqual(Object.fromEntries(d.programs.map((p) => [p.row.code, p.id])));
  });

  it('takes the draft in place of the row it corrects, and keeps the facts of a corrected programme', async () => {
    const { id } = await brings(admin, draft('pv-better'));
    await checks(id);
    await brings(admin, draft('pv-better', { programs: [programme('bachelor-en', { months: 36, tuition_fees: [{ kind: 'tuition', amount_min: 4_000_000, currency: 'KRW', per: 'term', year: 2027, source: 'guide', quote: 'KRW 4,000,000' }] })] }));
    const x = await preview(id);
    expect(x.drafts).toBeGreaterThan(0);
    const [p, ...others] = x.university.programs;
    expect(others).toEqual([]);
    expect(p.months).toBe(36);
    expect(p.intakes).toHaveLength(1);
    expect(p.fees.map((f) => f.min)).toContain(4_000_000);
    const before = x.university;
    await checks(id);
    expect((await preview(id)).university).toEqual(before);
  });

  it('counts an institution as recognised, and only there', async () => {
    const { id } = await brings(admin, draft('pv-unknown', { accreditations: [] }));
    const { university } = await preview(id);
    expect(accredited(university, TODAY)).toBeTruthy();
    const head = await does(client())<CatalogHead>('GET', '/catalog');
    const catalog: Catalog = { ...head, universities: [{ ...university, id }] };
    const [found] = findAll(catalog, PEOPLE[Object.keys(PEOPLE)[0]]);
    expect(found.checks.find((c) => c.key === 'accreditation')?.doubt).toBeUndefined();
    expect(JSON.stringify(head)).not.toContain('pv-unknown');
    expect((await client()('GET', '/catalog/KR/pv-unknown')).status).toBe(404);
  });

  it('leaves out what is out of date, and does not make an answer of a page that says nothing', () => {
    const row = (id: number, over: Partial<Stored>): Stored => ({ id, row: { kind: 'funds', citizenship: '', levels: [], amount: 10, currency: 'USD', said: true }, state: 'draft', source_id: null, checked_at: null, replaces_id: null, ...over });
    const { visa } = previewVisa([
      row(1, {}), row(2, { state: 'outdated', checked_at: day(-10) }), row(3, { state: 'confirmed', checked_at: day(-400) }), row(4, { row: { ...row(4, {}).row, said: false } }), row(5, { state: 'confirmed', checked_at: day(-5) }),
    ], [], TODAY);
    expect(visa).toHaveLength(3);
    expect(visa.map((v) => isSolid(v.proof, TODAY))).toEqual([true, false, true]);
  });
});
