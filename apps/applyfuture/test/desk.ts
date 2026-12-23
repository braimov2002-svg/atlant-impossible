// What the tests of the data desk share: a draft file, what a moderator does with it, and a database one can look at
// or get in between of. The days are counted from today: what is out of date is worked out by the database's own clock.
import { addDays, addMonths, tashkentToday } from '../src/shared/dates';
import type { FactTable } from '../src/shared/facts';
import type { CatalogCountry, CatalogOne, CatalogUniversity, DataFact, DataInstitution, DataProgram, FactRef, FactsDone } from '../src/shared/types';
import { env, withDb, type Client } from './helpers';

export const TODAY = tashkentToday();
/** The month of a start that has its closing day still before it. */
export const TERM = addMonths(TODAY, 8).slice(0, 7);
export const day = (n: number) => addDays(TODAY, n);

/** As the scripts call it: throws unless all went well. */
export const does = (c: Client) => async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
  const r = await c(method, path, body);
  if (r.status !== 200) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

const three = (s: string) => ({ uz: s, ru: s, en: s });
/** One programme of a draft file, with one fact of every kind. */
export const programme = (code: string, over: Record<string, unknown> = {}) => ({
  code, level: 'bachelor', name: three(`Programme ${code}`), teach: ['en'], fields: ['it'], months: 48, method: 'portal', apply_url: 'https://desk.example/apply', source: 'guide', quote: `The programme ${code}`,
  intakes: [{ term: TERM, opens: day(-20), closes: day(60), source: 'guide', quote: 'Applications are open.' }],
  admission_requirements: [{ kind: 'education', need: 'school', expected: true, source: 'guide', quote: 'Secondary school.' }],
  language_routes: [{ kind: 'certificate', test: 'ielts', min_total: 5.5, source: 'guide', quote: 'IELTS 5.5' }],
  tuition_fees: [{ kind: 'tuition', amount_min: 3_000_000, currency: 'KRW', per: 'term', year: 2027, source: 'guide', quote: 'KRW 3,000,000' }],
  scholarships: [{ name: three('Half of the tuition'), covers: 'part', source: 'guide', quote: '50 %' }],
  required_documents: [{ type: 'passport', source: 'guide', quote: 'Copy of the passport' }],
  ...over,
});
/** A draft file of an invented institution (catalog/FORMAT.md). */
export const draft = (slug: string, over: Record<string, unknown> = {}) => ({
  slug, name: `DEMO ${slug}`, country: 'KR', city: 'Seoul', kind: 'private', type: 'university', website: `https://${slug}.example/`, submit: 'portal', demo: true,
  sources: {
    guide: { url: `https://${slug}.example/guide`, title: 'Admission guide', kind: 'official', language: 'en', seen_at: TODAY },
    register: { url: 'https://register.example/list', title: 'Register', kind: 'register', language: 'en', seen_at: TODAY },
  },
  accreditations: [{ body: 'DEMO Ministry', valid_until: day(400), source: 'register', quote: 'Recognised.' }],
  programs: [programme('bachelor-en')],
  ...over,
});

/** The institutions of a country as their own pages tell them: with everything there is to say. */
export const wholes = async (c: Client, country = 'KR'): Promise<CatalogUniversity[]> =>
  Promise.all((await does(c)<CatalogCountry>('GET', `/catalog/${country}`)).universities.map(async (u) => (await does(c)<CatalogOne>('GET', `/catalog/${country}/${u.slug}`)).university));
export const detailOf = async (c: Client, id: number): Promise<DataInstitution> => does(c)('GET', `/data/institutions/${id}`);
/** Every row of an institution. */
export const rowsOf = (d: Pick<DataInstitution, 'accreditations' | 'programs'>): DataFact[] => [...d.accreditations, ...d.programs.flatMap((p: DataProgram) => [p, ...p.facts])];
export const ofTable = (d: Pick<DataInstitution, 'accreditations' | 'programs'>, table: FactTable) => rowsOf(d).filter((f) => f.table === table);
export const ref = (f: DataFact): FactRef => ({ table: f.table, id: f.id, was: f.updated_at });

