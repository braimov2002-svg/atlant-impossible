const flat = (s) => s.replace(/\u00a0/g, ' ').trim();
const number = (s) => Number(s.replace(/\D/g, '') || NaN);
/** The panel that answers what to do now. */
const now = (p) => p.page.locator('.home-next, .home-where').filter({ has: p.page.locator('.answer') });
/** What the cards of the countries say, here or in the results: { KR: { n: 25, now: 3, condition: 1, waiting: 0, missing: 21 } } */
const lands = async (p) => {
  await p.page.locator('.ld-n').first().waitFor();
  return Object.fromEntries(await p.page.locator('.lds > li').filter({ has: p.page.locator('.ld-n') }).evaluateAll((all) => all.map((x) => {
    const number = (y) => Number(y.textContent.replace(/\D/g, ''));
    return [x.dataset.land, { n: number(x.querySelector('.ld-n > b')), ...Object.fromEntries([...x.querySelectorAll('.ld-state')].map((y) => [y.querySelector('.st-mark').classList[1], number(y.querySelector('b'))])) }];
  })));
};
/** What the whole way counts: { now: 3, condition: 1, answers: 12, … } */
const groups = async (p) => {
  await p.page.locator('.wy-result[aria-busy=false]').waitFor();
  const of = await p.page.locator('.wy-group').evaluateAll((all) => all.map((x) => [x.dataset.group, Number(x.querySelector('.wy-n').textContent.replace(/\D/g, ''))]));
  return { now: 0, condition: 0, ...Object.fromEntries(of) };
};
const sum = (by, key) => Object.values(by).reduce((n, k) => n + (k[key] ?? 0), 0);
/** How many programmes have each letter: only the results say so. */
const letters = async (p) => {
  await p.open('/study');
  await p.page.locator('.rs-letters').waitFor();
  return Object.fromEntries(await p.page.locator('.rs-letters button').evaluateAll((all) => all.map((x) => [x.id.split('-').at(-1), Number(x.querySelector('.rs-count').textContent.replace(/\D/g, ''))])));
};
/** Of all countries, for the bachelor's degree. */
const ANYWHERE = { goals: { level: 'bachelor', countries: [], fields: [], teach: [], budget: null, term: '' } };
/** The catalog as it is on the first day: countries, and not one institution. */
const bare = (p) => p.page.route(/\/api\/catalog(\/[A-Z]+)?$/, async (r) => {
  const response = await r.fetch();
  const x = await response.json();
  await r.fulfill({ response, json: x.countries ? { ...x, places: [], countries: x.countries.map((k) => ({ ...k, entered: 0, state: k.code === 'KR' ? 'open' : 'soon' })) } : { ...x, universities: [] } });
});
/** Has gone to school and has no certificate yet. */
const NO_TEST = { certs: [], no_certs: true };

