// The whole way with nothing done behind the scenes: every click of a student and of our
// staff, from the first page to the place at a university. The other walks go into detail.
import { LEFT_SCHOOL } from '../../scripts/calendar.mjs';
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

  // --- a stranger answers a few questions and sees where they can apply
  const s = await t.guest();
  await s.open('/');
  await s.type('O‘zingiz haqingizda yozing', 'Bakalavrda o‘qimoqchiman, IELTS 6.5, maktabni tugatganman, o‘rtacha baho 4.5 / 5, fuqaroligim O‘zbekiston');
  await s.press('Yo‘limni ko‘rsatish');
  // What was understood can be made more exact: the day of the exam.
  await s.page.getByRole('button', { name: 'IELTS 6.5: to‘g‘rilash' }).click();
  await day(sheet(s).getByRole('group', { name: 'Imtihon kuni' }), new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10));
  await inSheet(s, 'Tayyor');
  await sheet(s).waitFor({ state: 'detached' });
  // The questions that decide most, one after the other.
  const says = { parents: 'Ha', interview: 'Ingliz', studied_in: 'O‘zbek', grant: 'Yo‘q' };
  for (let i = 1; i <= 3; i++) {
    const ask = s.page.locator('.wy-ask');
    if (!(await ask.getByText(new RegExp(`^${i}-savol`)).waitFor({ timeout: 3000 }).then(() => true, () => false))) break;
    const q = await ask.locator('[data-q]').first().getAttribute('data-q');
    if (says[q]) await ask.getByRole('radio', { name: says[q], exact: true }).or(ask.getByRole('checkbox', { name: says[q], exact: true })).check();
    await ask.getByRole('button', { name: /^(Keyingisi|O‘tkazib yuborish)$/ }).click();
  }
  await s.page.locator('.wy-result[aria-busy=false]').waitFor();
  const open = (await s.page.locator('.wy-group:is([data-group=now], [data-group=condition]) .wy-n').allInnerTexts()).reduce((n, x) => n + Number(x), 0);
  t.check(open > 0, 'nothing can be applied to now');
  await s.press('Barcha dasturlarni ko‘rish');
  await s.at('/study');
  await s.page.locator('.ld-n').first().waitFor();
  await t.until(async () => open === (await s.page.locator('.lds .ld-state').evaluateAll((all) => all.filter((x) => x.querySelector('.st-mark.now, .st-mark.condition')).reduce((n, x) => n + Number(x.querySelector('b').textContent.replace(/\D/g, '')), 0))), `${open} universities on the first page, another number in the results`);

  // --- a programme in Korea, and an account for it
  await s.page.locator('[data-land=KR] a').click();
  await s.page.waitForFunction(() => [...document.querySelectorAll('.fr-where')].every((x) => x.textContent.includes('Janubiy Koreya')) && document.querySelector('.fr'));
  const place = await s.page.locator('.fr-title').first().innerText();
  await s.page.locator('.fr-title').first().click();
  await s.at(/^\/u\/[^/]+\/[^/]+$/);
  const card = new URL(s.page.url()).pathname;
  await s.sees('Hozir topshirish mumkin');
  await s.press('Ariza boshlash');
  await s.at(/^\/register\?next=/);
  await s.type('Ism va familiya', `Dilnoza ${family}`);
  await s.type('Email', `j${Date.now()}@example.com`);
  await s.type('Parol', t.PASSWORD);
  await s.page.getByRole('checkbox').check();
  await s.press('Ro‘yxatdan o‘tish');
  await s.at(card);
  await s.press('Ariza boshlash');
  await s.at(/^\/apps\/\d+$/);
  const at = new URL(s.page.url()).pathname;

  // --- its papers, one after the other
  const answer = (text) => s.page.locator('.answer', { hasText: text }).waitFor();
  for (;;) {
    await answer(/hujjat kerak|ma’lumot kerak/);
    const says = await s.page.locator('.answer').innerText();
    if (/ma’lumot kerak/.test(says)) break;
    const left = Number(/Yana (\d+)\sta hujjat kerak/.exec(says)?.[1]);
    if (!(await sheet(s).count())) await s.press(/^Yuklash /);
    await sheet(s).waitFor();
    const paper = await sheet(s).getAttribute('aria-label') ?? await sheet(s).getByRole('heading').first().innerText();
    await sheet(s).locator('input[type=file]').first().setInputFiles(await file(paper === 'Foto' ? photo() : pdf('Hujjat', `DILNOZA ${family.toUpperCase()}`)));
    await sheet(s).getByRole('button', { name: 'Yuklash', exact: true }).waitFor();
    for (const ask of await sheet(s).locator('select:visible').all()) if (!(await ask.inputValue())) await ask.selectOption({ index: 1 });
    await inSheet(s, 'Yuklash');
    // The page behind has its new number first, then the sheet goes.
    await sheet(s).waitFor({ state: 'detached' });
    await s.page.waitForFunction((n) => !new RegExp(`Yana ${n}\\s`).test(document.querySelector('.answer')?.innerText ?? ''), left);
  }

  // --- what the forms want to know besides; each part leads back to the application
  await s.press(/^Profilni to‘ldirish Familiya$/);
  await s.at('/profile/person');
  await s.type('Familiya', family);
  await s.type(/^Ism$/, 'Dilnoza');
  await day(group(s, 'Tug‘ilgan sana'), '2008-04-12');
  await s.press('Ayol');
  await s.type('Pasport raqami', 'FA 7654321');
  await day(group(s, 'Pasport muddati'), '2034-01-31');
  await s.type('Telefon', '90 123 45 67');
  await s.type('Yashash manzili', 'Toshkent, Chilonzor 5, 12');
  await s.press('Arizaga qaytish');
  await s.at(at);
  await s.press(/^Profilni to‘ldirish Maktab, litsey yoki kollej$/);
  await s.at('/profile/study');
  // What the first page has asked is not asked again.
  t.check((await field(s, 'Attestatdagi o‘rtacha baho').inputValue()).replace(',', '.') === '4.5', 'the grade of the first page is not here');
  await s.type('Maktab, litsey yoki kollej', '17-maktab');
  await s.type('Tugatgan yil', `${LEFT_SCHOOL}`);
  await s.press('Arizaga qaytish');
  await s.at(at);
  await s.press(/^Profilni to‘ldirish Otangizning ismi$/);
  await s.at('/profile/family');
  await s.type('Otangizning ismi', `${family} Alisher`);
  await s.type('Onangizning ismi', `${family} Nodira`);
  await s.press('Arizaga qaytish');
  await s.at(at);

  await answer('Hammasi tayyor');
  await s.press('Arizani yuborish');
  await inSheet(s, 'Arizani yuborish');
  await answer('Arizangiz yuborildi');

  // --- our staff: every paper, then the university
  const m = await t.member();
  await m.open('/staff/queue');
  await m.type('Arizani qidirish', family);
  await m.at(/q=/); // the list gets shorter a moment later, and what is pressed would move away
  await m.page.locator('.dk-list[aria-busy=false]').waitFor();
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
  await m.sees('Talaba o‘rinni tasdiqlaydimi?');

  // --- the news arrives, and the place is taken
  await s.open('/');
  await s.press(/^Bildirishnomalar/);
  await s.at('/notifications');
  await s.press(new RegExp(`${place}: qabul qilindi`));
  await s.at(at);
  await answer('Siz qabul qilindingiz');
  await s.sees('KR-2027-0091');
  await s.press('O‘rinni tasdiqlash');
  await inSheet(s, 'Ha, tasdiqlayman');
  await answer('O‘rningiz tasdiqlandi');
  await m.open(new URL(m.page.url()).pathname);
  await m.sees('O‘rin tasdiqlandi');
};

export default { 'a stranger answers a few questions and ends with a place at a university': Object.assign(journey, { limit: 300_000 }) };
