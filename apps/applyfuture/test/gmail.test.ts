import PostalMime from 'postal-mime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendGmail } from '../src/server/gmail';
import worker from '../src/server/index';
import type { Connections } from '../src/shared/types';
import { addUser, env, many, one, person, startDb, stopDb } from './helpers';
import { gmail } from './sockets';

let admin: Awaited<ReturnType<typeof person>>;
beforeAll(async () => {
  await startDb();
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
}, 60_000);
afterAll(stopDb);
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  Object.assign(gmail, { taken: [], reached: [], says: {} });
});
const send = (o: { to?: string; subject?: string; text?: string; html?: string } = {}, patience?: number) =>
  sendGmail('idora@example.com', gmail.password, { from: 'ApplyFuture <idora@example.com>', to: 'talaba@example.com', subject: 'Salom', text: 'Matn', html: '<p>Matn</p>', ...o }, patience);

it('a mail goes out through our own Gmail, encrypted, and arrives as it was written', async () => {
  const text = 'Qabul qilindingiz. Поздравляем! Oʻqish 1-martda boshlanadi.\n.\nBir qator nuqta.';
  await send({ subject: 'Сеульский национальный университет: вас приняли, ответьте до 5 января', text, html: `<p>${text}</p>` });
  expect(gmail.reached).toEqual([{ address: { hostname: 'smtp.gmail.com', port: 465 }, options: { secureTransport: 'on', allowHalfOpen: false } }]);
  const [{ raw, ...way }] = gmail.taken;
  expect(way).toEqual({ user: 'idora@example.com', from: '<idora@example.com>', to: '<talaba@example.com>' });
  // Only plain letters and short lines: nothing on the way can spoil it.
  expect(raw).toMatch(/^[\r\n -~]*$/);
  expect(Math.max(...raw.split('\r\n').map((l) => l.length))).toBeLessThanOrEqual(76);
  const mail = await PostalMime.parse(raw);
  expect(mail).toMatchObject({
    subject: 'Сеульский национальный университет: вас приняли, ответьте до 5 января',
    from: { name: 'ApplyFuture', address: 'idora@example.com' }, to: [{ address: 'talaba@example.com' }],
  });
  expect([mail.text?.trim(), mail.html?.trim()]).toEqual([text, `<p>${text}</p>`]);
  expect(Math.abs(Date.parse(mail.date!) - Date.now())).toBeLessThan(5000);
});

it('an address or a subject cannot smuggle in anything of its own', async () => {
  for (const to of ['a@example.com>\r\nRCPT TO:<b@example.com', 'a b@example.com', 'исмо@example.com', '']) await expect(send({ to })).rejects.toThrow(/address/);
  expect(gmail.reached).toEqual([]);
});

it('says what Google answered, and gives up on silence', async () => {
  gmail.says = { 'RCPT TO': '550 5.1.1 The email account that you tried to reach does not exist' };
  await expect(send()).rejects.toThrow('gmail 550 5.1.1 The email account');
  gmail.says = { DATA: '' };
  await expect(send({}, 50)).rejects.toThrow('gmail: no answer');
  expect(gmail.taken).toEqual([]);
  // The mail is taken: a goodbye without an answer is no reason to send it again.
  gmail.says = { QUIT: '' };
  await send();
  expect(gmail.taken).toHaveLength(1);
});

const connections = async () => (await admin.c('GET', '/admin/connections')).body as Connections;
const features = async () => (await admin.c('GET', '/auth/state')).body.features;
const secrets = async () => JSON.stringify([await many('SELECT * FROM settings'), await many('SELECT * FROM access_log'), await connections()]);

