// Who gets in where. Every route of the server stands in this table, and everybody there is tries every one of them:
// a new route has to say here for whom it is before anything passes.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeLink } from '../src/server/accounts';
import { sha256 } from '../src/server/crypto';
import { app } from '../src/server/index';
import { brings, detailOf, draft, ofTable, ref, watched } from './desk';
import { addUniversity, addUser, client, env, one, PASSWORD, pdf, person, startDb, stopDb, upload, type Client } from './helpers';
import { student } from './sample';

type Person = { id: number; c: Client };
/** `owner` is the student everything here belongs to, `keeper` looks after her, `colleague` does not. */
let owner: Person, other: Person, keeper: Person, colleague: Person, admin: Person;
/** `uni` is what students see, `desk` a draft of an institution, `sent` her application. */
let uni: number, desk: number, sent: number;
/** What only she and those who look after her may read. Her name alone stands in some lists of our staff. */
const WORDS = /maxfiy|FA1234567/i;
const NAME = /karimova/i;

const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
/** The answer of a call that must go well. */
async function does(c: Client, method: string, path: string, body?: unknown) {
  const r = await c(method, path, body);
  if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

beforeAll(async () => {
  await startDb({ GOOGLE_CLIENT_ID: 'ilova', GOOGLE_CLIENT_SECRET: 'sirli', VAPID_PUBLIC: 'ochiq' });
  admin = await person({ email: 'admin@example.com', name: 'Boss', role: 'admin' });
  keeper = await person({ email: 'keeper@example.com', name: 'Keeper', role: 'staff' });
  colleague = await person({ email: 'colleague@example.com', name: 'Colleague', role: 'staff' });
  owner = await person({ email: 'maxfiy@example.com', name: 'Malika Karimova', manager: keeper.id });
  other = await person({ email: 'other@example.com', name: 'Other Student' });
  uni = await addUniversity();
  desk = (await brings(admin.c, draft('desk'))).id;
  await does(owner.c, 'PATCH', '/profile', { ...student(), person: { ...student().person, address: "Maxfiy ko'cha 5" } });
  sent = await application('sent');
  await letter();
  await paper();
  await does(owner.c, 'POST', '/messages', { body: 'Maxfiy savol', application_id: sent });
  await does(keeper.c, 'POST', `/applications/${sent}/notes`, { note: 'Maxfiy eslatma' });
}, 60_000);
afterAll(stopDb);
beforeEach(() => sql('DELETE FROM attempts'));

// --- something real to ask for, new for every call -------------------------------

let n = 0;
/** An application of hers in this state, kept by her keeper. */
async function application(status: string) {
  const had = await one<{ id: number }>(`SELECT id FROM applications WHERE user_id = ? AND program_code = 'bachelor-en'`, owner.id);
  const first = had?.id ?? (await does(owner.c, 'POST', '/applications', { university_id: uni, program_code: 'bachelor-en', term: '2027-09' })).id;
  if (status === 'draft') return first as number;
  const copied = 'user_id, university_id, major, uni, program, close_on, close_sure, send_by';
  const res = await sql(
    `INSERT INTO applications (${copied}, program_code, term, status, staff_id, student_note, submitted_at) SELECT ${copied}, ?, '2027-09', ?, ?, 'Maxfiy izoh', datetime('now') FROM applications WHERE id = ?`,
    `copy-${++n}`, status, keeper.id, first,
  );
  return res.meta.last_row_id;
}
/** A paper of hers; `by` whom it was put in. */
const paper = async (by = owner): Promise<number> =>
  (await does(by.c, 'POST', '/documents', upload({ type: 'other', title: 'Maxfiy hujjat', file: pdf(300, 'maxfiy.pdf'), ...(by === owner ? {} : { student: String(owner.id) }) }))).id;
/** A letter to her with a file. */
async function letter() {
  const { id } = await does(keeper.c, 'POST', `/applications/${sent}/letters`, upload({ subject: 'Maxfiy xat', body: 'Maxfiy javob', file: pdf(300, 'maxfiy-xat.pdf') }));
  return { id: id as number, file: (await one<{ file_id: number }>('SELECT file_id FROM letter_files WHERE letter_id = ?', id))!.file_id };
}
const SCAN = { body: new Uint8Array(await pdf(300).arrayBuffer()), headers: { 'x-name': 'maxfiy.pdf', 'x-size': '300' } };
/** A file that waits for its form. */
const file = async (by: Person) => ((await (await by.c.raw('POST', '/files', SCAN.body, SCAN.headers)).json()) as { id: number }).id;
const wish = async () => (await sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Yangi universitet')`, owner.id)).meta.last_row_id;
const report = async () => (await sql(`INSERT INTO reports (institution_id, part, text, user_id) VALUES (?, 'price', 'Narxi boshqa', ?)`, uni, owner.id)).meta.last_row_id;
const passing = async (role: 'student' | 'staff' = 'student') => addUser({ email: `passing-${++n}@example.com`, role });
const addressOf = async (id: number) => (await one<{ email: string }>('SELECT email FROM users WHERE id = ?', id))!.email;
/** A row at the data desk that waits for a moderator. */
async function fact() {
  const d = await detailOf(admin.c, desk);
  const row = { name: { uz: `Grant ${++n}`, ru: `Grant ${n}`, en: `Grant ${n}` }, covers: 'part' };
  await does(admin.c, 'POST', '/data/facts/scholarships', { parent: ofTable(d, 'programs')[0].id, row, source_id: d.sources[0].id });
  return { row, source: d.sources[0].id, fact: ofTable(await detailOf(admin.c, desk), 'scholarships').at(-1)! };
}
const page = (institution: number) => ({ institution, url: `https://desk.example/${++n}`, title: `Page ${n}`, kind: 'official', language: 'en' });
const wasOf = async (table: 'institutions' | 'countries', key: 'id' | 'code', value: number | string) => (await one<{ updated_at: string }>(`SELECT updated_at FROM ${table} WHERE ${key} = ?`, value))!.updated_at;

// --- who there is ------------------------------------------------------------------

const EVERYBODY = ['nobody', 'ended', 'blocked', 'stolen', 'other', 'owner', 'phone', 'keeper', 'colleague', 'admin'] as const;
/**
 * `ended`: her session has run out; `blocked`: her account is switched off; `phone`: she herself in the phone app, with
 * its key; `stolen`: that key, shown by something that is not the app.
 */
type Who = (typeof EVERYBODY)[number];
const whose = (who: Who): Person => ({ other, keeper, colleague, admin })[who as 'other'] ?? owner;

interface Ask {
  path?: string;
  body?: unknown;
  headers?: Record<string, string>;
}
/** Whoever has a session shows the key of it, each in their own way. */
const SHOWS = (who: Who): Record<string, string> =>
  who === 'nobody' ? {} : who === 'phone' ? { origin: 'https://localhost', authorization: 'Bearer key-of-phone' } : who === 'stolen' ? { authorization: 'Bearer key-of-stolen' } : { cookie: `__Host-apply_s=key-of-${who}` };
const sessions = async () =>
  env.DB.batch(await Promise.all(EVERYBODY.map(async (who) =>
    env.DB.prepare(`INSERT OR IGNORE INTO sessions (token_hash, user_id, expires_at) SELECT ?, id, datetime('now', ?) FROM users WHERE id = ?`)
      .bind(await sha256(`key-of-${who}`), who === 'ended' ? '-1 minute' : '+1 day', who === 'nobody' ? 0 : whose(who).id))));

async function call(who: Who, method: string, { path = '', body, headers = {} }: Ask) {
  const ready = body instanceof Uint8Array;
  if (who === 'blocked') await sql('UPDATE users SET active = 0 WHERE id = ?', owner.id);
  const written: string[] = [];
  const res = await watched({ after: (list, results) => list.forEach((x, i) => results[i].meta.changes && written.push(x.sql)) }, async () => {
    const r = await app.request(`https://apply.example/api${path}`, {
      method, redirect: 'manual', body: body === undefined ? undefined : ready ? (body as BodyInit) : JSON.stringify(body),
      headers: { ...SHOWS(who), ...(body === undefined || ready ? {} : { 'content-type': 'application/json' }), ...headers },
    }, env);
    return { status: r.status, headers: r.headers, text: await r.text() };
  });
  if (who === 'blocked') await sql('UPDATE users SET active = 1 WHERE id = ?', owner.id);
  // The name of a file stands in a header, in signs that a header takes.
  return { ...res, written, error: /^\{"error":"([\w:]+)"/.exec(res.text)?.[1], said: `${res.text} ${decodeURIComponent(res.headers.get('content-disposition') ?? '')}` };
}

/** Who gets in, and what the others are told. Without a session that counts it is always 401. */
const [IN, OUT] = ['in' as const, { nobody: 401, ended: 401, blocked: 401, stolen: 401 }];
const RULES = {
  anybody: Object.fromEntries(EVERYBODY.map((who) => [who, IN])) as Record<Who, 'in'>,
  /** For themselves. */
  signedIn: { ...OUT, other: IN, owner: IN, phone: IN, keeper: IN, colleague: IN, admin: IN },
  students: { ...OUT, other: IN, owner: IN, phone: IN, keeper: 403, colleague: 403, admin: 403 },
  /** What belongs to one student: only for her, … */
  hers: { ...OUT, other: 404, owner: IN, phone: IN, keeper: 403, colleague: 403, admin: 403 },
  /** … for her and whoever looks after her, … */
  ours: { ...OUT, other: 404, owner: IN, phone: IN, keeper: IN, colleague: 404, admin: IN },
  /** … or only for those. */
  itsStaff: { ...OUT, other: 403, owner: 403, phone: 403, keeper: IN, colleague: 404, admin: IN },
  staff: { ...OUT, other: 403, owner: 403, phone: 403, keeper: IN, colleague: IN, admin: IN },
  admin: { ...OUT, other: 403, owner: 403, phone: 403, keeper: 403, colleague: 403, admin: IN },
} satisfies Record<string, Record<Who, number | 'in'>>;

interface Door extends Ask {
  /** What whoever gets in is answered, where that is not 200: an error that only comes behind the door. */
  gets?: number | string;
  /** For whoever this is not as the rule says: what our staff may not do with what a student has brought. */
  but?: Partial<Record<Who, number>>;
}
type Make = (me: Person, who: Who) => Door | Promise<Door>;
const PLAIN: Make = () => ({});
type Line = [rule: keyof typeof RULES, make?: Make, more?: { /** Her name may stand there for all of our staff. */ named: true }];

/** Everything the server answers to. Several lines: the same address asked for in several ways. */
const DOORS: Record<string, Line[]> = {
  'GET /auth/state': [['anybody']],
  'POST /auth/register': [['anybody', () => ({ body: { email: `new-${++n}@example.com`, password: 'yangi-parol-7', name: 'New', lang: 'en', consent: true } })]],
  'POST /auth/login': [['anybody', async () => ({ body: { email: await addressOf(await passing()), password: PASSWORD } })]],
  'POST /auth/logout': [['anybody']],
  'POST /auth/setup': [['anybody', () => ({ body: { code: 'birinchi-admin', name: 'Me', email: 'me@example.com', password: 'yangi-parol-7' }, gets: 'already_setup' })]],
  'POST /auth/forgot': [['anybody', () => ({ body: { email: 'maxfiy@example.com' }, gets: 'mail_off' })]],
  'POST /auth/reset/check': [['anybody', async () => ({ body: { token: await makeLink(env, await passing(), 'reset', 5) } })]],
  'POST /auth/reset': [['anybody', async () => ({ body: { token: await makeLink(env, await passing(), 'reset', 5), password: 'yangi-parol-7' } })]],
  'GET /auth/google/start': [['anybody', () => ({ gets: 302 })]],
  'GET /auth/google/callback': [['anybody', () => ({ gets: 302 })]],
  'GET /auth/desktop': [['anybody', () => ({ path: '?code=x&verifier=y', gets: 302 })]],
  'POST /auth/phone': [['anybody', (_, who) => ({ body: { code: 'x', verifier: 'y' }, gets: who === 'phone' ? 'google_failed' : 'forbidden' })]],
  'POST /auth/consent': [['signedIn', () => ({ body: {} })]],
  'POST /auth/me': [['signedIn', () => ({ body: { lang: 'uz' } })]],
  'POST /auth/verify/send': [['signedIn', () => ({ gets: 'mail_off' })]],
  'POST /auth/verify': [['signedIn', async (me) => ({ body: { token: await makeLink(env, me.id, 'verify', 5, await addressOf(me.id)) } })]],
  'GET /auth/export': [['students']],
  'POST /auth/delete': [['students', () => ({ body: { password: 'not this one' }, gets: 'bad_current' })]],

  'GET /catalog': [['anybody']],
  'GET /catalog/:country': [['anybody', () => ({ path: '/KR' })]],
  'GET /catalog/:country/:slug': [['anybody', () => ({ path: '/KR/sample' })]],
  'POST /catalog/reports': [['anybody', () => ({ body: { university: 'sample', part: 'price', text: 'Not this price' } })]],
  'GET /catalog/notify': [['students']],
  'PUT /catalog/notify/:country': [['students', () => ({ path: '/DE' })]],
  'DELETE /catalog/notify/:country': [['students', () => ({ path: '/DE' })]],

  'GET /profile': [['students']],
  'PATCH /profile': [['students', () => ({ body: { goals: { budget: 9000 } } })]],
  'POST /files': [['signedIn', () => SCAN]],
  'PUT /files/:id/:seq': [
    ['signedIn', async (me) => ({ path: `/${await file(me)}/0`, body: SCAN.body })],
    // Whoever looks after her does not write in what she is just sending.
    ['ours', async () => ({ path: `/${await file(owner)}/0`, body: SCAN.body, but: { other: 409, keeper: 409, colleague: 409, admin: 409 } })],
  ],
  'GET /documents': [['ours', () => ({ path: `?student=${owner.id}` })], ['students', () => ({ but: { keeper: 404, colleague: 404, admin: 404 } })]],
  'POST /documents': [['ours', async (me) => ({ body: { type: 'recommendation', student: owner.id, file: await file(me) } })]],
  'GET /documents/:id/file': [['ours', async () => ({ path: `/${await paper()}/file` })], ['ours', async () => ({ path: `/${await paper()}/file?download=1`, headers: { range: 'bytes=0-9' }, gets: 206 })]],
  'DELETE /documents/:id': [['ours', async () => ({ path: `/${await paper(keeper)}` })], ['ours', async () => ({ path: `/${await paper()}`, but: { keeper: 403, admin: 403 } })]],
  'POST /documents/:id/review': [['itsStaff', async () => ({ path: `/${await paper()}/review`, body: { status: 'verified' } })]],

  'GET /applications': [['students']],
  'GET /applications/needed': [['students']],
  'POST /applications': [['students', async (me) => {
    await sql('DELETE FROM applications WHERE user_id = ? AND user_id <> ?', me.id, owner.id);
    return { body: { university_id: uni, program_code: 'bachelor-en', term: '2027-09' }, ...(me === owner ? { gets: 'duplicate' } : {}) };
  }]],
  'GET /applications/:id': [['ours', () => ({ path: `/${sent}` })]],
  'PATCH /applications/:id': [['hers', async () => ({ path: `/${await application('draft')}`, body: { student_note: 'Maxfiy izoh' } })]],
  'DELETE /applications/:id': [['hers', async () => {
    const id = await application('submitted');
    await sql(`UPDATE applications SET status = 'draft', staff_id = NULL WHERE id = ?`, id);
    return { path: `/${id}` };
  }]],
  'POST /applications/:id/submit': [['hers', async () => ({ path: `/${await application('draft')}/submit`, body: {}, gets: 'blocked' })]],
  'POST /applications/:id/withdraw': [['hers', async () => ({ path: `/${await application('submitted')}/withdraw`, body: {} })]],
  'POST /applications/:id/offer': [['hers', async () => ({ path: `/${await application('accepted')}/offer`, body: { accept: false } })]],
  'POST /applications/:id/mark': [['hers', async () => ({ path: `/${await application('preparing')}/mark`, body: { from: 'preparing', to: 'sent' } })]],
  'POST /applications/:id/status': [['itsStaff', async () => ({ path: `/${await application('submitted')}/status`, body: { status: 'preparing' } })]],
  'PATCH /applications/:id/work': [['itsStaff', () => ({ path: `/${sent}/work`, body: { number: `A-${++n}` } })]],
  'POST /applications/:id/notes': [['itsStaff', () => ({ path: `/${sent}/notes`, body: { note: 'Seen' } })]],
  'POST /applications/:id/letters': [['itsStaff', async (me) => ({ path: `/${sent}/letters`, body: { subject: 'News', body: 'Read this.', file: await file(me) } })]],

  'GET /favorites': [['students']],
  'PUT /favorites/:id': [['students', () => ({ path: `/${uni}` })]],
  'DELETE /favorites/:id': [['students', () => ({ path: `/${uni}` })]],
  'GET /requests': [['students']],
  'POST /requests': [['students', () => ({ body: { name: `Wish ${++n}`, country: 'KR' } })]],
  'DELETE /requests/:id': [['hers', async () => ({ path: `/${await wish()}` })]],
  'GET /messages': [['ours', () => ({ path: `?student=${owner.id}` })], ['students', () => ({ but: { keeper: 400, colleague: 400, admin: 400 } })]],
  'POST /messages': [['ours', () => ({ body: { student_id: owner.id, body: 'Hello' } })]],
  'GET /letters': [['signedIn']],
  'POST /letters/:id/handled': [['itsStaff', async () => ({ path: `/${(await letter()).id}/handled` })]],
  'GET /letters/:id/files/:fileId': [['ours', async () => {
    const l = await letter();
    return { path: `/${l.id}/files/${l.file}` };
  }]],

  'GET /notifications': [['signedIn']],
  'GET /notifications/latest': [['signedIn']],
  'POST /notifications/read': [['signedIn', () => ({ body: { ids: [] } })]],
  'POST /push': [['signedIn', () => ({ body: { endpoint: 'https://fcm.googleapis.com/fcm/send/one' } })]],
  'DELETE /push': [['signedIn', () => ({ body: { endpoint: 'https://fcm.googleapis.com/fcm/send/one' } })]],
  'GET /pulse': [['signedIn']],

  'GET /staff/queue': [['staff', () => ({ path: '?filter=all' })], ['staff', () => ({ path: '?filter=all&q=karimova' })]],
  'GET /staff/dashboard': [['staff']],
  'GET /staff/people': [['staff']],
  'GET /staff/threads': [['staff']],
  'GET /staff/students': [['staff'], ['staff', () => ({ path: '?q=karimova' })]],
  'GET /staff/students/:id': [['itsStaff', () => ({ path: `/${owner.id}` })]],
  'PATCH /staff/students/:id': [['itsStaff', () => ({ path: `/${owner.id}`, body: { manager_id: keeper.id } })]],
  'PATCH /staff/students/:id/profile': [['itsStaff', () => ({ path: `/${owner.id}/profile`, body: { goals: { budget: 7000 } } })]],
  'GET /staff/requests': [['staff', async () => ({ path: `?status=${await wish() ? 'open' : ''}` }), { named: true }]],
  'POST /staff/requests/:id': [['staff', async () => ({ path: `/${await wish()}`, body: { status: 'declined', answer: 'Not yet' } })]],

  'GET /data': [['staff']],
  'GET /data/queue': [['staff']],
  'GET /data/log': [['staff']],
  'GET /data/reports': [['staff', async () => ({ path: await report() ? '' : '' }), { named: true }]],
  'POST /data/reports/:id': [['staff', async () => ({ path: `/${await report()}`, body: { state: 'right', answer: 'It is right.' } })]],
  'GET /data/countries/:code': [['staff', () => ({ path: '/KR' })]],
  'POST /data/countries': [['admin', () => ({ body: { code: 'LV', name_en: 'Latvia', name_uz: 'Latviya', name_ru: 'Латвия', currency: 'EUR', zone: 'Europe/Riga' } })]],
  'PATCH /data/countries/:code': [['admin', async () => ({ path: '/DE', body: { was: await wasOf('countries', 'code', 'DE'), wave: 2 } })]],
  'GET /data/institutions': [['staff', () => ({ path: '?country=KR' })]],
  'POST /data/institutions': [['staff', () => ({ body: { slug: `made-${++n}`, name: `Made ${n}`, country: 'KR', city: 'Seoul', type: 'university', website: 'https://made.example/' } })]],
  'GET /data/institutions/:id': [['staff', () => ({ path: `/${desk}` })]],
  'GET /data/institutions/:id/rows': [['staff', () => ({ path: `/${desk}/rows` })]],
  'GET /data/institutions/:id/file': [['staff', () => ({ path: `/${desk}/file` })]],
  'PATCH /data/institutions/:id': [['staff', async () => ({ path: `/${desk}`, body: { was: await wasOf('institutions', 'id', desk), city: `Seoul ${++n}` } })]],
  'POST /data/institutions/:id/state': [['admin', () => ({ path: `/${desk}/state`, body: { state: 'hidden' } })]],
  'DELETE /data/institutions/:id': [['admin', async () => ({ path: `/${(await brings(admin.c, draft(`gone-${++n}`))).id}` })]],
  'POST /data/import': [['staff', () => ({ body: { file: draft(`file-${++n}`), by: 'staff' } })]],
  'POST /data/sources': [['staff', () => ({ body: page(desk) })]],
  'PATCH /data/sources/:id': [['staff', async () => {
    const was = page(desk);
    return { path: `/${(await does(admin.c, 'POST', '/data/sources', was)).id}`, body: { was, title: 'Another title' } };
  }]],
  'DELETE /data/sources/:id': [['staff', async () => ({ path: `/${(await does(admin.c, 'POST', '/data/sources', page(desk))).id}`, body: {} })]],
  'POST /data/sources/:id/open': [['staff', async () => ({ path: `/${(await fact()).source}/open` })]],
  'POST /data/facts/:table': [['staff', async () => ({ path: '/scholarships', body: { parent: ofTable(await detailOf(admin.c, desk), 'programs')[0].id, row: { ...(await fact()).row, note: null } } })]],
  'PUT /data/facts/:table/:id': [['staff', async () => {
    const { fact: f, row, source } = await fact();
    return { path: `/scholarships/${f.id}`, body: { was: f.updated_at, row: { ...row, covers: 'full' }, source_id: source } };
  }]],
  'DELETE /data/facts/:table/:id': [['staff', async () => {
    const { fact: f } = await fact();
    return { path: `/scholarships/${f.id}`, body: { was: f.updated_at } };
  }]],
  'POST /data/confirm': [['staff', async () => ({ body: { facts: [ref((await fact()).fact)] } })]],
  'POST /data/outdate': [['staff', async () => ({ body: { facts: [ref((await fact()).fact)] } })]],

  'GET /admin/log': [['admin', () => ({ path: `?student=${owner.id}` })]],
  'GET /admin/team': [['admin']],
  'POST /admin/team': [['admin', () => ({ body: { name: 'New', email: `colleague-${++n}@example.com`, role: 'staff' } })]],
  'PATCH /admin/team/:id': [['admin', async (me, who) => ({ path: `/${who === 'admin' ? await passing('staff') : me.id}`, body: { role: 'admin' } })]],
  'POST /admin/reset-link/:id': [['admin', async (_, who) => ({ path: `/${who === 'admin' ? await passing() : owner.id}` })]],
  'POST /admin/students/:id/erase': [['admin', async (_, who) => {
    const id = who === 'admin' ? await passing() : owner.id;
    return { path: `/${id}/erase`, body: { confirm: await addressOf(id) } };
  }]],
  'GET /admin/settings': [['admin']],
  'PUT /admin/settings': [['admin', () => ({ body: { org: { phone: `+99871200${1000 + ++n}` } } })]],
  'GET /admin/connections': [['admin']],
  'POST /admin/mail-test': [['admin', () => ({ gets: 'mail_off' })]],
  'PUT /admin/connections/mail': [['admin', () => ({ body: { user: 'a@example.com', password: 'x' }, gets: 'invalid:gmail_password' })]],
  'PUT /admin/connections/google': [['admin', () => ({ body: { id: 'x', secret: 'y' }, gets: 'invalid:google_id' })]],
  'DELETE /admin/connections/mail': [['admin']],
  'DELETE /admin/connections/google': [['admin']],
};

// --- the walk ------------------------------------------------------------------------

const routes = [...new Set(app.routes.map((r) => `${r.method} ${r.path.slice('/api'.length).replace(/\{.*?\}/, '')}`))];

describe('the table', () => {
  it('names every route there is', () => {
    expect(Object.keys(DOORS).sort()).toEqual(routes.filter((r) => !r.startsWith('ALL ')).sort());
  });
  it('and nothing answers to every method', () => {
    // These only look at who is asking (or say what goes out with an answer); a route would have to stand in the table.
    expect(routes.filter((r) => r.startsWith('ALL ')).sort()).toEqual(
      ['', '/admin', '/auth', '/catalog/notify', '/data', '/favorites', '/profile', '/requests', '/staff', '/staff/requests'].map((p) => `ALL ${p}/*`),
    );
  });
});

describe.each(Object.entries(DOORS))('%s', (route, lines) => {
  const [method, address] = route.split(' ');
  const base = address.replace(/\/:.*$/, '');
  beforeEach(sessions);

  it.each(lines.map((l, i) => [i ? `${l[0]} (${i + 1})` : l[0], l] as const))('is for %s', async (_, [rule, make = PLAIN, more]) => {
    const made = new Map<number, Door>();
    for (const who of EVERYBODY) {
      // Looking changes nothing, nor does anybody who is turned away: there one thing to ask for is enough for several.
      const same = method === 'GET' ? 0 : RULES[rule][who] === IN ? -1 : whose(who).id;
      const door = made.get(same) ?? (await make(whose(who), who));
      if (same >= 0) made.set(same, door);
      const told = door.but?.[who] ?? RULES[rule][who];
      const r = await call(who, method, { ...door, path: base + (door.path ?? '') });
      const what = `${who}: ${r.status} ${r.text.slice(0, 200)}`;
      if (told === IN) {
        const { gets = 200 } = door;
        expect(typeof gets === 'number' ? r.status : r.error, what).toBe(gets);
      } else {
        // An error, nothing with it, and nothing done.
        expect(r.status, what).toBe(told);
        expect(r.text, what).toMatch(/^\{"error":"[\w:]+"\}$/);
        expect(r.written, what).toEqual([]);
      }
      // Whoever has nothing to do with her reads nothing of her, whatever they ask for.
      if (!['owner', 'phone', 'keeper', 'admin'].includes(who)) {
        expect(r.said, what).not.toMatch(WORDS);
        if (!(more?.named && who === 'colleague')) expect(r.said, what).not.toMatch(NAME);
      }
    }
  });

  it('is closed to pages of other sites', async () => {
    const [rule, make = PLAIN] = lines[0];
    const who = EVERYBODY.filter((x) => x !== 'phone' && RULES[rule][x] === IN).at(-1)!;
    const door = await make(whose(who), who);
    for (const origin of ['https://evil.example', 'null', 'https://apply.example.evil.example', 'https://apply.example:81']) {
      const r = await call(who, method, { ...door, path: base + (door.path ?? ''), headers: { ...door.headers, origin } });
      expect(r.headers.get('access-control-allow-origin'), origin).toBeNull();
      if (method !== 'GET') expect([r.status, r.error, r.written], origin).toEqual([403, 'forbidden', []]);
    }
  });
});

describe('a call without a session that counts', () => {
  it('is that of nobody at all', async () => {
    const told = async (who: Who) => JSON.parse((await call(who, 'GET', { path: '/auth/state' })).text);
    await sessions();
    const nobody = await told('nobody');
    expect(nobody.user).toBeNull();
    for (const who of ['ended', 'blocked', 'stolen'] as const) expect(await told(who), who).toEqual(nobody);
    expect((await told('phone')).user.id).toBe(owner.id);
  });
});

describe('a form', () => {
  /** An application of the other student, and `colleague` looks after him. */
  let his: number;
  beforeAll(async () => {
    await sql('DELETE FROM applications WHERE user_id = ?', other.id);
    his = (await does(other.c, 'POST', '/applications', { university_id: uni, program_code: 'bachelor-en', term: '2027-09' })).id;
    await sql(`UPDATE applications SET status = 'preparing', staff_id = ? WHERE id = ?`, colleague.id, his);
    await sql('UPDATE users SET manager_id = ? WHERE id = ?', colleague.id, other.id);
  });

  it('cannot name what belongs to somebody else', async () => {
    const [waiting, given, l] = [await file(owner), await paper(), await letter()];
    const hisLetter = (await does(colleague.c, 'POST', `/applications/${his}/letters`, { subject: 'His', body: 'His' })).id;
    const refused: [Person, string, string, object, number, string][] = [
      [other, 'POST', '/documents', { type: 'other', file: waiting }, 409, 'file_gone'],
      [other, 'POST', '/documents', { type: 'other', file: (await one('SELECT file_id FROM documents WHERE id = ?', given)).file_id }, 409, 'file_gone'],
      [other, 'POST', '/documents', { type: 'other', file: await file(other), replaces: given }, 404, 'not_found'],
      [other, 'POST', '/messages', { body: 'x', application_id: sent }, 404, 'not_found'],
      [colleague, 'POST', '/messages', { body: 'x', student_id: other.id, application_id: sent }, 404, 'not_found'],
      [colleague, 'POST', '/documents', { type: 'other', student: other.id, file: waiting }, 409, 'file_gone'],
      [colleague, 'POST', `/applications/${his}/letters`, { subject: 'x', file: waiting }, 409, 'file_gone'],
      [colleague, 'POST', `/applications/${his}/letters`, { subject: 'x', file: l.file }, 409, 'file_gone'],
      [colleague, 'POST', `/letters/${hisLetter}/handled`, { application_id: sent }, 404, 'not_found'],
      [colleague, 'PATCH', `/applications/${his}/work`, { staff_id: owner.id }, 400, 'invalid:staff_id'],
      [admin, 'PATCH', `/staff/students/${other.id}`, { manager_id: owner.id }, 400, 'invalid:manager_id'],
      // What our staff only prepare is not there for students, by whatever name they call it.
      [other, 'POST', '/applications', { university_id: desk, program_code: 'bachelor-en' }, 404, 'not_found'],
      [other, 'PUT', `/favorites/${desk}`, {}, 404, 'not_found'],
      [other, 'POST', '/catalog/reports', { university: 'desk', part: 'price', text: 'Not this price' }, 404, 'not_found'],
    ];
    for (const [who, method, path, body, status, error] of refused) expect([method, path, await who.c(method, path, body)]).toEqual([method, path, { status, body: { error } }]);
    // The file of one letter through the address of another.
    expect((await colleague.c.raw('GET', `/letters/${hisLetter}/files/${l.file}`)).status).toBe(404);
  });

  it('cannot touch the notices or the device of somebody else', async () => {
    const hers = (await one<{ id: number }>('SELECT id FROM notifications WHERE user_id = ? AND read_at IS NULL', owner.id))!.id;
    const endpoint = 'https://fcm.googleapis.com/fcm/send/hers';
    await does(owner.c, 'POST', '/push', { endpoint });
    await does(other.c, 'POST', '/notifications/read', { ids: [hers] });
    await does(other.c, 'DELETE', '/push', { endpoint });
    expect(await one('SELECT read_at FROM notifications WHERE id = ?', hers)).toEqual({ read_at: null });
    expect(await one('SELECT user_id FROM push_subs WHERE endpoint = ?', endpoint)).toEqual({ user_id: owner.id });
    expect((await does(other.c, 'GET', `/notifications?before=${hers}`)).notifications).toEqual([]);
  });

  it('cannot carry what only the server decides', async () => {
    const wishes = {
      id: 1, user_id: owner.id, author_id: admin.id, role: 'admin', active: 0, email: 'taken@example.com', email_verified: 1, verified: true, consent_version: 'x', manager_id: null, staff_id: null, inbox: 'x',
      status: 'accepted', state: 'fixed', answer: 'Yes', answered_by: 1, reviewed_by: 1, reviewed_at: '2026-01-01', uploaded_by: 1, staff: 1, public: 1, created_at: '2000-01-01', submitted_at: '2026-01-01', sent_at: '2026-01-01',
      decided_at: '2026-01-01', offer_until: '2030-01-01', app_number: 'x', uni: '{}', snapshot: 'x', needs: '[]', close_on: '2030-01-01', percent: 100, study: '{}', read_at: '2026-01-01',
    };
    const row = async (table: string, id: number) => (await one<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, id))!;
    /** What of a row is another after `work`. */
    const changes = async (table: string, id: number, work: () => Promise<unknown>) => {
      const before = await row(table, id);
      await work();
      return Object.fromEntries(Object.entries(await row(table, id)).filter(([k, v]) => v !== before[k] && k !== 'updated_at'));
    };
    // Whoever signs up is a student nobody knows yet.
    await does(client(), 'POST', '/auth/register', { ...wishes, email: 'wishes@example.com', password: 'yangi-parol-7', name: 'W', lang: 'en', consent: true });
    expect(await one('SELECT role, active, email_verified, manager_id FROM users WHERE email = ?', 'wishes@example.com')).toEqual({ role: 'student', active: 1, email_verified: 0, manager_id: null });

    expect(await changes('users', other.id, () => does(other.c, 'POST', '/auth/me', { ...wishes, lang: 'ru' }))).toEqual({ lang: 'ru' });
    expect(await changes('users', other.id, () => does(other.c, 'PATCH', '/profile', wishes))).toEqual({});
    expect(await changes('users', other.id, () => does(colleague.c, 'PATCH', `/staff/students/${other.id}/profile`, wishes))).toEqual({});
    expect(await changes('applications', his, () => does(colleague.c, 'PATCH', `/applications/${his}/work`, { ...wishes, staff_id: colleague.id, offer_until: null, number: 'A-7' }))).toEqual({ app_number: 'A-7' });

    await sql('DELETE FROM applications WHERE id = ?', his);
    his = (await does(other.c, 'POST', '/applications', { ...wishes, university_id: uni, program_code: 'bachelor-en', term: '2027-09' })).id;
    expect(await row('applications', his)).toMatchObject({ user_id: other.id, status: 'draft', staff_id: null, app_number: '', snapshot: null, needs: null, submitted_at: null, sent_at: null, decided_at: null, offer_until: null });
    expect(await changes('applications', his, () => does(other.c, 'PATCH', `/applications/${his}`, { ...wishes, student_note: 'Please' }))).toEqual({ student_note: 'Please' });
    await does(other.c, 'POST', `/applications/${his}/mark`, { ...wishes, offer_until: null, from: 'draft', to: 'sent' });
    expect(await row('applications', his)).toMatchObject({ user_id: other.id, status: 'sent', sent_at: expect.not.stringContaining('2026-01-01'), staff_id: colleague.id, app_number: '', submitted_at: null, decided_at: null, offer_until: null });

    const doc = (await does(other.c, 'POST', '/documents', { ...wishes, type: 'other', file: await file(other) })).id;
    expect(await row('documents', doc)).toMatchObject({ user_id: other.id, status: 'uploaded', reviewed_by: null, reviewed_at: null });
    const wished = (await does(other.c, 'POST', '/requests', { ...wishes, name: 'X' })).id;
    expect(await row('requests', wished)).toMatchObject({ user_id: other.id, status: 'open', answer: '', answered_by: null });
    const said = (await does(other.c, 'POST', '/messages', { ...wishes, body: 'x' })).id;
    expect(await row('messages', said)).toMatchObject({ student_id: other.id, author_id: other.id, staff: 0, read_at: null });
    await does(other.c, 'POST', '/catalog/reports', { ...wishes, university: 'sample', part: 'price', text: 'Not this price' });
    expect(await one('SELECT user_id, state, answer, answered_by FROM reports ORDER BY id DESC LIMIT 1')).toEqual({ user_id: other.id, state: 'open', answer: '', answered_by: null });
  });
});
