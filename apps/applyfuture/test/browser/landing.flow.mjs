// The first page as somebody sees it who has never been here, and the way to the app on their device.
const RELEASE = 'https://github.com/braimov2002-svg/atlant-impossible/releases/download/applyfuture-setup/';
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
/** Whoever is in the app for a phone has nothing to install. */
const web = (run) => Object.assign(run, { app: false });
/** A visitor whose browser says it is this one. */
const on = async (t, device) => {
  const p = await t.guest();
  await p.ctx.addInitScript((ua) => Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ua }), DEVICES[device]);
  return p;
};
const heading = (p, name) => p.page.getByRole('heading', { name, exact: true }).waitFor();
const file = (p) => p.page.getByRole('link', { name: 'Yuklab olish', exact: true }).filter({ visible: true });
const flat = (s) => s.replace(/\u00a0/g, ' ').trim();
/** Presses answers that can be chosen, one after the other. */
const tell = async (p, ...answers) => {
  for (const name of answers) await p.page.getByRole('radio', { name, exact: true }).or(p.page.getByRole('checkbox', { name, exact: true })).check();
};
const score = (p, test, value) => p.page.getByLabel(`${test} natijangiz`).selectOption(value);
/** Sat two months ago: it still holds. */
const sat = async (p, day = new Date(Date.now() - 60 * 864e5)) => {
  const box = p.page.getByRole('group', { name: 'Imtihon kuni' });
  await box.getByLabel('Kun').fill(String(day.getUTCDate()));
  await box.getByLabel('Oy').selectOption(String(day.getUTCMonth() + 1));
  await box.getByLabel('Yil').fill(String(day.getUTCFullYear()));
};
const told = (p) => p.page.locator('.la-ask').locator('input:checked').evaluateAll((all) => all.map((x) => x.closest('label').textContent.replace(/\u00a0/g, ' ').trim()));
/** What stands beside the letters once the last answer is counted, and those that are not possible for now. */
const counted = async (p) => {
  const found = await p.page.waitForFunction(() => {
    const list = document.querySelector('.la-strip .ls');
    const n = [...(list?.querySelectorAll('.ls-n') ?? [])].map((x) => Number(x.textContent.replace(/\D/g, '') || NaN));
    return list?.ariaBusy === 'false' && n.length === 3 && !n.some(Number.isNaN) && n;
  });
  const [a, b, c] = await found.jsonValue();
  const no = (await p.page.locator('.la-said a[href="/study?group=no"]').allTextContents()).map((x) => Number(x.replace(/\D/g, '')))[0] ?? 0;
  return { a, b, c, no };
};
/** The same numbers in the results. */
const listed = async (p) => Object.fromEntries(await p.page.locator('.rs-letters button').evaluateAll((all) => all.map((x) => [x.id.split('-').at(-1), Number(x.querySelector('.rs-count').textContent.replace(/\D/g, ''))])));
const same = (t, x, y, what) => t.check(['a', 'b', 'c', 'no'].every((k) => x[k] === y[k]), `${what}: ${JSON.stringify(x)} and ${JSON.stringify(y)}`);
const focused = (p) => p.page.evaluate(() => { const e = document.activeElement; return { text: (e.closest('label') ?? e).textContent, to: e.getAttribute('href') ?? '' }; });
/** The catalog as it is on the first day: countries, and not one institution. */
const bare = (p) => p.page.route(/\/api\/catalog(\/[A-Z]+)?$/, async (r) => {
  const response = await r.fetch();
  const x = await response.json();
  await r.fulfill({ response, json: x.countries ? { ...x, places: [], countries: x.countries.map((k) => ({ ...k, entered: 0, state: k.code === 'KR' ? 'open' : 'soon' })) } : { ...x, universities: [] } });
});

