// Rows that a program has compared with the official pages: they count, everybody can see who has checked them, and a person has the last word.
import { mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outdateStmts, renew } from '../src/server/catalog';
import { autoChecked, commonProof, isAuto, isSolid, proofsOf, sameProof, type Proof } from '../src/shared/catalog';
import { addMonths } from '../src/shared/dates';
import { PROGRAM_TABLES, readDraft, topicOf, type FactTable } from '../src/shared/facts';
import type { CatalogHead, DataCountryDetail, DataDesk, DataFact, DataLine } from '../src/shared/types';
// @ts-expect-error a script without types
import { applyFiles, undoAll } from '../scripts/auto-check.mjs';
// @ts-expect-error a script without types
import { databaseBy } from '../scripts/import-drafts.mjs';
import { brings, checks, day, detailOf, does, draft, looks, ofTable, programme, rowsOf, TERM, TODAY, wholes } from './desk';
import { env, many, one, person, startDb, stopDb, type Client } from './helpers';

let admin: Client, staff: Client;
const dir = mkdtempSync(join(tmpdir(), 'auto-'));
const drafts = mkdtempSync(join(tmpdir(), 'auto-drafts-'));
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
interface Query { sql: string; params: unknown[] }
/** As Cloudflare answers over HTTP: JSON there and back. */
const db = databaseBy(async (sent: Query | { batch: Query[] }) => {
  const body = JSON.parse(JSON.stringify(sent)) as typeof sent;
  const make = (q: Query) => env.DB.prepare(q.sql).bind(...q.params);
  return JSON.parse(JSON.stringify('batch' in body ? await env.DB.batch(body.batch.map(make)) : [await make(body).all()]));
});
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  staff = (await person({ email: 'staff@example.com', role: 'staff' })).c;
  const { country } = await does(admin)<DataCountryDetail>('GET', '/data/countries/KR');
  if (country.state !== 'open') await does(admin)('PATCH', '/data/countries/KR', { was: country.updated_at, state: 'open' });
});
afterAll(stopDb);

