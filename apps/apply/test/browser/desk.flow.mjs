import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { photo, sends } from '../../scripts/people.mjs';

/** Somebody who is the only one of this name: the demo fills up with people. */
const letters = () => Array.from({ length: 9 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('');
const named = (given, family = `Q${letters()}`) => `${given} ${family}`;
const surname = (name) => name.split(' ')[1];
const caseOf = ({ id }) => `/staff/queue/${id}`;
const read = (p, { id }) => p.api('GET', `/applications/${id}`);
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
    else await m.page.keyboard.press('1');
    await goesOn(m, second);
    await m.press('To‘g‘ri');
    await m.at(caseOf(a));
    await m.sees('Hamma hujjatlar tekshirildi');
    await m.press('Topshirishga tayyorlash');
    await save(m);
    await m.sees('Arizani universitetga topshiring');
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
    t.check((await reason.inputValue()).endsWith('Kunduzi oling.'), 'the reason should still be there');
    await m.press('Orqaga');
    await inSheet(m, 'Qolish');
    await m.press('Talabaga qaytarish');
    await goesOn(m, first);
    await m.press('Orqaga');
    await m.sees('Talaba tuzatyapti');
    const back = await read(m, a);
    t.check(back.status === 'fix' && back.items.filter((i) => i.state === 'rejected').length === 1, 'one paper should be back with the student');

    await s.open(`/apps/${a.id}`);
    await s.sees(/Kunduzi oling\./);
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
  },

  'an application is submitted, and its number and password are kept': async (t) => {
    t.allow(/^403 GET \/api\/applications\/\d+\/portal/);
    const name = named('Kamila');
    const s = await t.student({ name, profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing');
    await m.open(caseOf(a));
    if (t.phone) await m.page.getByText('Ariza uchun ma’lumotlar').click();
    const family = surname(name).toUpperCase();
    await m.press(new RegExp(`^${family} `));
    t.check((await m.page.evaluate(() => navigator.clipboard.readText())) === family, 'the surname should be ready to be pasted');
    await m.press('Topshirildi');
    const [number, secret] = [`KR-${letters()}`, `sir ${letters()}`];
    t.check(!(await field(m, 'Kabinet manzili').inputValue()), 'the page about applying is not the portal: only a person knows its address');
    await field(m, 'Universitetdagi ariza raqami').fill(number);
    await field(m, 'Kabinet manzili').fill('kabinet');
    await field(m, 'Kabinet logini').fill('dongseo-7');
    await field(m, 'Kabinet paroli').fill(secret);
    await save(m);
    await m.sees('Havola https:// bilan boshlanadi.');
    await field(m, 'Kabinet manzili').fill('https://apply.example.ac.kr');
    const promised = await told(m);
    await save(m);
    await m.sees(number);
    await m.seesNot(secret);
    await m.press('Ko‘rsatish');
    await m.sees(secret);

    // Whoever does not keep it cannot look at the password.
    await m.press('Boshqaga berish');
    await sheet(m).getByLabel('Mas’ul xodim').selectOption({ label: 'Hech kim, navbatga qaytsin' });
    await inSheet(m, 'Navbatga qaytarish');
    await m.sees('Ariza navbatga qaytdi');
    await m.page.reload();
    await m.press('Ko‘rsatish');
    await m.sees(/^Parolni faqat ariza mas’uli ko‘radi/);
    await m.press('O‘zimga olish');
    await m.sees('Endi bu ariza sizda');
    await m.press('Ko‘rsatish');
    await m.sees(secret);

    await m.open('/staff/queue?filter=all');
    await m.type('Arizani qidirish', number.slice(5).toUpperCase());
    await m.sees(name);
    await s.open(`/apps/${a.id}`);
    await s.sees(number);
    await s.open('/notifications');
    await s.sees(promised);
  },

  'a colleague was quicker: nothing typed is lost, and the new state is shown': async (t) => {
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
    t.check(now.status === 'sent' && now.portal.number === 'A-2027' && now.events.at(-1).unusual, 'the step should be saved and marked as unusual');
  },

  'the university invites, admits, and the student takes the place': async (t) => {
    const s = await t.student({ name: named('Gulnoza'), profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    await bring(m, a, 'preparing', 'sent', 'review');
    const promised = [];
    const inTwenty = new Date(Date.now() + 20 * 864e5);
    const day = async () => {
      await field(m, 'Kun').fill(String(inTwenty.getUTCDate()));
      await sheet(m).getByLabel('Oy', { exact: true }).selectOption(String(inTwenty.getUTCMonth() + 1));
      await field(m, 'Yil').fill(String(inTwenty.getUTCFullYear()));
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
    await day();
    promised.push(await told(m));
    await save(m);
    await m.sees('Talaba bu o‘rinni oladimi?');
    await m.press('O‘rinni oldi');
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
    await m.press('Qo‘lda qo‘shish');
    await save(m);
    await m.sees('Mavzusini yozing.');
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

  'an application is taken over and handed to a colleague': async (t) => {
    t.allow(/^404 GET \/api\/(applications|staff\/students)/);
    const name = named('Nodira');
    const s = await t.student({ name, profile: true });
    const a = await t.application(s, { sent: true });
    const [m, other] = [await t.member(), await t.member('other')];
    await m.open(caseOf(a));
    await m.sees('Hali hech kim olmagan');
    await m.press('O‘zimga olish');
    await m.sees('Endi bu ariza sizda');
    await m.sees('Bu siz');
    await other.open(caseOf(a));
    await other.sees('Bu arizani ocha olmaysiz');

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
    await m.press(/^Tuzatishda/);
    await m.sees(`«${family.toLowerCase()}» topilmadi`);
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

  'the data of a university are compared with its own page before submitting': async (t) => {
    const m = await t.member();
    const { universities } = await m.api('GET', '/catalog');
    const confirmed = new Set(universities.filter((u) => u.checked_by).map((u) => u.id));
    const left = t.openPlaces(universities).flatMap((x, nth) => (confirmed.has(x.university_id) ? [] : [nth]));
    t.check(left.length > 1, 'every university has been confirmed: start the demo afresh');
    const s = await t.student({ name: named('Shahnoza'), profile: true });
    const a = await t.application(s, { sent: true, nth: left[t.phone ? 0 : 1] });
    await bring(m, a, 'preparing');
    await m.open(caseOf(a));
    await m.sees('Rasmiy sahifa bilan solishtiring.');
    await m.press('Solishtirish');
    t.check(/^https?:/.test(await sheet(m).getByRole('link').first().getAttribute('href')), 'the official page should be a press away');
    await inSheet(m, 'To‘g‘ri, tekshirdim');
    await m.sees('Tekshirilgan deb belgilandi');
    await m.page.getByText('Rasmiy sahifa bilan solishtiring.').first().waitFor({ state: 'hidden' });
    const now = (await m.api('GET', '/catalog')).universities.find((u) => u.id === a.university_id);
    t.check(now.checked_by === 'staff', 'nobody should be asked again for the next student');
  },

  'a paper that somebody else sends to the university is not asked of us': async (t) => {
    const m = await t.member();
    const { universities } = await m.api('GET', '/catalog');
    const nth = t.openPlaces(universities).findIndex((x) => universities.find((u) => u.id === x.university_id).programs.find((p) => p.code === x.program_code).docs.some((d) => d.direct && d.required));
    const s = await t.student({ name: named('Laylo'), profile: true });
    const a = await t.application(s, { sent: true, nth });
    await bring(m, a, 'preparing');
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
    const [file] = await Promise.all([m.page.waitForEvent('download'), m.press('Hammasini yuklab olish')]);
    const inside = Object.entries(unzipSync(new Uint8Array(readFileSync(await file.path()))));
    const docs = new Set((await read(m, a)).items.map((i) => i.doc_id).filter(Boolean));
    t.check(inside.length === docs.size, `${docs.size} papers, but ${inside.length} in the ZIP`);
    t.check(inside.every(([name, bytes]) => /^[\w .()-]+\.(pdf|png)$/.test(name.split('/').at(-1)) && bytes.length > 100), `names: ${inside.map(([name]) => name).join(', ')}`);
  },
};
