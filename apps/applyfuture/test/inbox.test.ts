import { Buffer } from 'node:buffer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBase64Url } from '../src/server/crypto';
import type { Bindings } from '../src/server/db';
import { fileRow, readFile } from '../src/server/files';
import { htmlText, onEmail, registrable, suggestStatus } from '../src/server/inbox';
import { lettersFor } from '../src/server/letters';
import { freeInbox } from '../src/server/people';
import { putSetting } from '../src/server/settings';
import { addUniversity, addUser, env, many, one, pdf, person, startDb, stopDb } from './helpers';

type Someone = Awaited<ReturnType<typeof person>>;
let admin: Someone, keeper: Someone, student: Someone;
/** The student's two applications, both at the university. */
let sejong: number, inha: number;

const ADDRESS = 'malika-karimova-7f3a9@xat.example.org';
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

beforeAll(async () => {
  await startDb({ INBOX_DOMAIN: 'xat.example.org' });
  admin = await person({ email: 'admin@example.com', role: 'admin' });
  keeper = await person({ email: 'keeper@example.com', role: 'staff' });
  student = await person({ email: 's1@example.com', name: 'Malika Karimova' });
  await sql('UPDATE users SET inbox = ? WHERE id = ?', ADDRESS.split('@')[0], student.id);
  sejong = await addApp(student.id, 'Sejong University', 'https://en.sejong.ac.kr/eng/index.do', { app_number: 'SJ-2027-0042' });
  inha = await addApp(student.id, 'Inha University', 'https://www.inha.ac.kr');
}, 60_000);
afterAll(() => stopDb());
beforeEach(async () => {
  for (const t of ['letters', 'files', 'events', 'notifications', 'attempts']) await sql(`DELETE FROM ${t}`);
});
afterEach(() => vi.unstubAllGlobals());

let n = 0;
async function addApp(user: number, name: string, website: string, o: { status?: string; app_number?: string; sent?: boolean } = {}) {
  const uni = await addUniversity({ slug: `uni-${++n}`, name, website });
  const res = await sql(
    `INSERT INTO applications (user_id, university_id, program_code, status, staff_id, uni, program, app_number, sent_at) VALUES (?, ?, 'x', ?, ?, ?, '{}', ?, ?)`,
    user, uni, o.status ?? 'sent', keeper.id, JSON.stringify({ name }), o.app_number ?? '', o.sent === false ? null : '2026-12-01 08:00:00',
  );
  return res.meta.last_row_id;
}

// --- building mails ------------------------------------------------------

interface Part {
  name?: string;
  type?: string;
  bytes: Uint8Array;
  /** A picture inside the text, like the logo in a signature. */
  inline?: boolean;
}
interface Mail {
  to?: string;
  from?: string;
  /** The address of the envelope, where failures are reported to. */
  bounce?: string;
  subject?: string;
  id?: string | null;
  text?: string;
  html?: string;
  files?: Part[];
  size?: number;
  raw?: string;
}
const b64 = (v: string | Uint8Array) => Buffer.from(v as Uint8Array).toString('base64').replace(/.{76}(?=.)/g, '$&\r\n');
let ids = 0;

