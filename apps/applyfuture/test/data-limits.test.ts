// What the database of Cloudflare takes: 50 questions a request, 100 KB a statement, 100 values, 2 MB a string or a row –
// and 5 million rows read a day, after which it answers nobody any more. With a big institution and a full country.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activeStmt, outdateStmts, renewLate } from '../src/server/catalog';
import { PROGRAM_TABLES } from '../src/shared/facts';
import type { CatalogCountry, DataDesk, DataFact, DataGroup, DataLine, DataPlace } from '../src/shared/types';
import { brings, confirm, day, detailOf, does, draft, enters, looks, ofTable, programme, rowsOf, TERM, watched } from './desk';
import { env, many, person, startDb, stopDb, withDb, type Client } from './helpers';

let admin: Client, student: Client;
beforeAll(async () => {
  await startDb();
  admin = (await person({ email: 'admin@example.com', role: 'admin' })).c;
  student = (await person({ email: 'student@example.com' })).c;
}, 60_000);
afterAll(stopDb);
const sql = (q: string, ...p: (string | number)[]) => env.DB.prepare(q).bind(...p).run();

// --- what a request costs --------------------------------------------------------

const bytes = (x: unknown) => (typeof x === 'string' ? Buffer.byteLength(x) : 8);
interface Load {
  calls: number;
  /** The longest statement, the most values, the longest of them, the biggest row and the biggest answer. */
  sql: number;
  values: number;
  string: number;
  row: number;
  answer: number;
  /** Rows read in all. */
  read: number;
}
async function load<T>(work: () => Promise<T>): Promise<[Load, T]> {
  const l: Load = { calls: 0, sql: 0, values: 0, string: 0, row: 0, answer: 0, read: 0 };
  const r = await watched({
    after: (list, results) => {
      l.calls++;
      list.forEach(({ sql, params }, n) => {
        const rows = (results[n].results ?? []).map((row) => Object.values(row as object).reduce((s: number, v) => s + bytes(v), 0));
        l.sql = Math.max(l.sql, bytes(sql));
        l.values = Math.max(l.values, params.length);
        l.string = Math.max(l.string, ...params.map(bytes));
        l.row = Math.max(l.row, ...rows);
        l.answer = Math.max(l.answer, rows.reduce((s, x) => s + x, 0));
        l.read += results[n].meta?.rows_read ?? 0;
      });
    },
  }, work);
  return [l, r];
}
/** Does `work` within the limits, reading at most so many rows. */
async function within<T>(read: number, work: () => Promise<T>): Promise<T> {
  const [l, r] = await load(work);
  const over = Object.entries({ calls: 50, sql: 100_000, values: 100, string: 2_000_000, row: 2_000_000, answer: 10_000_000, read }).filter(([k, most]) => l[k as keyof Load] > most);
  expect(over.map(([k, most]) => `${k}: ${l[k as keyof Load]} of ${most}`)).toEqual([]);
  return r;
}

// --- a lot of it -------------------------------------------------------------------

const KO = '외국인 전형 지원자는 고등학교 졸업 이상의 학력을 갖추어야 하며 공인 언어 능력 성적을 제출해야 합니다. ';
const note = { uz: 'Hujjatlar asl nusxada topshiriladi. '.repeat(3), ru: 'Документы подаются в оригинале. '.repeat(3), en: 'The papers are handed in as originals. '.repeat(3) };
/** A programme with 25 facts, each with the words of the page and a note in three languages. */
const full = (code: string) => {
  const each = (list: object[]) => list.map((x, n) => ({ ...x, source: 'guide', quote: `${KO.repeat(5)}${n}`, note }));
  return programme(code, {
    note, quote: KO.repeat(5),
    intakes: each([0, 1].map((n) => ({ term: TERM, opens: day(-20 - n), closes: day(60 + n) }))),
    admission_requirements: each([{ kind: 'education', need: 'school', expected: true }, { kind: 'grade', on: { 5: 4 } }, { kind: 'years', min: 11 }, { kind: 'funds', amount: 20_000, currency: 'USD' }, { kind: 'age', min: 17, max: 30 }]),
    language_routes: each([{ kind: 'certificate', test: 'ielts', min_total: 5.5 }, { kind: 'certificate', test: 'topik', min_total: 3 }, { kind: 'own_exam' }, { kind: 'none' }]),
    tuition_fees: each([{ kind: 'tuition', amount_min: 3_000_000, currency: 'KRW', per: 'semester', year: 2027 }, ...['application', 'admission'].map((kind) => ({ kind, amount_min: 100_000, currency: 'KRW', per: 'once' }))]),
    scholarships: each([1, 2, 3].map((n) => ({ name: { uz: `Grant ${n}`, ru: `Грант ${n}`, en: `Grant ${n}` }, covers: 'part' }))),
    required_documents: each(['passport', 'photo', 'school_diploma', 'school_transcript', 'motivation', 'language_cert', 'bank_statement', 'medical'].map((type) => ({ type, apostille: 'yes', translate: ['en', 'ko'], original: 'yes' }))),
  });
};
const programmes = (n: number) => Array.from({ length: n }, (_, i) => full(`programme-${i}`));

