import { pdf, photo, sends } from '../../scripts/people.mjs';

/** Somebody who is the only one of this name: the demo fills up with people. */
const named = (given) => `${given} Q${Array.from({ length: 9 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('')}`;
const surname = (name) => name.split(' ')[1];
const idOf = async (s) => (await s.api('GET', '/auth/state')).user.id;
const pageOf = async (s) => `/staff/students/${await idOf(s)}`;
const pathOf = (link) => new URL(link).pathname;
/** What lies on top of the page. */
const sheet = (p) => p.page.getByRole('dialog').last();
const field = (p, label) => sheet(p).getByRole('textbox', { name: label });
/** Answers the question that lies on top: the page behind it has a button of the same name. */
const yes = (p, label) => sheet(p).getByRole('button', { name: label, exact: true }).click();
const row = (p, name) => p.page.getByRole('button', { name }).filter({ visible: true }).first();
const papers = async (s) => (await s.api('GET', '/documents')).documents;
const day = (n) => new Date(Date.now() + n * 864e5 + 5 * 36e5).toISOString().slice(0, 10);
/** The field holds what was typed into it. */
const keeps = async (t, input, text) => t.check((await input.inputValue()) === text, `"${text}" should still be there`);

export default {
  'a colleague finds a student, looks after them, and gives them back': async (t) => {
    t.allow(/^409 PATCH \/api\/staff\/students/);
    const name = named('Zilola');
    const s = await t.student({ name, profile: true });
    await t.application(s, { sent: true });
    const at = await pageOf(s);
    const [m, other] = [await t.member('staff'), await t.member('other')];

    await m.open('/staff/students');
    await m.type('Talabani qidirish', surname(name).toLowerCase());
    await m.sees(/^1 ta topildi/);
    if (t.phone) await m.press(new RegExp(name));
    else await m.page.keyboard.press('Enter');
    await m.at(at);
    await m.sees('Arizani tekshiring');
    await m.page.goBack();
    await m.sees(/^1 ta topildi/); // the search is still there
    await m.page.goForward();
    await m.sees('Arizani tekshiring');

    await other.open(at);
    // The other page has not heard of it yet: it asks by itself, also as soon as somebody comes back to its window.
    let deaf = true;
    await other.page.route(/\/api\/pulse$/, (route) => (deaf ? undefined : route.fallback()));
    await m.press('O‘zimga olish');
    await m.sees('Talaba endi sizda');
    await other.press('O‘zimga olish'); // too late
    deaf = false;
    await other.sees('Bu talabaga boshqa xodim biriktirilgan.');
    await other.sees('Jasur Toshmatov');
    await other.seesNot('O‘zimga olish');

    await m.page.reload();
    await m.press('Qaytarib berish');
    await yes(m, 'Qaytarib berish');
    await m.sees('Talaba endi sizda emas');
    await m.sees('O‘zimga olish');
  },

  'a list survives a lost connection, and an address of long ago': async (t) => {
    const name = named('Gavhar');
    const s = await t.student({ name });
    const a = await t.member('admin');
    await a.open('/staff/students?page=999');
    await a.sees('Malika Karimova'); // the oldest one, on the last page there is
    await a.ctx.setOffline(true);
    await a.type('Talabani qidirish', surname(name));
    await a.page.getByRole('button', { name: 'Qayta urinish' }).waitFor();
    await keeps(t, a.page.getByLabel('Talabani qidirish').first(), surname(name));
    await a.seesNot(/topilmadi/); // nobody has looked yet
    await a.ctx.setOffline(false);
    await a.sees(/^1 ta topildi/); // by itself
    await a.press(t.phone ? new RegExp(name) : name);
    await a.at(await pageOf(s));
  },

  'a wrong paper goes back with a reason, and nobody judges one they have not seen': async (t) => {
    const s = await t.student({ name: named('Malika'), profile: true });
    const { id } = await t.application(s, { sent: true });
    const a = await t.member('admin');
    await a.open(await pageOf(s));
    await a.press('Tekshirishni boshlash');
    const title = sheet(a).getByRole('heading').first();
    const first = await title.innerText();
    await a.press('Rad etish');
    await a.press('Talabaga qaytarish');
    await a.sees('Tayyor sababni tanlang yoki o‘zingiz yozing.');
    await a.press('Xira');
    const why = field(a, 'Talaba shuni o‘qiydi');
    const text = `${await why.inputValue()} Muhri ham ko‘rinsin.`;
    t.check(/^Rasm xira/.test(text), 'the ready-made reason should be written out');
    await why.fill(text);
    // Neither a change of mind nor a key pressed by mistake loses what was typed.
    await a.press('Bekor qilish');
    await a.press('Rad etish');
    await keeps(t, why, text);
    await a.page.keyboard.press('Escape');
    await yes(a, 'Qolish');
    await keeps(t, why, text);
    await a.press('Talabaga qaytarish');
    await a.sees('Talabaga xabar berildi');
    await a.page.waitForFunction((was) => document.querySelector('dialog[open] h2')?.innerText !== was, first);
    // Pressed once more just as the next paper comes up: that one nobody has seen.
    await a.page.getByRole('button', { name: 'To‘g‘ri', exact: true }).click({ trial: true });
    await a.page.evaluate(async () => {
      const title = document.querySelector('dialog[open] h2');
      const press = () => [...document.querySelectorAll('dialog[open] .sheet-foot .btn')].at(-1).click();
      const next = new Promise((come) => new MutationObserver(come).observe(title, { childList: true, characterData: true, subtree: true }));
      press();
      await next;
      await new Promise((later) => setTimeout(later, 250));
      press();
    });
    await a.sees('Hujjat tasdiqlandi');
    await a.press('Yopish');
    await a.sees('Talabadan kutyapmiz');
    await a.sees(/^Almashtirishi kerak: Rasm xira/);

    const all = await papers(s);
    t.check(all.filter((d) => d.status === 'rejected').length === 1 && all.filter((d) => d.status === 'verified').length === 1, 'one paper should be wrong and one right');
    t.check((await s.api('GET', `/applications/${id}`)).status === 'fix', 'the application should be back with the student');
    await s.open('/docs');
    await s.sees(/Muhri ham ko‘rinsin/);
  },

  'whoever keeps an application is told its next step, a colleague is not': async (t) => {
    const who = named('Farida');
    const s = await t.student({ name: who, profile: true });
    const { id, name } = await t.application(s, { sent: true });
    const at = await pageOf(s);
    const [m, a] = [await t.member('staff'), await t.member('admin')];
    const moves = (status, more) => m.api('POST', `/applications/${id}/status`, { status, ...more });
    await moves('preparing');
    await m.open(at);
    await m.sees('Arizani hamkor universitetga topshiring');
    await a.open(at);
    await a.sees(`${name} arizasini Jasur Toshmatov olib boryapti.`);
    await a.seesNot('Arizani hamkor universitetga topshiring');
    // Nobody looks after the student as a whole, and still the list names whom to ask.
    await a.open(`/staff/students?q=${encodeURIComponent(surname(who))}`);
    await a.page.getByRole(t.phone ? 'listitem' : 'row').filter({ hasText: who }).getByText('Jasur Toshmatov').waitFor();

    // A place that is lost in nine days goes before papers nobody has looked through.
    await moves('sent', { number: 'HS-27-0091' });
    await moves('accepted', { offer_until: day(9) });
    await m.page.reload();
    await m.sees(new RegExp(`^${name}: talaba o‘rinni .*gacha tasdiqlashi`));
    await m.press('Eslatma yozish');
    const text = `${await field(m, 'Xabar').inputValue()}\nQo‘ng‘iroq qilaman.`;
    t.check(/Taklif qilingan o‘rinni/.test(text), 'the reminder should name the place');
    await field(m, 'Xabar').fill(text);
    await m.page.keyboard.press('Escape');
    await yes(m, 'Qolish');
    await keeps(t, field(m, 'Xabar'), text);
    await m.press('Yuborish');
    await m.sees('Xabar yuborildi');
    await m.press('Tekshirishni boshlash');
    await sheet(m).getByText('Tekshirish kerak').waitFor();
  },

  'what the student settles with a university themselves is nothing we remind them of': async (t) => {
    const s = await t.student({ name: named('Ozoda'), profile: true });
    const { id } = await t.application(s, { sent: true, by: 'student' });
    const at = await pageOf(s);
    const m = await t.member('staff');
    const { items } = await m.api('GET', `/applications/${id}`);
    for (const doc of new Set(items.filter((i) => i.state === 'uploaded').map((i) => i.doc_id))) await m.api('POST', `/documents/${doc}/review`, { status: 'verified' });
    await m.api('POST', `/applications/${id}/status`, { status: 'preparing' });
    await m.open(at);
    await m.sees(/^Talaba .*o‘zi topshiradi$/);
    const mark = (from, to, more) => s.api('POST', `/applications/${id}/mark`, { from, to, ...more });
    await mark('preparing', 'sent');
    await mark('sent', 'accepted', { offer_until: day(9) });
    await m.page.reload();
    await m.sees(/^Talaba o‘rinni .*gacha tasdiqlashi kerak$/);
    await m.seesNot(/: talaba o‘rinni .*gacha tasdiqlashi yoki undan voz kechishi kerak/);
  },

  'staff put a profile right, and the student finds it so': async (t) => {
    const s = await t.student({ name: named('Nargiza'), profile: { family: { father_name: '', mother_name: '', sponsor: 'parents' } } });
    const a = await t.member('admin');
    const at = await pageOf(s);
    await a.open(at);
    await row(a, /^Profilda to‘ldirilmagan: Oila/).click();
    await a.type('Otangizning ismi', 'Karimov Alisher');
    await a.type('Onangizning ismi', 'Karimova Nodira');
    await a.press('Tayyor');
    await a.sees('KARIMOV ALISHER');
    await a.seesNot(/^Profilda to‘ldirilmagan: Oila/);

    await a.press('Shaxsiy ma’lumotlar: tahrirlash');
    await field(a, 'Pasport raqami').fill('FA12');
    await field(a, 'Pasport raqami').press('Enter');
    await a.sees(/^Ikki harf va yetti raqam/);
    await field(a, 'Pasport raqami').fill('aa 7654321');
    await a.press('Tayyor');
    await a.page.getByRole('dialog').waitFor({ state: 'hidden' });
    await a.page.reload();
    await a.sees('AA7654321');
    await a.press('Pasport raqami: nusxa olish');
    await t.until(async () => (await a.page.evaluate(() => navigator.clipboard.readText())) === 'AA7654321', 'the number should be ready to be pasted');

    await s.open('/profile/person');
    t.check((await s.page.getByLabel('Pasport raqami').inputValue()) === 'AA7654321', 'the student should see what we wrote');
  },

  'what decides where one can go is read beside the rest, and what nobody told is not taken for a no': async (t) => {
    const s = await t.student({ name: named('Munisa'), profile: {
      certs: [], no_certs: true,
      extra: { citizenship: 'UZ', parents: '', levels: { en: 3, ko: 0 }, interview: [], studied_in: 'ru', savings: 12000, grant: 'must', ready: ['passport', 'photo'], work_years: 0, gap_years: 2, unsure: ['budget'] },
      goals: { level: 'bachelor', countries: ['KR'], fields: ['it'], teach: ['en'], budget: null, term: '' },
    } });
    const m = await t.member('admin');
    await m.open(await pageOf(s));
    const says = async (name, value) => {
      const line = m.page.locator('.pp-pairs > div').filter({ has: m.page.locator('dt').getByText(name, { exact: true }) }).locator('dd');
      t.check((await line.innerText()).trim() === value, `${name}: ${await line.innerText()}`);
    };
    await m.sees('Hali sertifikati yo‘q');
    await says('Fuqarolik', 'O‘zbekiston');
    await says('Tillar, o‘z bahosi bo‘yicha', 'Ingliz B1, koreys: bilmaydi');
    await says('Suhbat tillari', 'Hozircha hech qaysi tilda');
    await says('Oldingi o‘qish tili', 'Rus');
    await says('Ish tajribasi', 'Yo‘q yoki bir yildan kam');
    await says('O‘qishdagi tanaffus', '2 yil');
    await says('Tayyor hujjatlar, o‘zi aytgan', 'Xorijga chiqish pasporti, Foto');
    await says('Grant', 'Grantsiz o‘qiy olmaydi');
    await says('Bank hisobidagi pul', '12\u00a0000\u00a0USD');
    await says('Bir yillik o‘qish uchun byudjet', 'Hali bilmaydi'); // answered, and yet not known
    await m.seesNot('Ota-onasining fuqaroligi'); // never asked, so nothing is claimed
  },

  'a message whose answer was lost stands there once, and the page of a wifi is no answer': async (t) => {
    t.allow(/net::ERR_FAILED/);
    const s = await t.student();
    const box = s.page.getByRole('textbox', { name: 'Xabar yozing' });
    const once = (answer, left = 1) => s.page.route('**/api/messages', (r) => (r.request().method() === 'POST' && left-- > 0 ? answer(r) : r.fallback()));
    await s.open('/messages');
    await once(async (r) => (await r.fetch(), await r.abort()));
    await box.fill('Pasportim tayyor');
    await s.press('Yuborish');
    // What has arrived bears its time, what is on its way does not.
    await s.page.locator('.chat-msg', { hasText: 'Pasportim tayyor' }).locator('time').waitFor();
    await s.page.locator('.chat-msg.going, .chat-msg.failed').waitFor({ state: 'detached' });
    t.check((await s.page.getByText('Pasportim tayyor').count()) === 1, 'it stands there twice');
    await once((r) => r.fulfill({ contentType: 'text/html', body: '<h1>WiFi</h1>' }));
    await box.fill('Apostil qachon kerak?');
    await s.press('Yuborish');
    await s.sees('Yuborilmadi.');
    await s.press('Qayta urinish');
    await s.page.locator('.chat-msg.going, .chat-msg.failed').waitFor({ state: 'detached' });
    let got = [];
    const both = async () => (got = (await s.api('GET', '/messages')).messages.map((m) => m.body)).join() === 'Pasportim tayyor,Apostil qachon kerak?';
    await t.until(both, 'our staff did not get both of them').catch((e) => t.check(false, `${e.message}, but ${JSON.stringify(got)}`));
  },

  'a half-written message is still there on the way back, and one that could not be sent goes later': async (t) => {
    t.allow(/net::ERR_FAILED/);
    const s = await t.student();
    const box = s.page.getByRole('textbox', { name: 'Xabar yozing' });
    const away = async () => {
      await s.press('Hujjatlar');
      await s.at('/docs');
      await s.page.goBack();
      await s.at('/messages');
    };
    await s.open('/messages');
    await box.fill('Pasportim');
    await away();
    await keeps(t, box, 'Pasportim');

    await s.page.route('**/api/messages', (r) => (r.request().method() === 'POST' ? r.abort() : r.fallback()));
    await box.fill('Pasportim qachon kerak?');
    await s.press('Yuborish');
    await s.sees('Yuborilmadi.');
    await keeps(t, box, '');
    await away();
    await s.sees('Yuborilmadi.');
    await s.page.unroute('**/api/messages');
    await Promise.all([s.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/messages') && r.ok()), s.press('Qayta urinish')]);
    await s.page.getByText('Yuborilmadi.').waitFor({ state: 'detached' });
    const { messages } = await s.api('GET', '/messages');
    t.check(messages.length === 1 && messages[0].body === 'Pasportim qachon kerak?', `our staff should have the message once, not ${messages.length} times`);

    // The session ends: its author can sign in over it and go on. Whoever signs in next instead finds nothing of it.
    await box.fill('Maxfiy gap');
    const next = await t.student();
    // As long as the server says who this is, the app takes them for signed in again.
    t.allow(/401 GET \/api\/pulse/);
    await s.page.route('**/api/pulse', (r) => r.fulfill({ status: 401, json: { error: 'signed_out' } }));
    await s.page.evaluate(() => window.dispatchEvent(new Event('apply:signed-out')));
    await s.page.getByRole('dialog', { name: 'Qayta kiring' }).waitFor();
    await keeps(t, box, 'Maxfiy gap');
    await s.press('Chiqib ketish');
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.page.locator('dialog[open]').last().getByRole('button', { name: 'Chiqib ketish', exact: true }).click();
    await s.at((/^\/login/));
    await s.page.unroute('**/api/pulse'); // not before: the app asks when its window comes to the front, and would close the question
    await s.type('Email', next.email);
    await s.page.locator('input[type="password"]').first().fill(t.PASSWORD);
    await s.press('Kirish');
    await s.page.waitForURL((u) => u.pathname !== '/login');
    await s.press('Hujjatlar');
    await s.page.evaluate(() => { history.pushState({ n: 99 }, '', '/messages'); dispatchEvent(new PopStateEvent('popstate', { state: { n: 99 } })); });
    await box.waitFor();
    await keeps(t, box, '');
  },

  'a message comes by itself and is answered': async (t) => {
    const name = named('Sevara');
    const s = await t.student({ name });
    const a = await t.member('admin');
    await a.open('/staff/messages');
    await s.api('POST', '/messages', { body: `${'Assalomu alaykum!\n'.repeat(60)}Pasportim qachon kerak?` });
    const line = a.page.getByRole('link', { name: new RegExp(name) });
    await line.filter({ hasText: '1 ta o‘qilmagan xabar' }).waitFor({ timeout: 40_000 });
    await line.click();
    await a.at(new RegExp(`^/staff/messages\\?student=${await idOf(s)}$`));
    const said = (p, text) => p.page.locator('.chat').getByText(text).waitFor();
    await said(a, 'Pasportim qachon kerak?');
    // On a computer one opens a conversation and writes.
    if (t.phone) await a.type('Xabar yozing', 'Hujjat yuborishdan oldin.');
    else await a.page.keyboard.type('Hujjat yuborishdan oldin.');
    await a.press('Yuborish');
    await said(a, 'Hujjat yuborishdan oldin.');
    await s.api('POST', '/messages', { body: 'Rahmat, tushundim.' });
    await said(a, 'Rahmat, tushundim.');
    await s.open('/messages');
    await said(s, 'Hujjat yuborishdan oldin.');

    // Found by name, read, and back to what was found.
    await a.open(`/staff/messages?q=${surname(name)}`);
    await line.click();
    await said(a, 'Rahmat, tushundim.');
    const still = () => document.documentElement.scrollHeight <= innerHeight && document.querySelector('.chat textarea').getBoundingClientRect().bottom <= innerHeight;
    t.check(await a.page.evaluate(still), 'however long the talk, the window should stand still with the field in it');
    if (t.phone) await a.page.goBack();
    else {
      await a.page.reload(); // as from a notice: the conversation stands in the address
      await a.page.locator('.chat textarea:focus').waitFor();
    }
    await keeps(t, a.page.getByLabel('Ism bo‘yicha topish').first(), surname(name));
    if (t.phone) await line.click();
    await a.press(name);
    const at = await pageOf(s);
    await a.at(at);
    if (t.phone) {
      await a.press('Xabar yozish');
      await said(a, 'Rahmat, tushundim.');
      await a.page.reload(); // the open conversation stands in the address
      await said(a, 'Rahmat, tushundim.');
      await a.press('Yopish');
      await a.page.getByRole('dialog').waitFor({ state: 'hidden' });
      await a.at(at);
    }
  },

  'the address of an application, sent to the other side, opens it there': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(`/apps/${a.id}`);
    await m.at(`/staff/queue/${a.id}`);
    await s.open(`/staff/queue/${a.id}`);
    await s.at(`/apps/${a.id}`);
  },

  'the beginning of a long conversation is one press away': async (t) => {
    const [s, m] = [await t.student({ profile: true }), await t.member('admin')];
    const student_id = await idOf(s);
    for (let i = 1; i <= 203; i++) await m.api('POST', '/messages', { student_id, body: `Xabar ${i}.` });
    await s.open('/messages');
    await s.sees('Xabar 203.');
    await s.seesNot('Xabar 3.');
    await s.press('Yana ko‘rsatish');
    await s.page.getByText('Xabar 1.', { exact: true }).waitFor();
    const list = await s.page.getByRole('log').boundingBox();
    const first = await s.page.getByText('Xabar 4.', { exact: true }).boundingBox();
    t.check(first.y > list.y && first.y < list.y + list.height, 'what was read before is no longer in sight');
    await s.seesNot('Yana ko‘rsatish');
  },

  'a reminder goes out in the language of the student, who then gets somebody of their own': async (t) => {
    t.allow(/^404 GET \/api\/(staff\/students\/|messages\?student=)\d+$/);
    const name = named('Kamila');
    const s = await t.student({ name, lang: 'ru' });
    const at = await pageOf(s);
    const [a, other] = [await t.member('admin'), await t.member('other')];
    await other.open(at);
    await other.sees('Bu talaba sizga ochiq emas');

    await a.open(at);
    await a.sees('Talabaga eslating');
    await a.press('Eslatma yozish');
    await t.until(async () => /^Здравствуйте, .*\n\n1\. Заполните в профиле/.test(await field(a, 'Xabar').inputValue()), 'the reminder should speak Russian and name what is missing');
    await a.press('Yuborish');
    await a.sees('Xabar yuborildi');
    await a.sees(/^Talabaga .*yozganmiz/);
    await s.open('/messages');
    await s.sees(/^Здравствуйте/);

    await a.press('Xodim biriktirish');
    await a.press('Nigora Saidova');
    await a.press('Saqlash');
    await a.sees('Mas’ul xodim: Nigora Saidova');
    await other.press('Ro‘yxatga qaytish');
    await other.press(new RegExp(name));
    await other.at(at);
    await other.press('Qaytarib berish');
    await yes(other, 'Qaytarib berish');
    await other.sees('Bu talaba sizga ochiq emas'); // nothing of hers is left there
  },

  'a paper that reached us another way is put in for the student, and taken out again': async (t) => {
    const s = await t.student({ name: named('Dilshod'), profile: true });
    const a = await t.member('admin');
    await a.open(await pageOf(s));
    await a.press('Hujjat yuklash');
    await a.press(/^Xorijga chiqish pasporti/);
    const f = pdf('Passport', s.person);
    const [list] = await Promise.all([a.page.waitForEvent('filechooser'), a.press('Fayl tanlash')]);
    await list.setFiles({ name: f.name, mimeType: f.type, buffer: Buffer.from(await f.arrayBuffer()) });
    await a.press('Yuklash');
    await a.sees('Hujjat yuklandi');
    const [paper] = await papers(s);
    t.check(paper.status === 'verified' && paper.by_staff, 'a paper from us needs no check');
    await row(a, /^Xorijga chiqish pasporti/).click();
    await a.sees('Xodimimiz');
    await a.press('Hujjatni o‘chirish');
    await a.press('O‘chirish');
    await a.sees('Hujjat o‘chirildi');
    await a.sees('Hali hujjat yo‘q');
    t.check(!(await papers(s)).length, 'the paper should be gone');
  },

  'whatever a stranger sends us stays text and fits the page, and a picture that does not open says so': async (t) => {
    const s = await t.student({ name: `${'A'.repeat(60)} Z`, profile: true });
    const tag = '"><img src=x onerror="document.title=1"><svg/onload="document.title=2">';
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
    const send = async (title) => {
      const { id } = await s.api('POST', '/files', broken, { 'x-name': encodeURIComponent(`${tag}.jpg`), 'x-size': String(broken.length), 'content-type': 'application/octet-stream' });
      await s.api('POST', '/documents', { type: 'other', title, file: id });
    };
    await send('A'.repeat(80));
    await send(tag);
    await s.api('POST', '/messages', { body: `${tag} javascript:alert(1) ${'A'.repeat(300)}` });
    await s.api('POST', '/requests', { name: `${tag} ${'A'.repeat(100)}`, note: tag });
    const { id: sent } = await t.application(s, { sent: true });
    await s.open('/docs');
    const a = await t.member('admin');
    // The narrowest computer: a table has the least room there.
    if (!t.phone) await a.page.setViewportSize({ width: 1024, height: 768 });
    for (const page of ['/staff/students', `/staff/queue/${sent}`]) await a.open(page);
    for (const page of ['/staff/requests', '/notifications', '/staff/messages', `/staff/messages?student=${await idOf(s)}`, await pageOf(s)]) {
      await a.open(page);
      await a.page.locator('main').getByText('onerror=').filter({ visible: true }).first().waitFor();
      t.check(!(await a.page.locator('img[src="x"], a[href^="javascript"]').count()), `${page}: what was sent has become a part of the page`);
    }
    await a.open(`/staff/log?student=${await idOf(s)}`);
    // A link pasted into the search is as long.
    await a.open(`/staff/messages?q=${'A'.repeat(80)}`);
    await a.open(await pageOf(s));
    await row(a, /^A{80}/).click();
    await a.sees('Rasm ochilmadi. Fayl buzilgan bo‘lishi mumkin.');
    await a.press('Rad etish');
  },

  'words are not cut in two on a narrow phone, neither in a title nor over a table': async (t) => {
    if (!t.phone) return;
    const [s, m] = [await t.student({ lang: 'en', profile: true }), await t.member('staff')];
    await t.application(s, { sent: true });
    for (const [p, path, where] of [[s, '/apps', '.page-head h1'], [m, '/staff', '.dk-results thead th']]) {
      await p.page.setViewportSize({ width: 360, height: 640 });
      await p.open(path);
      await p.page.locator(where).first().waitFor();
      const cut = await p.page.locator(where).evaluateAll((all) => all.filter((x) => {
        const r = document.createRange();
        r.selectNodeContents(x);
        return !x.textContent.includes(' ') && new Set([...r.getClientRects()].map((y) => Math.round(y.top))).size > 1;
      }).map((x) => x.textContent));
      t.check(!cut.length, `${path}: cut in two: ${cut}`);
    }
  },

  'the administrator lets a student in again, and erases one who asks for it': async (t) => {
    t.allow(/^400 POST \/api\/admin\/students\/\d+\/erase/);
    const s = await t.student({ name: named('Otabek') });
    const a = await t.member('admin');
    await a.open(await pageOf(s));
    await a.press('Boshqa amallar');
    await a.press('Yangi parol uchun havola');
    await a.press('Havola yaratish');
    const link = await field(a, `Havola: ${s.person}`).inputValue();
    await a.press('Havoladan nusxa olish');
    await t.until(async () => (await a.page.evaluate(() => navigator.clipboard.readText())) === link, 'the link should be ready to be pasted');
    await a.press('Tayyor');
    await a.page.getByRole('dialog').waitFor({ state: 'hidden' });
    t.check((await a.page.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Boshqa amallar', 'the keyboard should be back at the menu');
    const g = await t.guest();
    await g.open(pathOf(link));
    await g.sees(`${s.email} hisobi uchun.`);
    await g.page.goto('about:blank');

    await a.press('Boshqa amallar');
    await a.press('Talabani o‘chirish');
    await a.type(/^Tasdiqlash uchun/, 'boshqa@example.com');
    await a.press('Butunlay o‘chirish');
    await a.sees('Yozilgan manzil talabaning emaili bilan bir xil emas.');
    await a.type(/^Tasdiqlash uchun/, s.email);
    await a.press('Butunlay o‘chirish');
    await a.at('/staff/students');
    await a.sees('Talaba o‘chirildi');
    await a.type('Talabani qidirish', s.email);
    await a.sees(`«${s.email}» topilmadi`);
    t.check(!(await s.api('GET', '/auth/state')).user, 'the account should be gone');
  },

  'the log says who did what with whose papers': async (t) => {
    const name = named('Nodira');
    const s = await t.student({ name, profile: true });
    await sends(s.api, { type: 'photo', part: 'main', file: photo() });
    const a = await t.member('admin');
    await a.open(await pageOf(s));
    await row(a, /^Foto/).click();
    await a.page.waitForFunction(() => document.querySelector('dialog[open] img')?.naturalWidth);
    await a.press('Yopish');

    await a.open('/staff/log');
    await a.press('Talaba bo‘yicha');
    await field(a, 'Talabani qidirish').fill(surname(name));
    await a.page.waitForFunction(() => document.querySelectorAll('dialog[open] .rows > li').length === 1); // the list gets shorter a moment later, and what is pressed would move away
    await sheet(a).getByRole('button', { name: new RegExp(name) }).click();
    await a.at(new RegExp(`^/staff/log\\?student=${await idOf(s)}$`));
    await a.page.reload();
    await a.sees(`Faqat: ${name}`);
    await a.sees('Faylni ochgan: Foto');
    await a.sees('Talabaning sahifasini ochgan');
    await a.press('Hammasini ko‘rsatish');
    await a.at('/staff/log');
    await a.press(name);
    await a.at(await pageOf(s));

    const [was, is] = [named('Umida'), named('Umida')];
    const { id } = await a.api('POST', '/admin/team', { name: was, email: `${surname(was)}@example.com`.toLowerCase(), role: 'staff' });
    await a.api('PATCH', `/admin/team/${id}`, { name: is });
    await a.api('PATCH', `/admin/team/${id}`, { active: false });
    await a.open('/staff/log');
    await a.sees(`Xodim qo‘shgan: ${was}, xodim`);
    await a.sees(`${was}: endi ismi «${is}»`);
    await a.sees(`${is}: hisobi o‘chirib qo‘yilgan`);
  },
};