/** A mail as Cloudflare hands it over, made from a raw MIME message. */
function mail(o: Mail) {
  const id = o.id === undefined ? `<${++ids}@mail.example.edu>` : o.id;
  const text = (type: string, s: string) => [`Content-Type: text/${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', b64(s)];
  const words = [...(o.text === undefined ? [] : [text('plain', o.text)]), ...(o.html === undefined ? [] : [text('html', o.html)])];
  const parts = [
    // The same letter in two forms, as every mail program sends it.
    ...(words.length === 2 ? [['Content-Type: multipart/alternative; boundary=FORMS', '', ...words.flatMap((w) => ['--FORMS', ...w]), '--FORMS--']] : words),
    ...(o.files ?? []).map((f) => [
      `Content-Type: ${f.type ?? 'application/pdf'}`,
      `Content-Disposition: ${f.inline ? 'inline' : 'attachment'}${f.name ? `; filename="${f.name}"` : ''}`,
      ...(f.inline ? ['Content-ID: <pic>'] : []),
      'Content-Transfer-Encoding: base64', '', b64(f.bytes),
    ]),
  ];
  const raw =
    o.raw ??
    [
      `From: ${o.from ?? 'Admission Office <admission@sejong.ac.kr>'}`,
      ...(o.subject === undefined ? [] : [`Subject: =?utf-8?B?${Buffer.from(o.subject).toString('base64')}?=`]),
      ...(id ? [`Message-ID: ${id}`] : []),
      'MIME-Version: 1.0',
      `Content-Type: multipart/${o.files?.some((f) => f.inline) ? 'related' : 'mixed'}; boundary=PART`,
      '',
      ...parts.flatMap((p) => ['--PART', ...p]),
      '--PART--', '',
    ].join('\r\n');
  const bytes = new TextEncoder().encode(raw);
  let refused: string | undefined;
  const message = {
    from: o.bounce ?? 'bounce@mailer.example.net',
    to: o.to ?? ADDRESS,
    headers: new Headers(id ? { 'message-id': id } : {}),
    raw: new Response(bytes).body!,
    rawSize: o.size ?? bytes.length,
    setReject: (reason: string) => void (refused = reason),
  } as unknown as ForwardableEmailMessage;
  return { message, refused: () => refused };
}
/** Delivers it; answers why it was refused, if it was. */
async function send(o: Mail, e: Bindings = env) {
  const m = mail(o);
  await onEmail(m.message, e);
  return m.refused();
}
const bytes = async (size?: number) => new Uint8Array(await pdf(size).arrayBuffer());
const PNG = (size: number) => {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
/** The application the only stored letter belongs to. */
const landed = async () => (await one('SELECT application_id FROM letters'))?.application_id;

// -------------------------------------------------------------------------

describe('incoming mail', () => {
  it("a mail to the student's address lands in the right application and suggests a status", async () => {
    const paper = await bytes(900);
    expect(
      await send({
        from: 'Admission Office <office@mail.example.com>', subject: 'Result of your application', id: '<77@mail.example.com>',
        text: 'Dear Malika,\r\n\r\nCongratulations! You have been admitted.\r\nApplication no. SJ-2027-0042', files: [{ name: 'Certificate of Admission.pdf', bytes: paper }],
      }),
    ).toBeUndefined();
    const [letter] = await lettersFor(env, sejong);
    expect(letter).toEqual({
      id: expect.any(Number), application_id: sejong, source: 'mail', from: 'Admission Office <office@mail.example.com>', subject: 'Result of your application',
      body: 'Dear Malika,\n\nCongratulations! You have been admitted.\nApplication no. SJ-2027-0042', suggested: 'accepted', handled: false, created_at: expect.any(String),
      files: [{ id: expect.any(Number), name: 'Certificate of Admission.pdf', mime: 'application/pdf', size: 900 }],
    });
    expect(await readFile(env, (await fileRow(env.DB, letter.files[0].id))!)).toEqual(paper);
    expect(await many('SELECT application_id, user_id, kind, note, public FROM events')).toEqual([{ application_id: sejong, user_id: null, kind: 'letter', note: 'Result of your application', public: 1 }]);
    const told = (await many('SELECT user_id, kind, params, link FROM notifications ORDER BY user_id DESC')).map((x) => ({ ...x, params: JSON.parse(x.params) }));
    expect(told).toEqual([
      { user_id: student.id, kind: 'letter', params: { uni: 'Sejong University', subject: 'Result of your application' }, link: `/apps/${sejong}` },
      { user_id: keeper.id, kind: 'new_letter', params: { student: 'Malika Karimova', subject: 'Result of your application' }, link: `/staff/queue/${sejong}` },
    ]);
    // Only a hint: the status itself is moved by our staff.
    expect(await one('SELECT status FROM applications WHERE id = ?', sejong)).toEqual({ status: 'sent' });
  });

  it('unknown addresses are refused', async () => {
    const gone = await addUser({ email: 'gone@example.com' });
    await sql(`UPDATE users SET inbox = 'gone-12345', active = 0 WHERE id = ?`, gone);
    for (const to of ['nobody@xat.example.org', 'gone-12345@xat.example.org', 'malika-karimova-7f3a9@other.example.org', 'malika-karimova-7f3a9', '@xat.example.org', '+x@xat.example.org']) {
      expect(await send({ to, text: 'x' }), to).toBeTruthy();
    }
    expect(await send({ text: 'x' }, { ...env, INBOX_DOMAIN: undefined })).toBeTruthy();
    expect(await many('SELECT 1 FROM letters')).toEqual([]);
  });

  it('capital letters and +tags in the address do not matter', async () => {
    expect(await send({ to: 'Malika-Karimova-7F3A9+sejong@Xat.Example.org', text: 'x' })).toBeUndefined();
    expect(await send({ text: 'x' }, { ...env, INBOX_DOMAIN: 'Xat.Example.org' })).toBeUndefined();
    expect(await many('SELECT user_id FROM letters')).toEqual([{ user_id: student.id }, { user_id: student.id }]);
  });

  it('refuses what is too big, what cannot be sealed and what cannot be read', async () => {
    expect(await send({ text: 'x', size: 20 * 1024 * 1024 + 1 })).toBeTruthy();
    expect(await send({ text: 'x' }, { ...env, FILE_KEY: undefined })).toBeTruthy();
    const deep = Array.from({ length: 400 }, (_, i) => `Content-Type: multipart/mixed; boundary=b${i}\r\n\r\n--b${i}`).join('\r\n');
    expect(await send({ raw: `From: a@example.edu\r\n${deep}` })).toBeTruthy();
    expect(await many('SELECT 1 FROM letters')).toEqual([]);
    expect(await send({ text: 'x', size: 20 * 1024 * 1024 })).toBeUndefined();
  });

  it('the same mail is stored once for a student', async () => {
    const twice = { id: '<same@example.edu>', text: 'x', files: [{ name: 'a.pdf', bytes: await bytes() }] };
    expect(await send(twice)).toBeUndefined();
    const again = mail(twice);
    await onEmail(again.message, env);
    expect(again.refused()).toBeUndefined();
    // It costs nothing either: the mail is not even read.
    expect(again.message.raw.locked).toBe(false);
    expect(await one('SELECT (SELECT count(*) FROM letters) AS letters, (SELECT count(*) FROM files) AS files, (SELECT count(*) FROM notifications) AS notices')).toEqual({ letters: 1, files: 1, notices: 2 });
    const second = await addUser({ email: 's3@example.com' });
    await sql(`UPDATE users SET inbox = 'second-11111' WHERE id = ?`, second);
    await send({ ...twice, to: 'second-11111@xat.example.org' });
    // Without a number of their own, mails are not taken for one another.
    for (let i = 0; i < 2; i++) await send({ id: null, text: 'x' });
    expect(await one('SELECT count(*) AS n FROM letters')).toEqual({ n: 4 });
  });

  it('when the database fails nothing is left, the sender hears "later" and the next try gets through', async () => {
    const again = { id: '<retry@example.edu>', text: 'x', files: [{ name: 'a.pdf', bytes: await bytes() }] };
    // For a moment only: that must not cost the letter its files either.
    let moment = true;
    const fails = (list: D1PreparedStatement[]) => moment && list.length > 2 && !(moment = false);
    const down = new Proxy(env.DB, {
      get: (t, k) => (k === 'batch' ? (list: D1PreparedStatement[]) => (fails(list) ? Promise.reject(new Error('down')) : t.batch(list)) : (t[k as 'prepare'] as Function).bind(t)),
    });
    const m = mail(again);
    await expect(onEmail(m.message, { ...env, DB: down })).rejects.toThrow('down');
    // A refusal would send the letter back to the university for good.
    expect(m.refused()).toBeUndefined();
    expect(await one('SELECT (SELECT count(*) FROM letters) AS letters, (SELECT count(*) FROM files) AS files')).toEqual({ letters: 0, files: 0 });
    expect(await send(again)).toBeUndefined();
    expect(await landed()).toBe(sejong);
  });

  it('tells by mail when the address of the site is known; trouble with that does not lose the letter', async () => {
    const mails: { to: string[]; html: string }[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
    const e = { ...env, RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' };
    await send({ text: 'x' }, e);
    expect(mails).toEqual([]);
    await putSetting(env.DB, 'origin', 'https://apply.example');
    try {
      await send({ text: 'y' }, e);
      expect(mails.map((x) => x.to[0]).sort()).toEqual(['keeper@example.com', 'keeper@example.com', 's1@example.com', 's1@example.com']);
      expect(mails[0].html).toContain(`https://apply.example/apps/${sejong}`);
      const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken = new Proxy(env.DB, {
        get: (t, k) => (k === 'prepare' ? (q: string) => { if (q.includes('mail_tries + 1')) throw new Error('down'); return t.prepare(q); } : (t[k as 'batch'] as Function).bind(t)),
      });
      expect(await send({ text: 'z' }, { ...e, DB: broken })).toBeUndefined();
      expect(quiet).toHaveBeenCalled();
      quiet.mockRestore();
      expect(await one('SELECT count(*) AS n FROM letters')).toEqual({ n: 3 });
    } finally {
      await sql(`DELETE FROM settings WHERE key = 'origin'`);
    }
  });

  it('wakes the phones of the student and of whoever keeps the application, and nobody else', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const e = { ...env, VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d! };
    const woken: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (woken.push(url.split('/').pop()!), new Response(null, { status: 201 })));
    for (const [name, p] of Object.entries({ admin, keeper, student })) await sql('INSERT INTO push_subs (endpoint, user_id) VALUES (?, ?)', `https://fcm.googleapis.com/fcm/send/${name}`, p.id);
    await send({ text: 'x' }, e);
    expect(woken.sort()).toEqual(['keeper', 'student']);
    await sql('DELETE FROM push_subs');
  });

  it('our own mails are refused: an account whose address is its own inbox would write to itself for ever', async () => {
    const e = { ...env, RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <Xabar@example.org>' };
    expect(await send({ from: 'ApplyFuture <xabar@example.org>', text: 'x' }, e)).toBeTruthy();
    expect(await send({ from: 'bar@example.org', text: 'x' }, e)).toBeUndefined();
    expect(await one('SELECT count(*) AS n FROM letters')).toEqual({ n: 1 });
  });

  it('a flood to one address is put off, not refused, and does not hold up the others', async () => {
    const second = await addUser({ email: 's4@example.com' });
    await sql(`UPDATE users SET inbox = 'second-22222' WHERE id = ?`, second);
    expect(await send({ text: 'x' })).toBeUndefined();
    expect(await one(`SELECT n, round((julianday(until) - julianday('now')) * 24) AS hours FROM attempts`)).toEqual({ n: 1, hours: 24 });
    await sql('UPDATE attempts SET n = 39');
    expect(await send({ text: 'the 40th' })).toBeUndefined();
    const real = mail({ id: '<real@example.edu>', text: 'x' });
    // A letter that matters may be among them: its sender hears "later" and tries again.
    await expect(onEmail(real.message, env)).rejects.toThrow();
    expect(real.refused()).toBeUndefined();
    expect(await one('SELECT count(*) AS n FROM letters')).toEqual({ n: 2 });
    expect(await send({ to: 'second-22222@xat.example.org', text: 'x' })).toBeUndefined();
    await sql(`UPDATE attempts SET until = datetime('now', '-1 minute')`);
    expect(await send({ id: '<real@example.edu>', text: 'x' })).toBeUndefined();
    expect(await one('SELECT count(*) AS n FROM letters')).toEqual({ n: 4 });
  });

  it('the largest letter stays within the 50 queries that one run may make', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const PART = 512 * 1024;
    let queries = 0;
    // A batch counts as one.
    const DB = new Proxy(env.DB, {
      get: (t, k) => (k === 'prepare' ? (q: string) => (queries++, t.prepare(q)) : (list: D1PreparedStatement[]) => ((queries -= list.length - 1), t.batch(list))),
    });
    const e = {
      ...env, DB, RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>',
      VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
    };
    // Mails wait for others too, and the phone of the student is gone.
    for (let i = 0; i < 9; i++) await sql(`INSERT INTO notifications (user_id, kind, params, mail, mail_next) VALUES (?, 'note', '{"uni":"x","note":"x"}', 1, '2026-01-01 00:00:00')`, keeper.id);
    await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/fcm/send/gone', ?)`, student.id);
    vi.stubGlobal('fetch', async (url: string) => (url.includes('resend') ? Response.json({ id: '1' }) : new Response(null, { status: 410 })));
    await putSetting(env.DB, 'origin', 'https://apply.example');
    try {
      const sizes = [4 * PART + 1000, 4 * PART + 1000, 4 * PART + 1000, 4 * PART + 1000, 4 * PART - 4000];
      await send({ text: 'x', files: await Promise.all(sizes.map(async (size, i) => ({ name: `${i}.pdf`, bytes: await bytes(size) }))) }, e);
      expect(await one('SELECT count(*) AS n FROM file_parts')).toEqual({ n: 24 });
      expect(await one('SELECT count(*) AS n FROM notifications WHERE mail = 2')).toEqual({ n: 5 });
      expect(await many('SELECT 1 FROM push_subs')).toEqual([]);
      expect(queries).toBeLessThanOrEqual(50);
    } finally {
      await sql(`DELETE FROM settings WHERE key = 'origin'`);
    }
  });

  it('the address of the sender cannot be hidden behind a long name', async () => {
    await send({ from: `"Sejong University ${'.'.repeat(600)}" <someone@example.com>`, text: 'x' });
    expect((await one('SELECT sender FROM letters')).sender).toMatch(/^Sejong University \.+ <someone@example\.com>$/);
  });

  it('a mail without a subject or without words still says something', async () => {
    await send({ text: 'Dear applicant, the dormitory opens on 25 February.' });
    await send({ from: 'office@sejong.ac.kr', files: [{ name: 'a.pdf', bytes: await bytes() }] });
    expect((await many('SELECT subject, sender FROM letters ORDER BY id')).map((x) => [x.subject, x.sender])).toEqual([
      ['Dear applicant, the dormitory opens on 25 February.', 'Admission Office <admission@sejong.ac.kr>'],
      ['office@sejong.ac.kr', 'office@sejong.ac.kr'],
    ]);
  });
});

