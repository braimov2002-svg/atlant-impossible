// The first page as somebody sees it who has never been here, and the way to the app on their device.
const RELEASE = 'https://github.com/braimov2002-svg/atlant-impossible/releases/download/apply-setup/';
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0';
const APPLE = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const DEVICES = {
  windows: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`,
  mac: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/26.1 Safari/605.1.15`,
  android: `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`,
  telegram: `Mozilla/5.0 (Linux; Android 14; SM-A155F Build/UP1A.231005.007; wv) ${CHROME} Mobile Safari/537.36`,
  iphone: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${APPLE} Version/26.1 Mobile/15E148 Safari/604.1`,
  chromeOnIphone: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${APPLE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`,
};
/** A visitor whose browser says it is this one. */
const on = async (t, device) => {
  const p = await t.guest();
  await p.ctx.addInitScript((ua) => Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua }), DEVICES[device]);
  return p;
};
const heading = (p, name) => p.page.getByRole('heading', { name, exact: true }).waitFor();
const file = (p) => p.page.getByRole('link', { name: 'Yuklab olish', exact: true }).filter({ visible: true });

const FIT = /^(\d+)\sta universitetdan (\d+)\stasi sizga mos$/;
const CAN = /^(\d+)\sta universitetdan (\d+)\stasiga topshira olasiz$/;
const numbers = async (p, of) => (await p.page.getByText(of).filter({ visible: true }).first().textContent()).match(of).slice(1).map(Number);
const tell = async (p, ...answers) => {
  for (const name of answers) await p.page.getByRole('radio', { name, exact: true }).check();
};
const told = (p) => p.page.locator('.la-ask').getByRole('radio', { checked: true }).evaluateAll((all) => all.map((x) => x.closest('label').textContent));
/** How many universities have their colours, once the sentence knows of every answer and the wall agrees with it. */
const coloured = async (p, left = 0) => {
  await p.page.waitForFunction(([source, open]) => {
    const text = document.querySelector('.la-sign [role=status]')?.innerText ?? '';
    const said = text.split('\n')[0].match(new RegExp(source));
    return said && Number(said[2]) === document.querySelectorAll('.la-glaze').length && Number(text.match(/Yana (\d+)\sta savol qoldi/)?.[1] ?? 0) === open;
  }, [FIT.source, left]);
  return p.page.locator('.la-glaze').count();
};