type Row = { table: FactTable; program: string | null; key: string; ok: boolean; why: string };
/** What the checker writes of a file; `no`: the rows it could not find. */
function resultOf(file: unknown, no: (x: Row) => boolean = () => false, checked_at = TODAY) {
  const { draft: d, problems } = readDraft(file);
  expect(problems).toEqual([]);
  const rows: Row[] = [
    ...d.accreditations.map((x) => ({ table: 'accreditations' as const, program: null, key: topicOf('accreditations', x.row) })),
    ...d.programs.flatMap((p) => [
      { table: 'programs' as const, program: null, key: topicOf('programs', p.row) },
      ...PROGRAM_TABLES.flatMap((t) => p.facts[t].map((x) => ({ table: t, program: p.row.code as string, key: topicOf(t, x.row) }))),
    ]),
  ].map((x) => ({ ...x, ok: true, why: '' }));
  return { slug: d.institution.slug as string, checked_at, rows: rows.map((x) => (no(x) ? { ...x, ok: false, why: 'not on the page' } : x)) };
}
const past = new Date(Date.now() - 60_000);
/** Writes both files and runs the script. */
async function applies(file: ReturnType<typeof draft>, result: object = resultOf(file), { publish = true, stale = false } = {}) {
  const [a, b] = [join(drafts, `${file.slug}.json`), join(dir, `${file.slug}.json`)];
  writeFileSync(a, JSON.stringify(file));
  writeFileSync(b, JSON.stringify(result));
  utimesSync(stale ? b : a, past, past);
  const said: string[] = [];
  const bad: number = await applyFiles(db, [b], { publish, drafts, say: (x: string) => said.push(x) });
  return { bad, said: said.join('\n') };
}
const undoes = async (...slugs: string[]) => {
  const said: string[] = [];
  await undoAll(db, slugs, (x: string) => said.push(x));
  return said.join('\n');
};
const seen = async (slug: string) => (await wholes(staff)).find((u) => u.slug === slug);
const marks = (id: number) => many<{ user_id: number | null; action: string; note: string }>(`SELECT user_id, action, note FROM verification_log WHERE institution_id = ? AND table_name = 'institutions' AND action <> 'import' ORDER BY id`, id);
const brought = async (file: ReturnType<typeof draft>) => (await brings(staff, file)).id;
const put = (c: Client, f: DataFact, over: object) => does(c)<{ id: number }>('PUT', `/data/facts/${f.table}/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, ...over } });

describe('the proof', () => {
  const p: Proof = { state: 'confirmed', src: 0, at: TODAY };
  it('of a program is not that of a person', () => {
    expect([isAuto(p), isAuto({ ...p, auto: true })]).toEqual([false, true]);
    expect(sameProof(p, { ...p })).toBe(true);
    expect(sameProof(p, { ...p, auto: true })).toBe(false);
    expect(commonProof([p, { ...p, auto: true }])).toBeNull();
    expect(isSolid({ ...p, auto: true }, TODAY)).toBe(true);
  });
});

describe('what the program has checked', () => {
  it('is seen by students and marked, and no name stands behind it', async () => {
    const file = draft('auto-all');
    file.programs[0].language_routes.push({ kind: 'moi', said: false, source: 'guide' } as never);
    const id = await brought(file);
    expect(await seen('auto-all')).toBeUndefined();
    const { bad, said } = await applies(file);
    expect([bad, said]).toEqual([0, 'auto-all: 9 checked by the program, 0 were before, 0 left as they are, published']);
    const u = (await seen('auto-all'))!;
    expect(proofsOf(u).length).toBeGreaterThan(8);
    expect(proofsOf(u).every((p) => p.auto === true && p.at === TODAY)).toBe(true);
    expect(autoChecked(u)).toBe(true);
    const d = await detailOf(staff, id);
    expect(rowsOf(d).map((f) => [f.auto, f.checked_by, f.checked_at, f.state])).toEqual(rowsOf(d).map((f) => [true, null, TODAY, f.row.said ? 'confirmed' : 'unknown']));
    expect(d.place).toMatchObject({ drafts: 0, checked: 9, active: true });
    expect((await does(staff)('GET', `/data/institutions/${id}/rows`)).accreditations[0].auto).toBe(1);
    expect(await one('SELECT published_by FROM institutions WHERE id = ?', id)).toEqual({ published_by: null });
    const lines = await marks(id);
    expect(lines.map((l) => [l.user_id, l.action, JSON.parse(l.note)])).toEqual([[null, 'confirm', { by: 'program', rows: 9, left: 0, checked_at: TODAY }], [null, 'publish', { by: 'program' }]]);
    const log: DataLine[] = (await does(staff)('GET', `/data/log?institution=${id}`)).lines;
    expect(log.filter((l) => l.action === 'confirm')).toMatchObject([{ by: null, table: 'institutions' }]);
    // Once more: nothing happens.
    const rev = await one('SELECT rev FROM institutions WHERE id = ?', id);
    expect((await applies(file)).said).toBe('auto-all: 0 checked by the program, 9 were before, 0 left as they are, published before');
    expect([await one('SELECT rev FROM institutions WHERE id = ?', id), (await marks(id)).length]).toEqual([rev, 2]);
  });

  it('is confirmed by a person like any other row, and is theirs from then on', async () => {
    const file = draft('auto-person');
    const id = await brought(file);
    await applies(file);
    const [fee] = ofTable(await detailOf(staff, id), 'tuition_fees');
    await checks(staff, [fee]);
    const now = ofTable(await detailOf(staff, id), 'tuition_fees')[0];
    expect([now.id, now.auto, now.state, !!now.checked_by]).toEqual([fee.id, false, 'confirmed', true]);
    const u = (await seen('auto-person'))!;
    expect('auto' in u.programs[0].fees[0].proof).toBe(false);
    expect(u.programs[0].checked.auto).toBe(true);
    // Neither a second run nor taking it back changes that.
    await applies(file);
    await undoes('auto-person');
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')[0]).toMatchObject({ auto: false, state: 'confirmed', checked_by: now.checked_by });
    // All of it by a person: no mark is left.
    await checks(staff, rowsOf(await detailOf(staff, id)));
    await does(admin)('POST', `/data/institutions/${id}/state`, { state: 'published' });
    expect(autoChecked((await seen('auto-person'))!)).toBe(false);
  });

  it('is changed by a person: their value takes the place, with their name', async () => {
    const file = draft('auto-edit');
    const id = await brought(file);
    await applies(file);
    await put(staff, ofTable(await detailOf(staff, id), 'tuition_fees')[0], { amount_min: 5_000_000 });
    // Until it is confirmed the row that is seen is still the program's; the program does not confirm what a person has written.
    expect((await seen('auto-edit'))!.programs[0].fees[0]).toMatchObject({ min: 3_000_000, proof: { auto: true } });
    await applies(file);
    await checks(staff, ofTable(await detailOf(staff, id), 'tuition_fees').filter((f) => f.state === 'draft'));
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')).toMatchObject([{ auto: false, row: { amount_min: 5_000_000 } }]);
    const fee = (await seen('auto-edit'))!.programs[0].fees[0];
    expect([fee.min, isAuto(fee.proof)]).toEqual([5_000_000, false]);
    expect((await applies(file)).said).toContain('not in the database with these values');
  });

  it('is out of date after half a year, like everything else', async () => {
    const file = draft('auto-old');
    const id = await brought(file);
    await applies(file);
    const old = addMonths(TODAY, -7);
    await sql('UPDATE tuition_fees SET checked_at = ? WHERE program_id IN (SELECT id FROM programs WHERE institution_id = ?)', old, id);
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')[0]).toMatchObject({ state: 'outdated', auto: true });
    await env.DB.batch(outdateStmts(env.DB));
    await renew(env.DB, id);
    const { proof } = (await seen('auto-old'))!.programs[0].fees[0];
    expect([proof, isSolid(proof, TODAY)]).toEqual([{ state: 'outdated', src: expect.any(Number), at: old, auto: true }, false]);
    // Its recognition as well: nobody sees it any more.
    await sql('UPDATE accreditations SET checked_at = ? WHERE institution_id = ?', old, id);
    await env.DB.batch(outdateStmts(env.DB));
    expect(await seen('auto-old')).toBeUndefined();
  });
});

describe('what it leaves alone', () => {
  it('an institution without an accreditation stays out', async () => {
    const none = draft('auto-none', { accreditations: [] });
    await brought(none);
    expect((await applies(none)).said).toContain('not published: lacks accreditation');
    // Its own page is no register, whatever the program says of it; nor does a failed or a run out one do.
    const own = draft('auto-own');
    own.accreditations[0].source = 'guide';
    await brought(own);
    expect((await applies(own)).said).toMatch(/not published: lacks accreditation[\s\S]*its page cannot prove it \(register\)/);
    const failed = draft('auto-failed');
    const id = await brought(failed);
    expect((await applies(failed, resultOf(failed, (x) => x.table === 'accreditations'))).said).toMatch(/lacks accreditation[\s\S]*failed: not on the page/);
    const over = draft('auto-over');
    over.accreditations[0].valid_until = day(-1);
    await brought(over);
    expect((await applies(over)).said).toContain('lacks accreditation');
    for (const slug of ['auto-none', 'auto-own', 'auto-failed', 'auto-over']) {
      expect(await seen(slug), slug).toBeUndefined();
      expect(await one('SELECT state, active FROM institutions WHERE slug = ?', slug)).toEqual({ state: 'draft', active: 0 });
    }
    // The proof of a person serves as well.
    await checks(staff, ofTable(await detailOf(staff, id), 'accreditations'));
    expect((await applies(failed, resultOf(failed, (x) => x.table === 'accreditations'))).said).toContain(', published');
    expect(await seen('auto-failed')).toBeDefined();
  });

  it('without --publish nothing gets out, nor without a programme', async () => {
    const file = draft('auto-quiet');
    await brought(file);
    expect((await applies(file, undefined, { publish: false })).said).not.toContain('published');
    expect(await seen('auto-quiet')).toBeUndefined();
    const bare = draft('auto-bare');
    await brought(bare);
    expect((await applies(bare, resultOf(bare, (x) => x.table === 'programs'))).said).toContain('lacks programs');
  });

  it('a row it could not find stays a draft, and the value is not told', async () => {
    const file = draft('auto-part');
    const id = await brought(file);
    await applies(file, resultOf(file, (x) => x.table === 'admission_requirements'));
    expect(ofTable(await detailOf(staff, id), 'admission_requirements')).toMatchObject([{ state: 'draft', auto: false }]);
    const [p] = (await seen('auto-part'))!.programs;
    expect(p.needs).toMatchObject([{ kind: 'education', value: null, proof: { state: 'unknown', at: '' } }]);
    // Nobody has checked the whole of it, so no mark says that a program has.
    expect(p.checked).toEqual({ state: 'unknown', src: expect.any(Number), at: '' });
    expect((await detailOf(staff, id)).place.drafts).toBe(1);
  });

  it('two rows of one name hold together or not at all', async () => {
    const round = (n: number) => ({ term: TERM, opens: day(-20), closes: day(n), source: 'guide', quote: `Round ${n}` });
    const file = draft('auto-twice', { programs: [programme('two', { intakes: [round(30), round(60)] })] });
    const id = await brought(file);
    const all = resultOf(file);
    const states = async () => ofTable(await detailOf(staff, id), 'intakes').map((f) => f.state);
    await applies(file, { ...all, rows: all.rows.filter((x, n) => x.table !== 'intakes' || all.rows[n - 1].table !== 'intakes') });
    expect(await states()).toEqual(['draft', 'draft']);
    let n = 0;
    await applies(file, resultOf(file, (x) => x.table === 'intakes' && !n++));
    expect(await states()).toEqual(['draft', 'draft']);
    await applies(file);
    expect(await states()).toEqual(['confirmed', 'confirmed']);
  });

  it('a result that does not fit, is of another day, or of a file that has changed since', async () => {
    const file = draft('auto-odd');
    const id = await brought(file);
    for (const [result, why] of [
      [{ ...resultOf(file), checked_at: day(1) }, 'checked_at:invalid'], [{ ...resultOf(file), checked_at: addMonths(TODAY, -7) }, 'checked_at:old'], [{ ...resultOf(file), rows: null }, 'rows:invalid'], [{ ...resultOf(file), slug: 'nobody' }, 'no draft file'],
    ] as const) {
      const { bad, said } = await applies(file, result);
      expect([bad, said]).toEqual([1, expect.stringContaining(why)]);
    }
    expect(await applies(file, resultOf(file), { stale: true })).toEqual({ bad: 1, said: expect.stringContaining('has changed since the check') });
    expect((await applies(file, resultOf(file, undefined, day(-1)))).said).toContain('its page was read again after the check');
    // The file says something else than what came in: the program has not compared the row that is there.
    const other = structuredClone(file);
    other.programs[0].tuition_fees[0].amount_min = 1;
    await applies(other, undefined, { publish: false });
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')).toMatchObject([{ state: 'draft', auto: false, row: { amount_min: 3_000_000 } }]);
  });

  it('what a person has hidden or marked as out of date', async () => {
    const file = draft('auto-hidden');
    const id = await brought(file);
    await applies(file);
    await does(admin)('POST', `/data/institutions/${id}/state`, { state: 'hidden' });
    expect((await applies(file)).said).toContain('stays hidden');
    expect(await seen('auto-hidden')).toBeUndefined();
    const [fee] = ofTable(await detailOf(staff, id), 'tuition_fees');
    await does(staff)('POST', '/data/outdate', { facts: [{ table: fee.table, id: fee.id, was: fee.updated_at }] });
    await undoes('auto-hidden');
    expect((await applies(file)).said).toContain('a person has marked it as out of date since');
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')[0].state).toBe('draft');
  });

  it('the words that were compared go into the draft, unless a person wrote it', async () => {
    const file = draft('auto-words');
    const id = await brought(file);
    const newer = structuredClone(file);
    newer.programs[0].tuition_fees[0].quote = 'Tuition: KRW 3,000,000';
    newer.programs[0].required_documents[0].quote = 'Passport copy';
    const [doc] = ofTable(await detailOf(staff, id), 'required_documents');
    await put(staff, doc, { quote: 'As I read it' });
    await applies(newer);
    const d = await detailOf(staff, id);
    expect(ofTable(d, 'tuition_fees')).toMatchObject([{ auto: true, row: { quote: 'Tuition: KRW 3,000,000' } }]);
    expect(ofTable(d, 'required_documents')).toMatchObject([{ state: 'draft', row: { quote: 'As I read it' } }]);
  });
});

describe('a newer file', () => {
  it('waits beside the row the program has checked, and takes its place once it is checked too', async () => {
    const file = draft('auto-newer');
    const id = await brought(file);
    await applies(file);
    const [was] = ofTable(await detailOf(staff, id), 'tuition_fees');
    const newer = structuredClone(file);
    newer.programs[0].tuition_fees[0].amount_min = 3_500_000;
    expect(await brings(staff, newer)).toMatchObject({ added: 1, changed: 1, same: 7 });
    expect((await seen('auto-newer'))!.programs[0].fees[0]).toMatchObject({ min: 3_000_000, proof: { auto: true } });
    expect((await applies(newer)).said).toMatch(/^auto-newer: 1 checked by the program, 7 were before/);
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')).toMatchObject([{ id: was.id, auto: true, replaces_id: null, row: { amount_min: 3_500_000 } }]);
    expect((await seen('auto-newer'))!.programs[0].fees[0].min).toBe(3_500_000);
  });

  it('does not replace by itself what a person has confirmed', async () => {
    const file = draft('auto-theirs');
    const id = await brought(file);
    await applies(file);
    await checks(staff, ofTable(await detailOf(staff, id), 'tuition_fees'));
    const newer = structuredClone(file);
    newer.programs[0].tuition_fees[0].amount_min = 3_500_000;
    await brings(staff, newer);
    expect((await applies(newer)).said).toContain('a person has confirmed the row it would replace');
    expect(ofTable(await detailOf(staff, id), 'tuition_fees')).toMatchObject([{ auto: false, state: 'confirmed', row: { amount_min: 3_000_000 } }, { state: 'draft', row: { amount_min: 3_500_000 } }]);
  });

  it('says so when a row it has checked is no longer on its page', async () => {
    const file = draft('auto-gone');
    await brought(file);
    await applies(file);
    expect((await applies(file, resultOf(file, (x) => x.table === 'tuition_fees'))).said).toContain('checked before, now failed: not on the page');
  });
});

describe('undo', () => {
  it('makes them drafts again and hides the institution; it can come back', async () => {
    const file = draft('auto-undo');
    const id = await brought(file);
    await applies(file);
    const newer = structuredClone(file);
    newer.programs[0].tuition_fees[0].amount_min = 3_500_000;
    await brings(staff, newer);
    expect(await undoes('auto-undo')).toBe('auto-undo: 8 rows are drafts again, hidden');
    const d = await detailOf(staff, id);
    expect(rowsOf(d).every((f) => f.state === 'draft' && !f.auto && f.checked_at === null && f.replaces_id === null)).toBe(true);
    // The newer draft is the one that is left.
    expect(ofTable(d, 'tuition_fees')).toMatchObject([{ row: { amount_min: 3_500_000 } }]);
    expect([d.place.state, d.place.active, await seen('auto-undo')]).toEqual(['hidden', false, undefined]);
    expect(await undoes('auto-undo')).toBe('auto-undo: 0 rows are drafts again');
    expect((await marks(id)).map((l) => [l.user_id, l.action, JSON.parse(l.note).by])).toEqual([[null, 'confirm', 'program'], [null, 'publish', 'program'], [null, 'outdate', 'program'], [null, 'hide', 'program']]);
    expect((await applies(newer)).said).toContain(', published');
    expect((await seen('auto-undo'))!.programs[0].fees[0].min).toBe(3_500_000);
    expect(await undoes('auto-nobody')).toContain('slug:unknown');
  });

  it('leaves an institution up that a person has confirmed enough of', async () => {
    const file = draft('auto-held');
    const id = await brought(file);
    await applies(file);
    const d = await detailOf(staff, id);
    await checks(staff, [...d.accreditations, ...ofTable(d, 'programs')]);
    expect(await undoes('auto-held')).toBe('auto-held: 6 rows are drafts again');
    expect((await seen('auto-held'))!.programs[0].fees[0]).toMatchObject({ min: null, proof: { state: 'unknown', at: '' } });
  });
});

it('visa rules of a country are checked and taken back in the same way', async () => {
  const country = {
    country: 'KR', sources: { visa: { url: 'https://ministry.example/visa', title: 'Visa', kind: 'official', language: 'en', seen_at: TODAY } },
    country_visa_rules: [{ kind: 'funds', citizenship: 'UZ', levels: ['bachelor'], amount: 20_000_000, currency: 'KRW', source: 'visa', quote: 'KRW 20,000,000' }],
  };
  const waiting = async () => (await does(staff)<DataDesk>('GET', '/data')).queue.drafts;
  await does(staff)('POST', '/data/import', { file: country, by: 'ai' });
  const before = await waiting();
  const [f] = (await does(staff)<DataCountryDetail>('GET', '/data/countries/KR')).visa;
  const result = { slug: 'KR', checked_at: TODAY, rows: [{ table: 'country_visa_rules', program: null, key: topicOf('country_visa_rules', f.row), ok: true, why: '' }] };
  expect((await applies({ ...country, slug: undefined } as never, result)).said).toBe('KR: 1 checked by the program, 0 were before, 0 left as they are');
  const visa = async () => (await does(staff)<CatalogHead>('GET', '/catalog')).countries.find((k) => k.code === 'KR')!.visa;
  expect(await visa()).toMatchObject([{ amount: 20_000_000, proof: { state: 'confirmed', at: TODAY, auto: true } }]);
  expect(await waiting()).toBe(before - 1);
  await looks(staff, f.source_id);
  expect(await undoes('kr')).toBe('kr: 1 rows are drafts again');
  expect(await visa()).toEqual([]);
});