describe('which application', () => {
  it('its number in the subject or the text decides, whoever the sender is', async () => {
    for (const o of [{ subject: 'Your application sj-2027-0042', text: 'x' }, { subject: 'Hello', text: '접수번호 SJ-2027-0042은 처리되었습니다.' }]) {
      await sql('DELETE FROM letters');
      await send({ from: 'x@inha.ac.kr', ...o });
      expect(await landed()).toBe(sejong);
    }
    // Part of a longer number is another number.
    await sql('DELETE FROM letters');
    await send({ from: 'x@inha.ac.kr', text: 'No. SJ-2027-00421' });
    expect(await landed()).toBe(inha);
    await sql('DELETE FROM letters');
    await send({ from: 'x@inha.ac.kr', text: 'Not SJ-2027-00421 but SJ-2027-0042' });
    expect(await landed()).toBe(sejong);
    // A short one stands in many letters by chance.
    await sql(`UPDATE applications SET app_number = '12' WHERE id = ?`, sejong);
    try {
      await sql('DELETE FROM letters');
      await send({ from: 'x@inha.ac.kr', text: 'The interview is on 12 January.' });
      expect(await landed()).toBe(inha);
    } finally {
      await sql(`UPDATE applications SET app_number = 'SJ-2027-0042' WHERE id = ?`, sejong);
    }
    // Two universities that count alike: the sender tells them apart, and a stranger does not.
    await sql(`UPDATE applications SET app_number = 'SJ-2027-0042' WHERE id = ?`, inha);
    try {
      for (const [from, app] of [['x@inha.ac.kr', inha], ['x@sejong.ac.kr', sejong], ['x@portal.example', null]] as const) {
        await sql('DELETE FROM letters');
        await send({ from, text: 'Your number is SJ-2027-0042' });
        expect(await landed(), from).toBe(app);
      }
    } finally {
      await sql(`UPDATE applications SET app_number = '' WHERE id = ?`, inha);
    }
  });

  it('else the domain of the sender', async () => {
    for (const [from, app] of [['a@grad.sejong.ac.kr', sejong], ['a@SEJONG.ac.kr', sejong], ['Office <a@inha.ac.kr>', inha]] as const) {
      await sql('DELETE FROM letters');
      await send({ from, text: 'x' });
      expect(await landed(), from).toBe(app);
    }
    // Sent through a portal that writes in the name of the university.
    await sql('DELETE FROM letters');
    await send({ from: 'noreply@portal.example', bounce: 'b1@mail.inha.ac.kr', text: 'x' });
    expect(await landed()).toBe(inha);
    // Two applications are at universities and nothing tells which one is meant.
    for (const from of ['a@gachon.ac.kr', 'a@notsejong.ac.kr', 'a@ac.kr', 'nobody']) {
      await sql('DELETE FROM letters');
      await send({ from, text: 'x' });
      expect(await landed(), from).toBeNull();
    }
  });

  it('a letter nobody can place waits with the student: the manager or the admins hear of it', async () => {
    await send({ from: 'a@example.com', subject: 'Hello', text: 'x' });
    const told = (await many('SELECT user_id, kind, params, link FROM notifications ORDER BY user_id DESC')).map((x) => ({ ...x, params: JSON.parse(x.params) }));
    expect(told).toEqual([
      { user_id: student.id, kind: 'letter', params: { uni: '', subject: 'a@example.com: Hello' }, link: '/apps' },
      { user_id: admin.id, kind: 'new_letter', params: { student: 'Malika Karimova', subject: 'Hello' }, link: `/staff/students/${student.id}` },
    ]);
    expect(await many('SELECT 1 FROM events')).toEqual([]);
  });

  it('else the only one that is at a university', async () => {
    const at = async (...apps: Parameters<typeof addApp>[3][]) => {
      const id = await addUser({ email: `at${++n}@example.com` });
      await sql('UPDATE users SET inbox = ? WHERE id = ?', `at-${n}`, id);
      const to = `at-${n}@xat.example.org`;
      const made: number[] = [];
      for (const a of apps) made.push(await addApp(id, 'Tartu', 'https://ut.ee', a));
      const letter = async (from = 'a@example.com') => {
        await sql('DELETE FROM letters');
        await send({ to, from, text: 'x' });
        return landed();
      };
      return { made, letter };
    };
    const one = await at({ status: 'draft', sent: false }, { status: 'review' }, { status: 'rejected' });
    expect(await one.letter()).toBe(one.made[1]);
    for (const [list, sent, there] of [
      [['sent', 'mailed', 'review', 'interview', 'waitlist', 'accepted', 'enrolled'], true, true],
      // Sent back for a paper after it had been at the university.
      [['fix', 'preparing'], true, true],
      [['draft', 'submitted', 'fix', 'preparing'], false, false],
      [['declined', 'rejected', 'withdrawn'], true, false],
    ] as const) {
      for (const status of list) {
        const x = await at({ status, sent });
        expect(await x.letter(), `${status} ${sent}`).toBe(there ? x.made[0] : null);
      }
    }
    // Two programmes of the same university: the one that is there; if both are, nobody knows.
    const same = await at({ status: 'draft', sent: false }, { status: 'mailed' });
    expect(await same.letter('a@ut.ee')).toBe(same.made[1]);
    const both = await at({ status: 'sent' }, { status: 'interview' });
    expect(await both.letter('a@ut.ee')).toBeNull();
    // A draft at the sender's own university is nearer than an application elsewhere.
    const draft = await at({ status: 'draft', sent: false });
    expect(await draft.letter('a@ut.ee')).toBe(draft.made[0]);
    expect(await draft.letter()).toBeNull();
  });

  it('a stranger does not speak for the university: the title of the notice is the address of the sender', async () => {
    const id = await addUser({ email: `fee${++n}@example.com` });
    await sql('UPDATE users SET inbox = ? WHERE id = ?', `fee-${n}`, id);
    const to = `fee-${n}@xat.example.org`;
    const app = await addApp(id, 'Tartu', 'https://ut.ee', { app_number: 'UT-55-2027' });
    const title = async (o: Mail) => {
      for (const t of ['letters', 'notifications']) await sql(`DELETE FROM ${t}`);
      await send({ to, subject: 'Pay the fee', text: 'x', ...o });
      const note = await one(`SELECT params, link FROM notifications WHERE kind = 'letter'`);
      return { ...JSON.parse(note.params), link: note.link };
    };
    expect(await title({ from: 'Tartu <fee@example.com>' })).toEqual({ uni: '', subject: 'fee@example.com: Pay the fee', link: `/apps/${app}` });
    expect(await title({ from: 'office@ut.ee' })).toEqual({ uni: 'Tartu', subject: 'Pay the fee', link: `/apps/${app}` });
    expect(await title({ from: 'a@example.com', text: 'Your application UT-55-2027 has arrived' })).toMatchObject({ uni: 'Tartu' });
  });

  it('compares the parts of a domain that belong to one owner', () => {
    for (const [host, owner] of [
      ['grad.sejong.ac.kr', 'sejong.ac.kr'], ['sejong.ac.kr', 'sejong.ac.kr'], ['www.tum.de', 'tum.de'], ['mail.zv.tum.de', 'tum.de'], ['edu.unideb.hu', 'unideb.hu'],
      ['admissions.gre.ac.uk', 'gre.ac.uk'], ['apply.pw.edu.pl', 'pw.edu.pl'], ['www.lu.lv', 'lu.lv'], ['asu.edu', 'asu.edu'], ['constructor.university', 'constructor.university'], ['', ''],
    ]) {
      expect(registrable(host), host).toBe(owner);
    }
  });
});

