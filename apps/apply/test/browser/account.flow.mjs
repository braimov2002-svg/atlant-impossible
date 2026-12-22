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

export default {
  'a visitor signs up on the way to a page, puts mistakes right and comes back another day': async (t) => {
    t.allow(/^400 POST \/api\/auth\/register/);
    const g = await t.guest();
    await g.open('/docs');
    await g.at('/login');
    await g.press('Ro‘yxatdan o‘tish');
    await g.at('/register');
    await g.sees('Shundan keyin so‘ragan sahifangiz ochiladi.');
    await g.sees('Kamida 8 belgi');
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
    await field(g, 'Parol').press('Enter');
    await g.at('/docs');

    await g.api('POST', '/auth/logout');
    await g.open('/login');
    await g.type('Email', ` ${email.toUpperCase()} `);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at('/');
    t.check((await g.api('GET', '/auth/state')).user.email === email, 'somebody else is signed in');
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
    t.check((await field(g, 'Parol').inputValue()) === 'namuna-parop' && (await inFocus(g)) === 'password', 'the password is to be corrected, not typed again');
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
    await g.type('Yangi parol', 'qisqa');
    await g.press('Saqlash va kirish');
    await g.sees('Parol kamida 8 belgidan iborat bo‘lsin.');
    await g.type('Yangi parol', 'yangi-namuna-parol');
    await g.press('Saqlash va kirish');
    await g.at('/');
    t.check((await g.api('GET', '/auth/state')).user.email === s.email, 'the new password should sign in at once');

    const late = await t.guest();
    await late.open(pathOf(link));
    await late.type('Yangi parol', 'yana-bir-parol');
    await late.press('Saqlash va kirish');
    await late.sees('Havola endi ishlamaydi');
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
    await g.press('Chiqish');
    await g.at('/');

    await g.open('/login');
    await g.type('Email', email);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at(/^\/welcome/);
    await g.page.getByRole('radio', { name: 'Русский' }).check();
    await g.sees('Прежде чем начать');
    await g.press('Продолжить');
    await g.sees(/Чтобы продолжить/);
    await g.type('Имя и фамилия', 'Nodira Rahimova-Aliyeva');
    await g.page.getByRole('checkbox').check();
    await g.press('Продолжить');
    await g.at('/staff');
    const { user } = await g.api('GET', '/auth/state');
    t.check(user.consent && user.lang === 'ru' && user.name === 'Nodira Rahimova-Aliyeva', `not kept: ${JSON.stringify(user)}`);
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
    const [terms] = await Promise.all([g.ctx.waitForEvent('page'), g.page.getByRole('link', { name: /Foydalanish shartlarini/ }).click()]);
    await terms.getByRole('heading', { name: 'Foydalanish shartlari' }).waitFor();
    await terms.close();
    t.check((await field(g, 'Ism va familiya').inputValue()) === 'Malika Karimova' && !(await g.page.getByRole('checkbox').isChecked()), 'what was typed got lost');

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
    const g = await t.guest();
    await pretend(g, { google: true });
    await g.open('/login?next=%2Fapps&error=google_denied');
    await g.sees('Google orqali kirish bekor qilindi.');
    const button = g.page.getByRole('link', { name: 'Google orqali davom etish' });
    t.check((await button.getAttribute('href')) === '/api/auth/google/start?next=%2Fapps&lang=uz', `Google is asked with ${await button.getAttribute('href')}`);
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
    await g.type('Email', 'malika@example.com');
    await g.press('Havolani yuborish');
    await g.sees('Pochtangizni oching');
    await g.sees(/malika@example\.com bilan ochilgan hisob/);
    await g.press('Yana yuborish');
    await g.sees('Yana yuborildi');
    t.check(asked.join() === 'malika@example.com,malika@example.com', `asked for ${asked}`);
    await g.press('Boshqa email yozish');
    t.check((await field(g, 'Email').inputValue()) === 'malika@example.com', 'the email has to be typed again');
  },

  'an email is confirmed by opening its link, an old link says what to do': async (t) => {
    t.allow(/^400 POST \/api\/auth\/verify/);
    const g = await t.guest();
    await g.open('/verify/eski-havola');
    await g.sees('Havola endi ishlamaydi');
    await g.sees('hisobingizga kiring va sozlamalarda yangi xat so‘rang');
    let times = 0;
    await g.page.route('**/api/auth/verify', (route) => (times++, route.fulfill({ json: { ok: true } })));
    await g.open('/verify/yangi-havola');
    await g.sees('Emailingiz tasdiqlandi');
    t.check(times === 1, `the link was used ${times} times`);
    await g.press('Kirish');
    await g.at('/login');
  },

  'the owner sets the app up': async (t) => {
    t.allow(/^403 POST \/api\/auth\/setup/);
    const g = await t.guest();
    await pretend(g, { setup: true });
    await g.page.route('**/api/auth/setup', async (route) => {
      if (route.request().postDataJSON().code !== 'togri-kod') return route.fulfill({ status: 403, json: { error: 'bad_code' } });
      await g.api('POST', '/auth/login', { email: 'admin@example.com', password: t.PASSWORD });
      await route.fulfill({ json: { ok: true } });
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
    await g.at('/staff/agency');
  },

  'the browser hands signing in over to the program': async (t) => {
    t.allow(/atlant-apply/);
    const g = await t.guest();
    await g.open('/desktop-login?code=a%2Bb');
    const button = g.page.getByRole('link', { name: 'Dasturni ochish' });
    t.check((await button.getAttribute('href')) === 'atlant-apply://login?code=a%2Bb', 'the code does not reach the program');
    // In a window of its own: the browser's question whether to open the program takes every press in this one.
    const h = await t.guest();
    await h.open('/desktop-login');
    await h.sees('Kirishni dasturdan boshlang');
    await h.press('Brauzerda davom etish');
    await h.at('/');
  },
};
