const field = (p, label) => p.page.getByLabel(label).filter({ visible: true }).first();
/** A date is three fields. */
const day = async (p, label, date) => {
  const [y, m, d] = date.split('-').map(Number);
  const box = p.page.getByRole('group', { name: label });
  await box.getByLabel('Kun').fill(String(d));
  await box.getByLabel('Oy').selectOption(String(m));
  await box.getByLabel('Yil').fill(String(y));
};
const told = async (p) => (await p.api('GET', '/profile')).profile;
const BELL = /^Bildirishnomalar/;

export default {
  'somebody new answers part by part and ends at the universities': async (t) => {
    const s = await t.student();
    await s.open('/profile');
    if (t.phone) {
      await s.sees(/^\d+ ta savol qoldi/);
      await s.press('Boshlash');
    }
    await s.at('/profile/goals');
    await s.press('Bakalavr');
    await s.press('Janubiy Koreya');
    await s.press('Davom etish');

    await s.at('/profile/study');
    await s.press('Ha, tugatganman');
    await s.type('Maktab, litsey yoki kollej', '17-maktab');
    await s.type('Tugatgan yil', '2026');
    await s.type('Attestatdagi o‘rtacha baho', '4,6');
    await s.sees('Foizda bu 90%');
    await s.press('Davom etish');

    await s.at('/profile/certs');
    await s.press('Sertifikat qo‘shish');
    await field(s, 'Imtihon').selectOption('ielts');
    await s.type('Ball', '6.5');
    await field(s, 'Ball').press('Enter');
    await s.press(/^IELTS 6\.5 ?Imtihon kuni yozilmagan/);
    await s.press('Yopish');
    await s.sees(/^Hozir \d+ ta universitet sizga ochiq/);
    await s.press('Davom etish');

    await s.at('/profile/person');
    await s.type('Familiya', 'karimova');
    await s.type(/^Ism$/, 'malika');
    await day(s, 'Tug‘ilgan kun', '2008-04-12');
    await s.press('Ayol');
    await s.type('Pasport raqami', 'fa 1234567');
    await day(s, 'Pasport muddati', '2034-01-31');
    await s.type('Telefon', '90 123 45 67');
    await s.type('Yashash manzili', 'Toshkent, Chilonzor 5, 12');
    await s.press('Davom etish');

    await s.at('/profile/family');
    await s.sees('Javobsiz qoldi:');
    await s.type('Otangizning ismi', 'Karimov Alisher');
    await s.type('Onangizning ismi', 'Karimova Nodira');
    await s.press('Tayyor');
    await s.at('/profile');
    await s.sees('Profil to‘liq');

    const { person, school, certs, family } = await told(s);
    t.check(person.surname === 'KARIMOVA' && person.passport_no === 'FA1234567' && person.phone === '+998901234567', 'the person should be kept as the forms need it');
    t.check(school.grade === 4.6 && certs.length === 1 && family.mother_name === 'KARIMOVA NODIRA', 'school, certificate and parents should be kept');
    await s.press('Universitetlarni ko‘rish');
    await s.at('/universities');
  },

  'a mistake is explained beside its field once it is left, and Cyrillic letters get a Latin offer': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/profile/person');
    const passport = field(s, 'Pasport raqami');
    await passport.fill('FA12');
    await s.seesNot('Ikki harf va yetti raqam');
    await passport.press('Tab');
    await s.sees('Ikki harf va yetti raqam');
    await passport.fill('FA7654321');
    await s.seesNot('Ikki harf va yetti raqam');

    await s.type('Familiya', 'Шарипова');
    await s.press('SHARIPOVA deb yozish');
    await s.sees('Saqlandi');
    const { person } = await told(s);
    t.check(person.surname === 'SHARIPOVA' && person.passport_no === 'FA7654321', 'the corrected answers should be kept');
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
    await s.page.goBack();
    await s.at('/profile');
    await s.sees('Profil to‘liq');
  },

  'an answer that does not arrive stays on the page, is sent again, and nobody leaves without being asked': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/profile/study');
    let down = true;
    await s.page.route('**/api/profile', (r) => (down && r.request().method() === 'PATCH' ? r.abort() : r.continue()));
    await s.type('Shahar yoki tuman', 'Buxoro');
    await s.sees('Yozganlaringiz shu yerda turibdi');
    await s.press(BELL);
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.at('/profile/study');
    t.check((await field(s, 'Shahar yoki tuman').inputValue()) === 'Buxoro', 'the text should still be there');
    down = false;
    await s.press('Qayta urinish');
    await s.sees('Saqlandi');
    await s.seesNot('Yozganlaringiz shu yerda turibdi');
    await s.press(BELL);
    await s.at('/notifications');
    t.check((await told(s)).school.city === 'Buxoro', 'the answer should have arrived');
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
    await field(s, 'Imtihon').selectOption('ielts');
    await s.type('Ball', '12');
    await s.press('Saqlash');
    await s.sees('Bu testda bunday ball bo‘lmaydi.');
    await s.type('Ball', '6');
    await s.press('Saqlash');
    await s.press(/^IELTS 6\.0 ?Imtihon kuni yozilmagan/);
    await s.type('Ball', '7');
    await s.press('Yopish');
    await s.sees('Saqlanmagan o‘zgarishlar bor');
    await s.press('Qolish');
    await s.press('Saqlash');
    await s.press(/^IELTS 7\.0 ?Imtihon kuni yozilmagan/);
    await s.press('O‘chirish');
    await s.sees('IELTS 7.0 o‘chirilsinmi?');
    await s.page.getByRole('dialog', { name: 'IELTS 7.0 o‘chirilsinmi?' }).getByRole('button', { name: 'O‘chirish' }).click();
    await s.sees(/^Hali sertifikatim yo‘q/);
    t.check(!(await told(s)).certs.length, 'the certificate should be gone');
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
    await field(s, 'Yangi parol').press('Enter');
    await s.sees('Parol almashtirildi');
    await (await t.guest()).api('POST', '/auth/login', { email: s.email, password: 'yangi-parol' });
    await s.page.reload();
    await s.ready();
    await s.at('/settings');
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

  'somebody deletes the account knowing what goes with it': async (t) => {
    t.allow(/400 POST \/api\/auth\/delete/);
    const s = await t.student({ profile: true });
    await t.application(s);
    await s.open('/settings');
    await s.press('Hisobni o‘chirish');
    await s.sees('Tugallanmagan 1 ta arizangiz ustida ishlashni to‘xtatamiz.');
    await s.type('Tasdiqlash uchun parolingiz', 'boshqa-parol');
    await s.press('Butunlay o‘chirish');
    await s.sees('Hozirgi parol noto‘g‘ri.');
    await s.type('Tasdiqlash uchun parolingiz', t.PASSWORD);
    await s.press('Butunlay o‘chirish');
    await s.sees('Hisobingiz o‘chirildi');
    const again = await (await t.guest()).api('POST', '/auth/login', { email: s.email, password: t.PASSWORD }).then(() => true, () => false);
    t.check(!again, 'nobody should get into a deleted account');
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
  },

  'a notification opens what it is about and is read then; the rest are read with one press': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/notifications');
    await s.sees('Hozircha bildirishnoma yo‘q');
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
    await s.press('Hammasini o‘qilgan qilish');
    await s.sees('Hammasi o‘qilgan');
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
};