describe('attachments', () => {
  const body = async () => (await lettersFor(env, sejong))[0].body;
  const names = async () => (await lettersFor(env, sejong))[0].files.map((f) => f.name);

  it('keeps PDFs and pictures by what they are; the others are named in the last line', async () => {
    await send({
      text: 'See the files.',
      files: [
        { name: 'invoice.pdf', bytes: await bytes() }, { name: 'scan.dat', type: 'application/octet-stream', bytes: PNG(400) },
        { name: 'form.docx', type: 'application/zip', bytes: new TextEncoder().encode('PK..') }, { name: 'fake.pdf', bytes: new TextEncoder().encode('no pdf') }, { name: 'empty.pdf', bytes: new Uint8Array() },
      ],
    });
    expect(await names()).toEqual(['invoice.pdf', 'scan.dat.png']);
    const [words, , last] = (await body()).split('\n');
    expect(words).toBe('See the files.');
    expect(last).toMatch(/: form\.docx, fake\.pdf, empty\.pdf$/);
  });

  it('that line stays short, and the signature of a mail program is no paper', async () => {
    const junk = { bytes: new TextEncoder().encode('PK') };
    const files = [{ name: 'smime.p7s', type: 'application/pkcs7-signature', ...junk }, { name: 'a'.repeat(300), ...junk }, { type: 'application/zip', ...junk }, ...Array.from({ length: 25 }, (_, i) => ({ name: `${i}.docx`, ...junk }))];
    await send({ text: 'x', files });
    expect((await body()).split(': ')[1].split(', ')).toEqual(['a'.repeat(100), 'application/zip', ...Array.from({ length: 18 }, (_, i) => `${i}.docx`)]);
  });

  it('that line is written in the language of the student', async () => {
    const line = async (lang: string) => {
      await sql('UPDATE users SET lang = ? WHERE id = ?', lang, student.id);
      await sql('DELETE FROM letters');
      await send({ text: '', files: [{ name: 'a.docx', bytes: new TextEncoder().encode('PK') }] });
      return body();
    };
    const lines = [await line('ru'), await line('en'), await line('uz')];
    expect(new Set(lines).size).toBe(3);
    expect(lines[0]).toMatch(/[а-я].*: a\.docx$/);
    expect(lines.join()).not.toContain("'");
  });

  it('at most five, and no more together than one mail can store', async () => {
    await send({ text: 'x', files: await Promise.all([1, 2, 3, 4, 5, 6, 7].map(async (i) => ({ name: `${i}.pdf`, bytes: await bytes() }))) });
    expect(await names()).toEqual(['1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf']);
    expect(await body()).toMatch(/: 6\.pdf, 7\.pdf$/);
    await sql('DELETE FROM letters');
    const MB = 1024 * 1024;
    await send({ text: 'x', files: [{ name: 'huge.pdf', bytes: await bytes(10 * MB + 1) }, { name: 'big.pdf', bytes: await bytes(3 * MB) }] });
    expect(await names()).toEqual(['big.pdf']);
    expect(await body()).toMatch(/: huge\.pdf$/);
    await sql('DELETE FROM letters');
    await send({ text: 'x', files: [{ name: 'a.pdf', bytes: await bytes(6 * MB) }, { name: 'b.pdf', bytes: await bytes(6 * MB) }, { name: 'c.pdf', bytes: await bytes(MB) }] });
    expect(await names()).toEqual(['a.pdf', 'c.pdf']);
    expect(await body()).toMatch(/: b\.pdf$/);
  });

  it('take at most 40 MB of the place a student has; the words arrive all the same', async () => {
    const MB = 1024 * 1024;
    const has = (size: number, by: number | null) => sql(`INSERT INTO files (user_id, name, mime, size, parts, uploaded_by) VALUES (?, 'x.pdf', 'application/pdf', ?, 1, ?)`, student.id, size, by);
    await has(40 * MB - 1000, null);
    // What the student or our staff put in is counted elsewhere, and what others got is theirs.
    await has(70 * MB, student.id);
    await has(70 * MB, keeper.id);
    await sql(`INSERT INTO files (user_id, name, mime, size, parts) VALUES (?, 'x.pdf', 'application/pdf', ?, 1)`, (await person({ email: 's5@example.com' })).id, 40 * MB);
    await send({ text: 'Dear Malika', files: [{ name: 'large.pdf', bytes: await bytes(1001) }, { name: 'small.pdf', bytes: await bytes(1000) }] });
    expect(await names()).toEqual(['small.pdf']);
    expect(await body()).toMatch(/^Dear Malika\n\n.*40 MB.*: large\.pdf$/);
  });

  it('are kept only for who has handed an application in', async () => {
    const id = await addUser({ email: `early${++n}@example.com` });
    const to = `early-${n}@xat.example.org`;
    await sql('UPDATE users SET inbox = ? WHERE id = ?', to.split('@')[0], id);
    const draft = await addApp(id, 'Tartu', 'https://ut.ee', { status: 'draft', sent: false });
    const letter = async () => {
      await sql('DELETE FROM letters');
      await send({ to, from: 'office@ut.ee', text: 'Hello', files: [{ name: 'a.pdf', bytes: await bytes() }] });
      const [l] = await lettersFor(env, draft);
      return { files: l.files.map((f) => f.name), body: l.body };
    };
    expect(await letter()).toEqual({ files: [], body: expect.stringMatching(/^Hello\n\n.*: a\.pdf$/) });
    await sql(`UPDATE applications SET status = 'submitted' WHERE id = ?`, draft);
    expect(await letter()).toEqual({ files: ['a.pdf'], body: 'Hello' });
  });

  it('a long letter gives way to that line and does not end in half a sign', async () => {
    for (const name of ['a.docx', 'ab.docx']) {
      await sql('DELETE FROM letters');
      await send({ text: '\u{1f642}'.repeat(10_001), files: [{ name, bytes: new TextEncoder().encode('PK') }] });
      expect(await body()).toMatch(new RegExp(`^(\u{1f642}){9000,}\n\n.*: ${name}$`, 'u'));
    }
  });

  it('when the database takes no more files the words arrive all the same', async () => {
    const file = { name: 'offer.pdf', bytes: await bytes() };
    const full = new Proxy(env.DB, {
      get: (t, k) =>
        k === 'prepare'
          ? (q: string) =>
              q.startsWith('INSERT INTO files')
                ? { bind: (...p: unknown[]) => ({ run: async () => t.prepare(q).bind(...p).run().then((r) => ({ ...r, meta: { ...r.meta, size_after: 421 * 1024 * 1024 } })) }) }
                : t.prepare(q)
          : (t[k as 'batch'] as Function).bind(t),
    });
    expect(await send({ text: 'You are admitted.', files: [file] }, { ...env, DB: full })).toBeUndefined();
    expect(await body()).toMatch(/^You are admitted\.\n\n.*: offer\.pdf$/);
    expect(await one('SELECT suggested, (SELECT count(*) FROM files) AS files, (SELECT count(*) FROM letters) AS letters FROM letters')).toEqual({ suggested: 'accepted', files: 0, letters: 1 });
  });

  it('a small picture inside the text is decoration, a large one may be the letter itself', async () => {
    const files = [{ name: 'logo.png', type: 'image/png', bytes: PNG(5000), inline: true }, { name: 'letter.png', type: 'image/png', bytes: PNG(90_000), inline: true }, { name: 'a.pdf', bytes: await bytes() }];
    await send({ html: '<p>Hello</p><img src="cid:pic">', files });
    expect(await names()).toEqual(['a.pdf', 'letter.png']);
    expect(await body()).toBe('Hello');
  });
});