export default {
  'opened where there is no connection, the app and its pages go on by themselves once the server can be reached': async (t) => {
    // No phone says that the server can be reached again: "online" was never gone.
    const g = await t.guest('en');
    for (const what of [/\/api\/(auth\/state|catalog)/, /\/api\/catalog/]) {
      let down = true;
      await g.page.route(what, (route) => (down ? route.abort() : route.fallback()));
      await g.page.goto(`${t.web}/study?countries=KR`);
      await g.sees('No connection. Check your internet and try again.');
      await g.page.getByRole('button', { name: 'Try again' }).first().waitFor();
      down = false;
      await g.page.locator('.fr').first().waitFor();
      await g.page.unroute(what);
    }
  },

  'whoever leaves while the next page is still on its way is not called back': web(async (t) => {
    const g = await t.guest('en');
    await g.open('/');
    // Leaving breaks off what is still loading. Firefox and Safari tell the page so before it is gone; here it is brought about for all.
    let drop;
    const asked = new Promise((ok) => void g.page.route('**/pages/install.tsx*', (r) => (drop = () => r.abort().catch(() => {}), ok())));
    await g.page.route((u) => u.pathname === '/privacy', async (r) => (await new Promise((ok) => setTimeout(ok, 1500)), await r.continue().catch(() => {})));
    t.allow(/dynamically imported module|Importing a module/);
    await g.page.evaluate(() => document.querySelector('a[href="/install"]').click());
    await asked;
    await g.page.evaluate(() => void location.assign('/privacy'));
    await g.page.waitForTimeout(200);
    await drop();
    await g.at('/privacy');
    await g.page.waitForTimeout(500);
    await g.at('/privacy');
  }),

  'the numbers beside the letters move with the answers, and the results count the same': async (t) => {
    const p = await t.guest();
    const all = (await t.catalog(p)).universities.flatMap((u) => u.programs).length;
    await p.open('/');
    await heading(p, 'Qayerga topshira olasiz?');
    let before = await counted(p);
    t.check(!(await told(p)).length && !before.a && !before.b && before.c === all, `before anybody has said a word: ${JSON.stringify(before)} of ${all}`);
    t.check(!(await p.page.locator('.la .fr').count()), 'programmes are near to somebody who has said nothing');
    const steps = [
      () => tell(p, 'Bakalavr', 'Hali yo‘q', 'Ingliz', 'B1, kundalik mavzular', 'Maktabni tugatganman', 'O‘zbekiston', 'Ha'),
      async () => (await tell(p, 'IELTS', '4,5'), await score(p, 'IELTS', '6'), await sat(p)),
    ];
    for (const [i, step] of steps.entries()) {
      await step();
      const now = await counted(p);
      t.check(now.a + now.b > before.a + before.b, `after ${await told(p)}: ${JSON.stringify(now)}, before ${JSON.stringify(before)}`);
      before = now;
      // Whoever does not see the numbers hears them, once they have come to rest.
      const say = `Hozir topshirish mumkin: ${now.a}. Shart bilan mumkin: ${now.b}. Bir qadam qoldi: ${now.c}.`;
      await t.until(async () => flat(await p.page.locator('.la-board [role=status]').textContent()) === say, `not said: ${say}`);
      // Three programmes, each at another institution, and every one says how it stands.
      const near = await p.page.locator('.la .fr-title').allTextContents();
      t.check(near.length === 3 && new Set(near).size === 3 && (await p.page.locator('.la .fr .verdict').count()) === 3, `nearest: ${near}`);
      await p.sees('Biz javoblaringizni rasmiy talablar bilan solishtiramiz. Qabul qilish yoki qilmaslikni universitet hal qiladi.');
      await p.press('Dasturlarni ko‘rish');
      await p.at('/study');
      await p.ready();
      same(t, await listed(p), now, 'the results and the first page');
      await p.page.goBack();
      await p.at('/');
      same(t, await counted(p), now, `on the way back, ${i + 1}`);
    }
    // Each letter opens its own list.
    await p.page.locator('.la-strip').getByRole('link', { name: /Bir qadam qoldi/ }).click();
    await p.at('/study');
    await p.page.locator('#results-c[aria-pressed=true]').waitFor();
  },

  'a programme opens, and the answers are still there on the way back and after a reload; deleted, they leave nothing': async (t) => {
    const p = await t.guest();
    await p.open('/');
    const answers = ['Magistratura', 'Hali yo‘q', 'Bakalavr diplomim bor', '4,5'];
    await tell(p, ...answers);
    const n = await counted(p);
    const first = p.page.locator('.la .fr-title').first();
    const name = await first.textContent();
    await first.click();
    await p.at(/^\/u\/[^/]+\/[^/]+$/);
    await p.sees(name);
    await p.page.goBack();
    await p.at('/');
    same(t, await counted(p), n, 'before and after the programme');
    await p.open('/');
    t.check((await told(p)).join() === answers.join(), `after a reload: ${await told(p)}`);
    same(t, await counted(p), n, 'before and after a reload');
    await p.press('Javoblarni o‘chirish');
    await p.page.locator('.la .fr').first().waitFor({ state: 'detached' });
    t.check(!(await told(p)).length && !(await counted(p)).a, `left after deleting: ${await told(p)}`);
    t.check((await focused(p)).text === 'Til kursi', `the focus is on «${(await focused(p)).text}»`);
    const kept = await p.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('apply_guest')));
    t.check(!kept.length, `the device still keeps ${kept}`);
  },

  'a certificate is told exactly, and opens the programmes the page has promised': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', 'Hali yo‘q', 'Maktabni tugatganman', '4,5', 'O‘zbekiston', 'Ha');
    const none = await counted(p);
    const said = flat(await p.page.locator('.la-said').textContent());
    const promise = said.match(/Ulardan (\d+)\stasi uchun faqat (.+?) ([\d.]+) yetishmayapti/);
    t.check(promise, `nothing about a certificate: ${said}`);
    const [, many, test, least] = promise;
    await tell(p, test);
    t.check(!(await told(p)).includes('Hali yo‘q'), 'none, and one all the same');
    same(t, await counted(p), none, 'a certificate without its score changes nothing');
    await score(p, test, String(Number(least)));
    await sat(p);
    const now = await counted(p);
    t.check(now.a + now.b >= none.a + none.b + Number(many), `${JSON.stringify(none)} without, ${many} promised for ${test} ${least}, ${JSON.stringify(now)} with it`);
    // One that lies back too far proves nothing any more.
    await sat(p, new Date(Date.now() - 3 * 366 * 864e5));
    await p.page.waitForFunction((a) => Number(document.querySelector('.la-strip .ls-n').textContent) < a, now.a);
    await p.sees(/kuni tugagan, shuning uchun hisobga olinmaydi/);
    await p.sees(new RegExp(`faqat yangi ${test}`));

    // One that few people have comes from the list of all, and stands among the others from then on.
    await tell(p, 'Boshqasi');
    await p.page.getByLabel('Qaysi sertifikat?').selectOption({ label: 'TestDaF' });
    await score(p, 'TestDaF', '4');
    await p.open('/');
    t.check((await told(p)).join().includes(`${test},TestDaF`) && (await p.page.getByLabel('TestDaF natijangiz').inputValue()) === '4', `after a reload: ${await told(p)}`);
  },

  'the questionnaire goes on where the first page has stopped, and what is changed there stands here': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', 'Hali yo‘q');
    await counted(p);
    await p.press('Qolgan savollarga javob berish');
    await p.at('/study/answers');
    await p.open('/study/answers?q=level');
    const level = p.page.locator('[data-q=level]');
    t.check(await level.getByRole('radio', { name: 'Bakalavr', exact: true }).isChecked(), 'the questionnaire does not know the level');
    await level.getByRole('radio', { name: 'Magistratura', exact: true }).check();
    await p.sees('Shu qurilmada saqlandi');
    await p.open('/');
    await counted(p);
    t.check((await told(p)).join() === 'Magistratura,Hali yo‘q', `answered on the first page: ${await told(p)}`);
  },

  'the numbers stay in view while one answers, and cover none of the answers': async (t) => {
    const p = await t.guest();
    await p.open('/');
    const strip = p.page.locator('.la-strip');
    for (const name of ['Bakalavr', 'Hali yo‘q', 'Maktabni tugatganman', '4,5', 'O‘zbekiston']) {
      await tell(p, name);
      await counted(p);
      // As a finger does it: until what was pressed can be seen, and no further.
      const chip = p.page.locator('.la-ask label', { has: p.page.getByRole('radio', { name, exact: true }).or(p.page.getByRole('checkbox', { name, exact: true })) });
      await chip.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
      const board = await strip.boundingBox();
      t.check(board.y >= 0 && board.y + board.height <= p.page.viewportSize().height + 1, `after «${name}» the numbers are at ${board.y}, ${board.height}px high`);
      const pressed = await chip.boundingBox();
      t.check(pressed.x + pressed.width <= board.x || pressed.y + pressed.height <= board.y + 1, `«${name}» lies under the numbers`);
    }
    // At the end they come to rest under the questions, with the way on below them.
    const go = p.page.locator('.la-go');
    await go.scrollIntoViewIfNeeded();
    const board = await strip.boundingBox();
    t.check(board.y + board.height <= (await go.boundingBox()).y, 'the numbers lie over the way on');
  },

  'who signs up finds the answers in their profile': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavr', 'TOPIK', 'Maktabda o‘qiyman', '3,5', 'O‘zbekiston');
    await score(p, 'TOPIK', '4');
    // From the countries that are still to come, or from the question about a university that is not there.
    if (t.phone) await p.press('Ro‘yxatdan o‘tish');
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
    await p.at(t.phone ? '/study' : '/requests');
    await p.page.waitForFunction(() => !localStorage.getItem('apply_guest'));
    const { goals, school, certs, extra } = (await p.api('GET', '/profile')).profile;
    const got = [goals.level, school.grade, school.scale, school.finished, certs.map((c) => `${c.test} ${c.score}`).join(), extra.citizenship].join(' ');
    t.check(got === 'bachelor 3.5 5 false topik 4 UZ', `in the profile: ${got}`);
  },

  'the questions do not wait for the catalog, and a line that breaks says what to do': async (t) => {
    const p = await t.guest();
    let come;
    const held = new Promise((ok) => (come = ok));
    await p.page.route('**/api/catalog', async (r) => (await held, r.abort()));
    await p.open('/privacy');
    await p.page.goto(new URL('/', p.page.url()).href);
    await tell(p, 'Bakalavr', 'Hali yo‘q');
    t.check((await p.page.locator('.la-strip .ls').getAttribute('aria-busy')) === 'true', 'something is counted without a catalog');
    come();
    await p.sees(/^Internetga ulanib bo‘lmadi/);
    await p.page.unroute('**/api/catalog');
    await p.press('Qayta urinish');
    t.check((await counted(p)).c > 0 && (await told(p)).join() === 'Bakalavr,Hali yo‘q', 'the answers did not count once the catalog had come');
  },

  'on the first day, with not one institution yet, the page says so and asks all the same': async (t) => {
    const p = await t.guest();
    await bare(p);
    await p.open('/');
    await p.sees('Birinchi dasturlar tekshirilmoqda');
    await tell(p, 'Bakalavr', 'Hali yo‘q', 'Maktabni tugatganman');
    t.check(!(await p.page.locator('.la-strip .ls-n, .la-strip a, .la .fr, .la-example').count()), 'there is something to count or to show');
    await p.sees('Birinchi universitetlar rasmiy sahifalari bilan solishtirilmoqda');
    t.check((await p.page.locator('.la-soon > li').count()) === 24, `${await p.page.locator('.la-soon > li').count()} countries are coming`);
    await p.seesNot(/tasi kiritilgan/);
    await p.press('Qolgan savollarga javob berish');
    await p.at('/study/answers');
    await p.open('/');
    t.check((await told(p)).join() === 'Bakalavr,Hali yo‘q,Maktabni tugatganman', `kept: ${await told(p)}`);
  },

  'with a keyboard the numbers come right after the questions, and a programme is one step': async (t) => {
    if (t.phone) return;
    const p = await t.guest();
    await p.open('/');
    await p.page.getByRole('radio', { name: 'Til kursi' }).focus();
    await p.page.keyboard.press('ArrowRight');
    t.check((await focused(p)).text !== 'Til kursi' && (await told(p)).length === 1, 'the arrows do not go through the answers');
    await tell(p, 'Bakalavr');
    await counted(p);
    const wanted = await p.page.locator('.la-board a, .la .fr-title').evaluateAll((all) => all.map((x) => x.getAttribute('href')));
    t.check(wanted[0].startsWith('/study?group=') && wanted.includes('/study/answers') && wanted.filter((x) => x.startsWith('/u/')).length === 3, `the way on: ${wanted}`);
    await p.page.getByRole('button', { name: 'Javoblarni o‘chirish' }).focus();
    for (const to of wanted) {
      await p.page.keyboard.press('Tab');
      const at = await focused(p);
      t.check(at.to === to, `not at ${to}, but at «${at.text}» ${at.to}`);
    }
  },

  'this device comes first with one way, and the others open below it': web(async (t) => {
    const ways = t.phone
      ? [['android', 'Brauzer menyusidan o‘rnating', 'Windows kompyuter'], ['iphone', 'Safari’dan bosh ekranga qo‘shing', 'Mac kompyuter']]
      : [['windows', 'Windows uchun ilova', 'Mac kompyuter', 'ApplyFuture-Windows-Setup.exe', 'ApplyFuture-Mac.dmg'], ['mac', 'Mac uchun ilova', 'Windows kompyuter', 'ApplyFuture-Mac.dmg', 'ApplyFuture-Windows-Setup.exe']];
    for (const [device, title, other, its, others] of ways) {
      const p = await on(t, device);
      await p.open('/install');
      await heading(p, title);
      t.check((await file(p).count()) === (its ? 1 : 0), `${device}: ${await file(p).count()} files to download at first`);
      if (its) t.check((await file(p).getAttribute('href')) === RELEASE + its, `${device}: ${await file(p).getAttribute('href')}`);
      const row = p.page.locator('summary', { hasText: other });
      await row.click();
      if (others) await t.until(async () => (await file(p).last().getAttribute('href')) === RELEASE + others, `${other}: ${await file(p).last().getAttribute('href')}`);
      // A computer's file is of no use on a phone: there the address to open is shown.
      else await p.sees(new URL(p.page.url()).host + '/install');
      // The code leads from a computer to the phone; on the phone itself there is none.
      t.check((await p.page.getByRole('img', { name: /QR-kodi$/ }).count()) === (t.phone ? 0 : 1), `${device}: the code for a phone`);
      await p.ready();
    }
  }),

  'a browser that can install does it with one press, and says so afterwards': web(async (t) => {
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
  }),

  'a browser that cannot install says which one can, and gives the address': web(async (t) => {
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
  }),

  'the program itself says whether there is a newer one': async (t) => {
    if (t.phone) return;
    for (const [device, version, title, button, to] of [
      ['windows', '1.0.0', 'Ilova o‘rnatilgan', 'Asosiy sahifaga o‘tish', '/'],
      ['windows', '0.9.0', 'Ilovaning yangi versiyasi chiqdi', 'Yangisini yuklab olish', `${RELEASE}ApplyFuture-Windows-Setup.exe`],
      ['mac', '0.9.0', 'Ilovaning yangi versiyasi chiqdi', 'Yangisini yuklab olish', `${RELEASE}ApplyFuture-Mac.dmg`],
    ]) {
      const p = await on(t, device);
      await p.ctx.addInitScript((v) => (window.applyFuture = { platform: 'win32', version: v, google() {}, notify() {}, badge() {}, look() {}, onOpen() {} }), version);
      await p.open('/install');
      await heading(p, title);
      const href = await p.page.getByRole('link', { name: button, exact: true }).getAttribute('href');
      t.check(href === to, `${button}: ${href}`);
      // A Mac does not replace a program that is open.
      const quit = await p.page.getByText(/^Avval eski ilovadan chiqing/).filter({ visible: true }).count();
      t.check(quit === (device === 'mac' ? 1 : 0), `${device} ${version}: ${quit} times told to quit the old one`);
    }
  },
};
