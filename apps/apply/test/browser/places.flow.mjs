// Whatever the day is and whichever intakes are open, one of these begins an application.
const APPLY = /^(Shu universitetga topshirish|Ariza boshlash)$/;
const CAN = /^\d+\sta universitetdan \d+\stasiga topshira olasiz$/;
const NOWHERE = 'Qwxz Instituti';
const EN = { level: 'bachelor', countries: [], fields: [], teach: ['en'], budget: null, term: '' };

/** The names in the list, from the top. */
const names = (p) => p.page.locator('.pl-open').allTextContents();
const query = (p, key) => new URL(p.page.url()).searchParams.get(key);
const signUp = async (t, p) => {
  await p.at('/register');
  await p.type('Ism va familiya', 'Dilnoza Yusupova');
  await p.type('Email', `u${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await p.type('Parol', t.PASSWORD);
  await p.page.getByRole('checkbox').check();
  await p.press('Ro‘yxatdan o‘tish');
};

export default {
  'a name typed with a mistake finds the university, one press opens an application, and only one': async (t) => {
    const s = await t.student({ profile: { goals: EN } });
    await s.open('/universities');
    await s.sees(CAN);
    await s.type('Universitet nomi yoki shahar', 'вусонг униерситети');
    await s.sees(/^Topildi: \d/);
    t.check((await names(s))[0] === 'Woosong University', `found first: ${(await names(s))[0]}`);
    // The search key puts a phone's keyboard away; on a computer it goes on to the first one found.
    await s.page.keyboard.press('Enter');
    const at = await s.page.evaluate(() => (document.activeElement === document.body ? '' : document.activeElement.textContent));
    t.check(at === (t.phone ? '' : 'Woosong University'), `after Enter the focus is on «${at}»`);
    await (t.phone ? s.press('Woosong University') : s.page.keyboard.press('Enter'));
    await s.at('/u/woosong');
    await s.press(APPLY);
    await s.at(/^\/apps\/\d+$/);
    const made = new URL(s.page.url()).pathname;
    await s.page.goBack();
    await s.at('/u/woosong');
    await s.press('Arizani ochish');
    await s.at(made);
    const { applications } = await s.api('GET', '/applications');
    t.check(applications.length === 1 && applications[0].program.code === 'bachelor-en', `applications: ${JSON.stringify(applications.map((a) => a.program.code))}`);
    // Back twice: the words typed are still there.
    await s.page.goBack();
    await s.at('/u/woosong');
    await s.page.goBack();
    await s.at(/^\/universities\?q=/);
    await s.sees(/^Topildi: \d/);
  },

  'filters and order are still there after a look at a university and after a reload': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/universities');
    if (t.phone) await s.press('Filtr');
    await s.press('Janubiy Koreya');
    await s.page.getByLabel('O‘qish tili').selectOption('en');
    if (t.phone) await s.press(/ta universitetni ko‘rish$/);
    await s.page.getByLabel('Tartib').selectOption('price');
    await s.at(/country=KR/);
    const list = await names(s);
    t.check(list.length > 1 && query(s, 'teach') === 'en' && query(s, 'sort') === 'price', `${s.page.url()}: ${list}`);
    await s.page.locator('.pl-open').first().click();
    await s.at(/^\/u\//);
    await s.sees('Talablar');
    await s.press('Orqaga');
    await s.at(/^\/universities\?/);
    t.check(String(await names(s)) === String(list), 'another list after coming back');
    await s.page.reload();
    await s.ready();
    t.check(String(await names(s)) === String(list), 'another list after a reload');
    await s.press(t.phone ? 'Olib tashlash: Janubiy Koreya' : 'Filtrni tozalash');
    await s.page.waitForFunction((n) => document.querySelectorAll('.pl-open').length > n, list.length);
    t.check(!query(s, 'country') && query(s, 'sort') === 'price', s.page.url());
  },

  'a star keeps a university for later': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/universities?saved=1');
    await s.sees('Hali hech narsa saqlamagansiz');
    await s.press('Saqlaganlarim');
    const [name] = await names(s);
    await s.press(`Saqlab qo‘yish: ${name}`);
    await s.page.getByRole('button', { name: `Saqlab qo‘yish: ${name}`, pressed: true }).waitFor();
    await s.page.waitForLoadState('networkidle');
    await s.page.reload();
    await s.ready();
    await s.press('Saqlaganlarim');
    await s.at(/saved=1/);
    t.check(String(await names(s)) === name, `saved: ${await names(s)}`);
    // A filter that leaves none of them says so, and one press brings them back.
    const { country } = (await s.api('GET', '/catalog')).universities.find((u) => u.name === name);
    await s.open(`/universities?saved=1&country=${country === 'KR' ? 'LV' : 'KR'}`);
    await s.sees('Bu filtrga mos universitet yo‘q');
    await s.press('Filtrni tozalash');
    await s.press(name);
    await s.at(/^\/u\//);
    await s.press(`Saqlab qo‘yish: ${name}`);
    await s.page.getByRole('button', { name: `Saqlab qo‘yish: ${name}`, pressed: false }).waitFor();
    await s.page.goBack();
    await s.sees('Hali hech narsa saqlamagansiz');
  },

  'a visitor answers four questions, chooses a programme and signs up without losing either': async (t) => {
    const g = await t.guest();
    await g.open('/universities');
    await g.sees('Qaysi universitetga topshira olasiz?');
    await g.press('Javob berish');
    await g.press('Bakalavr');
    await g.press('Ha, tugatganman');
    await g.type('O‘rtacha baho', '46');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('ielts');
    await g.page.getByLabel('Ballingiz').selectOption('6.5');
    // A mark that cannot be is said at once and counts as no answer.
    await g.sees('Yana 1 ta savol qoldi');
    await g.type('O‘rtacha baho', '4.6');
    await g.sees(/^\d+\sta universitetga topshira olasiz$/);
    await g.press('Ro‘yxatni ko‘rish');
    await g.sees(CAN);
    await g.page.reload();
    await g.ready();
    await g.sees(/IELTS\s6\.5/);

    await g.type('Universitet nomi yoki shahar', 'woosong');
    await g.press('Woosong University');
    await g.at(/^\/u\/woosong/);
    await g.press(/^Bakalavr, koreys tilida/);
    await g.at(/p=bachelor-ko/);
    await g.press(APPLY);
    await signUp(t, g);
    await g.at(/^\/u\/woosong\?p=bachelor-ko/);
    // The answers have moved into the profile once there is something to press.
    await g.page.getByRole('button', { name: APPLY }).waitFor();
    const told = await g.api('GET', '/profile');
    t.check(told.profile.certs[0]?.score === 6.5 && told.profile.school.grade === 4.6, `the profile has ${JSON.stringify(told.profile.certs)}`);
    await g.press(APPLY);
    await g.at(/^\/apps\/\d+$/);
    const { applications } = await g.api('GET', '/applications');
    t.check(applications[0].program.code === 'bachelor-ko', `applied for ${applications[0].program.code}`);
  },

  'a visitor opens one university from a link and gets the answer right there': async (t) => {
    const g = await t.guest();
    await g.open('/u/woosong?p=bachelor-en');
    await g.sees('Shu universitetga topshira olasizmi?');
    await g.press('Javob berish');
    await g.press('Ha, tugatganman');
    await g.type('O‘rtacha baho', '4.6');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('none');
    await g.press('Natijani ko‘rish');
    await g.sees('IELTS 5.5 kerak');
    await g.press('Javoblarni o‘zgartirish');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('ielts');
    await g.page.getByLabel('Ballingiz').selectOption('7');
    await g.press('Natijani ko‘rish');
    await g.sees(/talablarga .*javob berasiz$|^Sizga mos, lekin/);
  },

  'a university that is missing is asked for in one press, a mistake is put right, a wish is taken back': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/universities');
    await s.type('Universitet nomi yoki shahar', NOWHERE);
    await s.sees('Bunday universitet ro‘yxatda yo‘q');
    await s.press('Shu universitetni so‘rash');
    await s.sees('So‘rovingiz yuborildi');
    await s.press('So‘rovlarim');
    await s.at('/requests');
    await s.sees('1 ta so‘rovingizga javob kutyapsiz');
    await s.sees(NOWHERE);

    if (t.phone) await s.press('Universitet so‘rash');
    await s.press('So‘rov yuborish');
    await s.sees('Universitet nomini yozing.');
    await s.type('Universitet nomi', NOWHERE.toUpperCase());
    await s.press('So‘rov yuborish');
    await s.sees('Buni so‘ragansiz. Javobini kuting.');
    await s.type('Universitet nomi', 'Zzyx Politexnika');
    await s.page.getByLabel('Davlat').selectOption('PL');
    await s.page.getByLabel('Universitet nomi').press('Enter');
    await s.sees('2 ta so‘rovingizga javob kutyapsiz');
    await s.sees(/^Polsha, .* so‘ralgan$/);

    // The newest stands first.
    await s.page.getByRole('listitem').filter({ hasText: 'Zzyx' }).getByRole('button', { name: 'Qaytarib olish' }).click();
    await s.sees('«Zzyx Politexnika» haqidagi so‘rov qaytarib olinsinmi?');
    await s.page.getByRole('dialog').getByRole('button', { name: 'Qaytarib olish' }).click();
    await s.sees('1 ta so‘rovingizga javob kutyapsiz');
    const { requests } = await s.api('GET', '/requests');
    t.check(requests.length === 1 && requests[0].name === NOWHERE, JSON.stringify(requests.map((r) => r.name)));
  },

  'the wish of a visitor waits until they have signed up': async (t) => {
    const g = await t.guest();
    await g.open(`/universities?q=${encodeURIComponent(NOWHERE)}`);
    await g.press('Shu universitetni so‘rash');
    await signUp(t, g);
    await g.at(/^\/requests/);
    await g.sees('Qaysi universitetni izlayapsiz?');
    t.check((await g.page.getByLabel('Universitet nomi').inputValue()) === NOWHERE, 'the name has to be typed again');
    await g.press('So‘rov yuborish');
    await g.sees('1 ta so‘rovingizga javob kutyapsiz');
    await g.sees(NOWHERE);
  },

  'the answer of our staff leads to the new university': async (t) => {
    const s = await t.student();
    const { universities } = await s.api('GET', '/catalog');
    const u = universities.at(-1);
    // Nobody has answered yet, but it is in the list by now.
    const { id: early } = await s.api('POST', '/requests', { name: u.name.toUpperCase() });
    await s.open('/requests');
    await s.sees(/^Endi ro‘yxatda bor:/);
    await s.api('DELETE', `/requests/${early}`);

    const { id } = await s.api('POST', '/requests', { name: NOWHERE });
    const staff = await t.member('staff');
    await staff.api('POST', `/staff/requests/${id}`, { status: 'done', answer: 'Shu nom bilan topasiz.', university_id: u.id });
    await s.open('/requests');
    await s.sees('Hamma so‘rovlaringizga javob berilgan');
    await s.sees('Ro‘yxatga qo‘shildi');
    await s.sees(/Shu nom bilan topasiz\./);
    await s.press('Universitetni ko‘rish');
    await s.at(`/u/${u.slug}`);
    await s.sees(u.name);
  },

  'an application begun on another device is opened, not begun again': async (t) => {
    t.allow(/^409 POST \/api\/applications/);
    const s = await t.student({ profile: true });
    const [place] = t.openPlaces((await s.api('GET', '/catalog')).universities);
    await s.open(`/u/${place.slug}?p=${place.program_code}`);
    await s.page.getByRole('button', { name: APPLY }).waitFor();
    const { id } = await t.application(s);
    await s.press(APPLY);
    await s.at(`/apps/${id}`);
  },

  'without a certificate the list says what one would open': async (t) => {
    const s = await t.student({ profile: { certs: [], no_certs: true, goals: EN } });
    await s.open('/universities');
    const said = await s.page.locator('.pl-key').innerText();
    await s.page.locator('.pl-key').click();
    await s.at(/unlock=/);
    await s.sees(said.trim());
    const n = Number(said.match(/(\d+)\sta/)[1]);
    t.check((await names(s)).length === Math.min(n, 30), `${said}, but ${(await names(s)).length} are listed`);
    await s.press('Hamma universitetlarni ko‘rish');
    await s.sees(/^\d+\sta universitetdan/);
  },

  'too little known: the page asks for it, and an address that is no university says so': async (t) => {
    const s = await t.student();
    // The list is read a second time first; while that fails, nobody can say there is no such university.
    let read = 0;
    await s.page.route('**/api/catalog*', (r) => (++read === 2 ? r.abort() : r.continue()));
    await s.open('/u/no-such-university');
    await s.press('Qayta urinish');
    await s.sees('Bu universitet ro‘yxatda yo‘q');
    await s.press('Hamma universitetlarni ko‘rish');
    await s.at('/universities');
    await s.sees('O‘rtacha baho va til sertifikatingizni yozing');
    await s.press('O‘qish joyi va bahoni yozish');
    await s.at('/profile/study');
  },

  'our staff read the same pages without an answer for a student': async (t) => {
    const p = await t.member('staff');
    // This account is shared by all walks: its terms may not be accepted yet, or another language left on.
    await p.api('POST', '/auth/consent', {});
    await p.api('POST', '/auth/me', { lang: 'uz' });
    await p.open('/universities');
    await p.sees(/^\d+\sta davlatda \d+\sta universitet$/);
    await p.page.locator('.pl-open').first().click();
    await p.at(/^\/u\//);
    await p.sees('Talablar');
    await p.seesNot(APPLY);
    await p.seesNot('talabga javob berasiz');
  },
};