describe('html made into plain text', () => {
  it('has no tags and keeps readable lines and links', async () => {
    const html = `<!DOCTYPE html><html><head><title>Letter</title><style>p > a { color: red }</style></head><body>
      <!-- hidden <b>note</b> --><script>if (1 < 2) alert("<p>x</p>")</script>
      <h1>Admission&nbsp;result</h1>
      <p>Dear Malika,<br>you are <b>admitted</b> &amp; welcome: 5 &lt; 6.</p>
      <table><tr><td>Name</td><td>Malika</td></tr><tr><td>Program</td><td>Business</td></tr></table>
      <ul><li>Passport</li><li>Photo, 3&#215;4&#x20;cm</li></ul>
      <p title="a > b">See <a href="https://sejong.ac.kr/result?id=1&amp;x=2">your page</a> or <a href='https://sejong.ac.kr/'>sejong.ac.kr</a>.</p>
      <div>Studierendenb&uuml;ro</div></body></html>`;
    expect(htmlText(html)).toBe(
      'Admission result\n\nDear Malika,\nyou are admitted & welcome: 5 < 6.\n\nName Malika\nProgram Business\n\n- Passport\n- Photo, 3×4 cm\n\nSee your page (https://sejong.ac.kr/result?id=1&x=2) or sejong.ac.kr.\n\nStudierendenbüro',
    );
    await send({ html });
    expect((await lettersFor(env, sejong))[0].body).toMatch(/^Admission result\n\nDear Malika,/);
  });

  it('piles up no empty lines, bullets or blanks', () => {
    expect(htmlText('<ul><li><p>One</p></li><li></li><li><p>Two</p></li></ul>')).toBe('- One\n\n- Two');
    expect(htmlText('<table><tr><td><table><tr><td> </td></tr></table></td></tr><tr><td><br><br><br><br>Text</td></tr></table>')).toBe('Text');
    expect(htmlText('One<br><br><br><br>two<b> </b> <i> </i>three')).toBe('One\n\ntwo three');
    // What mailers pad the preview of a letter with.
    expect(htmlText(`<div>${'&#847;&zwnj;&nbsp;&#8203; '.repeat(50)}</div><p>Dear Malika</p>`)).toBe('Dear Malika');
  });

  it('keeps the lines of text that is already laid out', () => {
    expect(htmlText('<p>Result:</p><pre>Name:   Malika\nTerm:   2027-03\n\nWelcome</pre>End\nof letter')).toBe('Result:\n\nName: Malika\nTerm: 2027-03\n\nWelcome\n\nEnd of letter');
  });

  it('takes the plain part when there is one', async () => {
    await send({ text: 'plain words', html: '<p>marked words</p>' });
    expect((await lettersFor(env, sejong))[0].body).toBe('plain words');
    await sql('DELETE FROM letters');
    await send({ text: ' \n ', html: '<p>marked words</p>' });
    expect((await lettersFor(env, sejong))[0].body).toBe('marked words');
  });

  it('a plain part that only asks for another program does not hide the letter', async () => {
    await send({ text: 'To view this message, please use a mail program that can show HTML.', html: `<p>Dear Malika,</p><p>You have been admitted to our university.</p><p>${'The dormitory opens in February. '.repeat(5)}</p>` });
    expect(await lettersFor(env, sejong)).toMatchObject([{ body: expect.stringMatching(/^Dear Malika,\n\nYou have been admitted/), suggested: 'accepted' }]);
  });

  it('is at most 20 000 characters and does not choke on nonsense', () => {
    expect(htmlText(`<p>${'word '.repeat(10_000)}</p>`).length).toBeLessThanOrEqual(20_000);
    for (const [bad, out] of [['a < b', 'a < b'], ['<p>x', 'x'], ['x <a href="', 'x'], ['<script>x', ''], ['<!-- x', ''], ['&bogus; &#0; &#x110000;', '&bogus;'], ['<a href="javascript:alert(1)">go</a>', 'go'], ['', '']]) {
      expect(htmlText(bad), bad).toBe(out);
    }
    // Made to be slow: each of these would take minutes if every start were followed to the end.
    const started = performance.now();
    for (const piece of ['<a href="', '<', '<!--', '<p ', '&#', '<style>', "<a x='", '<a href="x">', '\n ', '&nbsp;', '<b> ', '<a href="https://x.y">z</a>']) htmlText(piece.repeat(100_000));
    for (const piece of ['a="b" ', "a='>' ", 'a = ', '" ']) htmlText(`<p ${piece.repeat(400_000)}>`);
    expect(performance.now() - started).toBeLessThan(4000);
  });
});

