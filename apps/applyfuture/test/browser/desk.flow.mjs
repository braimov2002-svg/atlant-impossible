import { unzipSync } from 'fflate';
import { photo, sends } from '../../scripts/people.mjs';

/** Somebody who is the only one of this name: the demo fills up with people. */
const letters = () => Array.from({ length: 9 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('');
const named = (given, family = `Q${letters()}`) => `${given} ${family}`;
const surname = (name) => name.split(' ')[1];
const caseOf = ({ id }) => `/staff/queue/${id}`;
const read = (p, { id }) => p.api('GET', `/applications/${id}`);
const programOf = (universities, { university_id, program_code }) => universities.find((u) => u.id === university_id).programs.find((x) => x.code === program_code);
/** What lies on top of the page, and its buttons: the page behind may have some of the same name. */
const sheet = (p) => p.page.getByRole('dialog').last();
const inSheet = (p, label) => sheet(p).getByRole('button', { name: label, exact: typeof label === 'string' }).click();
const field = (p, label) => sheet(p).getByRole('textbox', { name: label });
const save = (p) => inSheet(p, 'Saqlash va talabaga aytish');
/** «The student reads this»: what stands there has to arrive word for word. */
const told = (p) => sheet(p).locator('.dk-told p').innerText();
const heading = (p) => p.page.getByRole('heading', { level: 1 }).innerText();
/** The checking view has gone on from the paper of this name. */
const goesOn = (p, was) => p.page.waitForFunction((w) => document.querySelector('h1')?.innerText !== w, was);
/** What has the keyboard now. */
const inFocus = (p) => p.page.evaluate(() => document.activeElement.textContent);
/** Says something else to this one browser: what the demo cannot bring about by itself. */
const pretend = (p, path, change) => p.page.route(path, async (r) => {
  const res = await r.fetch();
  await r.fulfill({ response: res, json: change(await res.json()) });
});

/** Without the browser: what is not what the flow is about. */
async function check(m, a, but = 0) {
  const { items } = await read(m, a);
  const docs = [...new Set(items.filter((i) => i.state === 'uploaded').map((i) => i.doc_id))];
  for (const id of docs.slice(0, docs.length - but)) await m.api('POST', `/documents/${id}/review`, { status: 'verified' });
}
async function bring(m, a, ...steps) {
  await check(m, a);
  for (const status of steps) await m.api('POST', `/applications/${a.id}/status`, { status });
}

export default {
  'the papers are checked one after another, with a break, and preparing begins': async (t) => {
    const s = await t.student({ name: named('Dildora'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await check(m, a, 3);
    await m.open(caseOf(a));
    await m.sees(/^Yana 3 ta hujjat qoldi/);
    await m.press('Tekshirishni davom ettirish');
    await m.at(/check=/);
    const first = await heading(m);
    await m.press('To‘g‘ri');
    await goesOn(m, first);
    const second = await heading(m);
    await m.page.reload();
    await m.ready();
    t.check((await heading(m)) === second, 'after a reload the same paper should be open');

    await m.press('Orqaga');
    await m.sees(/^Yana 2 ta hujjat qoldi/);
    await m.press('Tekshirishni davom ettirish');
    if (t.phone) await m.press('To‘g‘ri');
    else {
      // The digit goes to the button and judges nothing; Enter does.
      await m.page.locator('.dk-yes').waitFor();
      await m.page.keyboard.press('1');
      await m.page.waitForFunction(() => document.activeElement?.matches('.dk-yes'));
      t.check((await heading(m)) === second, 'a digit alone accepted a paper');
      await m.page.keyboard.press('Enter');
    }
    await goesOn(m, second);
    await m.press('To‘g‘ri');
    await m.at(caseOf(a));
    await m.sees('Hamma hujjatlar tekshirildi');
    await m.press('Topshirishga tayyorlash');
    await save(m);
    await m.sees('Arizani hamkor universitetga topshiring');
    const now = await read(m, a);
    t.check(now.status === 'preparing' && now.staff.name === 'Jasur Toshmatov', 'it should be prepared by whoever checked it');
  },

  'a refused paper goes back with a reason the student understands': async (t) => {
    const s = await t.student({ name: named('Sabina'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(caseOf(a));
    await m.press('Tekshirishni boshlash');
    await m.at(/check=/);
    const first = await heading(m);
    await m.press('Rad etish');
    await m.press('Talabaga qaytarish');
    await m.sees('Tayyor sababni tanlang yoki o‘zingiz yozing.');
    await m.press('Xira');
    const reason = m.page.getByRole('textbox', { name: 'Talaba shuni o‘qiydi' });
    await reason.fill(`${await reason.inputValue()} Kunduzi oling.`);
    // A look at the next one loses nothing.
    await m.press('Keyingi hujjat');
    await goesOn(m, first);
    await m.press('Oldingi hujjat');
    await t.until(async () => (await reason.inputValue()).endsWith('Kunduzi oling.'), 'the reason should still be there');
    for (const leave of [() => m.press('Orqaga'), () => reason.press('Escape')]) {
      await leave();
      await inSheet(m, 'Qolish');
    }
    await m.press('Talabaga qaytarish');
    await goesOn(m, first);
    await m.press('Orqaga');
    await m.sees('Talaba tuzatyapti');
    const back = await read(m, a);
    const refused = back.items.filter((i) => i.state === 'rejected');
    t.check(back.status === 'fix' && refused.length === 1, 'one paper should be back with the student');
    t.check(back.staff?.name === 'Jasur Toshmatov', 'whoever refused it should keep it, and hear when it has been put right');

    // The reason can still be put better; the old one stands there to begin with.
    await m.open(`${caseOf(a)}?check=${encodeURIComponent(refused[0].key)}`);
    await m.press('Sababni o‘zgartirish');
    await reason.fill((await reason.inputValue()).replace('Kunduzi oling.', 'Deraza oldida oling.'));
    await m.press('Talabaga qaytarish');
    await goesOn(m, first);
    await s.open(`/apps/${a.id}`);
    await s.sees(/Deraza oldida oling\./);
    t.check((await s.page.locator('blockquote').innerText()).includes('Deraza oldida'), 'what counts now should stand at the top, not the first version');

    // A photo has no writing that could be blurred.
    await m.open(`${caseOf(a)}?check=${encodeURIComponent('photo:main')}`);
    await m.press('Rad etish');
    await m.press('Xira');
    await t.until(async () => /yuzingiz/.test(await reason.inputValue()), `a blurred photo is about the face, not: "${await reason.inputValue()}"`);
  },

  'the two answers stay where they are when the paper arrives: a press is never lost': async (t) => {
    const s = await t.student({ name: named('Zilola'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    // A slow connection: the paper comes after the buttons can be pressed.
    let arrive;
    const slow = new Promise((done) => (arrive = done));
    await m.page.route(/\/api\/documents\/\d+\/file/, async (r) => (await slow, r.continue()));
    await m.open(`${caseOf(a)}?check=${encodeURIComponent('photo:main')}`);
    const no = m.page.getByRole('button', { name: 'Rad etish' });
    await t.until(() => no.isEnabled(), 'the answers should not wait for the picture');
    const top = async () => Math.round((await no.boundingBox()).y);
    const before = await top();
    arrive();
    await m.page.waitForFunction(() => document.querySelector('.dk-check .view img')?.clientHeight > 100);
    const after = await top();
    t.check(Math.abs(after - before) <= 1, `the answers moved from ${before} to ${after}`);
  },
  'a photographed paper grows when it is pressed, next to what it is compared with': async (t) => {
    const name = named('Lola');
    const s = await t.student({ name, profile: true });
    await sends(s.api, { type: 'passport', file: photo() });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(`${caseOf(a)}?check=passport:main`);
    await m.page.locator('.dk-check img').waitFor();
    const height = () => m.page.evaluate(() => document.querySelector('.dk-check img').clientHeight);
    const small = await height();
    await m.press(/kattalashtirish$/);
    await m.page.waitForFunction((h) => document.querySelector('.dk-check img').clientHeight > 2 * h, small);
    await m.sees(surname(name).toUpperCase());
    await m.press(/kichraytirish$/);
    await m.page.waitForFunction((h) => document.querySelector('.dk-check img').clientHeight === h, small);

    // The place that was pressed is in sight afterwards, also for whoever has asked for less motion.
    await m.page.emulateMedia({ reducedMotion: 'reduce' });
    const { width } = await m.page.locator('.dk-check img').boundingBox();
    await m.page.locator('.dk-check img').click({ position: { x: width * 0.8, y: small * 0.6 } });
    await t.until(async () => await m.page.evaluate(() => { const box = document.querySelector('.dk-check img').closest('div'); return box.scrollLeft > 0 && box.scrollTop > 0; }), 'the photo should open at the place that was pressed');
  },

  'what the student submits goes back to them after the check, and nothing more of it waits for us': async (t) => {
    const name = named('Nilufar');
    const s = await t.student({ name, profile: true });
    const a = await t.application(s, { sent: true, by: 'student' });
    const m = await t.member();
    await check(m, a);
    await m.open(caseOf(a));
    await m.press('Tekshirildi: talabaga qaytarish');
    const promised = await told(m);
    await save(m);
    await m.sees('Endi arizani talabaning o‘zi topshiradi');
    await m.sees(/^Talabaga qaytarildi: Jasur Toshmatov, /);
    await m.sees('Hali topshirildi deb belgilanmagan.');
    t.check(!(await m.page.getByRole('button', { name: 'Topshirildi', exact: true }).count()) && !(await m.page.locator('.dk-next.brand').count()), 'nothing should be left for us to press');
    const now = await read(m, a);
    t.check(now.status === 'preparing' && now.turn === 'student' && !now.due && !now.send_due, `it stands as ${now.status}, turn ${now.turn}, due ${JSON.stringify(now.due)}`);
    const has = async (filter) => (await m.api('GET', `/staff/queue?filter=${filter}&q=${encodeURIComponent(name)}`)).applications.some((x) => x.id === a.id);
    t.check(!(await has('work')) && (await has('student')) && (await has('mine')) && (await has('all')), 'it should not be a task of ours, and stand with the student');
    await s.open('/notifications');
    await s.sees(promised);

    // The list tells the same at one look: whose turn it is, and until when.
    await m.open(`/staff/queue?q=${encodeURIComponent(name)}`);
    await m.sees(`Bu ro‘yxatda «${name}» yo‘q`);
    await m.press(/^Talabada/);
    const line = m.page.getByRole('link', { name }).filter({ visible: true });
    t.check(/o‘zi topshiradi/.test(await line.innerText()) && !(await line.locator('.dk-due.soon, .dk-due.late').count()), 'its day should be the student’s, and not mark it as urgent');
  },

  'what the student has marked says so, and is put right by hand with a reason': async (t) => {
    const s = await t.student({ name: named('Sevara'), profile: true });
    const a = await t.application(s, { sent: true, by: 'student' });
    const m = await t.member();
    await bring(m, a, 'preparing');
    const number = `KR-${letters()}`;
    await s.api('POST', `/applications/${a.id}/mark`, { from: 'preparing', to: 'sent', number });
    await m.open(caseOf(a));
    await m.sees(/^Universitet talabaga javob beradi/);
    await m.sees(number);
    const marked = m.page.locator('.history li').first();
    t.check(/^Universitetga topshirildi\s+Talaba belgilagan, /.test(await marked.innerText()), `the history says: ${await marked.innerText()}`);

    // Marked by mistake: it is over now, and only we can put it right.
    await s.api('POST', `/applications/${a.id}/mark`, { from: 'sent', to: 'rejected' });
    await m.page.reload();
    await m.ready();
    await m.press('Holatni tuzatish');
    await inSheet(m, 'Universitet ko‘rib chiqmoqda');
    await save(m);
    await m.sees('Nega tuzatayotganingizni yozing.');
    await field(m, 'Nega tuzatyapsiz?').fill('Adashib belgilangan ekan');
    const promised = await told(m);
    await save(m);
    await m.sees('Saqlandi, talabaga xabar berildi');
    const now = await read(s, a);
    t.check(now.status === 'review' && now.events.at(-1).note === 'Adashib belgilangan ekan', 'the student should see the right status and why');
    t.check(now.line.some((x) => x.key === 'sent' && x.state === 'done') && now.number === number, 'what the student has written down should stay');

    // It has never been submitted at all: they still have to, and are told until when.
    await m.press('Holatni tuzatish');
    await inSheet(m, 'Topshirishga tayyor');
    await field(m, 'Nega tuzatyapsiz?').fill('Hali topshirmagan ekan');
    const again = await told(m);
    await save(m);
    await m.sees('Hali topshirildi deb belgilanmagan.');
    t.check((await read(s, a)).marks.join() === 'sent', 'only submitting it should be left to mark');
    await s.open('/notifications');
    for (const words of [promised, again]) await s.sees(words);
  },

  'what the student has submitted without us lacks no paper here': async (t) => {
    const s = await t.student({ name: named('Umida'), profile: true });
    const a = await t.application(s, { by: 'student' });
    await sends(s.api, { type: 'passport', file: photo() });
    await s.api('POST', `/applications/${a.id}/mark`, { from: 'draft', to: 'sent' });
    const m = await t.member();
    await m.open(caseOf(a));
    const papers = m.page.locator('#dk-papers');
    await papers.getByText('Xorijga chiqish pasporti', { exact: true }).waitFor();
    const says = await papers.innerText();
    t.check(!/Yuklash kerak|Tekshirish kerak|Universitetga yuborilgan|aniqlab oling/.test(says) && !(await papers.getByRole('button', { name: /yuklash$/ }).count()), `the documents say: ${says}`);

    const b = await t.application(s, { by: 'student', nth: 1 });
    await s.api('POST', `/applications/${b.id}/mark`, { from: 'draft', to: 'sent' });
    await pretend(m, `**/api/applications/${b.id}`, (x) => ({ ...x, items: x.items.map((i) => ({ ...i, doc_id: null, state: i.required ? 'missing' : 'optional' })) }));
    await m.open(caseOf(b));
    await m.sees('Talaba arizani bizsiz topshirgan: bu yerda hujjat yo‘q.');
  },

  'an application is submitted to a partner, and its number is kept': async (t) => {
    const name = named('Kamila');
    const s = await t.student({ name, profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing');
    await m.open(caseOf(a));
    if (t.phone) await m.page.getByText('Ariza uchun ma’lumotlar').click();
    const family = surname(name).toUpperCase();
    await m.press(new RegExp(`^${family} `));
    await t.until(async () => (await m.page.evaluate(() => navigator.clipboard.readText())) === family, 'the surname should be ready to be pasted');
    await m.press('Topshirildi');
    const number = `KR-${letters()}`;
    await field(m, 'Universitetdagi ariza raqami').fill(number);
    const promised = await told(m);
    await save(m);
    await m.sees(number);

    await m.open('/staff/queue?filter=all');
    await m.type('Arizani qidirish', number.slice(5).toUpperCase());
    await m.sees(name);
    await s.open(`/apps/${a.id}`);
    await s.sees(number);
    await s.open('/notifications');
    await s.sees(promised);

    // In the post office the connection drops; what was typed stays, and two presses are one step.
    // No invented university wants the papers themselves.
    await pretend(m, `**/api/applications/${a.id}`, (x) => ({
      ...x, items: x.items.map((i) => ({ ...i, original: i.type === 'school_diploma' })),
      line: x.line.flatMap((step) => (step.key === 'sent' && x.status === 'sent' && !x.line.some((s) => s.key === 'mailed') ? [step, { key: 'mailed', state: 'next' }] : [step])),
    }));
    await m.open(caseOf(a));
    await m.sees('Asl hujjatlarni pochta bilan jo‘nating');
    await m.press('Jo‘natildi');
    await field(m, 'Trek raqami').fill('JD 0146 0000 1234');
    await m.ctx.setOffline(true);
    await save(m);
    await sheet(m).getByText(/^Internetga ulanib bo‘lmadi/).waitFor();
    await m.ctx.setOffline(false);
    await sheet(m).getByRole('button', { name: 'Saqlash va talabaga aytish' }).dblclick();
    await m.sees('Universitet javobini kutyapmiz');
    t.check((await read(m, a)).events.filter((e) => e.status === 'mailed').length === 1, 'two presses should be one step');
    await s.open(`/apps/${a.id}`);
    await s.sees('JD 0146 0000 1234');
  },

  'a partner is written to the way we agreed on, whatever its page tells everybody else': async (t) => {
    const s = await t.student({ name: named('Ozoda'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing');
    const form = (x) => ({ ...x, method: 'portal' });
    await pretend(m, `**/api/applications/${a.id}`, (x) => ({ ...x, full_program: form(x.full_program) }));
    await pretend(m, '**/api/catalog/*/*', (x) => ({ ...x, university: { ...x.university, programs: x.university.programs.map(form) } }));
    await m.open(caseOf(a));
    await m.sees(/kelishilgan yo‘l bilan topshiring/);
    await m.sees('Ariza to‘lovi');
    for (const other of ['Topshirish usuli', 'Topshirish sahifasi']) t.check(!(await m.page.getByText(other, { exact: true }).count()), `it names two ways: ${other}`);
  },

  'a colleague was quicker: nothing typed is lost, and the new state is shown': async (t) => {
    t.allow(/^409 POST \/api\/applications\/\d+\/status/);
    const s = await t.student({ name: named('Umida'), profile: true });
    const a = await t.application(s, { sent: true });
    const [m, admin] = [await t.member(), await t.member('admin')];
    await bring(m, a, 'preparing');
    await m.open(caseOf(a));
    await m.press('Topshirildi');
    await field(m, 'Universitetdagi ariza raqami').fill('A-2027');
    await admin.api('POST', `/applications/${a.id}/status`, { status: 'fix', note: 'Yangi pasport kerak', public: true });
    await save(m);
    await m.sees('Hamkasbingiz arizani o‘zgartirdi. Hozirgi holati: Tuzatish kerak');
    t.check((await read(m, a)).status === 'fix', 'nothing should be saved yet');
    t.check((await field(m, 'Universitetdagi ariza raqami').inputValue()) === 'A-2027', 'the number should still be there');
    await m.page.waitForTimeout(1100); // nobody has read the news sooner, and the button knows that
    await save(m);
    await m.sees('Bu qadam nega kerakligini yozing.');
    await field(m, 'Bu qadam nega kerak?').fill('Ariza baribir topshirilgan edi');
    await save(m);
    await m.sees('Saqlandi, talabaga xabar berildi');
    const now = await read(m, a);
    t.check(now.status === 'sent' && now.number === 'A-2027' && now.events.at(-1).unusual, 'the step should be saved and marked as unusual');
  },

  'a step whose answer was lost on the way is not taken for a colleague’s, and not asked for twice': async (t) => {
    t.allow(/net::ERR_FAILED/);
    const s = await t.student({ name: named('Umida'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(caseOf(a));
    await m.page.route('**/status', async (r) => (await r.fetch(), await r.abort()));
    await m.press('Tuzatish so‘rash');
    await m.page.getByRole('dialog').getByRole('textbox').first().fill('Pasport nusxasi xira');
    await inSheet(m, 'Talabaga yuborish');
    await m.sees('Saqlandi, talabaga xabar berildi');
    t.check((await sheet(m).innerText()).match(/xabar beril/g).length === 1, 'once is enough to say that the student has been told');
    t.check((await read(m, a)).events.filter((e) => e.note === 'Pasport nusxasi xira').length === 1, 'the student was asked twice');
  },

  'the university invites, admits, and the student takes the place': async (t) => {
    const s = await t.student({ name: named('Gulnoza'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing', 'sent', 'review');
    const promised = [];
    const inTwenty = new Date(Date.now() + 20 * 864e5);
    const day = async (year = inTwenty.getUTCFullYear()) => {
      await field(m, 'Kun').fill(String(inTwenty.getUTCDate()));
      await sheet(m).getByLabel('Oy', { exact: true }).selectOption(String(inTwenty.getUTCMonth() + 1));
      await field(m, 'Yil').fill(String(year));
    };
    await m.open(caseOf(a));
    await m.press('Universitet javob berdi');
    await inSheet(m, /^Suhbatga chaqirdi/);
    await save(m);
    await m.sees('Suhbat kuni va soatini tanlang.');
    await day();
    await sheet(m).locator('.time-parts select').first().selectOption('14');
    await sheet(m).locator('.time-parts select').last().selectOption('30');
    await field(m, 'Suhbat joyi yoki havolasi').fill('https://meet.example.com/7');
    promised.push(await told(m));
    await save(m);
    await m.sees(/^Suhbat .+, 14:30$/);
    t.check((await read(s, a)).interview_at?.endsWith('09:30:00'), 'the hour should be kept as that of Tashkent');

    await m.press('Universitet javob berdi');
    await inSheet(m, /^Qabul qildi/);
    await day(inTwenty.getUTCFullYear() - 1);
    await save(m);
    await m.sees('Bu kun o‘tib ketgan. Yilini tekshiring.');
    await day();
    promised.push(await told(m));
    await save(m);
    await m.sees('Talaba o‘rinni tasdiqlaydimi?');
    await m.press('Tasdiqlaydi');
    promised.push(await told(m));
    await save(m);
    await m.sees('Saqlandi, talabaga xabar berildi');
    await m.page.getByRole('dialog').waitFor({ state: 'hidden' });
    t.check((await read(s, a)).status === 'enrolled', 'the student should have the place');
    await s.open('/notifications');
    for (const words of promised) await s.sees(words);
  },

  'an answer that came by phone is written down and leads to the next step': async (t) => {
    const s = await t.student({ name: named('Zarina'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing', 'sent');
    await m.open(caseOf(a));
    await m.sees('Hujjatlar universitetga yuborilgan.');
    t.check(!(await m.page.locator('.dk-paper').count()), 'papers that have gone out are nothing to work on');
    await m.press('Hammasini ko‘rish');
    await m.page.locator('.dk-paper').first().waitFor();

    await m.press('Qo‘lda qo‘shish');
    await save(m);
    await m.sees('Mavzusini yozing.');
    const buffer = Buffer.from(await photo().arrayBuffer());
    await sheet(m).locator('input[type=file]').setInputFiles([1, 2, 3, 4, 5, 6].map((n) => ({ name: `sahifa-${n}.png`, mimeType: 'image/png', buffer })));
    await m.sees('Ko‘pi bilan 5 ta fayl qo‘shiladi, qolganlari olinmadi.');
    for (const n of [5, 4, 3, 2]) await inSheet(m, `sahifa-${n}.png: olib tashlash`);
    await field(m, 'Mavzusi').fill('Telefonda aytishdi');
    await field(m, 'Matni').fill('Hozircha joy yo‘q, kutish ro‘yxatida.');
    const promised = await told(m);
    await save(m);
    await m.press('Javobni belgilash');
    await inSheet(m, /^Kutish ro‘yxatiga qo‘ydi/);
    await save(m);
    await m.sees('Talaba kutish ro‘yxatida');
    await m.press(/^Telefonda aytishdi/);
    await m.sees('Hozircha joy yo‘q, kutish ro‘yxatida.');
    await inSheet(m, 'Yopish');
    const { status, letters } = await read(s, a);
    t.check(status === 'waitlist' && letters.length === 1, 'the student should see both');
    await s.open('/notifications');
    await s.sees(promised);
  },

  'a letter in the name of the university is compared before it counts': async (t) => {
    const s = await t.student({ name: named('Madina'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing', 'sent');
    await m.api('POST', `/applications/${a.id}/letters`, { subject: 'Notice of admission', body: 'We are pleased to admit you. Please pay the deposit.' });
    // As if it had come to the mailbox, from an address that only looks like theirs.
    let handled = false;
    await m.page.route('**/api/letters/*/handled', (r) => ((handled = true), r.continue()));
    await pretend(m, `**/api/applications/${a.id}`, (x) => ({ ...x, letters: x.letters.map((l) => ({ ...l, source: 'mail', from: 'admission@university-office.com', suggested: 'accepted', handled })) }));
    await m.open(caseOf(a));
    await m.sees('Yangi xat keldi');
    await m.press('Xatni ochish');
    await m.sees('Manzil rasmiy saytnikidan boshqa');
    await inSheet(m, 'Universitet qabul qildi');
    await save(m);
    await m.sees('Avval yuboruvchi manzilini rasmiy sayt bilan solishtiring.');
    t.check((await read(m, a)).status === 'sent', 'nobody has compared the address yet');
    await sheet(m).getByRole('checkbox', { name: 'Yuboruvchi manzilini rasmiy sayt bilan solishtirdim' }).check();
    await save(m);
    await m.sees('Saqlandi, talabaga xabar berildi');
    t.check(handled && (await read(m, a)).status === 'accepted', 'the letter is dealt with together with the step');
  },

  'an application is taken over and handed to a colleague': async (t) => {
    t.allow(/^404 GET \/api\/(applications|staff\/students)/);
    const name = named('Nodira');
    const s = await t.student({ name, profile: true });
    const a = await t.application(s, { sent: true });
    const [m, other] = [await t.member(), await t.member('other')];
    // The slower one of two has not heard of it when pressing the same button.
    const news = await other.api('GET', '/pulse');
    await pretend(other, '**/api/pulse', () => news);
    await other.open(caseOf(a));
    await m.open(caseOf(a));
    await m.sees('Hali hech kim olmagan');
    await m.page.getByRole('button', { name: 'O‘zimga olish' }).press('Enter');
    await m.sees('Endi bu ariza sizda');
    await m.sees('Bu siz');
    t.check(/hujjatni tekshiring$/.test(await inFocus(m)), 'the button is gone: the keyboard should go on at the next step');
    await other.press('O‘zimga olish');
    await other.sees('Bu arizani ocha olmaysiz');
    t.check((await read(m, a)).staff.name === 'Jasur Toshmatov', 'it should stay with whoever was quicker');

    await m.press('Boshqaga berish');
    await sheet(m).getByLabel('Mas’ul xodim').selectOption({ label: 'Nigora Saidova' });
    await m.sees(/Keyin bu ariza sizning ro‘yxatingizda ko‘rinmaydi/);
    await inSheet(m, 'Arizani berish');
    await m.at('/staff/queue');
    await other.page.reload();
    await other.sees(name);
    await other.sees('Bu siz');
  },

  'a note for us stays with us, one for the student arrives': async (t) => {
    const s = await t.student({ name: named('Feruza'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(caseOf(a));
    await m.type('Yangi izoh', 'Otasi bilan gaplashdim');
    await m.press('Izohni saqlash');
    await m.sees('Izoh saqlandi');
    await m.type('Yangi izoh', 'Ertaga soat 10 da qo‘ng‘iroq qilamiz');
    await m.press('Talaba ham ko‘radi');
    await m.press('Talabaga yuborish');
    await m.sees('Izoh talabaga yuborildi');
    const notes = (await read(s, a)).events.map((e) => e.note).filter(Boolean);
    t.check(notes.length === 1 && notes[0].startsWith('Ertaga'), 'the student should have only what was written for them');
  },

  'the list is searched, walked through and found again as it was': async (t) => {
    const family = `Q${letters()}`;
    const [one, two] = [named('Anora', family), named('Barno', family)];
    const [a, b] = await Promise.all([one, two].map(async (name) => t.application(await t.student({ name, profile: true }), { sent: true })));
    const m = await t.member();
    await m.open('/staff/queue');
    await m.type('Arizani qidirish', family.toLowerCase());
    await m.at(/q=/);
    const row = (name) => m.page.getByRole('link', { name }).filter({ visible: true }).first();
    await row(one).waitFor();
    await row(two).waitFor();
    await m.press(/^Talabada/);
    await m.sees(`Bu ro‘yxatda «${family.toLowerCase()}» yo‘q`);
    await m.press('Hammasini ko‘rish (2)');
    await row(two).waitFor();
    await m.press(/^Navbatda/);
    await row(two).click();
    await m.at(new RegExp(`^${caseOf(b)}\\?.*q=`));
    await m.sees(/^\d+ ta hujjatni tekshiring/);
    if (t.phone) {
      await m.press('Orqaga');
      await m.at(/^\/staff\/queue\?.*q=/);
      await row(one).click();
      await m.at(new RegExp(`^${caseOf(a)}\\?`));
    } else {
      await row(two).focus();
      const up = (await row(one).boundingBox()).y < (await row(two).boundingBox()).y;
      const [there, back] = up ? ['ArrowUp', 'ArrowDown'] : ['ArrowDown', 'ArrowUp'];
      await m.page.keyboard.press(there);
      await m.at(new RegExp(`^${caseOf(a)}\\?.*q=`));
      await m.sees(/^\d+ ta hujjatni tekshiring/);
      await m.page.keyboard.press(back);
      await m.at(new RegExp(`^${caseOf(b)}\\?`));
      await m.page.keyboard.press(there);
      await m.at(new RegExp(`^${caseOf(a)}\\?`));
      // Enter goes over into the case, past all the other rows.
      await m.page.keyboard.press('Enter');
      await m.page.keyboard.press('Tab');
      await t.until(async () => await m.page.evaluate(() => !!document.activeElement.closest('.dk-case')), 'the keyboard should go on in the case');
    }
    await m.page.reload();
    await m.ready();
    await m.sees(one);
  },

  'the day begins with the most urgent application': async (t) => {
    const m = await t.member('admin');
    const { urgent } = await m.api('GET', '/staff/dashboard');
    await m.open('/staff');
    await m.press('Shu arizani ochish');
    await m.at(caseOf(urgent[0]));
    await m.sees(urgent[0].student.name);
  },

  'an office with nothing yet is told what to do first': async (t) => {
    const nothing = (d) => ({ urgent: [], counts: Object.fromEntries(Object.keys(d.counts).map((k) => [k, 0])), data: { drafts: 12, old: 0, reports: 0 }, closing: [], results: [] });
    const alone = ({ team, ...rest }) => ({ ...rest, team: team.slice(0, 1) });
    const admin = await t.member('admin');
    await pretend(admin, '**/api/staff/dashboard', nothing);
    await pretend(admin, '**/api/admin/team', alone);
    await admin.open('/staff');
    await admin.sees('Birinchi arizagacha');
    await admin.page.getByRole('heading', { name: 'Hamkasblaringizni qo‘shing', level: 2 }).waitFor();
    await admin.press('Xodim qo‘shish');
    await admin.at('/staff/team');

    // Students see no institution before one of us has confirmed its data.
    await admin.page.unroute('**/api/admin/team');
    await pretend(admin, '**/api/catalog', ({ countries, ...rest }) => ({ ...rest, countries: countries.map((k) => ({ ...k, entered: 0 })) }));
    await admin.open('/staff');
    await admin.page.getByRole('heading', { name: 'Universitetlar ma’lumotini tasdiqlang', level: 2 }).waitFor();
    await admin.sees('12 ta ma’lumot tasdiqlanishini kutyapti');
    await admin.press('Katalogni ochish');
    await admin.at('/staff/data');

    // Whoever does not set up the office has something to do as well.
    const m = await t.member();
    await pretend(m, '**/api/staff/dashboard', nothing);
    await m.open('/staff');
    await m.sees('Sizni kutayotgan ariza yo‘q');
    await m.press('12 ta ma’lumot tasdiqlanishini kutyapti');
    await m.at('/staff/data/queue');
  },

  'what nobody has confirmed is named before submitting, and leads to the facts': async (t) => {
    const m = await t.member();
    const { universities } = await t.catalog(m);
    const nth = t.openPlaces(universities, 'bachelor', 'us').findIndex((x) => programOf(universities, x).checked.state === 'unknown');
    t.check(nth >= 0, 'the demo should have a programme whose requirements nobody has confirmed');
    const s = await t.student({ name: named('Shahnoza'), profile: true });
    const a = await t.application(s, { sent: true, nth });
    await bring(m, a, 'preparing');
    await m.open(caseOf(a));
    const warned = await m.page.locator('.dk-before li').filter({ hasText: 'tasdiqlanmagan yoki eskirgan' }).innerText();
    const listed = await m.page.locator('.dk-doubts li').count();
    t.check(listed > 0 && warned.includes(`${listed} ta`), `each of them should be named: "${warned}", but ${listed} below`);
    t.check(await m.page.locator('.dk-doubts').getByRole('link', { name: 'Rasmiy sahifa' }).count(), 'the official page should be a press away');
    await m.press('Rasmiy sahifa bilan solishtirish');
    await m.at(`/staff/data/u/${a.university_id}`);
  },

  'a student who does not meet every requirement is noticed before submitting': async (t) => {
    const s = await t.student({ name: named('Shoira'), profile: { certs: [], no_certs: true } });
    const m = await t.member('admin');
    const { universities } = await t.catalog(m);
    const nth = t.openPlaces(universities, 'bachelor', 'student').findIndex((x) => programOf(universities, x).code === 'bachelor-en');
    const a = await t.application(s, { nth, by: 'student' });
    // As if the papers were there and this were a partner: this is about what the student can do.
    await pretend(m, `**/api/applications/${a.id}`, (x) => ({ ...x, status: 'preparing', turn: 'staff', university: { ...x.university, submit: 'cabinet' }, items: x.items.map((i) => (i.staff ? i : { ...i, state: 'verified', doc_id: 1 })) }));
    await m.open(caseOf(a));
    const warned = m.page.locator('.dk-before li').filter({ hasText: 'hamma talabga mos emas' });
    await warned.waitFor();
    await warned.getByRole('link', { name: 'Talablarni ko‘rish' }).click();
    await t.until(async () => await m.page.locator('#dk-stand').evaluate((el) => el.getBoundingClientRect().top < innerHeight), 'the requirements should come into view');
    await m.page.locator('#dk-stand').getByText('Barcha talablar').click();
    await m.page.locator('#dk-stand .checks').first().waitFor();
  },

  'nobody is hurried to submit before the admission opens': async (t) => {
    const today = new Date().toISOString().slice(0, 10);
    const m = await t.member();
    const { universities } = await t.catalog(m);
    const later = t.openPlaces(universities, 'bachelor', 'us').map((x) => programOf(universities, x).intakes.find((i) => i.open > today));
    const nth = later.findIndex(Boolean);
    t.check(nth >= 0, 'the demo should have a partner whose admission opens later');
    const { term, open } = later[nth];
    const s = await t.student({ name: named('Mohira'), profile: true });
    const a = await t.application(s, { sent: true, nth, term });
    await bring(m, a, 'preparing');
    const { due } = await read(m, a);
    t.check(due.on > open, `submitting is due on ${due.on}, but the admission opens on ${open}`);
    await m.open(caseOf(a));
    await m.page.getByRole('heading', { name: /^Qabul \d+.\S+da ochiladi$/, level: 2 }).waitFor();
    t.check(!(await m.page.locator('.dk-next.brand').count()), 'there is nothing to do before that day');
  },

  'a paper that somebody else sends to the university is not asked of us': async (t) => {
    const s = await t.student({ name: named('Laylo'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing');
    // No invented university asks for one.
    const direct = { key: 'recommendation:main', type: 'recommendation', part: 'main', required: true, later: false, staff: true, direct: true, original: false, state: 'staff' };
    await pretend(m, `**/api/applications/${a.id}`, (x) => ({ ...x, items: [...x.items, { ...x.items[0], doc_id: null, langs: null, note: null, ...direct }] }));
    await m.open(caseOf(a));
    await m.sees(/^Buni universitetga boshqa odam o‘zi yuboradi/);
    const paper = m.page.locator('.dk-paper').filter({ hasText: 'Boshqa odam yuboradi' });
    t.check((await paper.count()) === 1 && !(await paper.getByRole('button').count()), 'there should be nothing to upload for it');
    await m.press('Talabaga yozish');
    await sheet(m).getByRole('textbox').waitFor();
  },

  'all papers come as one ZIP with names a university can read': async (t) => {
    const s = await t.student({ name: named('Malika'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await m.open(caseOf(a));
    const file = await m.file(() => m.press('Hammasini yuklab olish'));
    const inside = Object.entries(unzipSync(new Uint8Array(file.bytes)));
    const docs = new Set((await read(m, a)).items.map((i) => i.doc_id).filter(Boolean));
    t.check(inside.length === docs.size, `${docs.size} papers, but ${inside.length} in the ZIP`);
    t.check(inside.every(([name, bytes]) => /^[\w .()-]+\.(pdf|png)$/.test(name.split('/').at(-1)) && bytes.length > 100), `names: ${inside.map(([name]) => name).join(', ')}`);
  },
};
