/** Somebody who is the only one of this name: the demo fills up with people. */
const named = (given) => `${given} Q${Array.from({ length: 9 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('')}`;
const anybody = () => `hamkasb-${Math.random().toString(36).slice(2, 10)}@example.com`;
const pathOf = (link) => new URL(link).pathname;
/** What lies on top of the page. */
const sheet = (p) => p.page.getByRole('dialog').last();
/** Answers the question that lies on top: the page behind it has a button of the same name. */
const yes = (p, label) => sheet(p).getByRole('button', { name: label, exact: true }).click();
/** The line of a colleague, on the phone a whole row, on a computer the name in the table. */
const line = (p, name) => p.page.getByRole('main').getByRole('button', { name }).filter({ visible: true }).first();
/** One of the connections: a heading and what belongs to it. */
const part = (p, title) => p.page.locator('section').filter({ has: p.page.getByRole('heading', { name: title, exact: true }) });
/** Not only there, but where somebody is looking at this moment. */
const inSight = (at) => at.evaluate((el) => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The admin signs in once for all of these flows: the server counts how often an address does. */
let session;
async function admin(t) {
  session ??= t.member('admin').then((p) => p.session());
  const p = await t.guest();
  await p.as(await session);
  return p;
}
/** Newly let in by an admin, without having opened the link yet. */
async function invited(a, given, role = 'staff') {
  const who = { name: named(given), email: anybody(), role };
  return { ...who, ...(await a.api('POST', '/admin/team', who)) };
}
/** A colleague of their own, at work already: what they change is nobody else's. */
async function colleague(t, a, given) {
  const who = await invited(a, given);
  const p = await t.guest();
  await p.api('POST', '/auth/reset', { token: pathOf(who.link).split('/').at(-1), password: t.PASSWORD });
  await p.api('POST', '/auth/consent', {});
  return Object.assign(p, who, { name: who.name });
}
/** Afterwards nobody stays behind in the team. Pages of theirs that are still open are refused from then on. */
const leave = (t, a, ...ids) => (t.allow(/^401 /), Promise.all(ids.map((id) => a.api('PATCH', `/admin/team/${id}`, { active: false }))));
const canEnter = async (t, email, password) => (await t.guest()).api('POST', '/auth/login', { email, password }).then(() => true, () => false);

/** What is pressed to be copied or shared stays with this page: the clipboard belongs to all of them. */
const pockets = (p) =>
  p.page.addInitScript(() => {
    navigator.clipboard.writeText = async (x) => void (window.copied = x);
    navigator.share = async (x) => void (window.shared = x);
  });
const copied = (p) => p.page.evaluate(() => window.copied);

/** From here on this page has settings of its own: the rules and rates of the others stay as they are. */
async function ownSettings(p) {
  const sent = [];
  let kept = await p.api('GET', '/admin/settings');
  await p.page.route('**/api/admin/settings', (route) => {
    if (route.request().method() === 'PUT') {
      const b = route.request().postDataJSON();
      sent.push(b);
      kept = { ...kept, ...(b.rates && { rates_auto: false }), ...b, org: { ...kept.org, ...b.org }, rules: { ...kept.rules, ...b.rules }, rates: { ...kept.rates, ...b.rates } };
    }
    return route.fulfill({ json: kept });
  });
  return sent;
}
/** And connections of its own, with nothing connected yet: no key of a flow ever reaches Google or a mail service. */
async function ownLinks(p, change = {}) {
  const { files, google } = await p.api('GET', '/admin/connections');
  const kept = {
    files, google: { on: false, own: false, callback: google.callback }, mail: { on: false, own: false, via: '', from: '', queued: 0, failed: 0, full: false },
    inbox: { on: false, domain: '' }, push: { on: false, devices: 0 }, job_at: hoursAgo(0.2), ...change,
  };
  const x = { kept, sent: [], refuse: null };
  const answer = (route, json = { ok: true }) => (x.refuse ? route.fulfill({ status: 400, json: x.refuse }) : route.fulfill({ json }));
  await p.page.route('**/api/admin/connections', (route) => route.fulfill({ json: x.kept }));
  await p.page.route('**/api/admin/mail-test', (route) => answer(route));
  await p.page.route('**/api/admin/connections/*', (route) => {
    const what = route.request().url().split('/').at(-1);
    if (route.request().method() === 'DELETE') x.kept[what] = { ...x.kept[what], on: false, own: false };
    else {
      x.sent.push(route.request().postDataJSON());
      if (!x.refuse) x.kept[what] = { ...x.kept[what], on: true, own: true, ...(what === 'mail' && { via: 'gmail', from: `ApplyFuture <${x.sent.at(-1).user}>` }) };
    }
    return answer(route);
  });
  return x;
}
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

export default {
  'a colleague is let in with a link that is shown once': async (t) => {
    t.allow(/^409 POST \/api\/admin\/team/);
    const a = await admin(t);
    const [name, email] = [named('Dilnoza'), anybody()];
    await pockets(a);
    await a.open('/staff/team');
    await a.press('Xodim qo‘shish');
    await a.press('Qo‘shish va havola olish');
    await a.sees('Ismni yozing.');
    await a.sees('Xodimning emailini yozing.');
    await a.type('Ism va familiya', name);
    await a.type('Email', 'xodim2@example.com');
    await a.press('Qo‘shish va havola olish');
    await a.sees('Bu email bilan Nigora Saidova jamoada bor.');
    await a.type('Email', ` ${email.toUpperCase()} `);
    await a.page.keyboard.press('Enter');
    await a.sees('Havola tayyor');
    const link = await sheet(a).getByRole('textbox').inputValue();
    // Closed too early it would be lost.
    await yes(a, 'Tayyor');
    await a.sees('Havoladan nusxa olmadingiz');
    await yes(a, 'Qaytish');
    if (t.phone) await a.press('Havolani yuborish');
    else await a.press('Havoladan nusxa olish');
    const given = t.phone ? await a.page.evaluate(() => window.shared.url) : await copied(a);
    t.check(given === link, `not the link: ${given}`);
    await yes(a, 'Tayyor');
    await a.page.getByRole('dialog').waitFor({ state: 'detached' });
    await a.page.locator('tr, .row').filter({ hasText: name }).getByText('hali kirmagan').waitFor();

    const g = await t.guest();
    await g.open(pathOf(link));
    await g.sees(`${email} hisobi uchun.`);
    await g.type('Yangi parol', t.PASSWORD);
    await g.press('Saqlash va kirish');
    await g.at(/^\/welcome/);
    await g.page.getByRole('checkbox').check();
    await g.press('Davom etish');
    await g.at('/staff');
    await g.open('/staff/team'); // not a page of theirs
    await g.at('/staff');

    await a.page.reload();
    await line(a, new RegExp(name)).click();
    await sheet(a).getByText('hozirgina').waitFor();
    const { team } = await a.api('GET', '/admin/team');
    const m = team.find((x) => x.email === email);
    t.check(m.name === name && m.role === 'staff', `kept as ${JSON.stringify(m)}`);
    await leave(t, a, m.id);
  },

  'an address a student signed up with': async (t) => {
    t.allow(/^409 POST \/api\/admin\/team/);
    const a = await admin(t);
    const [busy, fresh] = [await t.student({ name: named('Malika'), profile: true }), await t.student({ name: named('Bekzod') })];
    await t.application(busy);
    await a.open('/staff/team');
    await a.press('Xodim qo‘shish');
    await a.type('Ism va familiya', fresh.person);
    await a.type('Email', busy.email);
    await a.press('Qo‘shish va havola olish');
    await a.sees(`Bu email bilan ${busy.person} talaba bo‘lib ro‘yxatdan o‘tgan`);
    await a.sees(/^Bu odamning o‘z arizasi yoki hujjatlari bor/);
    await a.seesNot('Xodim qilish');
    await a.type('Email', fresh.email);
    await a.press('Qo‘shish va havola olish');
    await a.press('Xodim qilish');
    // Nobody has proven yet whose address it is: only the link the admin hands over lets them in.
    await a.sees('Havola tayyor');
    const link = await sheet(a).getByRole('textbox').inputValue();
    t.allow(/^401 POST \/api\/auth\/login/);
    t.check(!(await canEnter(t, fresh.email, t.PASSWORD)), 'whoever signed up with the address should not get in');
    await fresh.open(pathOf(link));
    await fresh.type('Yangi parol', 'yangi-namuna-parol');
    await fresh.press('Saqlash va kirish');
    await fresh.at('/staff');
    await yes(a, 'Tayyor');
    await yes(a, 'Baribir yopish');
    await line(a, new RegExp(fresh.person)).waitFor();
    await leave(t, a, (await fresh.api('GET', '/auth/state')).user.id);
  },

  'somebody leaves: a colleague carries on, and one day they are back': async (t) => {
    t.allow(/^401 /);
    const a = await admin(t);
    const [from, to] = [await colleague(t, a, 'Botir'), await invited(a, 'Feruza')];
    const s = await t.student({ name: named('Malika'), profile: true });
    const { id } = await t.application(s, { sent: true });
    await a.api('PATCH', `/applications/${id}/work`, { staff_id: from.id });
    await from.open('/staff');

    await a.open('/staff/team');
    await line(a, new RegExp(from.name)).click();
    await a.press(/^Hisobini o‘chirib qo‘yish/);
    await a.sees(/^Unda 1\sta ochiq ariza/);
    await yes(a, 'O‘chirib qo‘yish'); // to whom?
    await a.sees('Ishlarini kim davom ettirishini tanlang.');
    await sheet(a).getByRole('radio', { name: to.name }).check();
    await a.sees(/^Bu hamkasbingiz ilovaga hali biror marta kirmagan/);
    await yes(a, 'Berish va o‘chirib qo‘yish');
    await a.sees(`${from.name}: hisobi o‘chirib qo‘yildi`);
    const app = await a.api('GET', `/applications/${id}`);
    t.check(app.staff?.id === to.id, `the application is with ${app.staff?.name}`);
    t.check(!(await canEnter(t, from.email, t.PASSWORD)), 'a closed account should let nobody in');
    await from.page.reload();
    await from.at(/^\/(login|$)/); // at once, on every device

    await line(a, new RegExp(from.name)).click();
    await a.sees(/^Hisobi o‘chirib qo‘yilgan/);
    await a.press('Qayta yoqish');
    await a.sees(`${from.name} yana ilovaga kira oladi`);
    t.check(await canEnter(t, from.email, t.PASSWORD), 'the old password should work again');
    t.check((await a.api('GET', `/applications/${id}`)).staff?.id === to.id, 'what was handed over stays there');
    await leave(t, a, from.id, to.id);
  },

  'a new role is asked about, a forgotten password gets a new link, and nobody locks themselves out': async (t) => {
    const a = await admin(t);
    const m = await colleague(t, a, 'Sardor');
    await a.open('/staff/team');
    await line(a, new RegExp(m.name)).click();
    await sheet(a).getByRole('radio', { name: 'Administrator' }).check();
    await yes(a, 'Saqlash');
    await a.sees(`${m.name} administrator qilinsinmi?`);
    await yes(a, 'Administrator qilish');
    await a.sees('Saqlandi');
    await a.page.locator('tr, .row').filter({ hasText: m.name }).getByText('Administrator').waitFor();

    await line(a, new RegExp(m.name)).click();
    await sheet(a).getByRole('radio', { name: 'Xodim', exact: true }).check();
    await a.press(/^Yangi parol uchun havola/);
    await a.sees('Saqlanmagan o‘zgarishlar bor');
    await yes(a, 'Chiqib ketish');
    await a.press('Havola yaratish');
    await a.sees('Havola tayyor');
    await a.sees(/^Havola 24\ssoat va faqat bir marta ishlaydi/);
    const link = await sheet(a).getByRole('textbox').inputValue();
    t.check(await canEnter(t, m.email, t.PASSWORD), 'until the link is used the old password works');
    const back = await t.guest();
    await back.open(pathOf(link));
    await back.type('Yangi parol', 'yangi-namuna-parol');
    await back.press('Saqlash va kirish');
    await back.at('/staff');
    t.allow(/^401 POST \/api\/auth\/login/);
    t.check(!(await canEnter(t, m.email, t.PASSWORD)), 'the forgotten password should be gone');
    t.check(!(await m.api('GET', '/auth/state')).user, 'every other device should be out');
    t.check((await back.api('GET', '/auth/state')).user.role === 'admin', 'what was not saved must not be');
    await yes(a, 'Tayyor');
    await yes(a, 'Baribir yopish');

    await line(a, /^Aziza Rahimova/).click();
    await a.sees(/faqat boshqa administratorning qo‘lidan keladi/);
    await a.seesNot(/^Hisobini o‘chirib qo‘yish/);
    await a.press('Sozlamalarni ochish');
    await a.at('/settings');
    await leave(t, a, m.id);
  },

  'the contacts: a mistake is named, the preview follows, and a visitor sees what was saved': async (t) => {
    const a = await admin(t);
    const before = (await a.api('GET', '/admin/settings')).org;
    // The two sizes run at the same time: each changes a line of its own.
    const [key, label, value] = t.phone ? ['address', 'Manzil', `Toshkent, ${named('Sinov')} ko‘chasi 7`] : ['telegram', 'Telegram', `sinov_${Math.random().toString(36).slice(2, 10)}`];
    const shown = t.phone ? value : `@${value}`;
    const field = (name) => a.page.getByRole('textbox', { name });
    try {
      await a.open('/staff/office');
      await field('Telefon').fill('+998 90 111');
      await a.page.getByLabel('Tugashi').selectOption('08:00');
      await a.press('Saqlash');
      await a.sees('Raqamni to‘liq yozing, masalan +998 90 123 45 67.');
      await a.sees('Tugash vaqti boshlanishidan keyin bo‘lsin.');
      await a.page.waitForFunction(() => document.activeElement?.type === 'tel'); // the cursor is where the first mistake is
      await a.press('Bekor qilish');
      await a.sees('Hammasi saqlangan');
      await a.seesNot('Raqamni to‘liq yozing, masalan +998 90 123 45 67.');
      await field(label).fill(t.phone ? value : `https://t.me/${value}`);
      await a.sees(shown); // the preview
      await a.press('Saqlash');
      await a.sees('Saqlandi');
      await a.page.reload();
      await a.ready();
      t.check((await field(label).inputValue()) === value, 'it should still be there after a reload');
      const g = await t.guest();
      await g.open('/login');
      await g.sees(shown);
    } finally {
      await a.api('PUT', '/admin/settings', { org: { [key]: before[key] } });
    }
  },

  'the sentence beside a rule follows the number, and new deadlines are asked about first': async (t) => {
    const a = await admin(t);
    const { rules } = await a.api('GET', '/admin/settings');
    const sent = await ownSettings(a);
    await a.open('/staff/office?part=rules');
    await a.type('Hujjat to‘plash uchun kerak', '0');
    await a.sees('Hujjatlari tayyor bo‘lmagan odam ham oxirgi kungacha ulguradi deb hisoblaymiz.');
    await a.type('Hujjat to‘plash uchun kerak', '21');
    await a.sees(/^Oxirgi kun .+dan oldin bo‘lsa, hujjatlari tayyor bo‘lmagan odamga «ulgurmaysiz» deymiz\.$/);
    await a.type('Hujjatlarni tekshirish', '99');
    await a.press('Saqlash');
    await a.sees('0 dan 20 gacha butun son yozing.');
    await a.type('Hujjatlarni tekshirish', '4');
    await a.press('Saqlash');
    await a.sees('Muddatlar o‘zgartirilsinmi?');
    await yes(a, 'Bekor qilish');
    t.check(!sent.length, 'nothing should be sent before the answer');
    await a.press('Saqlash');
    await yes(a, 'O‘zgartirish');
    await a.sees('Saqlandi');
    t.check(same(sent, [{ rules: { check_days: 4, prep_days: 21 } }]), `sent: ${JSON.stringify(sent)}`);
    // The days for gathering papers move no application: nothing to ask about.
    await a.type('Hujjat to‘plash uchun kerak', '20');
    await a.press('Saqlash');
    await a.sees('Hammasi saqlangan');
    t.check(same(sent.at(-1), { rules: { prep_days: 20 } }), `sent: ${JSON.stringify(sent)}`);
    await a.press('Boshlang‘ich sonlarni qo‘yish');
    await a.sees('Saqlanmagan o‘zgarishlar bor');
    await t.until(async () => (await a.page.getByRole('textbox', { name: /^Hujjatlarni tekshirish/ }).inputValue()) === '2', 'the original numbers should be back');
    // The server itself takes them in this form too.
    const { check_days, prep_days } = rules;
    t.check(same((await a.api('PUT', '/admin/settings', { rules: { check_days, prep_days } })).rules, rules), 'the same numbers should change nothing');
  },

  'rates typed by hand stay until the bank is asked again': async (t) => {
    const a = await admin(t);
    const { rates } = await a.api('GET', '/admin/settings');
    // On the computer for real, with a currency no university here asks for.
    if (t.phone) await ownSettings(a);
    const bank = a.page.getByRole('switch', { name: /^Har kuni Markaziy bankdan olish/ });
    const ringgit = a.page.getByRole('textbox', { name: 'Malayziya ringgiti' });
    const rest = a.page.getByText('Katalogda hozir uchramaydigan valyutalar');
    try {
      await a.open('/staff/office?part=rates');
      await a.seesNot('Hammasi saqlangan'); // nothing to type while the bank is asked
      await a.page.route('**/api/admin/settings', (r) => r.abort(), { times: 1 });
      await bank.click();
      await a.sees(/^Internetga ulanib bo‘lmadi/);
      await t.until(async () => await bank.isChecked(), 'the switch should go back when nothing was changed');
      await bank.uncheck();
      await a.sees('O‘chirildi. Endi kurslarni o‘zingiz yozasiz.');
      await rest.click();
      await ringgit.fill('0');
      await a.press('Saqlash');
      await a.sees('Noldan katta son yozing, masalan 1450 yoki 0,86.');
      await ringgit.fill('4,37');
      await a.press('Saqlash');
      await a.sees('Saqlandi');
      await a.page.reload();
      await a.ready();
      await rest.click();
      await t.until(async () => /^4[.,]37$/.test(await ringgit.inputValue()), `kept: ${await ringgit.inputValue()}`);
      await bank.click(); // it only moves once the question is answered
      await a.sees('Kurslar Markaziy bankdan olinsinmi?');
      await yes(a, 'Yoqish');
      await a.sees('Yoqildi. Kurslar ertalab 8 dan keyin yangilanadi.');
      await ringgit.waitFor({ state: 'detached' });
      await a.sees(/^\d+,\d+ MYR$/); // the bank is asked at once; where it does not answer, the one typed stays
    } finally {
      if (!t.phone) await a.api('PUT', '/admin/settings', { rates: { MYR: rates.MYR }, rates_auto: true });
    }
  },

  'the mail: a mistake, a refusal in the words of the service, and then it works': async (t) => {
    t.allow(/^400 (PUT|POST) \/api\/admin\/(connections\/mail|mail-test)/);
    const a = await admin(t);
    const x = await ownLinks(a);
    const mail = part(a, 'Email');
    await a.open('/staff/office?part=links');
    await a.sees('Yana 4 ta narsani ulash mumkin');
    await mail.getByText('Qanday ulanadi?').click();
    await a.press('Sinab ko‘rish va ulash');
    await a.sees('Email manzilingizni yozing.');
    await a.type('Gmail manzili', 'namuna.study@gmail.com');
    await a.type('Ilova paroli', 'mening parolim');
    await a.press('Sinab ko‘rish va ulash');
    await a.sees(/^Bu ilova paroli emas/);
    t.check(!x.sent.length, 'what cannot be right should not be sent');
    // A look at the other way loses nothing.
    await a.press('O‘z domeningiz');
    await a.sees('Jo‘natuvchi manzil');
    await a.press('Oddiy Gmail');
    x.refuse = { error: 'mail_refused', detail: '535-5.7.8 Username and Password not accepted' };
    await a.type('Ilova paroli', 'abcd efgh ijkl mnop');
    await a.press('Sinab ko‘rish va ulash');
    await a.sees(/^Pochta xizmati rad etdi/);
    await a.sees('Xizmatning javobi: 535-5.7.8 Username and Password not accepted');
    x.refuse = null;
    await a.press('Sinab ko‘rish va ulash');
    await a.sees('Pochta ulandi');
    const works = mail.getByText('Xatlar namuna.study@gmail.com manzilidan boradi.');
    await works.waitFor();
    t.check(await inSight(works), 'the steps close, and the answer above them should be in sight');
    t.check(same(x.sent.at(-1), { user: 'namuna.study@gmail.com', password: 'abcd efgh ijkl mnop' }), `sent: ${Object.keys(x.sent.at(-1))}`);
    await mail.getByText('O‘zgartirish yoki uzish').click();
    await t.until(async () => (await a.page.getByLabel('Ilova paroli').inputValue()) === '', 'the password should not stay on the page');

    // One day the password is changed at Google.
    x.refuse = { error: 'mail_refused', detail: '535-5.7.8' };
    await a.press('Sinov xati yuborish');
    await a.sees('Xatlar ketmayapti');
    await a.sees('Qaytadan ulash');
    x.refuse = null;
    await a.type('Gmail manzili', 'namuna.study@gmail.com');
    await a.type('Ilova paroli', 'ponm lkji hgfe dcba');
    await a.press('Sinab ko‘rish va ulash');
    await a.sees(/^Pochta ishlayapti\. Sinov xati admin@example\.com manziliga ketdi/);
    await a.seesNot('Xatlar ketmayapti');
    t.check(await inSight(works), 'and after connecting it again');
    await mail.getByText('O‘zgartirish yoki uzish').click();
    await a.press('Pochtani uzish');
    await yes(a, 'Uzish');
    await a.sees('Uzildi');
    await mail.getByText('Ulanmagan').waitFor();
    t.check(await inSight(mail.getByText('Ulanmagan')), 'here too');
  },

  'Google: the address to copy, both values, and off again': async (t) => {
    const a = await admin(t);
    const x = await ownLinks(a);
    const google = part(a, 'Google bilan kirish');
    await pockets(a);
    await a.open('/staff/office?part=links');
    await google.getByText('Qanday ulanadi?').click();
    await a.press(/^Nusxa olish: http/);
    t.check((await copied(a)) === x.kept.google.callback && /\/api\/auth\/google\/callback$/.test(x.kept.google.callback), `copied: ${await copied(a)}`);
    await a.type('Client ID', '1234567890');
    await a.type('Client secret', 'faqat-namuna');
    await google.getByRole('button', { name: 'Sinab ko‘rish va ulash' }).click();
    await a.sees(/^Client ID «\.apps\.googleusercontent\.com» bilan tugaydi/);
    // Copied keys are words of theirs as well.
    await a.press(/^Qoidalar/);
    await a.sees('Saqlanmagan o‘zgarishlar bor');
    await yes(a, 'Qolish');
    await a.type('Client ID', '1234567890-namuna.apps.googleusercontent.com');
    await google.getByRole('button', { name: 'Sinab ko‘rish va ulash' }).click();
    await a.sees('Google bilan kirish yoqildi');
    const works = google.getByText('Kirish sahifasida «Google orqali davom etish» tugmasi bor.');
    await works.waitFor();
    t.check(await inSight(works), 'the steps close, and the answer above them should be in sight');
    t.check(same(x.sent, [{ id: '1234567890-namuna.apps.googleusercontent.com', secret: 'faqat-namuna' }]), 'both values should be sent, once');
    await google.getByText('O‘zgartirish yoki uzish').click();
    await a.press('Google bilan kirishni uzish');
    await yes(a, 'Uzish');
    await a.sees('Uzildi');
    await google.getByText('Ulanmagan').waitFor();
  },

  'what has stopped is named on the way there and stands first': async (t) => {
    const a = await admin(t);
    const x = await ownLinks(a, { job_at: hoursAgo(5) });
    if (t.phone) {
      await a.open('/staff');
      await a.press('Yana');
      await a.sees('Ulanishlarda e’tibor kerak');
      await a.press(/^Ofis sozlamalari/);
    } else {
      await a.open('/staff/office');
      await a.sees('1 ta ulanish e’tibor talab qilyapti');
      await a.press('Ko‘rish');
    }
    await a.at('/staff/office');
    await a.at(/part=links/);
    const first = a.page.getByRole('main').getByRole('heading', { level: 2 });
    await a.sees('To‘xtab qolgan');
    t.check(same((await first.allInnerTexts()).slice(0, 2), ['1 ta ulanish e’tibor talab qilyapti', 'Avtomatik ishlar'].map((w) => w.replace('1 ta', '1\u00a0ta'))), `on top: ${(await first.allInnerTexts()).slice(0, 2)}`);
    await a.sees('7,17,27,37,47,57 * * * *');
    x.kept.job_at = hoursAgo(0.2);
    await a.page.reload();
    await a.sees('Yana 4 ta narsani ulash mumkin');
    await a.sees(/^Oxirgi marta 1\d daqiqa oldin ishladi\.$/);
  },

  'what is not saved is asked about, and a part of the page keeps its address': async (t) => {
    const a = await admin(t);
    const name = a.page.getByRole('textbox', { name: 'Nomi', exact: true });
    await a.open('/staff/team');
    await a.open('/staff/office');
    await name.fill('Boshqa nom');
    await a.press('Kurslar');
    await a.sees('Saqlanmagan o‘zgarishlar bor');
    await yes(a, 'Qolish');
    t.check((await name.inputValue()) === 'Boshqa nom', 'what was typed should still be there');
    await a.press('Kurslar');
    await yes(a, 'Chiqib ketish');
    await a.at(/^\/staff\/office\?part=rates$/);
    await a.page.reload();
    await a.sees('1 dollar necha turadi?');
    await a.press('Qoidalar');
    await a.sees('Hujjat to‘plash');
    // The parts are one page: one step back leaves it.
    await a.page.goBack();
    await a.at('/staff/team');
    await a.ready();
    await a.page.goForward();
    await a.at(/^\/staff\/office\?part=rules$/);
  },

  '«Yana» leads to what is not in the bar, changes the language and signs out': async (t) => {
    t.allow(/^401 GET \/api\/pulse/); // asked in the moment of signing out
    const a = await admin(t);
    await a.open('/staff/more');
    for (const place of [/^So‘rovlar/, /^Katalog/, /^Xodimlar/, /^Ofis sozlamalari/, /^Jurnal/, /^Bildirishnomalar\s/]) await a.page.getByRole('main').getByRole('link', { name: place }).waitFor();
    await a.page.getByRole('main').getByRole('link', { name: /^Jurnal/ }).click();
    await a.at('/staff/log');
    await a.page.goBack();
    await a.at('/staff/more');

    const m = await colleague(t, a, 'Kamola');
    await m.open('/staff/more');
    const main = m.page.getByRole('main');
    await main.getByRole('link', { name: /^Universitetlar/ }).waitFor();
    t.check(!(await main.getByRole('link', { name: /^(Xodimlar|Ofis sozlamalari|Jurnal)/ }).count()), 'only an admin has these');
    await main.getByRole('button', { name: 'Русский' }).click();
    await m.sees('Ещё');
    await t.until(async () => (await m.api('GET', '/auth/state')).user.lang === 'ru', 'the language should be kept with the account');
    await m.page.reload();
    await main.getByRole('button', { name: 'Выйти' }).waitFor();
    await m.ctx.setOffline(true);
    await main.getByRole('button', { name: 'Выйти' }).click();
    await m.sees(/^Нет связи с интернетом/); // still signed in, and told so
    await m.ctx.setOffline(false);
    await main.getByRole('button', { name: 'Выйти' }).click();
    await m.at('/');
    t.check(!(await m.api('GET', '/auth/state')).user, 'nobody should be signed in any more');
    await leave(t, a, m.id);
  },
};
