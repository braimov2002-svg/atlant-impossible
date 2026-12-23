import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mailHtml } from '../src/server/mail';
import { flushMail, noticeStmt, staffFor } from '../src/server/notices';
import { pushEndpoint, wake } from '../src/server/push';
import { toBase64Url } from '../src/server/crypto';
import { LANGS, type DocType } from '../src/shared/names';
import { NOTICE_KINDS, dayText, hoursText, noticeText, type NoticeKind } from '../src/shared/notify';
import { STATUSES, type Status } from '../src/shared/status';
import { addUser, env, many, one, startDb, stopDb } from './helpers';

beforeAll(() => startDb({ RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' }), 60_000);
afterAll(() => stopDb());
afterEach(() => vi.unstubAllGlobals());

const mails = () => {
  const sent: any[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
  return sent;
};

describe('texts', () => {
  it('every kind has words in every language', () => {
    for (const kind of NOTICE_KINDS) {
      for (const lang of LANGS) {
        for (const own of [undefined, 1, 2]) for (const student of ['', 'st']) for (const about of [0, 1]) for (const status of Object.keys(STATUSES) as Status[]) {
          if (kind === 'status' && status === 'draft') continue;
          const t = noticeText(kind, { uni: 'Sejong', status, doc: 'passport', reason: 'r', date: '2027-05-21', days: 3, at: '2027-01-10 09:00:00', subject: 's', name: 'n', student: student || (/^(new_|fixed|student_step)/.test(kind) ? 'st' : ''), text: 'tx', note: 'nt', count: 2, term: '2027-09', about, own }, lang);
          expect(t.title, `${kind} ${lang}`).toBeTruthy();
          expect(t.body, `${kind} ${lang}`).toBeTruthy();
          expect(t.title + t.body, `${kind} ${lang}`).not.toMatch(/undefined|null|NaN|'| {2}/);
        }
      }
    }
  });
  it('an older app shows what it does not know yet instead of breaking', () => {
    for (const lang of LANGS) {
      const unknown = noticeText('from_tomorrow' as NoticeKind, { uni: 'Sejong' }, lang);
      expect(unknown.title).toBeTruthy();
      expect(noticeText('status', { uni: 'Sejong', status: 'teleported' as Status }, lang)).toEqual(unknown);
      expect(noticeText('doc_expiring', { doc: 'moon_visa' as DocType, date: '2027-05-21' }, lang)).toEqual(noticeText('doc_expiring', { doc: 'other', date: '2027-05-21' }, lang));
    }
  });
  it('writes days the way people do', () => {
    expect(dayText('2027-05-21', 'uz')).toBe('2027-yil 21-may');
    expect(dayText('2027-05-21', 'ru')).toBe('21 мая 2027');
    expect(dayText('2027-05-21', 'ru', '2026-12-22')).toBe('21 мая');
    expect(dayText('2027-12-21', 'uz', '2026-12-22')).toBe('2027-yil 21-dekabr');
    expect(dayText('2026-05-21', 'en', '2026-12-22')).toBe('21 May 2026');
    expect(dayText('2027-03', 'uz')).toBe('2027-yil mart');
    expect(noticeText('deadline', { uni: 'Sejong', days: 3, date: '2027-05-21' }, 'ru').title).toBe('Sejong: на отправку 3 дня');
    // The last day itself is no '0 days left'.
    for (const kind of ['deadline', 'submit', 'offer'] as const) for (const lang of LANGS) expect(noticeText(kind, { uni: 'Sejong', days: 0, date: '2027-05-21' }, lang).title).not.toContain('0');
    expect(noticeText('interview', { uni: 'Sejong', at: '2027-01-10 09:00:00' }, 'uz').body).toBe('2027-yil 10-yanvar, 14:00 (Toshkent vaqti).');
  });

  it('a new status says what comes next, and until when', () => {
    const say = (status: Status, date?: string, note?: string) => noticeText('status', { uni: 'Sejong', status, date, note }, 'uz').body;
    expect(say('accepted', '2027-01-03', '100% grant.')).toBe('Tabriklaymiz, siz qabul qilindingiz. O‘rinni ilovada 2027-yil 3-yanvar kunigacha tasdiqlang, aks holda u boshqaga berilishi mumkin. 100% grant.');
    expect(say('accepted')).toBe('Tabriklaymiz, siz qabul qilindingiz. Endi o‘rinni ilovada tasdiqlang.');
    expect(say('sent', '2027-01-15')).toBe('Arizangiz universitetga topshirildi. Endi javobini kutamiz. Javob 2027-yil 15-yanvar atrofida kutiladi.');
    expect(say('sent')).toBe('Arizangiz universitetga topshirildi. Endi javobini kutamiz.');
  });

  it('our staff hear that it is the student who has marked it', () => {
    const step = { uni: 'Sejong', status: 'sent' as const, student: 'Malika Karimova' };
    expect(noticeText('student_step', { ...step, own: 1 }, 'en')).toEqual({ title: 'Sejong: submitted to the university', body: 'Marked by the student: Malika Karimova' });
    expect(noticeText('student_step', { ...step, status: 'withdrawn' }, 'en').body).toBe('Malika Karimova');
  });

  it('where the student submits it themselves, they are told so, and nobody says that we do', () => {
    const day = { uni: 'Sejong', own: 2, date: '2027-01-15' };
    const step = (status: Status, more: object = {}) => noticeText('status', { ...day, status, ...more }, 'en').body;
    const ready = 'Your documents are checked. Now submit the application yourself on the university’s own site by 15 January 2027, then mark it in the app.';
    expect(step('preparing')).toBe(ready);
    expect(step('preparing', { own: 1, date: undefined })).toBe('Your documents are checked. Now submit the application yourself, then mark it in the app.');
    // Our check came too late: nobody is told to submit it to a closed door.
    const late = 'The last day was 15 January 2027. If you did not make it, write to us in Messages and we will choose the next intake together. If you have already submitted it yourself, mark that in the app.';
    expect(step('preparing', { late: 1 })).toBe(`Your documents are checked. ${late}`);
    expect(noticeText('closed', { ...day, status: 'submitted' }, 'en').body).toBe(late);
    expect(noticeText('submit', { ...day, days: 3 }, 'en')).toEqual({ title: 'Sejong: 3 days left to submit', body: ready });
    expect(noticeText('submit', { ...day, days: 0 }, 'en').title).toBe('Sejong: today is the last day to submit');
    expect(noticeText('submit', { ...day, about: 1 }, 'ru').body).toMatch(/^Документы проверены\. Теперь подайте заявку сами на сайте университета примерно до 15 января 2027 и /);
    expect(noticeText('submit', { ...day, days: 0, about: 1 }, 'en')).toEqual({ title: 'Sejong: time to submit', body: `${ready.replace('15', 'about 15')} The university has not announced the exact day yet.` });
    // The university writes to them and not to us, and there they confirm their place.
    expect(step('submitted')).toBe('We have your documents and are checking them. After that you submit the application yourself.');
    expect(step('sent')).toBe('Your application is with the university. It will answer you: mark the answer in the app. It is expected around 15 January 2027.');
    expect(step('waitlist')).toBe('You are on the waiting list. The university will write to you if a place opens.');
    expect(step('accepted')).toBe('Congratulations, you have been admitted. Confirm your place with the university by 15 January 2027, or it may go to someone else. Then mark that in the app.');
    for (const kind of ['deadline', 'offer', 'unanswered', 'no_answer', 'waiting', 'closed'] as const) {
      for (const lang of LANGS) {
        const own = noticeText(kind, { ...day, status: 'fix', days: 3 }, lang).body;
        expect(own, `${kind} ${lang}`).not.toBe(noticeText(kind, { ...day, own: undefined, status: 'fix', days: 3 }, lang).body);
      }
    }
    // Whoever has applied by e-mail or by post has no account there to look into.
    expect(noticeText('no_answer', day, 'en').body).toBe('The answer was expected by 15 January 2027. Look into your account on the university’s own site or ask the university, then mark the answer in the app.');
    expect(noticeText('no_answer', { ...day, own: 1 }, 'en').body).toBe('The answer was expected by 15 January 2027. Ask the university, then mark the answer in the app.');
    // A colleague hears what is left to do for us, and that is to check it.
    expect(noticeText('closing', { ...day, student: 'Malika' }, 'en').body).toBe('Malika: check it soon, the student has to submit it by 15 January 2027.');
  });
});

describe('working hours', () => {
  it('are said the way people do', () => {
    const say = (days: number[], lang: 'uz' | 'ru' | 'en' = 'uz') => hoursText({ days, from: '09:00', to: '18:30' }, lang);
    expect(say([1, 2, 3, 4, 5, 6])).toBe('Dushanba–shanba, 9:00–18:30');
    expect(say([1, 2, 3, 4, 5], 'ru')).toBe('Понедельник–пятница, 9:00–18:30');
    expect(say([1, 2, 3, 4, 5, 6, 7], 'en')).toBe('Every day, 9:00–18:30');
    expect(say([1, 3, 5])).toBe('Dushanba, chorshanba, juma, 9:00–18:30');
    expect(say([1, 2, 4, 5, 6], 'en')).toBe('Monday, Tuesday, Thursday–Saturday, 9:00–18:30');
  });
});

describe('mail', () => {
  it('goes to proven addresses of people who want it, once, in their language', async () => {
    const sent = mails();
    const a = await addUser({ email: 'ru@example.com', lang: 'ru' });
    const b = await addUser({ email: 'unproven@example.com', verified: false });
    for (const to of [a, b]) await noticeStmt(env.DB, { to, kind: 'status', params: { uni: 'Sejong <b>', status: 'accepted' }, link: '/apps/1' }).run();
    expect(await flushMail(env, 'https://apply.example')).toBe(1);
    expect(await flushMail(env, 'https://apply.example')).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: ['ru@example.com'], subject: 'Sejong <b>: место предложено' });
    expect(sent[0].html).toContain('https://apply.example/apps/1');
    expect(sent[0].html).not.toContain('<b>');
    expect(await one('SELECT mail FROM notifications WHERE user_id = ?', b)).toEqual({ mail: 0 });
  });

  it('a refused mail is tried again and in the end counted as failed', async () => {
    vi.stubGlobal('fetch', async () => new Response('no', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = await addUser({ email: 'later@example.com' });
    await noticeStmt(env.DB, { to: a, kind: 'message', params: { name: 'A', text: 'B' }, link: '/messages' }).run();
    for (let i = 1; i <= 4; i++) {
      await env.DB.prepare(`UPDATE notifications SET mail_next = datetime('now', '-1 minute') WHERE user_id = ?`).bind(a).run();
      await flushMail(env, 'https://x');
      expect(await one('SELECT mail, mail_tries FROM notifications WHERE user_id = ?', a)).toEqual({ mail: i < 4 ? 1 : 3, mail_tries: i });
    }
    vi.restoreAllMocks();
  });

  it('when the mail service takes no more today, the mails wait until it does, however long that is', async () => {
    let [room, asked] = [1, 0];
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      asked++;
      if (room-- <= 0) return Response.json({ statusCode: 429, name: 'daily_quota_exceeded', message: 'You have reached your daily email sending quota.' }, { status: 429 });
      sent.push(JSON.parse(String(init.body)).to[0]);
      return Response.json({ id: '1' });
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const three = [await addUser({ email: 'full1@example.com' }), await addUser({ email: 'full2@example.com' }), await addUser({ email: 'full3@example.com' })];
    for (const to of three) await noticeStmt(env.DB, { to, kind: 'message', params: { name: 'A', text: 'B' }, link: '/messages' }).run();
    const state = () => many('SELECT mail, mail_tries AS tries FROM notifications WHERE user_id IN (?, ?, ?) ORDER BY id', ...three);
    // Far more often than a mail is tried that is refused for itself.
    for (let i = 0; i < 6; i++) {
      await env.DB.prepare(`UPDATE notifications SET mail_next = datetime('now', '-1 minute') WHERE mail = 1`).run();
      await flushMail(env, 'https://x');
    }
    expect(await state()).toEqual([{ mail: 2, tries: 1 }, { mail: 1, tries: 0 }, { mail: 1, tries: 0 }]);
    // One question each time is enough to learn it.
    expect(asked).toBe(7);
    room = 100;
    await env.DB.prepare(`UPDATE notifications SET mail_next = datetime('now', '-1 minute') WHERE mail = 1`).run();
    expect(await flushMail(env, 'https://x')).toBe(2);
    expect(sent).toEqual(['full1@example.com', 'full2@example.com', 'full3@example.com']);
    vi.restoreAllMocks();
  });

  it('a service that does not know us any more is asked for one mail only, and the others lose nothing', async () => {
    let asked = 0;
    vi.stubGlobal('fetch', async () => (asked++, Response.json({ statusCode: 401, name: 'validation_error', message: 'API key is invalid' }, { status: 401 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const three = [await addUser({ email: 'key1@example.com' }), await addUser({ email: 'key2@example.com' }), await addUser({ email: 'key3@example.com' })];
    for (const to of three) await noticeStmt(env.DB, { to, kind: 'message', params: { name: 'A', text: 'B' }, link: '/messages' }).run();
    await flushMail(env, 'https://x');
    expect(asked).toBe(1);
    expect(await many('SELECT mail, mail_tries AS tries FROM notifications WHERE user_id IN (?, ?, ?) ORDER BY id', ...three)).toEqual([{ mail: 1, tries: 1 }, { mail: 1, tries: 0 }, { mail: 1, tries: 0 }]);
    await env.DB.prepare('DELETE FROM notifications WHERE user_id IN (?, ?, ?)').bind(...three).run();
    vi.restoreAllMocks();
  });

  it('a service that takes only a few a second is given that second', async () => {
    let asked = 0;
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (asked++ % 2 === 1) return Response.json({ statusCode: 429, name: 'rate_limit_exceeded', message: 'Too many requests. You can only make 2 requests per second.' }, { status: 429, headers: { 'retry-after': '0' } });
      sent.push(JSON.parse(String(init.body)).to[0]);
      return Response.json({ id: '1' });
    });
    const two = [await addUser({ email: 'quick1@example.com' }), await addUser({ email: 'quick2@example.com' })];
    for (const to of two) await noticeStmt(env.DB, { to, kind: 'message', params: { name: 'A', text: 'B' }, link: '/messages' }).run();
    expect(await flushMail(env, 'https://x')).toBe(2);
    expect(sent).toEqual(['quick1@example.com', 'quick2@example.com']);
    expect(asked).toBe(3);
    vi.restoreAllMocks();
  });

  it('looks like the app: its name, its blue, a button one can hit with a thumb', () => {
    const html = mailHtml({ to: 'a@example.com', subject: 'Sejong & co: a place is offered', lines: ['Answer by 5 January.', ''], button: { label: 'Open in the app', url: 'https://apply.example/apps/1?a=1&b=2' }, lang: 'en' });
    expect(html).toContain('>ApplyFuture<');
    expect(html).toContain('background:#1d4ed8');
    expect(html).toContain('href="https://apply.example/apps/1?a=1&#38;b=2"');
    // What a phone shows under the subject is the news, not the subject once more.
    expect(html.indexOf('Answer by 5 January.')).toBeLessThan(html.indexOf('>ApplyFuture<'));
    // The colours of the time before.
    expect(html).not.toMatch(/#1b2e8c|#2db7b0|#eff6f6|#121c4a|#5a6488/i);
  });

  it('what strangers make our staff hear of does not take the mails of the students', async () => {
    const sent = mails();
    const [boss, s] = [await addUser({ email: 'boss@example.com', role: 'staff' }), await addUser({ email: 'waits@example.com' })];
    // Four made-up accounts can ask for a hundred universities a day; the free mail service sends a hundred mails.
    await env.DB.batch(Array.from({ length: 30 }, () => noticeStmt(env.DB, { to: boss, kind: 'new_request', params: { name: 'X', student: 'Y' }, link: '/staff/requests' })));
    await noticeStmt(env.DB, { to: s, kind: 'interview', params: { uni: 'Sejong', at: '2027-01-10 05:00:00' }, link: '/apps/1' }).run();
    await noticeStmt(env.DB, { to: boss, kind: 'password_set', params: {}, link: '/settings' }).run();
    for (let i = 0; i < 4; i++) await flushMail(env, 'https://apply.example', 10);
    // Twenty a day, and always the news that somebody has set a new password; the rest waits in the app.
    expect(sent.map((m) => m.to[0]).sort()).toEqual([...Array(21).fill('boss@example.com'), 'waits@example.com']);
    expect(await many('SELECT mail, count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL GROUP BY mail', boss)).toEqual([{ mail: 0, n: 10 }, { mail: 2, n: 21 }]);
    await env.DB.prepare('DELETE FROM attempts').run();
    await noticeStmt(env.DB, { to: boss, kind: 'new_request', params: { name: 'X', student: 'Y' }, link: '/staff/requests' }).run();
    expect(await flushMail(env, 'https://apply.example')).toBe(1);
  });

  it('a reminder with the same key is given once', async () => {
    const a = await addUser({ email: 'once@example.com' });
    for (let i = 0; i < 2; i++) await noticeStmt(env.DB, { to: a, kind: 'overdue', params: { count: 1 }, link: '/', once: 'k:1' }).run();
    expect(await many('SELECT 1 FROM notifications WHERE user_id = ?', a)).toHaveLength(1);
  });
});

describe('push', () => {
  it('only to the real push services', () => {
    expect(pushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBeTruthy();
    expect(pushEndpoint('https://web.push.apple.com/x')).toBeTruthy();
    for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/x', 'https://169.254.169.254/', 'x', 5]) expect(pushEndpoint(bad)).toBeNull();
  });

  it('is signed so that the push service accepts it, and carries nothing', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const keys = { ...env, VAPID_PUBLIC: pub, VAPID_PRIVATE: d! };
    const a = await addUser({ email: 'push@example.com' });
    const url = 'https://fcm.googleapis.com/fcm/send/abc';
    await env.DB.prepare('INSERT INTO push_subs (endpoint, user_id) VALUES (?, ?)').bind(url, a).run();
    let req: RequestInit | undefined;
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => ((req = init), new Response(null, { status: 201 })));
    await wake(keys, [a]);
    expect(req!.body).toBeUndefined();
    const auth = (req!.headers as Record<string, string>).authorization;
    const [, head, claims, sig] = auth.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/)!;
    const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
    expect(JSON.parse(new TextDecoder().decode(bytes(claims))).aud).toBe('https://fcm.googleapis.com');
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, bytes(sig), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
    // A device that is gone is forgotten.
    vi.stubGlobal('fetch', async () => new Response(null, { status: 410 }));
    await wake(keys, [a]);
    expect(await many('SELECT 1 FROM push_subs WHERE user_id = ?', a)).toEqual([]);
  });
});

describe('who of the staff hears', () => {
  it('the keeper, else the manager, else the admins', async () => {
    const admin = await addUser({ email: 'admin@example.com', role: 'admin' });
    const [m, k] = [await addUser({ email: 'm@example.com', role: 'staff' }), await addUser({ email: 'k@example.com', role: 'staff' })];
    const [plain, managed] = [await addUser({ email: 's1@example.com' }), await addUser({ email: 's2@example.com', manager: m })];
    expect(await staffFor(env.DB, plain)).toEqual([admin]);
    expect(await staffFor(env.DB, managed)).toEqual([m]);
    expect(await staffFor(env.DB, managed, k)).toEqual([k]);
  });
});