export default {
  'a new student has one beginning, to tell about themselves, and sees how it goes on from there': async (t) => {
    const s = await t.student();
    await s.open('/');
    await s.page.locator('.home-begin .answer', { hasText: 'Qayerga topshira olishingizni bilib oling' }).waitFor();
    await s.page.getByLabel('O‘zingiz haqingizda yozing').waitFor();
    await s.page.getByRole('heading', { name: 'Ish qanday boradi' }).waitFor();
    t.check(!(await s.page.locator('.lds').count()), 'numbers are shown to somebody who has said nothing');
    await s.press('Savollarga javob berish');
    await s.at('/study/answers');
  },

  'the countries count as the results do, and each one leads to its list': async (t) => {
    const s = await t.student({ profile: ANYWHERE });
    // Without an application the page counts once, in the whole way: no second count by country below it.
    await s.open('/');
    const way = await groups(s);
    t.check(way.now > 0, `nothing suits a full profile: ${JSON.stringify(way)}`);
    t.check(!(await s.page.locator('.lds, .home-where').count()), 'the countries are counted a second time below the way');
    await s.press('Barcha dasturlarni ko‘rish');
    await s.at('/study');
    await s.ready();
    const there = await lands(s);
    const all = Object.values(way).reduce((n, k) => n + k, 0);
    await s.page.getByText(new RegExp(`^Bakalavr: ${Object.keys(there).length}\\sta davlatda ${sum(there, 'n')}\\sta universitet$`)).first().waitFor();
    t.check(way.now + way.condition === sum(there, 'now') + sum(there, 'condition') && all === sum(there, 'n') - sum(there, 'no'), `${JSON.stringify(way)} on the home page, ${JSON.stringify(there)} in the results`);
    // Beside an application the countries stand at the side, with the same numbers.
    await t.application(s);
    await s.open('/');
    const by = await lands(s);
    t.check(Object.keys(by).length > 1 && Object.entries(by).every(([k, x]) => Object.entries(x).every(([key, n]) => there[k][key] === n)), `${JSON.stringify(by)} beside an application, ${JSON.stringify(there)} in the results`);
    await s.page.locator('.home-where [data-land=IT] a').click();
    await s.at(/^\/study\?.*countries=IT/);
    await s.page.getByRole('heading', { name: new RegExp(`^Italiya: ${by.IT.n}\\sta universitet$`) }).waitFor();
  },

  'without a certificate the one answer that settles most is asked for first': async (t) => {
    const s = await t.student({ profile: NO_TEST });
    const { c } = await letters(s);
    await s.open('/');
    await s.page.locator('.wy-result[aria-busy=false]').waitFor();
    const before = await groups(s);
    t.check(Object.keys(before).length > 2 && !before.now && !before.condition, `without a certificate: ${JSON.stringify(before)}`);
    // Nothing is open yet: the page says what to do, and not a second time that nothing can be done.
    t.check(!(await s.page.locator('.lds').count()), 'the countries say again that nothing can be applied to');
    const ask = s.page.locator('.wy-ask');
    const said = flat(await ask.getByText(/^1-savol/).innerText());
    const count = Number(/(\d+)\sta dastur shu javobga bog‘liq\.$/.exec(said)?.[1]);
    t.check(count > 0 && count <= c, `asked for: ${said}, of ${c}`);
    // It is asked once: not again among other open questions.
    t.check((await s.page.locator('[data-q=interview]').count()) === 1 && !(await s.page.locator('a[href*="q=interview"]').count()) && (await s.page.getByText('Qaysi tilda suhbatga tayyorsiz?').count()) === 1, `the same question stands on the page twice, or another one is asked: ${await ask.innerText()}`);
    await ask.getByRole('checkbox', { name: 'Ingliz', exact: true }).check();
    await t.until(async () => { const after = await groups(s); return after.now + after.condition > 0; }, `${count} depended on the answer, and nothing has moved`);
    // An interview still lies before them: these stand under a heading of their own, and nobody says that everything is met.
    const on = s.page.locator('.wy-group[data-group=condition]');
    await on.getByRole('heading', { name: /^Shart bilan topshirish mumkin/ }).waitFor();
    t.check(!/Barcha rasmiy talablarga javob berasiz/.test(await on.innerText()), 'on a condition, and yet all requirements are said to be met');
    await ask.getByRole('button', { name: 'Keyingisi' }).click();
    await s.page.locator('[data-q=interview]').waitFor({ state: 'detached' });
    // As many programmes as were promised can be applied to now, not just one of them.
    const after = await letters(s);
    t.check(after.a + after.b >= count, `${count} depended on the answer, now ${JSON.stringify(after)}`);
  },

  'the next step of an application stands before everything else and opens its page': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const { docs } = await s.api('GET', `/applications/${a.id}`);
    await s.open('/');
    await now(s).getByText(new RegExp(`^${docs.total - docs.done}\\sta hujjat qoldi$`)).waitFor();
    await now(s).getByText(a.name).first().waitFor();
    // The countries are still there, after it.
    await lands(s);
    const [step, where] = await Promise.all(['.home-next', '.home-where'].map((x) => s.page.locator(x).boundingBox()));
    t.check(t.phone ? step.y < where.y : step.x < where.x && step.width > where.width, 'the application does not come first');
    await s.press('Hujjatlarni yuklash');
    await s.at(`/apps/${a.id}`);
    // Once everything is there, it is the next step that has changed.
    await t.hands(s.api, a.id, s.person);
    await s.open('/');
    await now(s).getByText('Arizani yuboring').waitFor();
    await s.press('Arizani ochish');
    await s.at(`/apps/${a.id}`);
  },

  'a document that was sent back is named, whatever else has to change is not': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    const { documents } = await s.api('GET', '/documents');
    await staff.api('POST', `/documents/${documents.find((d) => d.type === 'passport').id}/review`, { status: 'rejected', reason: 'Pastki qatori ko‘rinmayapti' });
    await s.open('/');
    await now(s).getByText(`${a.name} arizasi uchun hujjatni almashtiring: xorijga chiqish pasporti.`, { exact: true }).waitFor();
    await s.press('Nimani tuzatishni ko‘rish');
    await s.at(`/apps/${a.id}`);
    const other = await t.student({ profile: true });
    const b = await t.application(other, { sent: true });
    await staff.api('POST', `/applications/${b.id}/status`, { status: 'fix', note: 'Ismingizni pasportdagidek yozing' });
    await other.open('/');
    await now(other).getByText(`${b.name} arizasida o‘zgartirish kerak bo‘lgan joy bor.`, { exact: true }).waitFor();
  },

  'on a waiting list nobody is told that everything is on track': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true, by: 'student' });
    await staff.api('POST', `/applications/${a.id}/status`, { status: 'preparing' });
    for (const [from, to] of [['preparing', 'sent'], ['sent', 'waitlist']]) await s.api('POST', `/applications/${a.id}/mark`, { from, to });
    await s.open('/');
    await now(s).getByText('Siz kutish ro‘yxatidasiz').waitFor();
    await now(s).getByText(new RegExp(`^${a.name}: .+boshqa universitetlarga ham topshiring`)).waitFor();
  },

  'what waits besides it is named once, and each line opens its place': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member('admin')];
    const a = await t.application(s, { sent: true });
    const { documents } = await s.api('GET', '/documents');
    await staff.api('POST', `/documents/${documents.find((d) => d.type === 'photo').id}/review`, { status: 'rejected', reason: 'Yuz ko‘rinmayapti' });
    const { student } = await s.api('GET', '/messages');
    await staff.api('POST', '/messages', { student_id: student.id, body: 'Rasmni almashtiring.' });
    const b = await t.application(s, { by: 'student' });
    await s.open('/');
    await s.sees('Yana nimalar kutyapti');
    await s.sees('1 ta yangi xabar');
    await s.sees('1 ta hujjatni almashtiring');
    await s.page.getByRole('heading', { name: 'Boshqa arizalaringiz' }).waitFor();
    const shown = await s.page.locator('.page a[href^="/apps/"]').evaluateAll((all) => all.map((x) => x.getAttribute('href')).sort());
    t.check(shown.join() === [a, b].map((x) => `/apps/${x.id}`).sort().join(), `each application once: ${shown}`);
    await s.press(/^1\sta hujjatni almashtiring/);
    await s.at('/docs');
    await s.page.goBack();
    await s.press(/^1\sta yangi xabar/);
    await s.at('/messages');
    await s.sees('Rasmni almashtiring.');
    await s.open('/');
    await s.seesNot('1 ta yangi xabar');
  },

  'on the first day, with not one institution yet, the page says so and leads to the countries': async (t) => {
    const s = await t.student({ profile: true });
    await bare(s);
    await s.open('/');
    await s.page.locator('.wy').getByText('Birinchi universitetlar tekshirilmoqda').waitFor();
    t.check(!(await s.page.locator('.ld-n, .wy-n').count()), 'there is something to count');
    await s.press('Barcha dasturlarni ko‘rish');
    await s.at('/study');
    await s.ready();
  },

  'when the numbers cannot be counted, the page says why and tries again': async (t) => {
    t.allow(/^503 GET \/api\/catalog/);
    const s = await t.student({ profile: true });
    let broken = true;
    await s.page.route(/\/api\/catalog/, (r) => (broken ? r.fulfill({ status: 503, json: {} }) : r.continue()));
    await s.open('/');
    await s.page.locator('.wy-failed').getByText(/^Bizda nosozlik chiqdi/).waitFor();
    t.check((await s.page.getByText(/^Bizda nosozlik chiqdi/).count()) === 1, 'the same error stands on the page twice');
    broken = false;
    await s.page.locator('.wy-failed').getByRole('button', { name: 'Qayta urinish' }).click();
    t.check(Object.values(await groups(s)).some((n) => n > 0), 'nothing was counted after the second try');
  },

  'a page opened without internet says so, and opens by itself when it is back': async (t) => {
    t.allow(/dynamically imported module|Importing a module script failed|net::ERR_INTERNET_DISCONNECTED/);
    const s = await t.student();
    await s.open('/');
    await s.ctx.setOffline(true);
    await s.press('Hujjatlar');
    await s.sees(/^Internetga ulanib bo‘lmadi/);
    await s.ctx.setOffline(false);
    await s.page.getByRole('heading', { name: 'Hujjatlar', exact: true }).first().waitFor();
    await s.seesNot(/^Internetga ulanib bo‘lmadi/);
  },
};