describe('what a letter seems to say', () => {
  const says = (list: [string, string | null][]) => {
    for (const [words, status] of list) {
      expect(suggestStatus('', words), words).toBe(status);
      expect(suggestStatus(words, 'Dear applicant,'), `subject: ${words}`).toBe(status);
    }
  };

  it('in English', () =>
    says([
      ['Congratulations! We look forward to meeting you.', 'accepted'],
      ['You have been admitted to Sejong University.', 'accepted'],
      ['We are pleased to offer you admission for the fall term.', 'accepted'],
      ['We are happy to tell you that you have been accepted.', 'accepted'],
      ['Your application has been rejected.', 'rejected'],
      ['You have not been accepted this time.', 'rejected'],
      ['Copies of the diploma are not accepted.', null],
      ['We regret to inform you that there is no place for you.', 'rejected'],
      ['Your application was unsuccessful.', 'rejected'],
      ['Unfortunately, all places are taken.', 'rejected'],
      ['You were not admitted to the programme.', 'rejected'],
      ['We are unable to offer you admission this year.', 'rejected'],
      ['You are invited to an online interview on 10 January.', 'interview'],
      ['Please send the additional documents by Friday.', 'fix'],
      ['The following documents are missing: transcript.', 'fix'],
      ['Your file has missing documents.', 'fix'],
      ['You have been placed on the waiting list.', 'waitlist'],
      ['You are currently waitlisted.', 'waitlist'],
      ['You are on the wait list.', 'waitlist'],
      ['We have received your application.', 'review'],
      ['Your application has been received.', 'review'],
      ['Your application is under review.', 'review'],
      ['The spring festival starts on Monday.', null],
      ['', null],
    ]));

  it('in Korean, where 불합격 and 예비합격 are no 합격', () =>
    says([
      ['귀하는 2027학년도 외국인 신입생 전형에 합격하였음을 알려드립니다.', 'accepted'],
      ['최종합격자로 선정되셨습니다.', 'accepted'],
      ['합격을 축하드립니다.', 'accepted'],
      ['불합격하셨습니다.', 'rejected'],
      ['불 합격 통보', 'rejected'],
      ['귀하는 합격하지 못하였음을 알려드립니다.', 'rejected'],
      ['유감스럽게도 귀하를 선발하지 못했습니다.', 'rejected'],
      ['안타깝게도 좋은 소식을 전하지 못합니다.', 'rejected'],
      ['예비합격 3번입니다.', 'waitlist'],
      ['예비번호 12번', 'waitlist'],
      ['면접 일정을 안내드립니다.', 'interview'],
      ['제출하신 서류의 보완이 필요합니다.', 'fix'],
      ['추가 서류를 제출해 주시기 바랍니다.', 'fix'],
      ['서류 미비로 연락드립니다.', 'fix'],
      ['원서가 정상적으로 접수되었습니다.', 'review'],
      ['접수번호: 20270123', null],
      ['합격자 발표일은 2027년 1월 20일입니다.', null],
      ['합격 여부는 홈페이지에서 확인하십시오.', null],
    ]));

  it('contradicting hints say nothing; that the application arrived contradicts nothing', () =>
    says([
      ['You are admitted. Unfortunately the dormitory is full.', null],
      ['Congratulations! Your interview is on Monday.', null],
      ['합격을 축하드립니다. 추가 서류를 제출하십시오.', null],
      ['We have received your application. The following documents are missing: transcript.', 'fix'],
      ['원서가 접수되었습니다. 면접 일정을 안내드립니다.', 'interview'],
      // This is how portals greet everybody who has pressed "submit".
      ['Congratulations! We have received your application.', null],
    ]));

  it('what may happen has not happened', () =>
    says([
      ['If you are admitted, you will get a letter.', null],
      ['We have received your application. We will write if additional documents are needed.', 'review'],
      ['You will hear soon whether you have been admitted.', null],
      ['You have not yet been admitted.', null],
      ['Admitted students pay the fee in February.', null],
      ['합격할 경우 등록금을 납부해야 합니다.', null],
    ]));

  it('reads over the line breaks of the mail and leaves out what is quoted', () => {
    expect(suggestStatus('Info', 'If you are\nadmitted, the dormitory is open.')).toBeNull();
    expect(suggestStatus('Info', 'Result: Admitted\nIf you have questions, write to us.')).toBe('accepted');
    expect(suggestStatus('Re: documents', 'We have received your application.\n\n> Unfortunately I am late.\n> Sorry')).toBe('review');
  });
});

it('two of one name never get the same address', async () => {
  const dice = vi.spyOn(crypto, 'getRandomValues');
  for (const n of [7, 7, 8]) dice.mockImplementationOnce((a) => ((a as Uint8Array).fill(n), a));
  const first = await freeInbox(env.DB, 'Aziz Karimov');
  await sql(`INSERT INTO users (email, name, inbox) VALUES ('birinchi@example.com', 'Aziz Karimov', ?)`, first);
  const second = await freeInbox(env.DB, 'Aziz Karimov');
  dice.mockRestore();
  expect([first, second]).toEqual(['aziz-karimov-07070', 'aziz-karimov-08080']);
});