export default {
  'three answers colour the universities that fit, and the list of universities counts the same': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await heading(p, 'Qaysi universitetlarga kira olasiz?');
    t.check(!(await told(p)).length && !(await p.page.locator('.la-glaze').count()), 'something is answered before anybody has said a word');
    await tell(p, 'Bakalavr', '4', 'IELTS 5.5');
    const fit = await coloured(p);
    const [all, said] = await numbers(p, FIT);
    t.check(said === fit && all === (await p.page.locator('.la-tile').count()), `${all} universities, ${said} fit, ${fit} coloured`);
    t.check((await p.page.locator('.la-best a[href^="/u/"]').count()) === 3, 'not three best ones');
    await p.sees('Bu baho — taxmin. Yakuniy qaror universitetniki.');
    const shut = Number((await p.page.locator('.la-sign').innerText()).match(/Ulardan (\d+)\stasida qabul hozir yopiq/)?.[1] ?? 0);
    await p.press('Hammasini ko‘rish');
    await p.at('/universities');
    const [listed, can] = await numbers(p, CAN);
    t.check(listed === all && can + shut === fit, `first page: ${fit} of ${all}, ${shut} closed; list: ${can} of ${listed}`);
  },

  'a tile opens its university, and the answers are still there on the way back and after a reload': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Magistratura', '4,5', 'Hali yo‘q');
    const fit = await coloured(p);
    const tile = p.page.locator('.la-tile').nth(9);
    const name = await tile.getAttribute('title');
    await tile.click();
    await p.at(/^\/u\//);
    await heading(p, name);
    await p.page.goBack();
    await p.at('/');
    const back = await coloured(p);
    t.check(back === fit, `${fit} fit before, ${back} after coming back`);
    await p.open('/');
    t.check((await told(p)).join() === 'Magistratura,4,5,Hali yo‘q' && (await coloured(p)) === fit, `after a reload: ${await told(p)}`);
    await p.press('Javoblarni o‘chirish');
    await p.sees(/^\d+\sta davlatda \d+\sta universitet$/);
    t.check(!(await told(p)).length && !(await p.page.locator('.la-glaze').count()), 'something is left after deleting the answers');
    t.check(!(await p.page.evaluate(() => localStorage.getItem('apply_guest'))), 'the device still keeps the answers');
  },

  'who signs up finds the answers in their profile': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', '3,5', 'TOPIK 4');
    await p.page.getByRole('checkbox', { name: /^Hali o‘qiyapman/ }).check();
    await p.press('Ro‘yxatdan o‘tib, davom etish');
    await p.at('/register');
    await p.type('Ism va familiya', 'Sardor Rahimov');
    await p.type('Email', `l${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
    await p.type('Parol', t.PASSWORD);
    await p.page.getByRole('checkbox').check();
    await p.press('Ro‘yxatdan o‘tish');
    await p.at('/');
    await p.page.waitForFunction(() => !localStorage.getItem('apply_guest'));
    const { goals, school, certs } = (await p.api('GET', '/profile')).profile;
    const got = [goals.level, school.grade, school.scale, school.finished, certs.map((c) => `${c.test} ${c.score}`).join()].join(' ');
    t.check(got === 'bachelor 3.5 5 false topik 4', `in the profile: ${got}`);
  },

  'the questions do not wait for the universities, and a line that breaks says what to do': async (t) => {
    const p = await t.guest();
    let come;
    const held = new Promise((ok) => (come = ok));
    await p.page.route('**/api/catalog', async (r) => (await held, r.abort()));
    await p.page.goto(new URL('/', (await p.open('/privacy'), p.page.url())).href);
    await tell(p, 'Bakalavr', '5');
    await p.sees('Universitetlar ro‘yxati yuklanmoqda');
    come();
    await p.sees(/^Internetga ulanib bo‘lmadi/);
    await p.page.unroute('**/api/catalog');
    await p.press('Qayta urinish');
    t.check((await coloured(p, 1)) > 0 && (await told(p)).join() === 'Bakalavr,5', 'the answers did not count once the universities had come');
  },

  'with a keyboard the wall is one step, not one for every university': async (t) => {
    if (t.phone) return;
    const p = await t.guest();
    await p.open('/');
    await p.page.getByRole('radio', { name: 'Til kursi' }).focus();
    await p.page.keyboard.press('Space');
    await coloured(p);
    await p.page.getByRole('button', { name: 'Javoblarni o‘chirish' }).focus();
    for (const key of ['Tab', 'Enter', 'Tab']) await p.page.keyboard.press(key);
    const at = await p.page.evaluate(() => document.activeElement.textContent);
    t.check(at === 'Hammasini ko‘rish', `after the wall the focus is on «${at}»`);
  },

  'this device comes first with one way, and the others open below it': async (t) => {
    const ways = t.phone
      ? [['android', 'Android uchun ilova', 'Windows kompyuter'], ['iphone', 'iPhone va iPad uchun ilova', 'Mac kompyuter']]
      : [['windows', 'Windows uchun dastur', 'Mac kompyuter', 'Atlant-Apply-Windows-Setup.exe', 'Atlant-Apply-Mac.dmg'], ['mac', 'Mac uchun dastur', 'Windows kompyuter', 'Atlant-Apply-Mac.dmg', 'Atlant-Apply-Windows-Setup.exe']];
    for (const [device, title, other, its, others] of ways) {
      const p = await on(t, device);
      await p.open('/install');
      await heading(p, title);
      t.check((await file(p).count()) === (its ? 1 : 0), `${device}: ${await file(p).count()} files to download at first`);
      if (its) t.check((await file(p).getAttribute('href')) === RELEASE + its, `${device}: ${await file(p).getAttribute('href')}`);
      const row = p.page.locator('summary', { hasText: other });
      await row.click();
      if (others) t.check((await file(p).last().getAttribute('href')) === RELEASE + others, `${other}: ${await file(p).last().getAttribute('href')}`);
      // A computer's file is of no use on a phone: there the address to open is shown.
      else await p.sees(new URL(p.page.url()).host + '/install');
      // The code leads from a computer to the phone; on the phone itself there is none.
      t.check((await p.page.getByRole('img', { name: /QR-kodi$/ }).count()) === (t.phone ? 0 : 1), `${device}: the code for a phone`);
      await p.ready();
    }
  },

  'a browser that can install does it with one press, and says so afterwards': async (t) => {
    const p = await on(t, t.phone ? 'android' : 'windows');
    await p.open('/');
    // Chrome makes its offer once, on the first page, long before the way to the app is opened.
    const offer = (outcome) => p.page.evaluate((o) => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: o }) })), outcome);
    const press = () => p.press(t.phone ? 'O‘rnatish' : 'Brauzerdan o‘rnatish');
    await offer('dismissed');
    await p.press('Ilovani o‘rnatish');
    await p.at('/install');
    await press();
    // Turned down: the other way is shown.
    await (t.phone ? p.sees('Brauzer menyusini oching') : p.seesNot('Brauzerdan o‘rnatish'));
    await offer('accepted');
    await press();
    await heading(p, 'Ilova o‘rnatildi');
    await p.seesNot('Qanday o‘rnatiladi');
  },

  'a browser that cannot install says which one can, and gives the address': async (t) => {
    if (!t.phone) return;
    for (const [device, title] of [['telegram', 'Avval sahifani Chrome’da oching'], ['chromeOnIphone', 'Avval sahifani Safari’da oching']]) {
      const p = await on(t, device);
      await p.open('/install');
      await heading(p, title);
      await p.press('Havolani nusxalash');
      const copied = await p.page.evaluate(() => navigator.clipboard.readText());
      t.check(copied === p.page.url(), `copied: ${copied}`);
      await p.seesNot('Qanday o‘rnatiladi');
    }
  },

  'the program itself says whether there is a newer one': async (t) => {
    if (t.phone) return;
    for (const [version, title, button] of [['1.0.0', 'Dastur o‘rnatilgan', 'Bosh sahifaga o‘tish'], ['0.9.0', 'Dasturning yangisi chiqdi', 'Yangisini yuklab olish']]) {
      const p = await on(t, 'windows');
      await p.ctx.addInitScript((v) => (window.atlantApply = { platform: 'win32', version: v, google() {}, notify() {}, badge() {}, look() {}, onOpen() {} }), version);
      await p.open('/install');
      await heading(p, title);
      const to = await p.page.getByRole('link', { name: button, exact: true }).getAttribute('href');
      t.check(to === (version === '1.0.0' ? '/' : `${RELEASE}Atlant-Apply-Windows-Setup.exe`), `${button}: ${to}`);
    }
  },
};
