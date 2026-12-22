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
    await m.press('O‘zimga olish');
    await m.sees('Talaba endi sizda');
    await other.press('O‘zimga olish'); // too late
    await other.sees('Bu talabaga boshqa xodim biriktirilgan.');
    await other.sees('Jasur Toshmatov');
    await other.seesNot('O‘zimga olish');

    await m.page.reload();
    await m.press('Qaytarib berish');
    await yes(m, 'Qaytarib berish');
    await m.sees('Talaba qaytarildi');
    await m.sees('O‘zimga olish');
  },

  'a wrong paper goes back with a reason, and the next one opens': async (t) => {
    const s = await t.student({ name: named('Malika'), profile: true });
    const { id } = await t.application(s, { sent: true });
    const a = await t.member('admin');
    await a.open(await pageOf(s));
    await a.press('Tekshirishni boshlash');
    const title = sheet(a).getByRole('heading').first();
    const first = await title.innerText();
    await a.press('Noto‘g‘ri');
    await a.press('Talabaga qaytarish');
    await a.sees('Sababini yozing: talaba nimani tuzatishni bilishi kerak.');
    await a.press('Xira');
    await a.press('Talabaga qaytarish');
    await a.sees('Talabaga xabar berildi');
    await a.page.waitForFunction((was) => document.querySelector('dialog[open] h2')?.innerText !== was, first);
    await a.press('To‘g‘ri');
    await a.sees('Hujjat tasdiqlandi');
    await a.press('Yopish');
    await a.sees('Talabadan kutyapmiz');
    await a.sees(/^Almashtirishi kerak: Rasm xira/);

    const all = await papers(s);
    t.check(all.filter((d) => d.status === 'rejected').length === 1 && all.filter((d) => d.status === 'verified').length === 1, 'one paper should be wrong and one right');
    t.check((await s.api('GET', `/applications/${id}`)).status === 'fix', 'the application should be back with the student');
    await s.open('/docs');
    await s.sees(/Rasm xira/);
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
    t.check((await a.page.evaluate(() => navigator.clipboard.readText())) === 'AA7654321', 'the number should be ready to be pasted');

    await s.open('/profile/person');
    t.check((await s.page.getByLabel('Pasport raqami').inputValue()) === 'AA7654321', 'the student should see what we wrote');
  },

  'a message comes by itself and is answered': async (t) => {
    const name = named('Sevara');
    const s = await t.student({ name });
    const a = await t.member('admin');
    await a.open('/staff/messages');
    await s.api('POST', '/messages', { body: 'Pasportim qachon kerak?' });
    const line = a.page.getByRole('link', { name: new RegExp(name) });
    await line.filter({ hasText: '1 ta o‘qilmagan xabar' }).waitFor({ timeout: 40_000 });
    await line.click();
    await a.at(new RegExp(`^/staff/messages\\?student=${await idOf(s)}$`));
    const said = (p, text) => p.page.locator('.chat').getByText(text).waitFor();
    await said(a, 'Pasportim qachon kerak?');
    await a.type('Xabar yozing', 'Hujjat yuborishdan oldin.');
    await a.press('Yuborish');
    await said(a, 'Hujjat yuborishdan oldin.');
    await s.api('POST', '/messages', { body: 'Rahmat, tushundim.' });
    await said(a, 'Rahmat, tushundim.');
    await s.open('/messages');
    await said(s, 'Hujjat yuborishdan oldin.');

    if (t.phone) {
      await a.page.goBack();
      await a.sees('Rahmat, tushundim.');
      await line.click();
    }
    await a.press(name);
    await a.at(await pageOf(s));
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
    t.check(/^Здравствуйте, .*\n\n1\. Заполните в профиле/.test(await field(a, 'Xabar').inputValue()), 'the reminder should speak Russian and name what is missing');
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
    t.check((await a.page.evaluate(() => navigator.clipboard.readText())) === link, 'the link should be ready to be pasted');
    await a.press('Tayyor');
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
  },
};
