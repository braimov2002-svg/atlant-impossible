// The whole way with nothing done behind the scenes: every click of a student and of our
// staff, from the first page to the place at a university. The other walks go into detail.
import { pdf, photo } from '../../scripts/people.mjs';

const field = (p, label) => p.page.getByLabel(label).filter({ visible: true }).first();
const sheet = (p) => p.page.getByRole('dialog').last();
const inSheet = (p, name) => sheet(p).getByRole('button', { name, exact: typeof name === 'string' }).click();
const heading = (p) => p.page.getByRole('heading', { level: 1 }).innerText();
/** A date is three fields. */
const day = async (box, date) => {
  const [y, m, d] = date.split('-').map(Number);
  await box.getByLabel('Kun', { exact: true }).fill(String(d));
  await box.getByLabel('Oy', { exact: true }).selectOption(String(m));
  await box.getByLabel('Yil', { exact: true }).fill(String(y));
};
const group = (p, name) => p.page.getByRole('group', { name });
const file = async (f) => ({ name: f.name, mimeType: f.type, buffer: Buffer.from(await f.arrayBuffer()) });

const journey = async (t) => {
  const family = `Q${Array.from({ length: 8 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('')}`;

  // --- the student: three answers, an account, a profile
  const s = await t.guest();
  await s.open('/');
  await s.press('Bakalavr');
  await s.press('4,5');
  await s.press('IELTS 6.5');
  await s.sees(/^\d+\sta universitetdan \d+\stasi sizga mos$/);
  await s.press('Ro‘yxatdan o‘tib, davom etish');
  await s.at('/register');
  await s.type('Ism va familiya', `Dilnoza ${family}`);
  await s.type('Email', `j${Date.now()}@example.com`);
  await s.type('Parol', t.PASSWORD);
  await s.page.getByRole('checkbox').check();
  await s.press('Ro‘yxatdan o‘tish');
  await s.at('/');

  await s.press('Profilni to‘ldirish');
  await s.at(/^\/profile/);
  await s.open('/profile/goals');
  await s.press('Janubiy Koreya');
  await s.press('Davom etish');
  await s.at('/profile/study');
  await s.type('Maktab, litsey yoki kollej', '17-maktab');
  await s.type('Tugatgan yil', '2026');
  // The certificate is known from the first page: nobody is asked again.
  await s.press('Davom etish');
  await s.at('/profile/person');
  await s.type('Familiya', family);
  await s.type(/^Ism$/, 'Dilnoza');
  await day(group(s, 'Tug‘ilgan sana'), '2008-04-12');
  await s.press('Ayol');
  await s.type('Pasport raqami', 'FA 7654321');
  await day(group(s, 'Pasport muddati'), '2034-01-31');
  await s.type('Telefon', '90 123 45 67');
  await s.type('Yashash manzili', 'Toshkent, Chilonzor 5, 12');
  await s.press('Davom etish');
  await s.at('/profile/family');
  await s.type('Otangizning ismi', `${family} Alisher`);
  await s.type('Onangizning ismi', `${family} Nodira`);
  await s.press('Tayyor');
  await s.sees('Profil to‘liq');

  // --- a university, its papers, one press
  await s.press('Universitetlarni ko‘rish');
  await s.at('/universities');
  await s.sees(/^\d+\sta universitetdan \d+\stasiga topshira olasiz$/);
  // They want Korea: the first one on the list is there.
  await s.page.locator('.pl-list').first().getByText('Janubiy Koreya').first().waitFor();
  const place = await s.page.locator('.pl-open').first().innerText();
  await s.page.locator('.pl-open').first().click();
  await s.at(/^\/u\//);
  await s.press(/^(Shu universitetga topshirish|Ariza boshlash)$/);
  await s.at(/^\/apps\/\d+$/);
  const at = new URL(s.page.url()).pathname;
  const answer = (text) => s.page.locator('.answer', { hasText: text }).waitFor();
  for (;;) {
    await answer(/hujjat kerak|Hammasi tayyor/);
    const says = await s.page.locator('.answer').innerText();
    if (/Hammasi tayyor/.test(says)) break;
    const left = Number(/Yana (\d+)\sta hujjat kerak/.exec(says)?.[1]);
    if (!(await sheet(s).count())) await s.press(/^Yuklash /);
    await sheet(s).waitFor();
    const paper = await sheet(s).getAttribute('aria-label') ?? await sheet(s).getByRole('heading').first().innerText();
    await sheet(s).locator('input[type=file]').first().setInputFiles(await file(paper === 'Foto' ? photo() : pdf('Hujjat', `DILNOZA ${family.toUpperCase()}`)));
    await sheet(s).getByRole('button', { name: 'Yuklash', exact: true }).waitFor();
    for (const ask of await sheet(s).locator('select:visible').all()) if (!(await ask.inputValue())) await ask.selectOption({ index: 1 });
    await inSheet(s, 'Yuklash');
    await s.page.waitForFunction((n) => !new RegExp(`Yana ${n}\\s`).test(document.querySelector('.answer')?.innerText ?? ''), left);
  }
  await s.press('Arizani yuborish');
  await inSheet(s, 'Arizani yuborish');
  await answer('Arizangiz yuborildi');

  // --- our staff: every paper, then the university
  const m = await t.member();
  await m.open('/staff/queue');
  await m.type('Arizani qidirish', family);
  await m.press(new RegExp(`Dilnoza ${family}`, 'i'));
  await m.at(/^\/staff\/queue\/\d+/);
  await m.press('Tekshirishni boshlash');
  await m.at(/check=/);
  while (/check=/.test(m.page.url())) {
    const was = await heading(m);
    await m.press('To‘g‘ri');
    await m.page.waitForFunction((w) => !/check=/.test(location.search) || document.querySelector('h1')?.innerText !== w, was);
  }
  await m.press('Topshirishga tayyorlash');
  await inSheet(m, 'Saqlash va talabaga aytish');
  await m.press('Topshirildi');
  await sheet(m).getByRole('textbox', { name: 'Universitetdagi ariza raqami' }).fill('KR-2027-0091');
  await inSheet(m, 'Saqlash va talabaga aytish');
  await m.press('Universitet javob berdi');
  await inSheet(m, /^Qabul qildi/);
  await day(sheet(m), new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10));
  await inSheet(m, 'Saqlash va talabaga aytish');
  await m.sees('Talaba bu o‘rinni oladimi?');

  // --- the news arrives, and the place is taken
  await s.open('/');
  await s.press(/^Bildirishnomalar/);
  await s.at('/notifications');
  await s.press(new RegExp(`${place}: qabul qilindi`));
  await s.at(at);
  await answer('Qabul qilindingiz!');
  await s.sees('KR-2027-0091');
  await s.press('O‘rinni qabul qilaman');
  await inSheet(s, 'Ha, qabul qilaman');
  await answer('Siz o‘rinni qabul qildingiz');
  await m.open(new URL(m.page.url()).pathname);
  await m.sees('O‘rin tasdiqlandi');
};

export default { 'a stranger answers three questions and ends with a place at a university': Object.assign(journey, { limit: 300_000 }) };
