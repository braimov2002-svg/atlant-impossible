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
/** What the sign says, once every answer is counted and as many universities have their colours: they get them when somebody looks. */
const counted = async (p) => {
  await p.page.locator('.la-wall').evaluate((e) => e.scrollIntoView());
  await p.page.waitForFunction((source) => {
    const said = document.querySelector('.la-sign[aria-busy=false] [role=status]')?.innerText.split('\n')[0].match(new RegExp(source));
    return said && Number(said[2]) === document.querySelectorAll('.la-glaze').length;
  }, FIT.source);
  const text = await p.page.locator('.la-sign [role=status]').innerText();
  const [all, fit] = text.split('\n')[0].match(FIT).slice(1).map(Number);
  return { text, all, fit, shut: Number(text.match(/Ulardan (\d+)\stasida qabul hozir yopiq/)?.[1] ?? 0) };
};
const focused = (p) => p.page.evaluate(() => { const e = document.activeElement; return { text: (e.closest('label') ?? e).textContent, best: !!e.closest('.la-best'), to: e.getAttribute('href') ?? '' }; });

export default {
  'the universities that fit get their colours, and the list of universities counts the same': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await heading(p, 'Qaysi universitetlarga kira olasiz?');
    t.check(!(await told(p)).length && !(await p.page.locator('.la-glaze').count()), 'something is answered before anybody has said a word');
    // After the first answer already, and again after the last one.
    for (const answers of [['Bakalavr'], ['4', 'IELTS 5.5']]) {
      await tell(p, ...answers);
      const { all, fit, shut } = await counted(p);
      t.check(all === (await p.page.locator('.la-tile').count()), `${all} universities, ${await p.page.locator('.la-tile').count()} tiles`);
      t.check((await p.page.locator('.la-best a[href^="/u/"]').count()) === 3, 'not three best ones');
      t.check(!(await p.page.locator('.la-best').getByText('Ma’lumot kerak').count()), 'among the best is one of which too little is known');
      await p.sees('Bu baho — taxmin. Yakuniy qaror universitetniki.');
      await p.press('Hammasini ko‘rish');
      await p.at('/universities');
      const [listed, can] = await numbers(p, CAN);
      t.check(listed === all && can + shut === fit, `after ${answers}: ${fit} of ${all} on the first page, ${shut} closed; ${can} of ${listed} in the list`);
      await p.page.goBack();
      await p.at('/');
    }
  },

  'a tile opens its university, and the answers are still there on the way back and after a reload': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Magistratura', '4,5', 'Hali yo‘q');
    const { fit } = await counted(p);
    const tile = p.page.locator('.la-tile').nth(9);
    const name = await tile.getAttribute('aria-label');
    await tile.click();
    await p.at(/^\/u\//);
    const title = p.page.getByRole('heading', { level: 1 });
    await title.waitFor();
    t.check(name.startsWith(`${await title.textContent()}, `), `«${name}» opened ${await title.textContent()}`);
    await p.page.goBack();
    await p.at('/');
    const back = await counted(p);
    t.check(back.fit === fit, `${fit} fit before, ${back.fit} after coming back`);
    await p.open('/');
    t.check((await told(p)).join() === 'Magistratura,4,5,Hali yo‘q' && (await counted(p)).fit === fit, `after a reload: ${await told(p)}`);
    await p.press('Javoblarni o‘chirish');
    await p.sees(/^\d+\sta davlatda \d+\sta universitet$/);
    t.check(!(await told(p)).length && !(await p.page.locator('.la-glaze').count()), 'something is left after deleting the answers');
    const kept = await p.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('apply_guest')));
    t.check(!kept.length, `the device still keeps ${kept}`);
  },

  'another certificate can be told exactly, and opens as many universities as the page had said': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', '4', 'Hali yo‘q');
    const none = await counted(p);
    const promise = none.text.match(/(IELTS|TOPIK)\s([\d.]+) bo‘lsa, yana (\d+)\stasi mos keladi/);
    t.check(promise, `nothing about a certificate: ${none.text}`);
    const [, test, score, more] = promise;
    await tell(p, 'Boshqa');
    await p.open('/');
    t.check((await told(p)).join() === 'Bakalavr,4,Boshqa', `after a reload: ${await told(p)}`);
    // Without a connection the button says so; it works once there is one again.
    await p.ctx.setOffline(true);
    await p.press('Sertifikat va ballni yozish');
    await p.sees(/^Internetga ulanib bo‘lmadi/);
    await p.ctx.setOffline(false);
    await p.press('Sertifikat va ballni yozish');
    const sheet = p.page.getByRole('dialog');
    await sheet.getByLabel('Til sertifikatingiz').selectOption(test.toLowerCase());
    await sheet.getByLabel('Ballingiz').selectOption(String(Number(score)));
    await p.press('Natijani ko‘rish');
    await sheet.waitFor({ state: 'detached' });
    const { fit } = await counted(p);
    t.check(fit === none.fit + Number(more), `${none.fit} without, ${more} more promised for ${test} ${score}, ${fit} with it`);
    const { text } = await focused(p);
    t.check(text === `${test} ${score}` && (await told(p)).at(-1) === text, `answered ${await told(p)}, the focus is on «${text}»`);
  },

  'answers deleted in the list of universities do not come back on the first page': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', '4', 'Boshqa');
    await p.press('Hammasini ko‘rish');
    await p.at('/universities');
    await p.press('O‘zgartirish');
    await p.press('Javoblarni o‘chirish');
    // Somebody else answers there.
    await p.press('Javob berish');
    const sheet = p.page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Magistratura' }).check();
    await p.page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    await p.page.locator('.public-head .logo').click();
    await p.at('/');
    await counted(p);
    t.check((await told(p)).join() === 'Magistratura', `answered on the first page: ${await told(p)}`);
  },

  'on a phone the last answer brings the wall into view, whichever question it answers': async (t) => {
    if (!t.phone || t.size === 'tablet') return; // there it stands beside the questions
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Boshqa', 'Bakalavr');
    const at = await p.page.locator('.la-wall').evaluate((e) => e.getBoundingClientRect().top);
    t.check(at > 200, `before the last answer the wall is ${at}px from the top already`);
    await tell(p, '4');
    await p.page.waitForFunction(() => Math.abs(document.querySelector('.la-wall').getBoundingClientRect().top) < 100);
    await counted(p);
  },

  'who signs up finds the answers in their profile': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', '3,5', 'TOPIK 4');
    await p.page.getByRole('checkbox', { name: /^Hali o‘qiyapman/ }).check();
    // Straight on, or by way of the question about a university that is not there.
    if (t.phone) await p.press('Ro‘yxatdan o‘tib, davom etish');
    else {
      await p.page.getByText('Universitetim ro‘yxatda bo‘lmasa-chi?').click();
      await p.press('Universitet so‘rash');
    }
    await p.at('/register');
    await p.type('Ism va familiya', 'Sardor Rahimov');
    await p.type('Email', `l${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
    await p.type('Parol', t.PASSWORD);
    await p.page.getByRole('checkbox').check();
    await p.press('Ro‘yxatdan o‘tish');
    await p.at(t.phone ? '/' : '/requests');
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
    t.check((await counted(p)).fit > 0 && (await told(p)).join() === 'Bakalavr,5', 'the answers did not count once the universities had come');
  },

  'with a keyboard the wall is one step, not one for every university': async (t) => {
    if (t.phone) return;
    const p = await t.guest();
    await p.open('/');
    await p.page.getByRole('radio', { name: 'Til kursi' }).focus();
    await p.page.keyboard.press('Space');
    await counted(p);
    await p.page.getByRole('button', { name: 'Javoblarni o‘chirish' }).focus();
    await p.page.keyboard.press('Tab');
    t.check((await focused(p)).to === '/universities', `after the questions the focus is on «${(await focused(p)).text}»`);
    for (const key of ['Tab', 'Enter', 'Tab']) await p.page.keyboard.press(key);
    const at = await focused(p);
    t.check(at.best && at.to.startsWith('/u/'), `after the wall the focus is on «${at.text}»`);
  },

  'this device comes first with one way, and the others open below it': async (t) => {
    const ways = t.phone
      ? [['android', 'Brauzer menyusidan o‘rnating', 'Windows kompyuter'], ['iphone', 'Safari’dan bosh ekranga qo‘shing', 'Mac kompyuter']]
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
    const offer = (outcome) => p.page.evaluate((o) => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), {
      prompt: async () => { if (o === 'refused') throw new DOMException('used up', 'InvalidStateError'); }, userChoice: Promise.resolve({ outcome: o }),
    })), outcome);
    const press = () => p.press(t.phone ? 'O‘rnatish' : 'Brauzerdan o‘rnatish');
    await offer('dismissed');
    await p.press('Ilovani o‘rnatish');
    await p.at('/install');
    if (t.phone) await p.seesNot('Brauzer menyusini oching');
    // Turned down, or the browser does not keep its offer: the other way is shown.
    for (const next of ['refused', 'accepted']) {
      await press();
      await (t.phone ? heading(p, 'Brauzer menyusidan o‘rnating') : p.seesNot('Brauzerdan o‘rnatish'));
      await offer(next);
      // It may come in the middle of reading: the steps stay.
      await p.sees(t.phone ? 'Brauzer menyusini oching' : 'Yuklangan faylni oching');
    }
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
    for (const [device, version, title, button, to] of [
      ['windows', '1.0.0', 'Dastur o‘rnatilgan', 'Bosh sahifaga o‘tish', '/'],
      ['windows', '0.9.0', 'Dasturning yangisi chiqdi', 'Yangisini yuklab olish', `${RELEASE}Atlant-Apply-Windows-Setup.exe`],
      ['mac', '0.9.0', 'Dasturning yangisi chiqdi', 'Yangisini yuklab olish', `${RELEASE}Atlant-Apply-Mac.dmg`],
    ]) {
      const p = await on(t, device);
      await p.ctx.addInitScript((v) => (window.atlantApply = { platform: 'win32', version: v, google() {}, notify() {}, badge() {}, look() {}, onOpen() {} }), version);
      await p.open('/install');
      await heading(p, title);
      const href = await p.page.getByRole('link', { name: button, exact: true }).getAttribute('href');
      t.check(href === to, `${button}: ${href}`);
      // A Mac does not replace a program that is open.
      const quit = await p.page.getByText(/^Avval eski dasturdan chiqing/).filter({ visible: true }).count();
      t.check(quit === (device === 'mac' ? 1 : 0), `${device} ${version}: ${quit} times told to quit the old one`);
    }
  },
};
