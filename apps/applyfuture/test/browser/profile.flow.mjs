import { unzipSync } from 'fflate';
import { LEFT_SCHOOL } from '../../scripts/calendar.mjs';

const field = (p, label) => p.page.getByLabel(label).filter({ visible: true }).first();
/** A date is three fields. */
const day = async (p, label, date) => {
  const [y, m, d] = date.split('-').map(Number);
  const box = p.page.getByRole('group', { name: label });
  await box.getByLabel('Kun').fill(String(d));
  await box.getByLabel('Oy').selectOption(String(m));
  await box.getByLabel('Yil').fill(String(y));
};
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
/** How many programmes are in A, B and C, beside the parts or in the strip above them. */
const numbers = async (p) => {
  const found = await p.page.waitForFunction(() => {
    const list = [...document.querySelectorAll('.an-rows, .an-three')].find((x) => x.offsetParent);
    return list?.ariaBusy === 'false' && [...list.querySelectorAll('.an-n')].map((x) => Number(x.textContent.replace(/\D/g, '')));
  });
  return found.jsonValue();
};
const told = async (p) => (await p.api('GET', '/profile')).profile;
/** Where the keyboard goes on. */
const focused = (p, what) => p.page.waitForFunction((css) => document.activeElement?.matches(css), what);
const BELL = /^Bildirishnomalar/;
/** Asked just as somebody left, or for their device afterwards: the server has to refuse it. */
const LEFT = /^401 (GET \/api\/pulse|DELETE \/api\/push)/;
/** A file sent here from another app and left alone (public/sw.js keeps it): the next person on this device must not be offered it. */
const leaves = (p) => p.page.evaluate(async () => (await caches.open('apply-shared')).put('/shared/0', new Response('pasport')));
const waiting = (p) => p.page.evaluate(async () => (await (await caches.open('apply-shared')).keys()).length);