describe('an institution with 60 programmes and 1,500 facts', () => {
  const file = draft('big', { programs: programmes(60) });
  let id: number, facts: DataFact[];
  it('comes in, is confirmed row by row, published and read', async () => {
    ({ id } = await within(20_000, () => brings(admin, file)));
    expect(await within(20_000, () => brings(admin, file))).toMatchObject({ added: 0, changed: 0, same: 1561, kept: 0 });
    facts = rowsOf(await within(10_000, () => detailOf(admin, id)));
    expect(facts).toHaveLength(1561);
    for (const s of new Set(facts.map((f) => f.source_id))) await looks(admin, s);
    for (let i = 0; i < facts.length; i += 50) expect((await within(10_000, () => confirm(admin, facts.slice(i, i + 50)))).refused).toEqual([]);
    await within(20_000, () => does(admin)('POST', `/data/institutions/${id}/state`, { state: 'published' }));

    const { universities } = await within(10_000, () => does(student)<CatalogCountry>('GET', '/catalog/KR'));
    expect(universities[0].programs).toHaveLength(60);
    expect(universities[0].programs.every((p) => p.checked.state === 'confirmed')).toBe(true);
    // What the lists of the desk say of it.
    const [place] = (await within(1000, () => does(admin)<{ institutions: DataPlace[] }>('GET', '/data/institutions?country=KR'))).institutions;
    expect(place).toMatchObject({ programs: 60, confirmed: 60, drafts: 0, checked: 1561, old: 0 });
  }, 300_000);

  it('gives its file back, and goes with all it has: every programme stays in the log', async () => {
    const again = await within(10_000, () => does(admin)('GET', `/data/institutions/${id}/file`));
    expect(again.programs).toHaveLength(60);
    await within(50_000, () => does(admin)('DELETE', `/data/institutions/${id}`));
    const { lines } = await within(1000, () => does(admin)<{ lines: DataLine[] }>('GET', '/data/log'));
    expect(lines.filter((l) => l.action === 'delete').map((l) => l.table).sort()).toEqual(['institutions', ...Array(60).fill('programs')]);
    expect(await many('SELECT id FROM programs')).toEqual([]);
  }, 120_000);
});

describe('an institution that is told in more than one value of the database can hold', () => {
  it('whoever brings it to this hears so, and students keep what they had until there is room again', async () => {
    const long = 'x'.repeat(1400);
    const papers = Array.from({ length: 100 }, () => ({ type: 'other', note: { uz: long, ru: long, en: long }, source: 'guide', quote: 'Papers' }));
    const id = await enters(admin, draft('no-room', { programs: [programme('bachelor-ko', { required_documents: papers })] }));
    const page = (await detailOf(admin, id)).sources.find((s) => s.kind === 'official')!.id;
    const passport = async (citizenship: string) => ofTable(await detailOf(admin, id), 'required_documents').find((f) => f.row.citizenship === citizenship)!;
    /** For whoever has a paper of their own, all the others are told once more. */
    const asks = async (citizenship: string) => {
      const parent = (await detailOf(admin, id)).programs[0].id;
      await does(admin)('POST', '/data/facts/required_documents', { parent, source_id: page, row: { type: 'passport', citizenship, quote: 'Passport' } });
      const f = await passport(citizenship);
      return admin('POST', '/data/confirm', { facts: [{ table: f.table, id: f.id, was: f.updated_at }] });
    };
    const told = async () => Object.keys((await within(3000, () => does(student)<CatalogCountry>('GET', '/catalog/KR'))).universities.find((u) => u.id === id)!.programs[0].only ?? {}).sort();
    for (const k of ['KG', 'KZ', 'UZ']) expect(await asks(k)).toMatchObject({ status: 200, body: { done: 1 } });
    expect(await asks('TJ')).toEqual({ status: 503, body: { error: 'full' } });
    expect(await told()).toEqual(['KG', 'KZ', 'UZ']);
    const f = await passport('KZ');
    await does(admin)('DELETE', `/data/facts/required_documents/${f.id}`, { was: f.updated_at });
    expect(await told()).toEqual(['KG', 'TJ', 'UZ']);
    await does(admin)('DELETE', `/data/institutions/${id}`);
  }, 120_000);
});

