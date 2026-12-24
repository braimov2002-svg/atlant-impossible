const anybody = () => `w${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const pathOf = (link) => new URL(link).pathname;

/** The server of the demo has neither Google nor mail nor an empty base: says otherwise to this one browser. */
const pretend = (p, features) =>
  p.page.route('**/api/auth/state', async (route) => {
    const res = await route.fetch();
    const state = await res.json();
    await route.fulfill({ response: res, json: { ...state, features: { ...state.features, ...features } } });
  });
const field = (p, label) => p.page.getByLabel(label).first();
const inFocus = (p) => p.page.evaluate(() => document.activeElement?.getAttribute('type') ?? document.activeElement?.tagName);
/** The page has become its next one: a screen reader has to go on from the new heading. */
const headed = (p, title) => p.page.waitForFunction((x) => document.activeElement?.tagName === 'H1' && document.activeElement.textContent === x, title);

export default {
  'a visitor signs up on the way to a page, puts mistakes right and comes back another day': async (t) => {
    t.allow(/^400 POST \/api\/auth\/register/);
    const g = await t.guest();
    await g.open('/docs');
    await g.at('/login');
    await g.press('Ro‘yxatdan o‘tish');
    await g.at('/register');
    await g.sees('Shundan keyin so‘ragan sahifangiz ochiladi.');
    await g.sees('Kamida 8 ta belgi');
    const email = anybody();
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.type('Email', 'malika@');
    await g.type('Parol', 'namuna1');
    await g.sees('Yana 1 ta belgi');
    await g.press('Ro‘yxatdan o‘tish');
    await g.sees('Email manzili noto‘g‘ri');
    await g.sees('Parol kamida 8 belgidan iborat bo‘lsin.');
    await g.sees('Davom etish uchun');
    t.check((await inFocus(g)) === 'email', 'the first field with a mistake should have the cursor');
    await g.type('Email', email);
    await g.type('Parol', '20072007');
    await g.sees('Bu parolni topish oson.');
    await g.page.getByRole('checkbox').check();
    await g.type('Parol', 'qwerty123');
    await g.sees('Uzunligi yetarli');
    await field(g, 'Parol').press('Enter');
    await g.sees('Bu parolni topish oson.');
    t.check((await inFocus(g)) === 'password', 'a password the server refuses should have the cursor');
    await g.type('Parol', t.PASSWORD);
    let sent = 0;
    g.page.on('request', (r) => r.url().endsWith('/api/auth/register') && sent++);
    await g.ctx.setOffline(true);
    await g.press('Ro‘yxatdan o‘tish');
    await g.sees('Internetga ulanib bo‘lmadi.');
    t.check((await field(g, 'Parol').inputValue()) === t.PASSWORD && (await g.page.getByRole('checkbox').isChecked()), 'the lost connection took the answers with it');
    await g.ctx.setOffline(false);
    sent = 0;
    await g.page.getByRole('button', { name: 'Ro‘yxatdan o‘tish' }).dblclick();
    await g.at('/docs');
    t.check(sent === 1, `signed up ${sent} times`);

    // By a link somebody has made up: without the tab in it, it would lead to another site.
    const later = await t.guest();
    await later.open('/login?next=%2F%09%2Fevil.example');
    await later.type('Email', ` ${email.toUpperCase()} `);
    await later.type('Parol', t.PASSWORD);
    await later.press('Kirish');
    await later.at('/');
    t.check((await later.api('GET', '/auth/state')).user.email === email, 'somebody else is signed in');
  },

  'whoever has signed up and not heard the answer gets in with the second press': async (t) => {
    t.allow(/net::ERR_FAILED|409 POST \/api\/auth\/register/);
    const g = await t.guest();
    await g.open('/register');
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.type('Email', anybody());
    await g.type('Parol', t.PASSWORD);
    await g.page.getByRole('checkbox').check();
    let left = 1;
    await g.page.route('**/api/auth/register', async (r) => (left-- > 0 ? (await r.fetch(), await r.abort()) : r.fallback()));
    await g.press('Ro‘yxatdan o‘tish');
    await g.sees('Internetga ulanib bo‘lmadi.');
    await g.press('Ro‘yxatdan o‘tish');
    await g.at('/');
  },

  'an email that has an account already leads to signing in with it': async (t) => {
    t.allow(/^409 POST \/api\/auth\/register/);
    const s = await t.student();
    const g = await t.guest();
    await g.open('/register?next=%2Fprofile');
    await g.type('Ism va familiya', s.person);
    await g.type('Email', s.email);
    await g.type('Parol', 'boshqa-parol');
    await g.page.getByRole('checkbox').check();
    await g.press('Ro‘yxatdan o‘tish');
    await g.sees('Bu email bilan hisob bor.');
    await g.press('Shu email bilan kirish');
    await g.at('/login');
    t.check((await field(g, 'Email').inputValue()) === s.email, 'the email has to be typed again');
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at(/^\/profile/);
  },

  'a wrong password can be put right, after five the door stays shut for a while': async (t) => {
    t.allow(/^(401|429) POST \/api\/auth\/login/);
    const s = await t.student();
    const g = await t.guest();
    await g.open('/login');
    await g.press('Kirish');
    await g.sees('Email manzilingizni yozing.');
    await g.type('Email', s.email);
    await g.type('Parol', 'namuna-parop');
    await g.press('Kirish');
    await g.sees('Email yoki parol noto‘g‘ri.');
    await t.until(async () => (await field(g, 'Parol').inputValue()) === 'namuna-parop' && (await inFocus(g)) === 'password', 'the password is to be corrected, not typed again');
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at('/');

    const other = await t.student();
    const h = await t.guest();
    await h.open('/login');
    await h.type('Email', other.email);
    for (let i = 0; i < 6; i++) {
      await h.type('Parol', `xato-${i}`);
      const [res] = await Promise.all([h.page.waitForResponse('**/api/auth/login'), h.press('Kirish')]);
      if (res.status() === 429) break;
    }
    await h.sees('5 daqiqadan keyin qayta urinib ko‘ring.');
  },

  'a session that ends in the middle of typing is renewed over the page, and nothing is lost': async (t) => {
    t.allow(/401 /);
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    // A moment after opening, the app asks by itself whether anything is new, and would hear of it before «Save» is pressed.
    let held = true;
    await s.page.route(/\/api\/pulse$/, (route) => (held ? undefined : route.fallback()));
    await s.open(`/apps/${a.id}`);
    await s.press('Tahrirlash');
    const [edit, again] = ['Arizani o‘zgartirish', 'Qayta kiring'].map((name) => s.page.getByRole('dialog', { name }));
    await edit.getByLabel(/^Xodimimizga izoh/).fill('Yotoqxona ham kerak');
    await s.api('POST', '/auth/logout');
    await edit.getByRole('button', { name: 'Saqlash' }).click();
    await again.getByLabel(/uchun parol$/).fill('boshqa-parol');
    await again.getByRole('button', { name: 'Kirish', exact: true }).click();
    await again.getByText('Email yoki parol noto‘g‘ri.').waitFor();
    await again.getByLabel(/uchun parol$/).fill(t.PASSWORD);
    await again.getByRole('button', { name: 'Kirish', exact: true }).click();
    await again.waitFor({ state: 'detached' });
    held = false;
    t.check((await edit.getByLabel(/^Xodimimizga izoh/).inputValue()) === 'Yotoqxona ham kerak', 'what was typed is lost');
    await edit.getByRole('button', { name: 'Saqlash' }).click();
    await edit.waitFor({ state: 'detached' });
    await s.sees('Yotoqxona ham kerak');

    // What is kept by itself goes by itself, as soon as one is in again.
    held = true; // before the page opens: a question on its way already would be answered after signing out
    await s.open('/profile/family');
    await s.page.waitForTimeout(800); // what a page asks on opening is answered: signed out before anything is typed, one simply sees the way in
    await s.api('POST', '/auth/logout');
    await s.page.getByRole('main').getByRole('textbox').first().fill('KARIMOV BAXTIYOR');
    await again.getByLabel(/uchun parol$/).fill(t.PASSWORD);
    await again.getByRole('button', { name: 'Kirish', exact: true }).click();
    await again.waitFor({ state: 'detached' });
    held = false;
    await s.sees('Saqlandi');
    t.check((await s.api('GET', '/profile')).profile.family.father_name === 'KARIMOV BAXTIYOR', 'the answer has not arrived');
  },

  // The app for a phone has one window.
  'whoever signs in in another window does not get the page of the last one': Object.assign(async (t) => {
    const [s, other] = [await t.student({ name: 'Malika Karimova', profile: true }), await t.student({ name: 'Dilnoza Yusupova', profile: true })];
    await s.open('/settings');
    await s.sees('Malika Karimova');
    await s.ctx.clearCookies();
    await s.ctx.addCookies(await other.ctx.cookies());
    await s.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await s.at('/');
    if (t.phone) await s.press('Profil');
    await s.press('Sozlamalar');
    await s.sees('Dilnoza Yusupova');
    await s.seesNot('Malika Karimova');
  }, { app: false }),

  'an answer that breaks off on the way leaves a message and a way to try again': async (t) => {
    const g = await t.guest();
    await g.open('/login');
    let broken = true;
    await g.page.route('**/api/auth/state', (route) => (broken ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"user":nu' }) : route.fallback()));
    await g.page.reload();
    await g.sees('Internetga ulanib bo‘lmadi.');
    broken = false; // not taken away: what is on its way at that moment could be lost with it
    await g.press('Qayta urinish');
    await g.sees('Hisobingizga kiring');
  },

  'a forgotten password: our staff give a link, it works once': async (t) => {
    t.allow(/^400 POST \/api\/auth\/reset/);
    const s = await t.student();
    const g = await t.guest();
    await g.open('/login');
    await g.press('Parolni unutdingizmi?');
    await g.at('/forgot');
    await g.sees('+998 90 111 22 33');
    t.check(await g.page.locator('a[href^="tel:+998"]').count(), 'the phone number cannot be called');
    t.check(!(await g.page.locator('form').count()), 'nothing can be mailed: there must be no form');

    const admin = await t.member('admin');
    const { user } = await s.api('GET', '/auth/state');
    const { link } = await admin.api('POST', `/admin/reset-link/${user.id}`);
    await g.open(pathOf(link));
    await g.sees(`${s.email} hisobi uchun.`);
    await g.type('Yangi parol', 'qisqa');
    await g.press('Saqlash va kirish');
    await g.sees('Parol kamida 8 belgidan iborat bo‘lsin.');
    await g.type('Yangi parol', 'yangi-namuna-parol');
    await g.press('Saqlash va kirish');
    await g.at('/');
    t.check((await g.api('GET', '/auth/state')).user.email === s.email, 'the new password should sign in at once');

    const late = await t.guest();
    // Said before anybody thinks of a new password in vain.
    await late.open(pathOf(link));
    await late.sees('Havola endi ishlamaydi');
    t.check(!(await field(late, 'Yangi parol').count()), 'an old link must not ask for a password');
    await late.sees('+998 90 111 22 33');
    await late.press('Kirish sahifasiga qaytish');
    await late.at('/login');
  },

  'a new colleague chooses a password and agrees before the first use, not necessarily at once': async (t) => {
    const admin = await t.member('admin');
    const email = anybody();
    const { link } = await admin.api('POST', '/admin/team', { name: 'Nodira Rahimova', email, role: 'staff' });
    const g = await t.guest();
    await g.open(pathOf(link));
    await g.type('Yangi parol', t.PASSWORD);
    await g.press('Saqlash va kirish');
    await g.at(/^\/welcome/);
    await g.sees(email);
    await g.open('/privacy');
    await g.press('Orqaga');
    await g.at('/welcome');
    // The address is '/' for a moment before that as well.
    await Promise.all([g.page.waitForResponse('**/api/auth/state'), g.press('Chiqish')]);
    await g.at('/');

    await g.open('/login');
    await g.type('Email', email);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at(/^\/welcome/);
    await g.page.getByRole('radio', { name: 'Русский' }).check();
    await g.sees('Прежде чем начать');
    await g.press('Продолжить');
    await g.sees('Поставьте галочку, чтобы продолжить.');
    await g.type('Имя и фамилия', 'Nodira Rahimova-Aliyeva');
    await g.page.getByRole('checkbox').check();
    await g.press('Продолжить');
    await g.at('/staff');
    const { user } = await g.api('GET', '/auth/state');
    t.check(user.consent && user.lang === 'ru' && user.name === 'Nodira Rahimova-Aliyeva', `not kept: ${JSON.stringify(user)}`);
  },

  'whoever does not agree to the terms can delete the account instead': async (t) => {
    t.allow(/^400 POST \/api\/auth\/delete/);
    const s = await t.student({ profile: true });
    // The texts have changed since they signed up.
    await s.page.route('**/api/auth/state', async (route) => {
      const res = await route.fetch();
      const { user, ...state } = await res.json();
      await route.fulfill({ response: res, json: { ...state, user: user && { ...user, consent: false } } });
    });
    await s.open('/docs');
    await s.at(/^\/welcome/);
    await s.sees('Rozi emasmisiz?');
    await s.press('Hisobni o‘chirish');
    await s.type('Tasdiqlash uchun parolingizni yozing', 'boshqa-parol');
    await s.press('Butunlay o‘chirish');
    await s.sees('Hozirgi parol noto‘g‘ri.');
    await s.type('Tasdiqlash uchun parolingizni yozing', t.PASSWORD);
    await s.press('Butunlay o‘chirish');
    await s.sees('Hisobingiz o‘chirildi');
    await s.at('/');
    t.check(!(await s.api('POST', '/auth/login', { email: s.email, password: t.PASSWORD }).then(() => true, () => false)), 'the account is still there');
  },

  'answers given before signing up go into the profile': async (t) => {
    const g = await t.guest();
    await g.open('/login');
    await g.page.evaluate(() => localStorage.setItem('apply_guest', JSON.stringify({ goals: { level: 'bachelor', countries: ['KR'], fields: ['it'] }, school: { grade: 4.6, scale: '5' }, certs: [], no_certs: true })));
    await g.open('/register');
    await g.sees('Javoblaringiz yo‘qolmaydi');
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.type('Email', anybody());
    await g.type('Parol', t.PASSWORD);
    await g.page.getByRole('checkbox').check();
    await Promise.all([g.page.waitForResponse((r) => r.url().endsWith('/api/profile') && r.request().method() === 'PATCH'), g.press('Ro‘yxatdan o‘tish')]);
    const { profile } = await g.api('GET', '/profile');
    t.check(profile.goals.level === 'bachelor' && profile.school.grade === 4.6, 'the answers got lost');
  },

  'the two texts open beside the form, and a line of the summary leads to its part': async (t) => {
    const g = await t.guest();
    await g.open('/register');
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.type('Email', 'malika@example.com');
    await g.type('Parol', t.PASSWORD);
    const agree = g.page.getByRole('checkbox');
    await g.page.getByText('Shartlarga va shaxsiy').click({ position: { x: 12, y: 12 } });
    await t.until(async () => (await agree.isChecked()) && g.ctx.pages().length === 1, 'the words beside the box have to tick it and nothing else');
    await agree.uncheck();
    const terms = g.page.getByRole('link', { name: /^Shartlar \(/ });
    if (t.app) await terms.click(); // over the app: phone-app.flow.mjs
    else {
      const [tab] = await Promise.all([g.ctx.waitForEvent('page'), terms.click()]);
      await tab.getByRole('heading', { name: 'Foydalanish shartlari' }).waitFor();
      await tab.close();
    }
    t.check((await field(g, 'Parol').inputValue()) === t.PASSWORD && !(await agree.isChecked()), 'what was typed got lost');
    // A phone short of memory drops the page while the text is being read.
    await g.page.reload();
    await g.ready();
    t.check((await field(g, 'Ism va familiya').inputValue()) === 'Malika Karimova' && (await field(g, 'Email').inputValue()) === 'malika@example.com', 'name and email have to be typed again');
    t.check((await field(g, 'Parol').inputValue()) === '', 'a password must not be kept');

    await g.open('/privacy');
    await g.press('Istagan payt ko‘rasiz, tuzatasiz yoki hammasini o‘chirasiz');
    await g.page.waitForFunction(() => {
      const top = document.getElementById('rights').getBoundingClientRect().top;
      return top > 40 && top < 200;
    });
    t.check(new URL(g.page.url()).pathname === '/privacy', 'the address has changed');
    await g.sees('info@example.com');
  },

  'Google stands first where it is switched on, and comes back with a reason when it did not work': async (t) => {
    t.allow(/^401 POST \/api\/auth\/login/);
    const g = await t.guest();
    await pretend(g, { google: true });
    await g.open('/login?next=%2Fapps&error=google_denied');
    await g.sees('Google orqali kirish bekor qilindi.');
    await g.type('Email', anybody());
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.sees('Email yoki parol noto‘g‘ri.');
    await g.seesNot('Google orqali kirish bekor qilindi.');
    const button = g.page.getByRole(t.app ? 'button' : 'link', { name: 'Google orqali davom etish' });
    t.check(t.app || (await button.getAttribute('href')) === '/api/auth/google/start?next=%2Fapps&lang=uz', `Google is asked with ${await button.getAttribute('href')}`);
    t.check((await button.boundingBox()).y < (await field(g, 'Email').boundingBox()).y, 'Google should stand above the form');
    await g.open(new URL(g.page.url()).pathname + new URL(g.page.url()).search);
    await g.seesNot('Google orqali kirish bekor qilindi.');
    await button.waitFor();
    await g.open('/login?error=inactive');
    await g.sees('Bu hisob o‘chirib qo‘yilgan.');
    await g.sees('+998 90 111 22 33');
  },

  'where mail is switched on, the link for a new password comes by mail': async (t) => {
    const g = await t.guest();
    await pretend(g, { mail: true });
    const asked = [];
    await g.page.route('**/api/auth/forgot', (route) => (asked.push(route.request().postDataJSON().email), route.fulfill({ json: { ok: true } })));
    await g.open('/forgot');
    await g.press('Havolani yuborish');
    await g.sees('Email manzilingizni yozing.');
    const email = 'abdurahmonova.sharofatxon.2007@student.toshkent-davlat-universiteti.uz';
    await g.type('Email', email);
    await g.press('Havolani yuborish');
    await headed(g, 'Pochtangizni oching');
    await g.sees(`${email} bilan ochilgan hisob`);
    // To the mailbox and back.
    await g.page.reload();
    await g.ready();
    await g.sees(`${email} bilan ochilgan hisob`);
    t.check(!(await g.page.getByText('Xat kelmadimi?').count()), 'too early for the other way');
    await g.press('Yana yuborish');
    await g.sees('So‘rov yana yuborildi');
    t.check(asked.join() === `${email},${email}`, `asked for ${asked}`);
    // The server keeps quiet when it sends no more of them: our staff can make the link, today or after a reload.
    await g.sees('Xat kelmadimi?');
    await g.page.reload();
    await g.ready();
    await g.sees('Parolni xodimimiz tiklab beradi.');
    t.check(await g.page.locator('main a[href^="tel:"]').isVisible(), 'no way to reach our staff');
    await g.press('Boshqa email yozish');
    await g.sees('Parolni tiklang');
    t.check((await inFocus(g)) === (t.phone ? 'H1' : 'email'), 'the cursor got lost');
    t.check((await field(g, 'Email').inputValue()) === email, 'the email has to be typed again');
  },

  'an email is confirmed by opening its link, an old link says what to do': async (t) => {
    t.allow(/^40[03] POST \/api\/auth\/verify|^401 GET \/api\/pulse/); // the second: asked in the moment of signing out
    // The owner has to be signed in: the link asks for it and goes on by itself.
    const s = await t.student();
    const g = await t.guest();
    await g.open('/verify/eski-havola');
    await g.at('/login');
    await g.type('Email', s.email);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at('/verify/eski-havola');
    await headed(g, 'Havola endi ishlamaydi');
    let times = 0;
    await g.page.route('**/api/auth/verify', (route) => (times++, route.fulfill({ json: { ok: true } })));
    await g.open('/verify/yangi-havola');
    await headed(g, 'Emailingiz tasdiqlandi');
    t.check(times === 1, `the link was used ${times} times`);
    await g.press('Asosiy sahifaga o‘tish');
    await g.at('/');
    // The letter belongs to another account than the one signed in here.
    await g.page.unroute('**/api/auth/verify');
    await g.page.route('**/api/auth/verify', (route) => route.fulfill({ status: 403, json: { error: 'other_account' } }));
    await g.open('/verify/birovniki');
    await headed(g, 'Email tasdiqlanmadi');
    await g.sees('Bu havola boshqa hisobniki.');
    await g.press('Chiqish');
    await g.at('/login');
    t.check(new URL(g.page.url()).searchParams.get('next') === '/verify/birovniki', 'the link is lost on the way');
  },

  'the owner sets the app up': async (t) => {
    t.allow(/^4(03|09) POST \/api\/auth\/setup|net::ERR_FAILED/);
    const g = await t.guest();
    await pretend(g, { setup: true });
    let made = false;
    await g.page.route('**/api/auth/setup', async (route) => {
      if (route.request().postDataJSON().code !== 'togri-kod') return route.fulfill({ status: 403, json: { error: 'bad_code' } });
      if (made) return route.fulfill({ status: 409, json: { error: 'already_setup' } });
      made = true;
      await route.abort();
    });
    await g.open('/login');
    await g.press('Ilovani sozlash');
    await g.at('/setup');
    await g.sees('Uch qadamda tayyor');
    await g.type('O‘rnatish kodi', 'xato-kod');
    await g.type('Ism va familiya', 'Atlant Egasi');
    await g.type('Email', 'admin@example.com');
    await g.type('Parol', t.PASSWORD);
    await g.press('Administrator hisobini ochish');
    await g.sees('O‘rnatish kodi noto‘g‘ri.');
    await g.type('O‘rnatish kodi', 'togri-kod');
    await g.press('Administrator hisobini ochish');
    // The account is there, only the answer was lost: the second press goes in.
    await g.sees('Internetga ulanib bo‘lmadi.');
    await g.press('Administrator hisobini ochish');
    await g.at('/staff/office');
  },

  'the browser hands signing in over to the program': async (t) => {
    t.allow(/applyfuture/);
    const g = await t.guest();
    await g.open('/desktop-login?code=a%2Bb');
    const button = g.page.getByRole('link', { name: 'Ilovani ochish' });
    t.check((await button.getAttribute('href')) === 'applyfuture://login?code=a%2Bb', 'the code does not reach the program');
    // Refused at Google: the program is waiting for an answer as well.
    await g.open('/desktop-login?error=google_denied');
    await g.sees('Google orqali kirish bekor qilindi.');
    t.check((await button.getAttribute('href')) === 'applyfuture://login?error=google_denied', 'the refusal does not reach the program');
    // In a window of its own: the browser's question whether to open the program takes every press in this one.
    const h = await t.guest();
    await h.open('/desktop-login');
    await h.sees('Kirishni ilovadan boshlang');
    await h.press('Brauzerda davom etish');
    await h.at('/');
  },
};