/** Brings a file in and answers its institution. */
export async function brings(c: Client, file: unknown, by: 'ai' | 'staff' = 'ai') {
  const r = await does(c)('POST', '/data/import', { file, by });
  if (r.problems.length) throw new Error(r.problems.join());
  return r as { id: number; slug: string; added: number; changed: number; same: number; kept: number };
}
export const looks = (c: Client, source: number | null) => does(c)('POST', `/data/sources/${source}/open`);
export const confirm = (c: Client, facts: DataFact[]) => does(c)<FactsDone>('POST', '/data/confirm', { facts: facts.map(ref) });
/** Opens the pages of these rows and confirms them. */
export async function checks(c: Client, facts: DataFact[]) {
  for (const s of new Set(facts.map((f) => f.source_id))) await looks(c, s);
  for (let i = 0; i < facts.length; i += 50) {
    const { refused } = await confirm(c, facts.slice(i, i + 50));
    if (refused.length) throw new Error(JSON.stringify(refused));
  }
}
/** The whole way: comes in, is confirmed, is published. */
export async function enters(c: Client, file: unknown) {
  const { id } = await brings(c, file);
  await checks(c, rowsOf(await detailOf(c, id)));
  await does(c)('POST', `/data/institutions/${id}/state`, { state: 'published' });
  return id;
}

// --- the database, looked at ---------------------------------------------------

export interface Asked {
  sql: string;
  params: unknown[];
}
const WRITES = /^\s*(INSERT|UPDATE|DELETE)/i;
/** `work` with every call to the database passing by `before` and `after` – a batch is one call, as Cloudflare counts. */
export function watched<T>(on: { before?: (list: Asked[], db: D1Database) => unknown; after?: (list: Asked[], results: D1Result[]) => unknown }, work: () => Promise<T>) {
  return withDb((db) => {
    const inside = new Map<object, { real: D1PreparedStatement; asked: Asked }>();
    const pass = async <R>(list: Asked[], ask: () => Promise<R>, read: (r: R) => D1Result[]) => {
      await on.before?.(list, db);
      const r = await ask();
      await on.after?.(list, read(r));
      return r;
    };
    const wrap = (real: D1PreparedStatement, asked: Asked): object => {
      const s = {
        bind: (...params: unknown[]) => wrap(real.bind(...params), { ...asked, params }),
        all: () => pass([asked], () => real.all(), (r) => [r]),
        run: () => pass([asked], () => real.run(), (r) => [r]),
        // By way of all(): first() keeps to itself what it has cost.
        first: async (k?: string) => {
          const [row] = (await pass([asked], () => real.all<Record<string, unknown>>(), (r) => [r])).results;
          return k ? (row?.[k] ?? null) : (row ?? null);
        },
      };
      inside.set(s, { real, asked });
      return s;
    };
    return {
      prepare: (sql: string) => wrap(db.prepare(sql), { sql, params: [] }),
      batch: (list: object[]) => {
        const all = list.map((s) => inside.get(s)!);
        return pass(all.map((x) => x.asked), () => db.batch(all.map((x) => x.real)), (r) => r);
      },
    };
  }, work);
}
/** `work`, while somebody else does `other` right before its first change of rows (the log alone is none) is written. */
export async function between<T>(other: () => Promise<unknown>, work: () => Promise<T>): Promise<T> {
  let done = false;
  const result = await watched({
    before: async (list, db) => {
      if (done || !list.some((x) => WRITES.test(x.sql) && !/^\s*INSERT INTO (verification_log|attempts)/i.test(x.sql))) return;
      done = true;
      const mine = env.DB;
      env.DB = db;
      await other();
      env.DB = mine;
    },
  }, work);
  if (!done) throw new Error('nothing was written');
  return result;
}