/** Copies of an institution with everything it has, until there are `n` of them in all: through the front door it would take an hour. */
async function copies(id: number, n: number) {
  const cols = async (t: string, ...not: string[]) => (await many<{ name: string }>(`SELECT name FROM pragma_table_info('${t}')`)).map((x) => x.name).filter((k) => !['id', ...not].includes(k));
  const f = (keys: string[]) => keys.map((k) => `f.${k}`).join();
  const own = await cols('institutions', 'slug', 'name', 'data');
  await sql(`WITH RECURSIVE k(i) AS (SELECT 2 UNION ALL SELECT i + 1 FROM k WHERE i < ?2) INSERT INTO institutions (slug, name, data, ${own.join()})
    SELECT slug || '-' || k.i, name || ' ' || k.i, replace(data, '"' || slug || '"', '"' || slug || '-' || k.i || '"'), ${own.join()} FROM k, institutions WHERE id = ?1`, id, n);
  await sql(`INSERT INTO briefs (institution_id, data) SELECT i.id, replace(b.data, '"' || f.slug || '"', '"' || i.slug || '"')
    FROM briefs b JOIN institutions f ON f.id = b.institution_id JOIN institutions i ON i.id > f.id AND i.slug LIKE f.slug || '-%' WHERE f.id = ?1`, id);
  const news = `institutions i ON i.id > ?1 AND i.slug LIKE (SELECT slug FROM institutions WHERE id = ?1) || '-%'`;
  const sources = await cols('sources', 'institution_id');
  await sql(`INSERT INTO sources (institution_id, ${sources.join()}) SELECT i.id, ${f(sources)} FROM sources f JOIN ${news} WHERE f.institution_id = ?1`, id);
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE page_twins AS SELECT f.id AS old, s.id AS new, s.institution_id AS place FROM sources f JOIN sources s ON s.url = f.url AND s.id <> f.id WHERE f.institution_id = ?').bind(id),
    env.DB.prepare('CREATE INDEX page_twins_place ON page_twins(place, old)'),
  ]);
  for (const t of ['accreditations', 'programs']) {
    const k = await cols(t, 'institution_id', 'source_id');
    await sql(`INSERT INTO ${t} (institution_id, source_id, ${k.join()}) SELECT i.id, m.new, ${f(k)} FROM ${t} f JOIN ${news} JOIN page_twins m ON m.place = i.id AND m.old = f.source_id WHERE f.institution_id = ?1`, id);
  }
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE twins AS SELECT f.id AS old, p.id AS new, p.institution_id AS place FROM programs f JOIN programs p ON p.code = f.code AND p.id <> f.id WHERE f.institution_id = ?').bind(id),
    env.DB.prepare('CREATE INDEX twins_old ON twins(old)'),
  ]);
  for (const t of PROGRAM_TABLES) {
    const k = await cols(t, 'program_id', 'source_id');
    await sql(`INSERT INTO ${t} (program_id, source_id, ${k.join()}) SELECT w.new, m.new, ${f(k)} FROM ${t} f JOIN twins w ON w.old = f.program_id JOIN page_twins m ON m.place = w.place AND m.old = f.source_id`);
  }
  await env.DB.batch([env.DB.prepare('DROP TABLE page_twins'), env.DB.prepare('DROP TABLE twins')]);
}