describe('connected by the admin in the app itself', () => {
  const MAIL = '/admin/connections/mail';
  const GOOGLE = '/admin/connections/google';
  const ON = { user: ' Idora@example.com ', password: 'Abcd efgh ijkl mnop' };
  const to = () => gmail.taken.map((m) => m.to);

  it('a Gmail account is tried with a letter to the admin and kept only when that has gone out', async () => {
    expect((await admin.c('PUT', MAIL, { ...ON, password: 'mening-parolim' })).body).toEqual({ error: 'invalid:gmail_password' });
    expect((await admin.c('PUT', MAIL, { ...ON, user: 'idora' })).body).toEqual({ error: 'invalid:email' });
    expect(gmail.reached).toEqual([]);
    const { status, body } = await admin.c('PUT', MAIL, { ...ON, password: 'ponm lkji hgfe dcba' });
    expect([status, body.error]).toEqual([400, 'mail_refused']);
    expect(body.detail).toMatch(/535 5\.7\.8/);
    expect(await features()).toMatchObject({ mail: false });

    expect(await admin.c('PUT', MAIL, ON)).toEqual({ status: 200, body: { ok: true } });
    expect(gmail.taken).toMatchObject([{ user: 'idora@example.com', to: '<admin@example.com>' }]);
    expect(await features()).toMatchObject({ mail: true });
    expect((await connections()).mail).toMatchObject({ on: true, own: true, via: 'gmail', from: 'ApplyFuture <idora@example.com>' });
    expect(await secrets()).not.toMatch(/abcd ?efgh/i);
    expect(await many('SELECT action, ref FROM access_log')).toEqual([{ action: 'settings', ref: 'mail' }]);
  });

  it('from then on news goes out this way, also what the hourly job sends', async () => {
    const student = await addUser({ email: 's@example.com' });
    expect((await admin.c('POST', '/messages', { student_id: student, body: 'Salom' })).status).toBeLessThan(300);
    expect(to()).toEqual(['<s@example.com>']);
    await env.DB.prepare(`UPDATE notifications SET mail = 1, mail_next = datetime('now')`).run();
    const waits: Promise<unknown>[] = [];
    worker.scheduled({ scheduledTime: Date.UTC(2027, 0, 5, 1), cron: '7 * * * *' } as ScheduledController, env, { waitUntil: (p: Promise<unknown>) => waits.push(p) } as unknown as ExecutionContext);
    await Promise.all(waits);
    expect(to()).toEqual(['<s@example.com>', '<s@example.com>']);
  });

  it('when Google does not take the password any more, the admins hear of it once, and nothing is lost', async () => {
    const [{ id: a }, b] = [(await one(`SELECT id FROM users WHERE email = 's@example.com'`)), await addUser({ email: 'b@example.com' })];
    const news = (id: number) => admin.c('POST', '/messages', { student_id: id, body: 'Yangilik' });
    await env.DB.prepare('DELETE FROM notifications').run();
    gmail.password = 'yangiyangiyangiy';
    for (const id of [a, b]) await news(id);
    expect(await many(`SELECT user_id, link, mail FROM notifications WHERE kind = 'mail_refused'`)).toEqual([{ user_id: admin.id, link: '/staff/office', mail: 0 }]);
    // Hours later one of them has been given up.
    await env.DB.prepare('UPDATE notifications SET mail = 3 WHERE user_id = ?').bind(a).run();
    expect((await connections()).mail).toMatchObject({ queued: 1, failed: 1 });
    expect((await admin.c('PUT', MAIL, { ...ON, password: gmail.password })).status).toBe(200);
    expect(to().sort()).toEqual(['<admin@example.com>', '<b@example.com>', '<s@example.com>']);
    expect((await connections()).mail).toMatchObject({ queued: 0, failed: 0 });
  });

  it('when Google has taken as many as it takes in a day, the others wait for the next one', async () => {
    const student = await addUser({ email: 'c@example.com' });
    // Its answer has several lines. A full mailbox is another matter: that one is its owner's.
    gmail.says = { DATA: '550-5.4.5 Daily user sending limit exceeded. For more information on Gmail\r\n550 5.4.5 sending limits go to https://support.google.com/a/answer/166852' };
    await admin.c('POST', '/messages', { student_id: student, body: 'Bugun ketmaydi' });
    const state = () => one('SELECT mail, mail_tries AS tries FROM notifications WHERE user_id = ?', student);
    expect(await state()).toEqual({ mail: 1, tries: 0 });
    gmail.says = { DATA: '552 5.2.2 The recipient has exceeded their storage quota' };
    await env.DB.prepare(`UPDATE notifications SET mail_next = datetime('now', '-1 minute') WHERE mail = 1`).run();
    await admin.c('POST', '/messages', { student_id: student, body: 'Ertaga ham' });
    expect(await state()).toMatchObject({ mail: 1, tries: 1 });
    gmail.says = {};
    await env.DB.prepare('DELETE FROM notifications WHERE user_id = ?').bind(student).run();
  });

  it('taken off again, mail is off; a domain with Resend works the same way', async () => {
    expect((await admin.c('DELETE', MAIL)).status).toBe(200);
    expect(await features()).toMatchObject({ mail: false });
    expect((await connections()).mail).toMatchObject({ on: false, own: false, from: '' });

    const sent: any[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: any) => (sent.push([init.headers.authorization, JSON.parse(init.body)]), Response.json({ id: '1' })));
    expect((await admin.c('PUT', MAIL, { key: 'abc', from: 'xabar@example.org' })).body).toEqual({ error: 'invalid:mail_key' });
    expect((await admin.c('PUT', MAIL, { key: ' re_Abc_123 ', from: 'xabar@example.org' })).status).toBe(200);
    expect(sent).toMatchObject([['Bearer re_Abc_123', { from: 'ApplyFuture <xabar@example.org>', to: ['admin@example.com'] }]]);
    expect((await connections()).mail).toMatchObject({ on: true, own: true, via: 'resend' });
    expect(await secrets()).not.toContain('re_Abc');
    await admin.c('DELETE', MAIL);
  });

  it('the sign-in with Google is kept only when Google knows it and the way back', async () => {
    const pair = { id: '123-abc.apps.googleusercontent.com', secret: 'GOCSPX-sirli' };
    let [error, asked] = ['invalid_client', new URLSearchParams()];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => ((asked = init.body as URLSearchParams), Response.json({ error }, { status: 400 })));
    expect((await admin.c('PUT', GOOGLE, { ...pair, id: 'abc' })).body).toEqual({ error: 'invalid:google_id' });
    expect((await admin.c('PUT', GOOGLE, { ...pair, secret: '' })).body).toEqual({ error: 'required:google_secret' });
    expect((await admin.c('PUT', GOOGLE, pair)).body).toEqual({ error: 'google_client' });
    error = 'redirect_uri_mismatch';
    expect((await admin.c('PUT', GOOGLE, pair)).body).toEqual({ error: 'google_callback' });
    expect(await features()).toMatchObject({ google: false });
    error = 'invalid_grant';
    expect((await admin.c('PUT', GOOGLE, pair)).status).toBe(200);
    expect(Object.fromEntries(asked)).toMatchObject({ client_id: pair.id, client_secret: pair.secret, redirect_uri: 'http://test/api/auth/google/callback' });
    expect(await features()).toMatchObject({ google: true });
    expect((await connections()).google).toMatchObject({ on: true, own: true });
    expect(await secrets()).not.toContain('GOCSPX');
    const start = await admin.c.raw('GET', '/auth/google/start');
    expect(new URL(start.headers.get('location')!).searchParams.get('client_id')).toBe(pair.id);
    expect((await admin.c('DELETE', GOOGLE)).status).toBe(200);
    expect(await features()).toMatchObject({ google: false });
  });

  it('a secret in Cloudflare goes first, and one that cannot be opened stops nothing else', async () => {
    gmail.password = 'abcdefghijklmnop';
    await admin.c('PUT', MAIL, ON);
    Object.assign(env, { GMAIL_USER: 'boshqa@example.com', GMAIL_PASSWORD: gmail.password });
    expect((await connections()).mail).toMatchObject({ from: 'ApplyFuture <boshqa@example.com>' });
    for (const k of ['GMAIL_USER', 'GMAIL_PASSWORD'] as const) delete env[k];
    const key = env.FILE_KEY;
    env.FILE_KEY = btoa('x'.repeat(32));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await connections()).mail).toMatchObject({ on: false, own: true });
    env.FILE_KEY = key;
    expect((await connections()).mail).toMatchObject({ on: true, own: true });
  });
});