export default {
  'somebody new answers part by part and ends at the universities': async (t) => {
    const s = await t.student();
    if (t.phone) await s.page.setViewportSize({ width: 360, height: 640 });
    await s.open('/profile');
    if (t.phone) {
      await s.sees(/^\d+ ta savol qoldi/);
      const [first, menu] = await Promise.all([s.page.getByRole('link', { name: 'Boshlash' }), s.page.locator('.nav')].map((x) => x.boundingBox()));
      t.check(first.y + first.height < menu.y, 'the first step should be in sight on a small phone too');
      await s.press('Boshlash');
    }
    await s.at('/profile/goals');
    await s.press('Bakalavr');
    await s.press('Janubiy Koreya');
    const [, , before] = await numbers(s);
    await s.press('Davom etish');

    await s.at('/profile/study');
    await focused(s, '.pf-top');
    await s.press('Maktab');
    await s.press('Ha, tugatganman');
    await s.type('Maktab, litsey yoki kollej', '17-maktab');
    await s.type('Tugatgan yil', `${LEFT_SCHOOL}`);
    await s.type('Attestatdagi o‘rtacha baho', '46');
    await s.seesNot('Foizda bu');
    await s.type('Attestatdagi o‘rtacha baho', '4,6');
    await s.sees('Foizda bu 90%');
    await s.press('Davom etish');

    await s.at('/profile/certs');
    await s.press('Sertifikat qo‘shish');
    await field(s, 'Imtihon').selectOption('ielts');
    await s.type('Ball', '6.5');
    await field(s, 'Ball').press('Enter');
    await s.press(/^IELTS 6\.5 ?Imtihon kunini yozing/);
    await day(s, 'Imtihon kuni', ago(60));
    await s.press('Saqlash');
    await s.press(/^IELTS 6\.5 ?\d{4}.yil \S+gacha amal qiladi/);
    await s.press('Yopish');
    await s.press('Davom etish');

    await s.at('/profile/person');
    await s.type('Familiya', 'karimova');
    await s.type(/^Ism$/, 'malika');
    await day(s, 'Tug‘ilgan sana', '2008-04-12');
    await s.press('Ayol');
    await s.press('O‘zbekiston');
    await s.type('Pasport raqami', 'fa 1234567');
    await day(s, 'Pasport muddati', '2034-01-31');
    await s.type('Telefon', '90 123 45 67');
    await s.type('Yashash manzili', 'Toshkent, Chilonzor 5, 12');
    await s.press('Davom etish');

    await s.at('/profile/family');
    await s.sees('Javobsiz qoldi:');
    await s.press('Javob berish'); // nothing else is open: the button leads to the question itself
    await focused(s, "[data-at='family.father_name'] input");
    await s.type('Otangizning ismi', 'Karimov Alisher');
    await s.type('Onangizning ismi', 'Karimova Nodira');
    await s.press('Tayyor');
    await s.at('/profile');
    await s.sees('Profil to‘liq');

    const [a, b, c] = await numbers(s);
    t.check(a + b > 0 && c < before, `with everything told more should be open than ${a}, ${b}, ${c}`);
    await s.press('Universitetlarni ko‘rish');
    await s.at('/study'); // only once everything has arrived
    const { person, school, certs, family, extra } = await told(s);
    t.check(extra.citizenship === 'UZ' && school.kind === 'school' && school.finished, 'what the rules ask should be kept');
    t.check(person.surname === 'KARIMOVA' && person.passport_no === 'FA1234567' && person.phone === '+998901234567', 'the person should be kept as the forms need it');
    t.check(school.grade === 4.6 && certs.length === 1 && family.mother_name === 'KARIMOVA NODIRA', 'school, certificate and parents should be kept');
  },

  'a mistake is explained beside its field once it is left, and Cyrillic letters get a Latin offer': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/profile/person');
    const passport = field(s, 'Pasport raqami');
    await passport.fill('FA12');
    await s.seesNot('Ikki harf va yetti raqam');
    await s.seesNot('1 ta javobni tekshiring');
    await passport.press('Tab');
    await s.sees('Ikki harf va yetti raqam');
    await s.sees('1 ta javobni tekshiring');
    await passport.fill('FA7654321');
    await s.seesNot('Ikki harf va yetti raqam');

    const phone = field(s, 'Telefon');
    await phone.fill('90 123 45');
    await phone.press('Tab');
    await s.sees('Raqam noto‘g‘ri.');
    await phone.fill('8 90 123 45 67');
    await phone.press('Tab');
    await s.seesNot('Raqam noto‘g‘ri.');

    await s.type('Familiya', 'Шарипова');
    await s.press('SHARIPOVA deb yozish');
    await s.sees('Saqlandi');
    const { person } = await told(s);
    t.check(person.surname === 'SHARIPOVA' && person.passport_no === 'FA7654321' && person.phone === '+998901234567', 'the corrected answers should be kept');
  },

  'answers are kept without a button and are there on another day': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/profile');
    await s.press(/^Ta’lim/);
    await s.at('/profile/study');
    await s.type('Shahar yoki tuman', 'Samarqand');
    await s.sees('Saqlandi');
    await s.page.reload();
    await s.ready();
    t.check((await field(s, 'Shahar yoki tuman').inputValue()) === 'Samarqand', 'the answer should be there after a reload');
    await s.type('Shahar yoki tuman', 'Buxoro');
    await s.sees('Saqlandi');
    await s.page.goBack();
    await s.at('/profile');
    await s.sees('Profil to‘liq');
    await s.press(/^Ta’lim/);
    await s.at('/profile/study');
    await s.seesNot('Saqlandi'); // nothing was written since
  },

  'an answer that does not arrive stays on the page, is sent again, and nobody leaves without being asked': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/settings');
    await s.press('Profil');
    await s.at('/profile');
    await s.press(/^Ta’lim/);
    await s.at('/profile/study');
    let down = true;
    await s.page.route('**/api/profile', (r) => (down && r.request().method() === 'PATCH' ? r.abort() : r.continue()));
    await s.type('Shahar yoki tuman', 'Buxoro');
    await s.sees('Yozganlaringiz shu yerda turibdi');
    await s.press(BELL);
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.at('/profile/study');
    await s.page.goBack(); // between the parts nothing is lost and nothing is asked
    await s.at('/profile');
    await s.page.goBack();
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.seesNot('Saqlanmagan o‘zgarishlar bor'); // asked once
    await s.at('/profile');
    await s.press(/^Ta’lim/);
    await s.at('/profile/study');
    t.check((await field(s, 'Shahar yoki tuman').inputValue()) === 'Buxoro', 'the text should still be there');
    down = false;
    await s.press('Qayta urinish');
    await s.sees('Saqlandi');
    await s.seesNot('Yozganlaringiz shu yerda turibdi');

    await s.ctx.setOffline(true);
    await s.type('Shahar yoki tuman', 'Nukus');
    await s.sees('Yozganlaringiz shu yerda turibdi');
    await s.seesNot('Qayta urinish'); // without internet there is nothing to press
    await s.ctx.setOffline(false);
    await s.sees('Saqlandi'); // by itself
    await s.press(BELL);
    await s.at('/notifications');
    t.check((await told(s)).school.city === 'Nukus', 'the answer should have arrived');
  },

  'two open windows keep each other’s answers': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/profile/study');
    const other = await s.ctx.newPage();
    await other.goto(s.page.url());
    await other.getByLabel('Shahar yoki tuman').waitFor();
    await s.type('Maktab, litsey yoki kollej', '5-maktab');
    await s.sees('Saqlandi');
    await other.getByLabel('Shahar yoki tuman').fill('Navoiy');
    await other.getByText('Saqlandi').filter({ visible: true }).first().waitFor();
    const { school } = await told(s);
    t.check(school.name === '5-maktab' && school.city === 'Navoiy', `one window has overwritten the other: ${school.name}, ${school.city}`);
  },

  'a certificate is added, put right and removed; «none yet» is an answer too': async (t) => {
    const s = await t.student({ profile: { certs: [] } });
    await s.open('/profile/certs');
    await s.press(/^Hali sertifikatim yo‘q/);
    await s.sees('Saqlandi');
    t.check((await told(s)).no_certs, '«none yet» should be kept');

    await s.press('Sertifikat qo‘shish');
    await s.press('Saqlash');
    await s.sees('Bu joyni to‘ldiring.');
    await field(s, 'Imtihon').selectOption('ielts');
    await s.seesNot('Bu joyni to‘ldiring.'); // what has only just appeared is no mistake yet
    await s.type('Ball', '12');
    await s.press('Saqlash');
    await s.sees('Bu imtihonda bunday ball bo‘lmaydi.');
    await s.type('Ball', '6');
    await field(s, 'Kun').fill('10');
    await s.press('Saqlash');
    await s.sees('Kun, oy va yilni to‘liq yozing.');
    await field(s, 'Kun').fill('');
    await s.press('Saqlash');
    await s.press(/^IELTS 6\.0 ?Imtihon kunini yozing/);
    await s.type('Ball', '7');
    await s.press('Yopish');
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.press('Saqlash');
    await s.press(/^IELTS 7\.0 ?Imtihon kunini yozing/);
    const [taken, ends] = [-200, 530].map((days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10));
    await day(s, 'Imtihon kuni', taken);
    await s.press('Saqlash');
    await s.press(new RegExp(`^IELTS 7\\.0 ?${ends.slice(0, 4)}.yil ${Number(ends.slice(8))}.\\S+gacha amal qiladi`)); // two years, and not a day more
    await s.press('O‘chirish');
    await s.sees('IELTS 7.0 o‘chirilsinmi?');
    await s.page.getByRole('dialog', { name: 'IELTS 7.0 o‘chirilsinmi?' }).getByRole('button', { name: 'O‘chirish' }).click();
    await s.sees(/^Hali sertifikatim yo‘q/);
    await s.page.waitForFunction(() => !document.querySelector('dialog[open]')); // the page shows it at once, the sheet waits for the server
    t.check(!(await told(s)).certs.length, 'the certificate should be gone');
    await focused(s, '.pf-box button:not(dialog *)');
  },

  'half a certificate is not lost on the way back, the same one is not kept twice, and the list has an end': async (t) => {
    const cert = (test, score) => ({ test, score, date: '', number: '' });
    const s = await t.student({ profile: { certs: [1, 2, 3, 4, 5, 6].flatMap((n) => [cert('topik', n), cert('cefr_en', n)]).slice(1) } });
    await s.open('/settings');
    await s.press('Profil');
    await s.press(/^Sertifikatlar/);
    await s.at('/profile/certs');
    await s.press('Sertifikat qo‘shish');
    await field(s, 'Imtihon').selectOption('topik');
    await s.press('3');
    await s.page.goBack();
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.seesNot('Saqlanmagan o‘zgarishlar bor');
    await s.at('/profile/certs');
    await s.press('Saqlash');
    await focused(s, '.pf-box button:not(dialog *)');
    t.check((await told(s)).certs.length === 11, 'TOPIK 3 was there already');

    await s.press('Sertifikat qo‘shish');
    await field(s, 'Imtihon').selectOption('ielts');
    await s.type('Ball', '6.5');
    await s.press('Saqlash');
    await s.page.getByRole('dialog').waitFor({ state: 'detached' }); // its title says the same as the button
    await s.sees('Ko‘pi bilan 12 ta sertifikat saqlanadi.');
    await s.seesNot('Sertifikat qo‘shish');
  },

  'what is not needed is not called done, and nobody is sent where an application is under way': async (t) => {
    const family = { father_name: '', father_job: '', mother_name: '', mother_job: '', father_phone: '', mother_phone: '', sponsor: '' };
    const s = await t.student({ profile: { family, goals: { level: 'bachelor', countries: ['DE', 'IT'], fields: [], teach: [], budget: null, term: '' } } });
    await s.open('/profile');
    await s.sees('Profil to‘liq');
    await s.sees('Faqat Koreya uchun kerak');
    // Nothing is open to this student yet: nobody is told to choose a university, but what comes nearest is there.
    await s.sees('Javoblaringiz tayyor. Natijalarda yana nima yetishmayotgani yozilgan.');
    await s.sees('Bularga bir qadam qoldi');
    await s.seesNot(/^Universitet tanlang/);
    const first = s.page.locator('main a[href^="/u/"]').first();
    const [, , slug, program_code] = (await first.getAttribute('href')).split('/');
    const { id: university_id } = (await t.catalog(s)).universities.find((u) => u.slug === slug);
    await s.api('POST', '/applications', { university_id, program_code });
    await s.open('/profile');
    await s.sees('Natijalarni ko‘rish');
    await numbers(s);
    t.check(!(await s.page.locator(`main a[href^="/u/${slug}/"]`).count()), 'an application is already under way there');
  },

  '«it does not matter» is an answer: nothing is left to ask, and what is open now comes first': async (t) => {
    const s = await t.student({ profile: { goals: { level: 'bachelor', countries: [], fields: [], teach: [], budget: null, term: '' }, extra: { citizenship: 'UZ', parents: 'same', unsure: ['countries', 'fields', 'term'] } } });
    await s.open('/profile');
    await s.sees('Profil to‘liq');
    await s.sees('Topshirish mumkin');
    t.check((await numbers(s))[0] > 0, 'with a certificate and good marks something is open');
    await s.open('/profile/goals');
    t.check(await s.page.locator("[data-q='countries']").getByRole('checkbox', { name: 'Farqi yo‘q' }).isChecked(), 'the answer should be seen');
    await s.open('/profile');
    await s.press('Universitetlarni ko‘rish');
    await s.at('/study');
  },

  'the password is changed with the current one': async (t) => {
    t.allow(/400 POST \/api\/auth\/me/);
    const s = await t.student({ profile: true });
    await s.open('/settings');
    await s.press(/^Parol/);
    await s.type('Hozirgi parol', 'boshqa-parol');
    await s.type('Yangi parol', 'yangi');
    await s.press('Parolni almashtirish');
    await s.sees('Parol kamida 8 belgidan iborat bo‘lsin.');
    await s.type('Yangi parol', 'yangi-parol');
    await s.press('Parolni almashtirish');
    await s.sees('Hozirgi parol noto‘g‘ri.');
    await s.type('Hozirgi parol', t.PASSWORD);
    await s.type('Yangi parol', 'Parol2026');
    await field(s, 'Yangi parol').press('Enter');
    await s.sees('Bu parolni topish oson.');
    await focused(s, "input[autocomplete='new-password'][aria-invalid='true']"); // the field it is about
    await s.type('Yangi parol', 'yangi-parol');
    await field(s, 'Yangi parol').press('Enter');
    await s.sees('Parol almashtirildi');
    await (await t.guest()).api('POST', '/auth/login', { email: s.email, password: 'yangi-parol' });
    await s.page.reload();
    await s.ready();
    await s.at('/settings');
    // Only the answer is lost on the way: the new one holds already, and the second press does not call the old one wrong.
    t.allow(/net::ERR_FAILED/);
    await s.page.route('**/api/auth/me', async (r) => (await r.fetch(), await r.abort()), { times: 1 });
    await s.press(/^Parol/);
    await s.type('Hozirgi parol', 'yangi-parol');
    await s.type('Yangi parol', 'uchinchi-parol');
    await s.press('Parolni almashtirish');
    await s.sees(/^Internetga ulanib bo‘lmadi/);
    await s.press('Parolni almashtirish');
    await s.sees('Parol almashtirildi');
    await (await t.guest()).api('POST', '/auth/login', { email: s.email, password: 'uchinchi-parol' });
  },

  'language and appearance change at once and stay': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/settings');
    await s.press('Русский');
    await s.sees('Оформление');
    await s.press('Тёмное');
    await s.page.reload();
    await s.ready();
    await s.sees('Оформление');
    t.check((await s.page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'the dark appearance should stay');
    t.check((await s.api('GET', '/auth/state')).user.lang === 'ru', 'letters should come in the new language too');
  },

  'signing out leads straight to the page for visitors': async (t) => {
    t.allow(LEFT);
    const s = await t.student({ profile: true });
    await s.open('/settings');
    await s.ctx.setOffline(true);
    await s.press('Chiqish');
    await s.sees(/^Internetga ulanib bo‘lmadi/); // still signed in, and told so
    await s.at('/settings');
    await s.ctx.setOffline(false);
    // A slow connection: home would open meanwhile, and be refused everything it asks for.
    await s.page.route('**/api/auth/state', async (r) => (await new Promise((ok) => setTimeout(ok, 600)), r.continue()));
    const asked = [];
    s.page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await leaves(s);
    await s.press('Chiqish');
    await s.sees('Kirish');
    t.check(!(await waiting(s)), 'a file nobody used should be gone too');
    t.check(!asked.some((x) => /applications|documents/.test(x)), 'home should not open once more for somebody who has left');

    // A message that is only half written would be gone for good: that is asked first.
    const o = await t.student();
    await o.open('/messages');
    await o.page.getByRole('main').getByRole('textbox').last().fill('Savolim bor edi');
    if (t.phone) await o.press('Profil');
    await o.press('Sozlamalar');
    await o.press('Chiqish');
    await o.sees('Saqlanmagan o‘zgarishlar bor');
    await o.press('Qolish');
    await o.at('/settings');
    await o.press('Chiqish');
    await o.press('Chiqib ketish');
    await o.sees('Kirish');
  },

  'somebody takes along all that we have of them': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { sent: true });
    const m = await t.member();
    const letter = Buffer.from('Offer letter of the university');
    const { id: file } = await m.api('POST', '/files', Buffer.concat([Buffer.from('%PDF-1.4\n'), letter]), { 'x-name': 'offer.pdf', 'x-size': String(letter.length + 9), 'content-type': 'application/octet-stream' });
    await m.api('POST', `/applications/${a.id}/letters`, { subject: 'Offer', body: 'Welcome', file });
    await s.open('/settings');
    const got = await s.file(() => s.press(/^Ma’lumotlaringizni yuklab olish/));
    t.check(/^ApplyFuture_\d{4}-\d\d-\d\d\.zip$/.test(got.name), `it is called ${got.name}`);
    const { 'ApplyFuture.json': list, ...files } = unzipSync(new Uint8Array(got.bytes));
    const all = JSON.parse(Buffer.from(list).toString());
    t.check(all.account.email === s.email && all.profile.person.surname && all.applications[0].sent.profile.person.passport_no, 'the list should say who they are and what they have sent');
    const named = [...all.documents, ...all.letters.flatMap((l) => l.files)].map((f) => f.name);
    t.check(named.length > 3 && named.sort().join() === Object.keys(files).sort().join(), `the list names ${named}, and in the file are ${Object.keys(files)}`);
    t.check(Buffer.from(Object.entries(files).find(([name]) => name.endsWith('_offer.pdf'))[1]).includes(letter), 'the letter should have come whole');
    await s.page.route('**/api/documents/*/file', (r) => r.fulfill({ status: 503, json: { error: 'server_error' } }));
    t.allow(/503 GET \/api\/documents\/\d+\/file/);
    await s.press(/^Ma’lumotlaringizni yuklab olish/);
    await s.page.locator('.field-error').filter({ visible: true }).waitFor({ timeout: 20000 });
  },

  'somebody deletes the account knowing what goes with it': async (t) => {
    t.allow(/400 POST \/api\/auth\/delete/);
    t.allow(LEFT);
    const s = await t.student({ profile: true });
    await t.application(s);
    // This device gets notifications.
    await s.ctx.addInitScript(() => {
      let on = true;
      const sub = { endpoint: 'https://push.example/1', unsubscribe: async () => (on = false, window.off = true) };
      navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => (on ? sub : null) } });
    });
    await s.open('/settings');
    await s.press('Hisobni o‘chirish');
    await s.sees('Tugallanmagan 1 ta arizangiz ustida ishlashni to‘xtatamiz.');
    await s.press('Butunlay o‘chirish');
    await s.page.waitForFunction(() => document.activeElement?.matches("dialog input[aria-invalid='true']"));
    await s.type('Tasdiqlash uchun parolingizni yozing', 'boshqa-parol');
    await s.press('Butunlay o‘chirish');
    await s.sees('Hozirgi parol noto‘g‘ri.');
    await s.type('Tasdiqlash uchun parolingizni yozing', t.PASSWORD);
    const ways = [];
    s.page.on('framenavigated', (f) => ways.push(new URL(f.url()).pathname));
    await leaves(s);
    await s.press('Butunlay o‘chirish');
    await s.sees('Hisobingiz o‘chirildi');
    if (await s.page.evaluate(() => 'PushManager' in window)) await s.page.waitForFunction(() => window.off); // the next person on this device gets none of theirs
    t.check(!(await waiting(s)), 'a file nobody used should be gone too');
    // Safari's engine tells of one replaceState twice, with a bare page as well.
    t.check(ways.filter((x, i) => x !== ways[i - 1]).join() === '/', `straight to the page for visitors, not over ${ways}`);
    const again = await (await t.guest()).api('POST', '/auth/login', { email: s.email, password: t.PASSWORD }).then(() => true, () => false);
    t.check(!again, 'nobody should get into a deleted account');

    // The answer is lost on the way: the account is gone all the same, and that is what one reads.
    const o = await t.student();
    await o.open('/settings');
    await o.press('Hisobni o‘chirish');
    await o.type('Tasdiqlash uchun parolingizni yozing', t.PASSWORD);
    t.allow(/net::ERR_FAILED/);
    await o.page.route('**/api/auth/delete', async (r) => (await r.fetch(), await r.abort()), { times: 1 });
    await o.press('Butunlay o‘chirish');
    await o.sees('Hisobingiz o‘chirildi');
    await o.at('/');
  },

  'staff have settings of their own': async (t) => {
    t.allow(/400 POST \/api\/auth\/me/);
    const m = await t.member('staff');
    await m.api('POST', '/auth/consent', {});
    await m.api('POST', '/auth/me', { lang: 'uz' });
    await m.open('/settings');
    await m.sees('Talabalar sizni shu ism bilan ko‘radi');
    await m.seesNot('Hisobni o‘chirish');
    await m.press(/^Ism va familiya/);
    await m.page.getByRole('textbox', { name: 'Ism va familiya' }).fill('');
    await m.press('Saqlash');
    await m.sees('Ismni yozing.');
    await m.press('Bekor qilish');
    await m.seesNot('Ismni yozing.');
    await m.page.waitForFunction(() => document.activeElement?.textContent.startsWith('Ism va familiya')); // back where it was opened
  },

  'a notification opens what it is about and is read then; the rest are read with one press': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/notifications');
    await s.sees('Hozircha bildirishnoma yo‘q');
    await s.seesNot(/universitetdan xat/);
    const a = await t.application(s);
    const { user } = await s.api('GET', '/auth/state');
    const boss = await t.member('admin');
    await boss.api('POST', `/applications/${a.id}/notes`, { note: 'Transkriptni ham yuklang.', public: true });
    await boss.api('POST', '/messages', { student_id: user.id, body: 'Assalomu alaykum!' });

    await s.open('/notifications');
    await s.sees('2 ta yangi');
    await s.press(/Transkriptni ham yuklang/);
    await s.at(`/apps/${a.id}`);
    await s.page.goBack();
    await s.sees('1 ta yangi');
    await s.page.getByRole('link', { name: 'Bildirishnomalar: 1', exact: true }).waitFor();
    await s.press('Hammasini o‘qilgan qilish');
    await s.sees('Hammasi o‘qilgan');
    await s.page.getByRole('link', { name: 'Bildirishnomalar', exact: true }).waitFor(); // the bell has no number any more
    await s.page.reload();
    await s.ready();
    await s.sees('Hammasi o‘qilgan');
    await s.sees('Assalomu alaykum!');
  },

  'older notifications come when they are asked for': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const boss = await t.member('admin');
    for (let i = 1; i <= 53; i++) await boss.api('POST', `/applications/${a.id}/notes`, { note: `Eslatma ${i}.`, public: true });
    await s.open('/notifications');
    await s.sees('53 ta yangi');
    await s.sees('Eslatma 53.');
    await s.seesNot(/^Eslatma 3\.$/);
    await s.press('Yana ko‘rsatish');
    await s.sees(/^Eslatma 1\.$/);
    await s.seesNot('Yana ko‘rsatish');
    t.check((await s.page.getByText(/^Eslatma \d+\.$/).count()) === 53, 'every notification should stand there once');
  },

  'the program on a computer tells of what is new, however much is unread': async (t) => {
    const s = await t.student({ profile: true });
    await s.ctx.addInitScript(() => {
      window.told = [];
      window.applyFuture = { platform: 'darwin', version: '1.0.0', google() {}, notify: (n) => window.told.push(n.title), badge() {}, look() {}, onOpen() {} };
    });
    const { user } = await s.api('GET', '/auth/state');
    // The server counts no further than a hundred.
    let newest = 7;
    await s.page.route('**/api/pulse', (r) => r.fulfill({ json: { me: user.id, notices: 100, newest, messages: 0, queue: 0, requests: 0, stamp: '' } }));
    await s.page.route('**/api/notifications/latest', (r) => r.fulfill({ json: { id: newest, title: `Xabar ${newest}`, body: '', link: '/' } }));
    await s.open('/docs');
    await s.page.getByRole('link', { name: 'Bildirishnomalar: 100', exact: true }).waitFor();
    newest = 8;
    await s.press('Arizalar'); // the app asks again on every page
    await s.page.waitForFunction(() => window.told.length);
    // Pages from vite tell everything twice (StrictMode), built ones once.
    t.check((await s.page.evaluate(() => [...new Set(window.told)].join())) === 'Xabar 8', 'only what is new should be told');
  },
};
