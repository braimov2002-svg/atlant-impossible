// The results (/study), the star, the bell for countries that are not open yet, and asking for an institution.
const NOWHERE = 'Qwxz Instituti';
const flat = (s) => s.replace(/\u00a0/g, ' ').trim();
const titles = async (p) => (await p.page.locator('.fr-title').allTextContents()).map(flat);
/** Institution and programme: together there is only one of them. */
const lines = async (p) => (await p.page.locator('.fr-who').allInnerTexts()).map(flat);
const answer = async (p) => flat(await p.page.locator('.answer').innerText());
const param = (p, key) => new URL(p.page.url()).searchParams.get(key);
const chips = async (p) => (await p.page.locator('.rs-chip').allInnerTexts()).map(flat);
/** What the cards of the countries say: { KR: 25, IT: 4 } */
const lands = async (p) => Object.fromEntries((await p.page.locator('.lds > li').filter({ has: p.page.locator('.ld-n') }).evaluateAll((all) => all.map((x) => [x.dataset.land, Number(x.querySelector('.ld-n > b').textContent.replace(/\D/g, ''))]))));
const total = (n) => Object.values(n).reduce((a, b) => a + b, 0);
/** The state of each university in the list, in words. */
const states = async (p) => (await p.page.locator('.un-state').allInnerTexts()).map(flat);
/** All programmes of the list, page by page: the one in each line and those folded below it. */
const listed = async (p) => {
  for (const more = p.page.getByRole('button', { name: 'Show more' }); await more.count();) {
    const n = await p.page.locator('.un').count();
    await more.click();
    await until(p, (x) => document.querySelectorAll('.un').length > x, n);
  }
  return p.page.locator('.un').evaluateAll((all) => all.reduce((n, x) => n + 1 + Number(x.querySelector('.un-more summary')?.textContent.match(/\d+/)[0] ?? 0), 0));
};
/** The part above the list with the ways on, where it is still closed. */
const waysOn = async (p) => {
  const fold = p.page.locator('.rs-more > details:not([open]) > summary');
  if (await fold.count()) await fold.click();
};
/** What stands beside the letters: { a: 6, b: 0, c: 1, no: 0 } */
const counts = async (p) => Object.fromEntries((await p.page.locator('.rs-letters button').evaluateAll((all) => all.map((x) => [x.id.split('-').at(-1), Number(x.querySelector('.rs-count').textContent.replace(/\D/g, ''))]))));
const open = (p) => p.page.locator('.rs-letters [aria-pressed=true]').getAttribute('id');
const until = (p, fn, arg) => p.page.waitForFunction(fn, arg);
const rows = (p, n) => until(p, (x) => document.querySelectorAll('.fr').length === x, n);
const star = (p, name, pressed) => p.page.getByRole('button', { name: `Save: ${name}`, exact: true, pressed }).first();
const tells = (p, told) => p.page.evaluate((x) => localStorage.setItem('apply_guest', JSON.stringify(x)), told);
/** Without a certificate, and with nothing else said about languages. */
const NO_TEST = { certs: [], no_certs: true };
/** The filters stand beside the list, or on a phone in a sheet that has to be opened and closed. */
const filters = async (t, p, fn) => {
  if (!t.phone) return fn(p.page.locator('.rs-side'));
  await p.page.locator('.rs-order .btn').click();
  const sheet = p.page.getByRole('dialog');
  await fn(sheet);
  await sheet.getByRole('button', { name: /^(Show \d+ universit(y|ies)|Nothing matches)$/ }).last().click();
  await sheet.waitFor({ state: 'detached' });
};
const signUp = async (t, p, name = 'Dilnoza Yusupova') => {
  await p.at('/register');
  await p.type('First name and surname', name);
  await p.type('Email', `u${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await p.type('Password', t.PASSWORD);
  await p.page.getByRole('checkbox').check();
  await p.press('Create an account');
};

export default {
  'a visitor sees all programmes with their facts, and one invitation to the questions': async (t) => {
    const g = await t.guest('en');
    const { universities } = await t.catalog(g);
    const all = universities.flatMap((u) => u.programs).length;
    await g.open('/study');
    t.check((await answer(g)) === `${all} programmes in 3 countries`, await answer(g));
    await g.sees('Which of these can you apply to?');
    await g.sees(/takes less than five minutes/);
    t.check(!(await g.page.locator('.fr .letter').count()) && !(await g.page.locator('.rs-letters').count()), 'a letter for somebody who has said nothing');
    t.check((await g.page.locator('.fr-terms').first().innerText()).match(/\$|No tuition/), 'no price in the first line');
    await g.sees('Proof of language:');
    t.check(!(await g.page.locator('.rs-star').count()), 'a star for somebody who keeps nothing');

    // 30 at a time; the keyboard goes on at the first new one, and a reload does not forget how much was shown.
    await rows(g, 30);
    await g.page.getByRole('button', { name: 'Show more' }).press('Enter');
    await rows(g, 60);
    await until(g, () => document.querySelectorAll('.fr-title')[30] === document.activeElement);
    await g.page.reload();
    await g.ready();
    t.check((await titles(g)).length === 60, `${(await titles(g)).length} after a reload`);
    await g.press('Show more');
    await rows(g, Math.min(90, all));
    if (all <= 90) t.check(!(await g.page.getByRole('button', { name: 'Show more' }).count()), 'more of nothing');

    // Far down the page the way in is still within reach: on a phone two heads want to stay on top.
    await g.page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const signIn = g.page.getByRole('link', { name: 'Sign in', exact: true });
    await signIn.focus();
    t.check(await signIn.evaluate((a) => {
      const r = a.getBoundingClientRect();
      return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), '«Sign in» lies under something');

    await g.press('Answer the questions');
    await g.at('/study/answers');
  },

  'what a visitor searches is found in three alphabets, and the page does not jump under their hands': async (t) => {
    const g = await t.guest('en');
    await g.open('/study');
    const field = g.page.getByLabel('University or programme');
    const at = async () => (await field.boundingBox()).y;
    await field.click();
    const before = await at();
    await field.pressSequentially('баекду', { delay: 30 });
    await g.sees(/^\d\sprogrammes found$/);
    t.check((await titles(g)).every((x) => /Baekdu/.test(x)), `found: ${await titles(g)}`);
    t.check(Math.abs((await at()) - before) < 2, `the field has moved from ${before} to ${await at()}`);
    // A programme by its name, in another language than that of the page.
    await field.fill('mashinasozlik');
    await until(g, () => [...document.querySelectorAll('.fr-program')].every((x) => /Mechanical/.test(x.textContent)) && document.querySelector('.fr'));
    await field.fill(NOWHERE);
    await g.sees(`Nothing found for “${NOWHERE}”`);
    t.check(Math.abs((await at()) - before) < 2, 'the field has moved');
    await g.press('Clear');
    await rows(g, 30);
    t.check(!param(g, 'q'), g.page.url());
    // A filter out of an address may be a word without a place to break: the page must not grow wider than the screen for it.
    const word = 'Seongnam'.repeat(12);
    await g.open(`/study?city=${word}`);
    await g.sees(`Without “${word}”`);
    // Two slashes are a slip in an address: the page is there, and so are its filters.
    await g.open('//study?q=Baekdu');
    await g.press('Clear');
    await rows(g, 30);
  },

  'the answers of a visitor put a letter on every programme; a link is opened with other answers': async (t) => {
    const g = await t.guest('en');
    await g.open('/login');
    await tells(g, t.profileOf('KARIMOVA', 'MALIKA'));
    await g.open('/study');
    const n = await counts(g);
    t.check(n.a > 0 && /^South Korea: \d+ universit(y|ies)$/.test(await answer(g)), `${await answer(g)}: ${JSON.stringify(n)}`);
    await g.page.locator('#results-a').click();
    await g.at(/group=a/);
    const said = await states(g);
    t.check(said.length > 0 && said.every((x) => x === 'You can apply now'), said.join(' | '));
    const have = await listed(g);
    t.check(have === n.a, `${n.a} programmes have the letter, ${have} are in the list`);
    t.check((await g.page.locator('.fr-say').allInnerTexts()).every((x) => /Why it fits:/.test(x)), 'a programme that fits without a reason');
    // They can apply to as many as the numbers on top have promised.
    t.check(Number((await g.page.locator('.ld-stand > li > b').first().innerText())) === said.length, 'the number on top is another one');
    await g.press('My answers');
    await g.at('/study/answers');

    // The same address with nothing answered: the filters stay, the letters go.
    const other = await t.guest('en');
    await other.open('/study?levels=bachelor&countries=KR&group=b&saved=1&unlock=ielts');
    t.check(String(await chips(other)) === "South Korea,Bachelor's", String(await chips(other)));
    await other.sees(/^\d+\sprogrammes found$/);
  },

  'the answer comes by country: a card for each, its own list behind it, and the way back': async (t) => {
    const s = await t.student({ profile: { goals: { level: 'bachelor', countries: [], fields: [], teach: [], budget: null, term: '' } }, lang: 'en' });
    await s.open('/study');
    const by = await lands(s);
    const full = Object.values(by).filter(Boolean).length;
    t.check((await answer(s)) === `Bachelor's: ${total(by)} universities in ${full} countries`, `${await answer(s)}: ${JSON.stringify(by)}`);
    t.check(full > 1, `only one country has anything: ${JSON.stringify(by)}`);
    // They are the first thing one sees, also on a phone: above the search and the filters.
    const [card, search] = await Promise.all(['.ld', '.rs-tools'].map((x) => s.page.locator(x).first().boundingBox()));
    t.check(card.y + card.height < s.page.viewportSize().height && card.y < search.y, `the first country stands at ${card.y}`);
    // The states of a country are all its universities, each once; what is not possible is named only where there is some.
    for (const li of await s.page.locator('.lds > li').filter({ has: s.page.locator('.ld-states') }).all()) {
      const parts = (await li.locator('.ld-state > b').allTextContents()).map(Number);
      t.check((parts.length === 4 || (parts.length === 5 && parts[4] > 0)) && parts.reduce((x, y) => x + y) === Number(await li.locator('.ld-n > b').textContent()), `${parts}`);
    }
    // The list has the best first, each university once.
    const ORDER = [/^You can apply now$/, /^(?!You can apply now|Fits, waiting|Something missing|Not possible)./, /^Fits, waiting for the intake$/, /^(Something missing or unknown|Not possible for now)$/];
    const at = (await states(s)).map((x) => ORDER.findIndex((o) => o.test(x)));
    t.check(at.length > 5 && at.every((x, i) => x >= 0 && (!i || at[i - 1] <= x)), String(await states(s)));
    const names = await titles(s);
    t.check(new Set(names).size === names.length, `twice: ${names}`);

    await s.page.locator('[data-land=IT] a').press('Enter');
    await s.at(/countries=IT/);
    await until(s, () => /^Italy:/.test(document.querySelector('.answer').textContent) && document.activeElement === document.querySelector('.answer'));
    t.check((await answer(s)) === `Italy: ${by.IT} universit${by.IT === 1 ? 'y' : 'ies'}`, await answer(s));
    await rows(s, by.IT);
    t.check((await s.page.locator('.fr-where').allInnerTexts()).every((x) => /Italy/.test(x)), 'another country in the list');
    // From one country straight to the next, and back to all.
    await s.page.locator('.ld-others').getByRole('link', { name: /South Korea/ }).click();
    await until(s, () => /^South Korea:/.test(document.querySelector('.answer').textContent));
    await s.press('All countries');
    await until(s, () => document.querySelector('.lds'));
    t.check(!new URL(s.page.url()).search && JSON.stringify(await lands(s)) === JSON.stringify(by), s.page.url());
    await s.page.goBack();
    await until(s, () => /^South Korea:/.test(document.querySelector('.answer').textContent));

    // The other programmes of one place fold out below it, each a link of its own.
    const more = s.page.locator('.un-more').first();
    const n = Number((await more.locator('summary').innerText()).match(/\d+/)[0]);
    t.check(!(await more.locator('li').first().isVisible()), 'open already');
    await more.locator('summary').click();
    await t.until(async () => (await more.locator('li').count()) === n && (await more.locator('li .verdict').count()) === n, `${n} were promised`);
    await more.locator('li a').first().click();
    await s.at(/^\/u\/[^/]+\/./);
  },

  'a country that is open but has nothing confirmed yet says so and offers the bell': async (t) => {
    const s = await t.student({ profile: { goals: { level: 'bachelor', countries: [], fields: ['it'], teach: [], budget: null, term: '' } }, lang: 'en' });
    await s.page.route(/\/api\/catalog(\/IT)?$/, async (r) => {
      const response = await r.fetch();
      const x = await response.json();
      await r.fulfill({ response, json: x.countries ? { ...x, countries: x.countries.map((k) => (k.code === 'IT' ? { ...k, entered: 0 } : k)) } : { ...x, universities: [] } });
    });
    await s.open('/study');
    const card = s.page.locator('[data-land=IT]');
    await card.getByText('Its universities are still being checked').waitFor();
    t.check(!(await card.getByRole('link').count()) && !(await lands(s)).IT, 'it leads to an empty page');
    await card.getByRole('button', { name: 'Italy: tell me when it opens' }).waitFor();
    await s.open('/study?countries=IT');
    t.check((await answer(s)) === 'Italy: its universities are still being checked', await answer(s));
    await s.page.locator('.rs-awaited').getByRole('button').waitFor();
  },

  'a country without a number says why: the budget, a page that did not load, or only a course that prepares': async (t) => {
    const s = await t.student({ profile: { ...NO_TEST, goals: { level: 'bachelor', countries: [], fields: ['it'], teach: [], budget: null, term: '' } }, lang: 'en' });
    await s.open('/study');
    const by = await lands(s);
    t.check(by.KR > 0 && total(by) > 1, JSON.stringify(by));
    const card = (code) => s.page.locator(`[data-land=${code}]`);

    // Too dear is not «there is none»: each one is counted, here or as kept away.
    await s.open('/study?levels=bachelor&fields=it&price=1');
    const now = await lands(s);
    for (const [code, n] of Object.entries(by)) {
      if (now[code]) continue;
      const said = flat(await card(code).innerText());
      t.check(new RegExp(`There (is|are) ${n} universit(y, but it is|ies, but they are) not shown, because you chose: Up to \\$1 a year`).test(said), `${code} of ${n}: ${said}`);
    }
    const kept = Number(flat(await s.page.locator('.ld-hidden').innerText()).match(/^(\d+) more universit/)[1]);
    t.check(kept === total(by) - total(now), `${kept} are said to be kept away, of ${JSON.stringify(by)} there are ${JSON.stringify(now)}`);
    await card('KR').getByRole('link', { name: 'Show them too: South Korea' }).click();
    await until(s, () => /^South Korea:/.test(document.querySelector('.answer').textContent));
    t.check((await answer(s)) === `South Korea: ${by.KR} universit${by.KR === 1 ? 'y' : 'ies'}`, await answer(s));

    // The level and the field stay the question when a language course is chosen as well: one that has nothing else stands apart.
    await s.open('/study?levels=bachelor+language&fields=it');
    t.check(JSON.stringify(await lands(s)) === JSON.stringify(by), `${JSON.stringify(by)} without the course, ${JSON.stringify(await lands(s))} with it`);
    // The same for a letter: on top and in the list one university does not stand in two ways.
    await s.open('/study?fields=it&group=a');
    const top = (await s.page.locator('.ld-state').filter({ has: s.page.locator('.st-mark.now') }).locator('b').allTextContents()).reduce((n, x) => n + Number(x), 0);
    const heads = (await s.page.locator('.rs-list h2').allInnerTexts()).map(flat);
    const inList = Number(heads.map((x) => /^(\d+) universit(y|ies) found$/.exec(x)?.[1]).find(Boolean) ?? 0);
    t.check(top === inList && heads.some((x) => /^Language courses and foundation years: \d+ universit(y|ies)$/.test(x)), `${top} on top, the list says ${heads}`);

    // What could not be read is not counted as nothing.
    t.allow(/^500 GET \/api\/catalog\/KR/);
    await s.page.route(/\/api\/catalog\/KR$/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server"}' }));
    await s.open('/study?levels=bachelor');
    await card('KR').getByText('Its data did not load, so we cannot say how many universities there are.').waitFor();
    await s.sees(/Not counted, because the data did not load: South Korea\.$/);
    await s.open('/study?countries=KR&levels=bachelor&fields=it');
    t.check((await answer(s)) === 'South Korea' && !(await s.page.getByText('No programme matches').count()), await answer(s));
    await s.page.unrouteAll();
    await s.press('Try again');
    await until(s, () => /^South Korea: \d/.test(document.querySelector('.answer').textContent));
  },

  'the question that would settle most stands near the top, and its answer moves the numbers': async (t) => {
    const s = await t.student({ profile: { ...NO_TEST, goals: { level: 'bachelor', countries: [], fields: [], teach: [], budget: null, term: '' } }, lang: 'en' });
    await s.open('/study');
    const ask = s.page.locator('.rs-key');
    const n = Number(flat(await ask.innerText()).match(/(\d+) programmes? depends? on it/)[1]);
    const words = flat(await ask.locator('h3').innerText());
    t.check(n > 0 && (await ask.boundingBox()).y < (await s.page.locator('.rs-tools').boundingBox()).y, 'it stands below the list');
    await waysOn(s);
    t.check(!(await s.page.locator('.rs-ways').getByText(words, { exact: true }).count()), 'the same question twice');
    await ask.getByRole('link').click();
    await s.at(/^\/study\/answers\?q=/);
  },

  'a letter leaves only its programmes, a second press all of them, and the address remembers which': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study?all=1');
    const n = await counts(s);
    t.check(n.a && n.b && n.c && n.no, `the demo has no example of each: ${JSON.stringify(n)}`);
    const words = { b: /^(?!You can apply now|Fits, waiting|Something missing|Not possible)./, c: /^(Fits, waiting for the intake|Something missing or unknown)$/, no: /^Not possible for now$/ };
    for (const g of ['b', 'c', 'no']) {
      await s.page.locator(`#results-${g}`).click();
      await until(s, (id) => document.getElementById(id).ariaPressed === 'true', `results-${g}`);
      t.check(param(s, 'group') === g, s.page.url());
      const said = await states(s);
      t.check(said.length > 0 && said.every((x) => words[g].test(x)), `${g}: ${said.join(' | ')}`);
      const have = await listed(s);
      t.check(have === n[g], `${g}: ${n[g]} programmes have the letter, ${have} are in the list`);
    }
    t.check((await s.page.locator('.fr-say').allInnerTexts()).every((x) => /Requirement not met:/.test(x)), 'a refusal without a reason');
    await s.page.locator('#results-no').click();
    await until(s, () => !document.querySelector('.rs-letters [aria-pressed=true]'));
    t.check(!param(s, 'group'), s.page.url());

    await s.page.locator('#results-c').click();
    await s.at(/group=c/);
    const [first] = await titles(s);
    const list = await lines(s);
    await s.page.locator('.fr-title').first().click();
    await s.at(/^\/u\//);
    await s.ready();
    await s.sees(first);
    await s.page.goBack();
    await s.at(/^\/study\?/);
    await s.ready();
    t.check((await open(s)) === 'results-c' && String(await lines(s)) === String(list), 'another list after coming back');
    // Every line of C says what is missing, if it is not only the days, and what to do.
    t.check((await s.page.locator('.un').filter({ hasText: 'Something missing' }).locator('.fr-say').allInnerTexts()).every((x) => /What is missing: ./.test(flat(x)) && /Next step: ./.test(flat(x))), 'a step that nobody names');
  },

  'the wishes from the questions are the first filters; each comes off, all come back': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study');
    t.check(!new URL(s.page.url()).search, s.page.url());
    await s.sees('Filters from your answers');
    t.check(String(await chips(s)) === "South Korea,Bachelor's,IT and computer science, Business and economics,Taught in English,Up to $6,000 a year", String(await chips(s)));
    const few = await counts(s);
    await s.press('Remove: Up to $6,000 a year');
    await until(s, () => document.querySelectorAll('.rs-chip').length === 4);
    t.check(param(s, 'countries') === 'KR' && param(s, 'levels') === 'bachelor' && param(s, 'fields') === 'it business' && param(s, 'teach') === 'en' && !param(s, 'price'), s.page.url());
    await s.press('Remove: IT and computer science, Business and economics');
    await until(s, () => document.querySelectorAll('.rs-chip').length === 3);
    const more = await counts(s);
    t.check(more.a + more.b + more.c + more.no > few.a + few.b + few.c + few.no, `${JSON.stringify(few)} → ${JSON.stringify(more)}`);
    const list = await lines(s);
    await s.page.reload();
    await s.ready();
    t.check(String(await lines(s)) === String(list), 'another list after a reload');
    // Somebody else opens the link: with the same wishes as in the link, not with their own.
    const link = s.page.url().replace(/^https?:\/\/[^/]+/, '');
    const other = await t.student({ profile: { goals: { level: 'master', countries: ['DE'], fields: [], teach: ['de'], budget: null, term: '' } }, lang: 'en' });
    await other.open(link);
    t.check(String(await chips(other)) === String(await chips(s)), String(await chips(other)));

    await s.press('Clear all');
    await s.sees('No filters on');
    t.check(param(s, 'all') === '1', s.page.url());
    await s.page.reload();
    await s.ready();
    await s.sees('No filters on');
    await s.press('Restore my filters');
    await s.sees('Filters from your answers');
    t.check(!new URL(s.page.url()).search && JSON.stringify(await counts(s)) === JSON.stringify(few), s.page.url());
  },

  'every filter can be chosen, says what it is above the list and comes off again': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study?all=1');
    const all = await counts(s);
    const sum = (n) => n.a + n.b + n.c + n.no;
    const choose = [
      ['South Korea', (f) => f.getByRole('checkbox', { name: 'South Korea' }).or(f.getByText('South Korea', { exact: true })).first().click(), 'countries'],
      ['Seoul', (f) => f.getByLabel('City').selectOption('Seoul'), 'city'],
      ["Master's", (f) => f.getByText("Master's", { exact: true }).click(), 'levels'],
      ['Up to $5,000 a year', (f) => f.getByLabel('Tuition a year').selectOption('5000'), 'price'],
      ['With a grant or free', (f) => f.getByText('With a grant or free', { exact: true }).click(), 'grant'],
      ['Taught in Korean', (f) => f.getByText('Korean', { exact: true }).click(), 'teach'],
      ['Interview', (f) => f.getByText('Interview', { exact: true }).click(), 'ways'],
      ['IELTS 5.5 is enough', (f) => f.getByLabel('IELTS score').selectOption('5.5'), 'ielts'],
      ['Without IELTS', (f) => f.getByText('Without IELTS', { exact: true }).click(), 'no_ielts'],
      ['By interview', (f) => f.getByText('By interview', { exact: true }).click(), 'interview'],
      ['Open for applications now', (f) => f.getByText('Open now', { exact: true }).click(), 'open'],
      ['Public university', (f) => f.getByText('Public', { exact: true }).click(), 'kind'],
      ['Top 300 in the world ranking', (f) => f.getByLabel('World ranking').selectOption('300'), 'rank'],
      ['No application fee', (f) => f.getByLabel('Application fee').selectOption('0'), 'fee'],
    ];
    for (const [chip, choice, key] of choose) {
      await filters(t, s, choice);
      await s.page.locator('.rs-chip', { hasText: chip }).waitFor();
      t.check(param(s, key), `${key} is not in ${s.page.url()}`);
      let now;
      if (key !== 'fee') await t.until(async () => sum((now = await counts(s))) < sum(all), '').catch(() => t.check(false, `${chip} leaves out nothing: ${JSON.stringify(now)}`));
      // On a phone the chips stand in one line that runs off the edge.
      await s.press(`Remove: ${chip}`);
      await s.sees('No filters on');
      t.check(JSON.stringify(await counts(s)) === JSON.stringify(all), `${chip} has left something behind`);
    }
    // The button of the sheet says how many there are.
    if (!t.phone) return;
    await s.page.locator('.rs-order .btn').click();
    const sheet = s.page.getByRole('dialog');
    await sheet.getByText('Italy', { exact: true }).click();
    const button = sheet.getByRole('button', { name: /^Show \d+ universit(y|ies)$/ });
    const n = Number((await button.innerText()).match(/\d+/)[0]);
    await button.click();
    await sheet.waitFor({ state: 'detached' });
    await s.sees(new RegExp(`^${n}\\suniversit(y|ies) found$`));
    await rows(s, Math.min(30, n));
  },

  'the list in another order: by price, by closing day, by ranking': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const { universities } = await t.catalog(s);
    const rank = Object.fromEntries(universities.map((u) => [u.name, u.qs_rank || 1e9]));
    await s.open('/study?all=1');
    const upwards = (list) => list.every((x, i) => !i || list[i - 1] <= x);
    const terms = async (i) => (await s.page.locator('.un-best .un-terms').evaluateAll((all, i) => all.map((x) => x.children[i]?.textContent ?? ''), i)).map(flat);
    await s.page.getByLabel('Order').selectOption('price');
    await s.at(/sort=price/);
    const prices = (await terms(0)).map((x) => (/^No tuition/.test(x) || /^Free/.test(x) ? 0 : Number(x.match(/\$([\d,]+)/)?.[1].replace(',', '') ?? 1e9)));
    t.check(prices.length > 5 && upwards(prices), prices.join());
    await s.page.getByLabel('Order').selectOption('rank');
    await s.at(/sort=rank/);
    const ranks = (await titles(s)).map((x) => rank[x]);
    t.check(upwards(ranks), ranks.join());
    await s.page.getByLabel('Order').selectOption('date');
    await s.at(/sort=date/);
    const days = (await terms(1)).map((x) => Number(x.match(/(\d+) days? left/)?.[1] ?? 1e9));
    t.check(upwards(days), days.join());
    await s.page.reload();
    await s.ready();
    t.check((await s.page.getByLabel('Order').inputValue()) === 'date', 'the order is forgotten');
  },

  'a name typed with a mistake finds the university, and what lies outside the filters is said': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study');
    await s.type('University or programme', 'namhea universty');
    await until(s, () => [...document.querySelectorAll('.fr-title')].every((x) => x.textContent === 'DEMO Namhae University') && document.querySelector('.fr'));
    // The search key puts a phone's keyboard away; on a computer it goes on to the first one found.
    await s.page.keyboard.press('Enter');
    await s.page.waitForTimeout(100);
    const at = await s.page.evaluate(() => (document.activeElement === document.body ? '' : document.activeElement.textContent));
    t.check(at === (t.phone ? '' : 'DEMO Namhae University'), `after Enter the focus is on «${at}»`);
    await (t.phone ? s.press('DEMO Namhae University') : s.page.keyboard.press('Enter'));
    await s.at(/^\/u\/demo-namhae/);
    await s.page.goBack();
    await s.at(/^\/study\?.*q=/);
    await s.ready();
    t.check((await s.page.getByLabel('University or programme').inputValue()) === 'namhea universty', 'what was typed is gone');

    // All wishes are for Korea: one in Italy is found only without them.
    await s.type('University or programme', 'montesole');
    await s.sees('Nothing found for “montesole”');
    await s.sees(/^\d\sprogrammes found outside your filters\./);
    await s.press('Search without filters');
    await until(s, () => document.querySelector('.fr-title')?.textContent.includes('Montesole'));
    t.check(param(s, 'q') === 'montesole' && !param(s, 'countries'), s.page.url());
  },

  'without a certificate the page says so openly, and what one would open': async (t) => {
    const s = await t.student({ profile: NO_TEST, lang: 'en' });
    await s.open('/study');
    const n = await counts(s);
    t.check(!n.a && !n.b && n.c > 0, JSON.stringify(n));
    await s.sees(/^You cannot apply to any of them yet\. Each one says what is missing\.$/);
    await waysOn(s);
    // A filter that keeps something away says how much, and comes off right there.
    const way = s.page.locator('.rs-ways li', { hasText: 'Without any filter' });
    const gain = flat(await way.innerText()).match(/(\d+) more you can apply to now/);
    t.check(gain, `without any filter: ${await way.innerText()}`);
    await way.getByRole('button').click();
    await s.sees('No filters on');
    t.check((await counts(s)).a === Number(gain[1]), `promised ${gain[1]}, there are ${(await counts(s)).a}`);

    await s.press('Restore my filters');
    await s.sees('Filters from your answers');
    await waysOn(s);
    const key = s.page.locator('.rs-ways li', { hasText: /Would open \d+\sprogrammes?/ }).first();
    const said = flat(await key.innerText());
    const [, test, count] = said.match(/^(.+?)\s*Would open (\d+)/s);
    await key.getByRole('button').click();
    await s.at(/unlock=/);
    t.check((await answer(s)) === `${test.trim()} would open ${count} programme${count === '1' ? '' : 's'}`, `${said} → ${await answer(s)}`);
    // The same programmes, by their universities.
    t.check(total(await counts(s)) === Number(count), `${count} were promised`);
    await s.press(`Remove: Opened by ${test.trim()}`);
    await until(s, () => !new URL(location.href).searchParams.get('unlock'));
    // From the first page and the certificates one comes with the test alone.
    await s.open('/study?unlock=ielts');
    t.check(/^IELTS would open \d+ programmes?$/.test(await answer(s)), await answer(s));

    // Ready for an interview: an answer that is missing and a filter stand side by side.
    await s.api('PATCH', '/profile', { goals: { fields: [], teach: [], budget: null }, extra: { interview: ['en'], levels: {} } });
    await s.open('/study');
    await s.page.locator('.rs-key').getByText('Tell us which languages you know').waitFor();
    await waysOn(s);
    for (const text of [/^Without “Bachelor/]) await s.page.locator('.rs-ways li').filter({ hasText: text }).waitFor();
  },

  'the start they wish for keeps programmes away: the page says so, and speaks of that start alone': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.api('PATCH', '/profile', { goals: { term: '2027-09' } });
    // They have everything that is asked for, only the days are not there yet: that is not «no programme fits».
    const fits = /^You cannot apply yet, but you meet the requirements of \d+ of them: only the intake has to open\. The first one opens on \d+\s\w+\.$/;
    await s.open('/');
    await s.page.locator('.wy-result[aria-busy=false]').waitFor();
    // The first page says the same in its own words: nothing is missing, and the day it opens stands with each.
    const waits = s.page.locator('.wy-group[data-group=waiting]');
    await waits.getByText(/^Nothing is known to be missing: applications are not open yet/).waitFor();
    await waits.locator('.wy-stand').getByText(/^Opens on \d+\s\w+/).first().waitFor();
    t.check(!(await s.page.locator('.wy-group:is([data-group=now], [data-group=condition])').count()), 'the first page has something open for September');
    await s.open('/study');
    await s.sees(fits);
    const n = await counts(s);
    const way = s.page.locator('.rs-ways li', { hasText: 'If you start at another time' });
    const [, more] = flat(await way.innerText()).match(/(\d+) more you can apply to now/);
    t.check(!n.a, `the demo has something open for September: ${JSON.stringify(n)}`);
    // «Applications open on 13 April» and the days left of another intake would contradict each other.
    await s.open('/study?group=c');
    const said = await s.page.locator('.fr', { hasText: /pplications open on/ }).allInnerTexts();
    t.check(said.length && !said.some((x) => /days? left/.test(x)), said.join(' | ') || 'none that opens later');
    await way.getByRole('link').click();
    await s.at(/\/study\/answers\?q=term/);
    await s.page.locator("[data-q='term']").getByText("I don't mind", { exact: true }).click();
    await s.press('Back to the results');
    await until(s, () => document.querySelector('.rs-letters'));
    t.check((await counts(s)).a === Number(more), `promised ${more}, there are ${(await counts(s)).a}`);
  },

  'filters that leave nothing say which of them is to blame': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study?levels=foundation&countries=KR');
    t.check((await answer(s)) === 'No programme matches these filters', await answer(s));
    t.check(!(await s.page.locator('.rs-letters, .lds').count()), 'letters that open nothing');
    const way = s.page.locator('.rs-ways li', { hasText: 'Without “Foundation year”' });
    const [, more] = flat(await way.innerText()).match(/(\d+) more you can apply to now/);
    await way.getByRole('button').click();
    await until(s, () => document.querySelector('.fr'));
    t.check((await counts(s)).a === Number(more) && String(await chips(s)) === 'South Korea', `${more}, ${JSON.stringify(await counts(s))}`);
  },

  'a star keeps a university; one taken off by mistake is put back, the keyboard keeps its place': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study?saved=1');
    await s.sees('Nothing saved yet');
    await s.press('Show all');
    await s.ready();
    const [name] = await titles(s);
    await Promise.all([s.page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/favorites/')), star(s, name).click()]);
    await star(s, name, true).waitFor();
    await s.page.reload();
    await s.ready();
    await star(s, name, true).waitFor();
    // Only the kept ones, all programmes of each.
    await filters(t, s, (f) => f.getByText('Only the ones I saved').click());
    await s.at(/saved=1/);
    t.check((await titles(s)).every((x) => x === name), `saved: ${await titles(s)}`);
    await s.press('Remove: Only the ones I saved');
    await until(s, () => !new URL(location.href).searchParams.get('saved'));

    const { universities } = await t.catalog(s);
    for (const u of universities.filter((x) => x.country === 'IT').slice(0, 3)) await s.api('PUT', `/favorites/${u.id}`);
    await s.open('/study?saved=1&countries=IT&levels=bachelor');
    const before = await titles(s);
    t.check(before.length === 3, `three were saved: ${before}`);
    await star(s, before[1], true).press('Enter');
    await s.sees(`${before[1]} is no longer saved`);
    await until(s, (x) => document.activeElement.ariaLabel?.endsWith(x), before[2]);
    t.check((await titles(s)).length === 2, `left: ${await titles(s)}`);
    await s.press('Put back');
    await star(s, before[1], true).waitFor();
    t.check(String(await titles(s)) === String(before), `put back: ${await titles(s)}`);

    // Those whose university is not shown at the moment are kept: that is said, not that there are none.
    const only = async (body) => {
      await s.page.unroute(/\/api\/favorites$/).catch(() => {});
      await s.page.route(/\/api\/favorites$/, (r) => r.fulfill({ json: body }));
      await s.open('/study?saved=1');
      await s.sees(/^1.university you saved is not shown at the moment/);
    };
    await only({ ids: [], away: 1 });
    await s.seesNot('Nothing saved yet');
    await only({ ids: [universities.find((u) => u.country === 'IT').id], away: 1 });
    t.check((await titles(s)).length > 0, 'the others are gone too');
  },

  'without a connection the list can still be filtered, and a star goes back': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study');
    const [name] = await titles(s);
    // Which ones are kept already is asked apart from the list.
    await until(s, () => !document.querySelector('.rs-star').disabled);
    await s.ctx.setOffline(true);
    await star(s, name).click();
    await s.page.locator('.toast').filter({ hasText: 'No connection' }).waitFor();
    await star(s, name, false).waitFor();
    await s.press('Clear all');
    await s.sees('No filters on');
    await s.type('University or programme', 'montesole');
    await until(s, () => document.querySelector('.fr-title')?.textContent.includes('Montesole'));
    await s.ctx.setOffline(false);
  },

  'a country that is not open yet: a student is told, a visitor signs up first and comes back to it': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open('/study?country=JP');
    t.check((await answer(s)) === 'Coming soon: Japan', await answer(s));
    await s.press('Japan: tell me when it opens');
    await s.sees('We will tell you');
    await s.sees('Japan: we will tell you when it opens');
    t.check(String((await s.api('GET', '/catalog/notify')).countries) === 'JP', 'the server does not know');
    await s.open('/study');
    const bell = (p, name) => p.page.locator('.rs-soon').getByRole('button', { name: `${name}: tell me when it opens` });
    // What one waits for is seen without unfolding the whole list.
    t.check((await bell(s, 'Japan').getAttribute('aria-pressed')) === 'true', 'Japan is not marked');
    await bell(s, 'Austria').click();
    await s.sees('Austria: we will tell you when it opens');
    await bell(s, 'Japan').click();
    await s.sees('Japan: we will not write to you about it');
    t.check(String((await s.api('GET', '/catalog/notify')).countries) === 'AT', 'the server knows another country');

    const g = await t.guest('en');
    await g.open('/study');
    await bell(g, 'Canada').click();
    await g.sees('Where can we reach you?');
    await g.press('Create an account');
    await signUp(t, g);
    await g.at('/study');
    await until(g, () => [...document.querySelectorAll('.rs-soon [aria-pressed=true]')].some((x) => x.textContent === 'Canada'));
    await g.sees('Canada: we will tell you when it opens');
    t.check(String((await g.api('GET', '/catalog/notify')).countries) === 'CA', 'nobody will tell them');

    // Whoever closes the sheet again has asked for nothing, whatever they sign up for later.
    const other = await t.guest('en');
    await other.open('/study');
    await bell(other, 'Canada').click();
    await other.sees('Where can we reach you?');
    await other.press('Close');
    await other.press('Sign in');
    await other.press('Create an account');
    await signUp(t, other);
    await other.at(/^(?!\/register)/);
    await other.open('/study');
    await other.page.waitForLoadState('networkidle');
    t.check(!(await other.api('GET', '/catalog/notify')).countries.length, 'a closed sheet has asked for something');
  },

  'how much of a country has been entered stands there with its official list, and is never called complete': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const { countries } = await t.catalog(s);
    const korea = countries.find((k) => k.code === 'KR');
    await s.open('/study');
    await s.sees(`${korea.entered} of the ${korea.list.count} institutions on the official list are here so far`);
    const link = s.page.getByRole('link', { name: korea.list.name });
    t.check((await link.count()) === 1 && (await link.getAttribute('href')) === korea.list.url, 'only the chosen country, with its list');
    await s.sees(/^checked on /);
    await s.seesNot(/\bcomplete(ly)?\b/i);
    await s.open('/study?all=1');
    t.check((await s.page.getByRole('link', { name: korea.list.name }).count()) === countries.filter((k) => k.state === 'open' && k.list).length, 'a country is missing');
  },

  'on the first day nothing is entered yet: the page says so, and what can be done meanwhile': async (t) => {
    const empty = async (p) => {
      await p.page.route('**/api/catalog', async (r) => {
        const response = await r.fetch();
        const json = await response.json();
        await r.fulfill({ response, json: { ...json, places: [], countries: json.countries.map((k) => ({ ...k, entered: 0, state: k.code === 'KR' ? 'open' : 'soon', list: k.code === 'KR' ? k.list : null })) } });
      });
      await p.page.route(/\/api\/catalog\/[A-Z]{2}$/, async (r) => {
        const response = await r.fetch();
        await r.fulfill({ response, json: { ...(await response.json()), universities: [] } });
      });
    };
    const g = await t.guest('en');
    await empty(g);
    await g.open('/study');
    t.check((await answer(g)) === 'We are checking the first programmes', await answer(g));
    await g.sees('We are checking the data against the official pages');
    await g.sees(/^None of the \d+\sinstitutions on the official list is here yet$/);
    t.check(!(await g.page.getByLabel('University or programme').count()) && !(await g.page.locator('.rs-letters').count()), 'a search in nothing');
    await g.press('South Korea: tell me when it opens');
    await g.sees('Where can we reach you?');
    await g.press('Close');
    await g.press('Answer the questions');
    await g.at('/study/answers');

    const s = await t.student({ profile: true, lang: 'ru' });
    await empty(s);
    await s.open('/study?levels=foundation&countries=KR');
    await s.sees(/^Ваши ответы сохранены\./);
    await s.seesNot('Ответить на вопросы');
    await s.sees('Скоро');
  },

  'what cannot be read is read again, the rest is shown meanwhile': async (t) => {
    t.allow(/^500 GET \/api\/catalog/);
    const s = await t.student({ profile: true, lang: 'en' });
    const broken = (r) => r.fulfill({ status: 500, json: { error: 'server_error' } });
    await s.page.route(/\/api\/catalog\/DE$/, broken);
    await s.open('/study?all=1');
    await s.sees('Could not load Germany');
    const few = await counts(s);
    t.check(few.a > 0, 'nothing is shown');
    await s.page.unroute(/\/api\/catalog\/DE$/);
    await s.press('Try again');
    await s.page.getByText('Could not load Germany').waitFor({ state: 'detached' });
    const all = await counts(s);
    t.check(all.c > few.c, `${JSON.stringify(few)} → ${JSON.stringify(all)}`);

    await s.page.route('**/api/catalog', broken);
    await s.open('/study');
    await s.sees(/Something went wrong/);
    await s.page.unroute('**/api/catalog');
    await s.press('Try again');
    await s.page.locator('.rs-letters').waitFor();
  },

  'our staff see the same list without a person': async (t) => {
    const p = await t.member('staff', 'en');
    await p.open('/study');
    t.check(/^\d+ programmes in 3 countries$/.test(await answer(p)), await answer(p));
    t.check((await titles(p)).length === 30, `${(await titles(p)).length} lines`);
    for (const css of ['.rs-invite', '.rs-star', '.rs-letters', '.rs-ask', '.rs-key', '.fr .letter', '.rs-soon button[aria-pressed]']) t.check(!(await p.page.locator(css).count()), `${css} is not for our staff`);
    await p.type('University or programme', 'montesole');
    await p.sees(/^\d\sprogrammes found$/);
    await p.open('/study?country=JP&saved=1&unlock=ielts');
    t.check((await answer(p)) === 'Coming soon: Japan', await answer(p));
    await p.seesNot('Tell me when it opens');
  },

  'a university that is missing is asked for in one press, a mistake is put right, a wish is taken back': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/study');
    await s.type('Universitet yoki dastur', NOWHERE);
    await s.sees(`«${NOWHERE}» bo‘yicha hech narsa topilmadi`);
    // Pressed twice, it is sent once.
    await s.page.getByRole('button', { name: 'Shu universitetni so‘rash' }).dblclick();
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
    // One that is there already is shown before anybody asks.
    await s.type('Universitet nomi', 'Baekdu');
    await s.page.getByRole('link', { name: /Baekdu/ }).waitFor();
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

  'left open for two days, the list counts the days anew': async (t) => {
    const g = await t.guest('en');
    let days = 0;
    await g.page.clock.install();
    await g.page.route('**/api/**', async (r) => {
      const response = await r.fetch();
      const date = new Date(Date.parse(response.headers().date) + days * 86_400_000).toUTCString();
      await r.fulfill({ response, headers: { ...response.headers(), date } });
    });
    await g.open('/study');
    const [, left] = /(\d+) days left/.exec(await g.page.locator('main').innerText());
    days = 2;
    await g.page.clock.fastForward(days * 86_400_000);
    await g.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await g.sees(`${left - days} days left`);
  },

  'a wish whose answer was lost on the way is there once': async (t) => {
    t.allow(/net::ERR_FAILED/);
    const s = await t.student({ profile: true });
    let left = 1;
    await s.page.route('**/api/requests', async (r) => (r.request().method() === 'POST' && left-- > 0 ? (await r.fetch(), await r.abort()) : r.fallback()));
    await s.open('/requests');
    await s.type('Universitet nomi', NOWHERE);
    // A tap on another page does not take what is typed with it.
    await s.press('Hujjatlar');
    await s.press('Qolish');
    await s.press('So‘rov yuborish');
    await s.sees('1 ta so‘rovingizga javob kutyapsiz');
    const again = s.page.getByRole('button', { name: 'So‘rov yuborish' }).filter({ visible: true });
    if (await again.count()) await again.click();
    await s.page.waitForTimeout(500);
    t.check((await s.api('GET', '/requests')).requests.length === 1, 'our staff have it twice');
  },

  'when ten wishes wait the page says so instead of taking an eleventh': async (t) => {
    t.allow(/^409 POST \/api\/requests/);
    const s = await t.student();
    for (let i = 1; i < 10; i++) await s.api('POST', '/requests', { name: `Zzyx ${i}` });
    // A web address has no place to break; the page must not grow wider than the screen for it.
    await s.api('POST', '/requests', { name: 'https://www.zzyx-politexnika.example.edu/admissions/international/undergraduate/2027' });
    await s.open(`/study?q=${encodeURIComponent(NOWHERE)}`);
    await s.press('Shu universitetni so‘rash');
    await s.page.getByRole('alert').waitFor();
    await s.seesNot('So‘rovingiz yuborildi');
    await s.open('/requests');
    await s.sees(/^Bir vaqtda 10\stagacha so‘rov/);
    t.check(!(await s.page.getByRole('button', { name: /^(Universitet so‘rash|So‘rov yuborish)$/ }).count()), 'an eleventh can be written');
    await s.page.getByRole('button', { name: 'Qaytarib olish' }).first().click();
    await s.page.getByRole('dialog').getByRole('button', { name: 'Qaytarib olish' }).click();
    await s.sees('9 ta so‘rovingizga javob kutyapsiz');
    await s.page.getByRole('button', { name: t.phone ? 'Universitet so‘rash' : 'So‘rov yuborish' }).waitFor();
  },

  'the wish of a visitor waits until they have signed up': async (t) => {
    const g = await t.guest('en');
    await g.open(`/study?q=${encodeURIComponent(NOWHERE)}`);
    await g.press('Ask for this university');
    await signUp(t, g);
    await g.at(/^\/requests/);
    await g.sees('Which university are you looking for?');
    t.check((await g.page.getByLabel('Name of the university').inputValue()) === NOWHERE, 'the name has to be typed again');
    await g.press('Send the request');
    await g.sees(/^You are waiting for an\sanswer to 1\srequest$/);
    await g.sees(NOWHERE);
  },

  'the answer of our staff leads to the new university': async (t) => {
    const s = await t.student();
    const { universities } = await t.catalog(s);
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
};
