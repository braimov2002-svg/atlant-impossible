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
/** Writes about themselves, as somebody does who has never been here. */
const tell = async (p, text) => {
  const more = p.page.getByRole('button', { name: 'Yana yozish', exact: true });
  const field = p.page.locator('.wy textarea');
  await field.or(more).first().waitFor();
  if (await more.count()) await more.click();
  await field.fill(text);
  await p.page.locator('.wy button[type=submit]').click();
  await rest(p);
};
/** After telling the page moves by itself to what is new. Nobody presses on what still moves, and in Safari such a press comes to nothing. */
const rest = async (p) => {
  await p.page.evaluate(() => new Promise((done) => {
    let y = scrollY;
    let still = 0;
    let left = 60;
    const look = () => {
      still = scrollY === y ? still + 1 : 0;
      y = scrollY;
      if (still >= 5 || !left--) done(null);
      else setTimeout(look, 50);
    };
    look();
  }));
};
const chips = (p) => p.page.locator('.wy-chips > li .wy-fix').evaluateAll((all) => all.map((x) => x.textContent.replace(/\u00a0/g, ' ').trim()));
/** How many universities stand in which group of the level that is open, once the last answer is counted. */
const counted = async (p) => {
  await p.page.locator('.wy-result[aria-busy=false]').waitFor();
  const of = await p.page.locator('.wy-group').evaluateAll((all) => all.map((x) => [x.dataset.group, Number(x.querySelector('.wy-n').textContent.replace(/\D/g, ''))]));
  return { now: 0, condition: 0, answers: 0, waiting: 0, step: 0, more: 0, ...Object.fromEntries(of) };
};
/** Shows every university of the level, not only the first of each group. */
const unfold = async (p) => {
  const more = p.page.locator('.wy-group > div > .btn');
  while (await more.count()) await more.first().click();
};
const levels = (p) => p.page.locator('.wy-result [role=tab]').evaluateAll((all) => Object.fromEntries(all.map((x) => [x.firstChild.textContent, Number(x.querySelector('small').textContent.replace(/\D/g, ''))])));
const total = (x) => Object.values(x).reduce((n, k) => n + k, 0);
/** The universities of the results that can be applied to today, over all countries. */
const listed = async (p) => {
  await p.page.locator('.ld-n').first().waitFor();
  return (await p.page.locator('.lds .ld-state').evaluateAll((all) => all.filter((x) => x.querySelector('.st-mark.now, .st-mark.condition')).map((x) => Number(x.querySelector('b').textContent.replace(/\D/g, ''))))).reduce((n, k) => n + k, 0);
};
/** Sat two months ago: it still holds. */
const sat = (day = new Date(Date.now() - 60 * 864e5)) => ['Kun', 'Oy', 'Yil'].map((k, i) => [k, [day.getUTCDate(), day.getUTCMonth() + 1, day.getUTCFullYear()][i]]);
const setDay = async (p, day) => {
  const box = p.page.getByRole('group', { name: 'Imtihon kuni' });
  for (const [k, v] of sat(day)) await (k === 'Oy' ? box.getByLabel(k).selectOption(String(v)) : box.getByLabel(k).fill(String(v)));
};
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

  'the numbers move with what is told, and the results count the same': async (t) => {
    const p = await t.guest();
    const { universities } = await t.catalog(p);
    const all = universities.filter((u) => u.programs.some((x) => x.level === 'bachelor')).length;
    await p.open('/');
    await heading(p, 'Qayerga topshira olasiz?');
    t.check(!(await p.page.locator('.wy-chips, .wy-result, .wy-ask').count()), 'something is known of somebody who has said nothing');
    await tell(p, 'Bakalavrda o‘qimoqchiman, maktabni tugatganman, sertifikatim yo‘q');
    const before = await counted(p);
    t.check(total(before) > 0 && !before.now && !before.condition, `without a certificate: ${JSON.stringify(before)}`);
    t.check((await levels(p)).Bakalavr === total(before) && total(before) <= all, `the tab says ${JSON.stringify(await levels(p))}, the groups ${JSON.stringify(before)}, the catalog ${all}`);
    // Every university stands there once, and says how it stands.
    await unfold(p);
    const names = await p.page.locator('.wy-group .wy-name').evaluateAll((all) => all.map((x) => x.getAttribute('href').split('/')[2]));
    t.check(names.length === total(before) && new Set(names).size === names.length, `listed: ${names}`);
    t.check((await p.page.locator('.wy-group .wy-stand').evaluateAll((all) => all.filter((x) => x.textContent.trim()).length)) === names.length, 'one does not say how it stands');
    await p.sees('Biz javoblaringizni rasmiy talablar bilan solishtiramiz. Qabul qilish yoki qilmaslikni universitet hal qiladi.');
    // The rest is told in the questionnaire; then the first page and the results must agree to the last university.
    const day = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    await p.page.evaluate((date) => {
      const x = JSON.parse(localStorage.getItem('apply_guest'));
      const full = { test: 'ielts', score: 7.5, date, number: '', sections: { listening: 7.5, reading: 7.5, writing: 7.5, speaking: 7.5 } };
      localStorage.setItem('apply_guest', JSON.stringify({
        ...x, certs: [full, { test: 'topik', score: 5, date, number: '' }], no_certs: false, person: { birth_date: '2006-05-04' }, school: { ...x.school, kind: 'school', years: 11, grade: 5, end_year: 2025 },
        extra: { ...x.extra, citizenship: 'UZ', parents: 'same', savings: 60000, interview: ['en', 'ko'], studied_in: 'en', work_years: 0, gap_years: 0, levels: { en: 6, ko: 5 } },
      }));
    }, day);
    await p.open('/');
    const now = await counted(p);
    t.check(now.now > before.now && total(now) === total(before), `with every answer: ${JSON.stringify(now)}, before ${JSON.stringify(before)}`);
    // Whoever does not see the numbers hears them, once they have come to rest.
    const say = `Bakalavr: ${total(now)} ta universitet. Hozir topshirish mumkin: ${now.now}.${now.condition ? ` Shart bilan: ${now.condition}.` : ''}`;
    // Only those that ask for nothing more stand under «you meet all official requirements».
    for (const [g, yes] of [['now', true], ['condition', false]]) if (now[g]) t.check(/Barcha rasmiy talablarga javob berasiz/.test(await p.page.locator(`.wy-group[data-group=${g}]`).innerText()) === yes, `the words over ${g}`);
    await t.until(async () => (await p.page.locator('.wy-result [role=status]').allTextContents()).some((x) => flat(x) === say), `not said: ${say}`);
    await p.press('Barcha dasturlarni ko‘rish');
    await p.at('/study');
    await p.ready();
    const there = await listed(p);
    t.check(there === now.now + now.condition, `${now.now} and ${now.condition} can be applied to on the first page, ${there} in the results`);
    await p.page.goBack();
    await p.at('/');
    t.check(JSON.stringify(await counted(p)) === JSON.stringify(now), 'on the way back other numbers');
  },

  'a programme opens, and the answers are still there on the way back and after a reload; deleted, they leave nothing': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Magistraturada o‘qimoqchiman, sertifikatim yo‘q, universitetni tugatganman');
    const n = await counted(p);
    const said = await chips(p);
    t.check(said.join() === 'Bakalavr: tugatilgan,Sertifikat yo‘q,Maqsad: Magistratura', `understood: ${said}`);
    const first = p.page.locator('.wy-name').first();
    const name = await first.textContent();
    await first.click();
    await p.at(/^\/u\/[^/]+\/[^/]+$/);
    await p.sees(name);
    await p.page.goBack();
    await p.at('/');
    t.check(JSON.stringify(await counted(p)) === JSON.stringify(n), 'before and after the programme');
    await p.open('/');
    t.check((await chips(p)).join() === said.join(), `after a reload: ${await chips(p)}`);
    t.check(JSON.stringify(await counted(p)) === JSON.stringify(n), 'before and after a reload');
    await p.press('Javoblarni o‘chirish');
    await p.page.locator('.wy-result').waitFor({ state: 'detached' });
    t.check(!(await chips(p)).length, `left after deleting: ${await chips(p)}`);
    await t.until(() => p.page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), 'the focus is not in the field');
    const kept = await p.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('apply_guest')));
    t.check(!kept.length, `the device still keeps ${kept}`);
  },

  'a certificate is told exactly: without its score or its day it opens nothing, and one that has ended proves nothing': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'IELTS bor, maktabni tugatganman, bakalavrda o‘qimoqchiman');
    const ask = p.page.locator('.wy-ask');
    await ask.getByText('Siz yozdingiz: «IELTS bor».').waitFor();
    t.check(!(await chips(p)).some((x) => /IELTS/.test(x)), 'a certificate without a score counts');
    const none = await counted(p);
    await ask.getByLabel('IELTS natijangiz').selectOption('7');
    await t.until(async () => (await chips(p)).includes('IELTS 7.0'), `the score is not taken: ${await chips(p)}`);
    const row = p.page.locator('.wy-stand', { hasText: 'imtihon kuni (IELTS)' });
    await row.first().waitFor();
    await setDay(p);
    await row.first().waitFor({ state: 'detached' });
    const now = await counted(p);
    t.check(!none.now && !none.condition && total(now) === total(none), `${JSON.stringify(none)} without, ${JSON.stringify(now)} with it`);
    // One that lies back too far proves nothing any more.
    await setDay(p, new Date(Date.now() - 3 * 366 * 864e5));
    await p.sees(/kuni tugagan, shuning uchun hisobga olinmaydi/);
    // One that few people have comes from the list of all, and stands among the others from then on.
    await ask.getByRole('checkbox', { name: 'Boshqasi', exact: true }).check();
    await p.page.getByLabel('Qaysi sertifikat?').selectOption({ label: 'TestDaF' });
    await p.page.getByLabel('TestDaF natijangiz').selectOption('4');
    await t.until(async () => (await chips(p)).some((x) => /TestDaF/.test(x)), 'the other certificate is not taken');
    await p.open('/');
    t.check((await chips(p)).filter((x) => /IELTS|TestDaF/.test(x)).length === 2, `after a reload: ${await chips(p)}`);
  },

  'a certificate opens the universities that the way has promised': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavrda o‘qimoqchiman, maktabni tugatganman, sertifikatim yo‘q, o‘rtacha baho 4.5 / 5, fuqaroligim O‘zbekiston');
    await counted(p);
    const one = p.page.locator('.wy-way', { hasText: /IELTS [\d.]+ yoki undan yuqorisini oling/ }).filter({ hasText: 'dasturga olib boradi' }).first();
    const least = /IELTS ([\d.]+)/.exec(await one.innerText())[1];
    const more = one.locator('.wy-names > button');
    if (await more.count()) await more.click();
    const promised = await one.locator('.wy-names a').evaluateAll((all) => all.map((x) => x.getAttribute('href').split('/')[2]));
    t.check(promised.length > 0, 'the way leads nowhere');
    await tell(p, `IELTS ${least}`);
    await t.until(async () => (await chips(p)).includes(`IELTS ${Number(least).toFixed(1)}`), `not taken: ${await chips(p)}`);
    await counted(p);
    await unfold(p);
    const missing = await p.page.locator('.wy-group:is([data-group=step], [data-group=more]) .wy-name').evaluateAll((all) => all.map((x) => x.getAttribute('href').split('/')[2]));
    t.check(!promised.some((x) => missing.includes(x)), `promised for IELTS ${least}: ${promised}; still missing something: ${missing}`);
  },

  'the questionnaire goes on where the first page has stopped, and what is changed there stands here': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavrda o‘qimoqchiman, sertifikatim yo‘q');
    await counted(p);
    await p.press('Barcha savollar');
    await p.at('/study/answers');
    await p.open('/study/answers?q=level');
    const level = p.page.locator('[data-q=level]');
    t.check(await level.getByRole('radio', { name: 'Bakalavr', exact: true }).isChecked(), 'the questionnaire does not know the level');
    await level.getByRole('radio', { name: 'Magistratura', exact: true }).check();
    await p.sees('Shu qurilmada saqlandi');
    await p.open('/');
    await counted(p);
    t.check((await chips(p)).join() === 'Sertifikat yo‘q,Maqsad: Magistratura', `on the first page: ${await chips(p)}`);
  },

  'a question stays where it is while one answers, and the numbers below follow': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavrda o‘qimoqchiman, sertifikatim yo‘q, maktabni tugatganman');
    await counted(p);
    const ask = p.page.locator('.wy-ask');
    for (let i = 0; i < 3; i++) {
      await ask.getByText(`${i + 1}-savol, ko‘pi bilan 3 ta`).waitFor();
      const chip = ask.locator('label:has(input:not(:disabled))').first();
      await chip.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await p.page.waitForTimeout(300);
      const before = await chip.boundingBox();
      await chip.click();
      await ask.getByRole('button', { name: 'Keyingisi' }).waitFor();
      await counted(p);
      const after = await chip.boundingBox();
      // What was pressed may become a chip above: the browser keeps the place, give or take a line.
      t.check(after && Math.abs(after.y - before.y) < 60 && after.y > 64 && after.y < p.page.viewportSize().height, `question ${i + 1}: pressed at ${before.y}, now at ${after?.y}`);
      await ask.getByRole('button', { name: 'Keyingisi' }).click();
    }
    // Three are enough: nobody is asked a fourth time.
    await ask.waitFor({ state: 'detached' });
  },

  'who signs up finds the answers in their profile': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await tell(p, 'Bakalavrda o‘qimoqchiman, TOPIK 4, maktabda o‘qiyman, o‘rtacha baho 3.5 / 5, fuqaroligim O‘zbekiston');
    await counted(p);
    // From the countries that are still to come, or from the question about a university that is not there.
    if (t.phone) await p.press('Ro‘yxatdan o‘tish');
    else {
      // The example and the countries above it have come: until then they push it down, and a press in that moment is lost.
      await p.page.locator('.la-example').waitFor();
      await p.page.locator('.la-lands').waitFor();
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

  'telling does not wait for the catalog, and a line that breaks says what to do': async (t) => {
    const p = await t.guest();
    let come;
    const held = new Promise((ok) => (come = ok));
    await p.page.route('**/api/catalog', async (r) => (await held, r.abort()));
    await p.open('/privacy');
    await p.page.goto(new URL('/', p.page.url()).href);
    await tell(p, 'Bakalavrda o‘qimoqchiman, sertifikatim yo‘q');
    const said = 'Sertifikat yo‘q,Maqsad: Bakalavr';
    await t.until(async () => (await chips(p)).join() === said, `understood: ${await chips(p)}`);
    await p.page.getByRole('status', { name: 'Hisoblanmoqda' }).waitFor();
    come();
    await p.sees(/^Internetga ulanib bo‘lmadi/);
    await p.page.unroute('**/api/catalog');
    await p.page.locator('.wy').getByRole('button', { name: 'Qayta urinish' }).click();
    t.check(total(await counted(p)) > 0 && (await chips(p)).join() === said, 'what was told did not count once the catalog had come');
  },

  'on the first day, with not one institution yet, the page says so and listens all the same': async (t) => {
    const p = await t.guest();
    await bare(p);
    await p.open('/');
    await tell(p, 'Bakalavrda o‘qimoqchiman, sertifikatim yo‘q, maktabni tugatganman');
    await p.sees('Birinchi universitetlar tekshirilmoqda');
    t.check(!(await p.page.locator('.wy-result, .wy-uni, .la-example').count()), 'there is something to count or to show');
    await p.sees('Birinchi universitetlar rasmiy sahifalari bilan solishtirilmoqda');
    t.check((await p.page.locator('.la-soon > li').count()) === 24, `${await p.page.locator('.la-soon > li').count()} countries are coming`);
    await p.seesNot(/tasi kiritilgan/);
    await p.press('Barcha savollar');
    await p.at('/study/answers');
    await p.open('/');
    await t.until(async () => (await chips(p)).length === 3, `kept: ${await chips(p)}`);
  },

  'with a keyboard alone: write, go on to what was understood, and a programme is one step': async (t) => {
    if (t.phone) return;
    const p = await t.guest();
    await p.open('/');
    await p.page.locator('.wy textarea').focus();
    await p.page.keyboard.type('Bakalavrda o‘qimoqchiman, sertifikatim yo‘q');
    await p.page.keyboard.press('Control+Enter');
    await counted(p);
    await t.until(() => p.page.evaluate(() => document.activeElement?.textContent === 'Biz shuni tushundik'), 'the focus does not follow to what was understood');
    const seen = [];
    for (let i = 0; i < 60 && !seen.at(-1)?.startsWith('/u/'); i++) {
      await p.page.keyboard.press('Tab');
      seen.push(await p.page.evaluate(() => document.activeElement.getAttribute('href') ?? document.activeElement.getAttribute('role') ?? document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent));
    }
    const at = (x) => seen.findIndex((y) => y.startsWith(x));
    t.check(at('Sertifikat yo‘q: to‘g‘rilash') === 0 && at('tab') > 0 && at('/u/') > at('tab'), `in this order: ${seen.join(' | ')}`);
    // The answers of a question are one stop as well.
    await p.page.locator('.wy-ask input:not(:disabled)').first().focus();
    if ((await p.page.evaluate(() => document.activeElement.type)) === 'radio') {
      const at = await p.page.evaluate(() => document.activeElement.closest('label').textContent);
      await p.page.keyboard.press('ArrowRight');
      t.check((await p.page.evaluate(() => document.activeElement.closest('label')?.textContent)) !== at && (await p.page.locator('.wy-ask input:checked').count()) === 1, 'the arrows do not go through the answers');
    }
    // The levels are one stop, and the arrows go through them.
    const was = await levels(p);
    await p.page.locator('.wy-result [role=tab][aria-selected=true]').focus();
    await p.page.keyboard.press('ArrowRight');
    t.check((await p.page.locator('.wy-result [role=tab][aria-selected=true]').textContent()) !== 'Bakalavr' && Object.keys(was).length > 1, 'the arrows do not open the next level');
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