describe('a country with 300 institutions of 10 programmes', () => {
  const file = (slug: string) => draft(slug, { programs: programmes(10) });
  let id: number;
  const rows = async (n: number) => rowsOf(await detailOf(admin, n));
  beforeAll(async () => {
    id = await enters(admin, file('one'));
    await copies(id, 300);
    // The desk counts once a day.
    await env.DB.batch(outdateStmts(env.DB));
  }, 300_000);

  it('is read in parts, and arrives as a whole', async () => {
    const [head, res] = await within(3000, async () => [await does(student)('GET', '/catalog'), await student.raw('GET', '/catalog/KR').then(async (r) => ({ type: r.headers.get('content-type'), tag: r.headers.get('etag'), text: await r.text() }))]);
    expect(head.places).toHaveLength(300);
    const body = JSON.parse(res.text) as CatalogCountry;
    expect([res.type, res.tag]).toEqual(['application/json', `"${body.version}"`]);
    // By name, each once, nothing of it cut off: what a single question would have brought.
    const all = await many<{ id: number; slug: string }>(`SELECT id, slug FROM institutions WHERE country = 'KR' ORDER BY name COLLATE NOCASE`);
    expect(body.universities.map((u) => ({ id: u.id, slug: u.slug }))).toEqual(all);
    expect(new Set(body.universities.map((u) => JSON.stringify([u.accreditations, u.programs, u.sources]))).size).toBe(1);
  }, 120_000);

  it('one that breaks off in the middle is no answer: whoever reads it hears of it', async () => {
    // Up to 4 MB it is read before anything is sent, and what fails by then is told as an error.
    const some = (after: number) => (db: D1Database) => {
      let n = 0;
      return { prepare: (q: string) => { if (/^SELECT i\.id, i\.name, coalesce/.test(q) && ++n > after) throw new Error('D1_ERROR: Network connection lost.'); return db.prepare(q); } };
    };
    const reads = (after: number) => withDb(some(after), async () => { const r = await student.raw('GET', '/catalog/KR'); return [r.status, await r.text()]; });
    expect(await reads(2)).toEqual([500, '{"error":"server_error"}']);
    await expect(reads(14)).rejects.toThrow('connection lost');
    // And none that others get.
    expect((await does(student)('GET', '/catalog/KR')).universities).toHaveLength(300);
  }, 120_000);

  it('a day at the desk reads thousands of rows, not hundreds of thousands', async () => {
    const desk = await within(2000, () => does(admin)<DataDesk>('GET', '/data'));
    expect(desk.countries.find((k) => k.code === 'KR')).toMatchObject({ institutions: 300, published: 300, active: 300, programs: 3000, confirmed: 3000, drafts: 0 });
    expect((await within(2000, () => does(admin)('GET', '/data/institutions?country=KR'))).institutions).toHaveLength(300);
    await within(2000, () => does(admin)('GET', '/data/countries/KR'));
    await within(2000, () => does(admin)('GET', '/staff/dashboard'));
    const place = await within(2000, () => detailOf(admin, id + 5));
    expect(place.place).toMatchObject({ programs: 10, confirmed: 10, drafts: 0, checked: 261, old: 0 });

    const [f] = ofTable(place, 'intakes');
    await looks(admin, f.source_id);
    await within(3000, () => does(admin)('PUT', `/data/facts/intakes/${f.id}`, { was: f.updated_at, source_id: f.source_id, row: { ...f.row, closes: day(70) } }));
    const beside = (await rows(id + 5)).filter((x) => x.state === 'draft');
    expect((await within(3000, () => confirm(admin, beside))).done).toBe(1);
    await within(3000, () => does(admin)('POST', `/data/sources`, { institution: id + 5, url: 'https://one.example/more', title: 'More', kind: 'official' }));
    const { id: other } = await within(5000, () => brings(admin, file('another')));
    await within(5000, () => brings(admin, file('another')));
    await within(5000, async () => confirm(admin, (await rows(other)).slice(0, 50)));
    await within(3000, () => does(admin)('GET', `/data/institutions/${other}/file`));
  }, 120_000);

  it('the queue of a country nobody has looked at yet: twenty institutions at a time', async () => {
    const all = ['accreditations', 'programs', ...PROGRAM_TABLES];
    for (const [kind, set] of [['drafts', `state = 'draft', checked_at = NULL`], ['old', `state = 'confirmed', checked_at = date('now', '+5 hours', '-160 days')`]]) {
      for (const t of all) await sql(`UPDATE ${t} SET ${set}`);
      await env.DB.batch(outdateStmts(env.DB));
      const { queue } = await within(2000, () => does(admin)<DataDesk>('GET', '/data'));
      expect(queue[kind as 'old']).toBe(301 * 261);
      const { groups } = await within(30_000, () => does(admin)<{ groups: DataGroup[] }>('GET', `/data/queue?kind=${kind}&country=KR`));
      // Two pages each: the guide and the register.
      expect([groups.length, groups.reduce((n, g) => n + g.rows, 0)]).toEqual([40, 20 * 261]);
    }
  }, 120_000);

  it('the hourly run looks at the institutions, the daily one once at everything', async () => {
    expect((await load(() => renewLate(env.DB)))[0].read).toBeLessThan(3000);
    expect((await load(() => activeStmt(env.DB).run()))[0].read).toBeLessThan(3000);
    expect((await load(() => env.DB.batch(outdateStmts(env.DB))))[0].read).toBeLessThan(500_000);
  }, 120_000);
});
