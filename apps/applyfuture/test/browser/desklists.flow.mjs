// The lists of the catalog's desk: how far we are, a country, what waits, what is wrong, who did what; and the wishes of students that lead there.
import { demoFiles, enters } from '../../scripts/invent.mjs';

const word = () => {
  const w = `${Math.random().toString(36).replace(/[^a-z]/g, '')}valley`.slice(0, 9);
  return w[0].toUpperCase() + w.slice(1);
};
/** The invented university of Italy once more, under a name of its own. */
const university = (name = `DEMO University of ${word()}`, slug = `demo-royxat-${word().toLowerCase()}`) => ({
  ...JSON.parse(JSON.stringify(demoFiles().find((f) => f.slug === 'demo-valfiorita')).replaceAll('demo-valfiorita', slug)), name, name_local: null, aliases: [],
});
const dialog = (p) => p.page.getByRole('dialog').last();
const button = (box, name) => box.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
const choose = (box, label, value) => box.getByLabel(label, { exact: true }).selectOption(value);
const region = (p, name) => p.page.getByRole('region', { name });
/** Answers of the server as they would be if … */
const pretend = (p, path, change) =>
  p.page.route((url) => url.pathname === `/api${path}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change(await response.json()) });
  });
const NOTHING = { institutions: 0, published: 0, active: 0, ready: 0, programs: 0, confirmed: 0, drafts: 0, watching: 0, list: { name: '', url: '', count: null, at: null } };

export default {
  'the first page says how far we are in all and country by country, also as a text to send on': async (t) => {
    const a = await t.member('admin', 'en');
    // What the page itself was told: others enter and delete institutions meanwhile.
    const [told] = await Promise.all([a.page.waitForResponse((r) => r.url().endsWith('/api/data')), a.open('/staff/data')]);
    const { countries, queue } = await told.json();
    const sum = (of) => countries.reduce((n, c) => n + of(c), 0);
    const [entered, programs] = [sum((c) => c.institutions), sum((c) => c.programs)];
    const far = await a.page.locator('.dl-far').innerText();
    t.check(far.replace(/\s+/g, ' ').includes(`${entered} institution`) && far.replace(/\s+/g, ' ').includes(`${programs} programme`), `it does not say ${entered} and ${programs}: ${far}`);
    await a.press('Copy the report');
    const text = await a.page.evaluate(() => navigator.clipboard.readText());
    t.check(text.startsWith('ApplyFuture, ') && text.includes(`${entered} institutions entered`) && /^Italy \(open\): /m.test(text), `the report: ${text}`);

    // What waits stands on top, each with the way there.
    if (queue.drafts) {
      await a.page.locator('.dl-wait[href^="/staff/data/queue"]').first().click();
      await a.at('/staff/data/queue');
      await a.page.goBack();
      await a.at('/staff/data');
    }
    await a.press(/^Italy/);
    await a.at('/staff/data/IT');
    await a.page.getByRole('heading', { name: 'Italy', level: 1 }).waitFor();
    await a.press('Show as “coming soon”');
    await dialog(a).getByText('Show Italy as “coming soon”?').waitFor();
    await button(dialog(a), 'Cancel').click();

    // Who is no administrator sees the same, without what is not theirs to do.
    const m = await t.member('staff', 'en');
    await m.open('/staff/data');
    await m.sees('Countries');
    t.check(!(await m.page.getByRole('button', { name: 'Add a country' }).count()), 'only administrators add countries');
    await m.open('/staff/data/IT');
    await m.sees('An administrator opens and hides countries.');
    t.check(!(await m.page.getByRole('button', { name: /coming soon|^Hide$|^Open the country$/ }).count()), 'only administrators open and hide countries');
    t.allow(/^404 GET \/api\/data\/countries\/XX/);
    await m.open('/staff/data/XX');
    await m.sees('This country is not in the catalog');
  },

  'a country, its official list and its first institution are entered without a change of the code': async (t) => {
    // Countries are never deleted: the walk comes back to its own.
    const code = { phone: 'LV', small: 'LT', tablet: 'KZ', desktop: 'EE' }[t.size];
    const name = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
    const a = await t.member('admin', 'en');
    const before = (await a.api('GET', '/data')).countries.find((c) => c.code === code);
    if (!before) {
      await a.open('/staff/data');
      await a.press('Add a country');
      const sheet = dialog(a);
      await button(sheet, 'Add a country').click();
      await sheet.getByText('Choose one.').first().waitFor();
      await choose(sheet, 'Country', code);
      t.check((await sheet.getByLabel('Name in English').inputValue()) === name, 'the name should be there already');
      await choose(sheet, 'Currency', 'EUR');
      if (t.engine === 'firefox') await choose(sheet, 'Time zone', 'Europe/Tallinn'); // it does not know the zones of a country
      await button(sheet, 'Add a country').click();
      await a.at(`/staff/data/${code}`);
      await a.sees(`${name} added`);
    } else if (before.state !== 'soon' || before.name.en !== name) await a.api('PATCH', `/data/countries/${code}`, { was: before.updated_at, state: 'soon', name_en: name });
    await a.open(`/staff/data/${code}`);
    await a.page.getByRole('heading', { name, level: 1 }).waitFor();
    await a.sees('Coming soon');

    // Its official list, by which we say how much of it is entered.
    const named = await a.page.getByRole('button', { name: 'Name the list' }).count();
    await a.press(named ? 'Name the list' : 'Correct: Official list');
    await dialog(a).getByLabel('Name of the official list').fill('DEMO register');
    await dialog(a).getByLabel('Address of the official list').fill('demo-register');
    await button(dialog(a), 'Save').click();
    await dialog(a).getByText('Copy the whole address, with https://.').waitFor();
    await dialog(a).getByLabel('Address of the official list').fill('https://demo-register.example/list');
    const count = 10 + Math.floor(Math.random() * 80);
    await dialog(a).getByLabel(/^Institutions on the list/).fill(String(count));
    await button(dialog(a), 'Save').click();
    await dialog(a).waitFor({ state: 'detached' });
    await a.sees(`of the ${count} on the list entered`);

    // Its first institution: only what it cannot do without.
    const own = `DEMO ${word()} College`;
    await a.press('Add an institution');
    const sheet = dialog(a);
    await sheet.getByLabel('Name', { exact: true }).fill(own);
    await button(sheet, 'Add an institution').click();
    await sheet.getByText('Fill this in.').first().waitFor();
    await a.page.waitForFunction(() => document.activeElement?.closest('.field')?.textContent.startsWith('City'), null, { timeout: 3000 })
      .catch(() => t.check(false, 'the first empty field should have the cursor'));
    await sheet.getByLabel('City', { exact: true }).fill('Demoville');
    await sheet.getByLabel('Website').fill('https://demo-royxat.example/');
    await button(sheet, 'Add an institution').click();
    await a.at(/^\/staff\/data\/u\/\d+$/);
    const id = a.page.url().split('/').at(-1);
    await a.page.getByRole('heading', { name: own }).first().waitFor();

    await a.open(`/staff/data/${code}`);
    await a.sees(own);
    await a.sees(/^(To do: )?enter its programmes, confirm its accreditation$/i);
    await a.type('Name or city', 'nothing like it');
    await a.sees('No such institution here');
    await a.type('Name or city', 'demovile'); // as people type
    await a.sees(own);

    // Whoever waits is counted; opening it says what students will find.
    const s = await t.student({ lang: 'en' });
    await s.api('PUT', `/catalog/notify/${code}`);
    await a.open(`/staff/data/${code}`);
    await a.sees(/asked to be told when it opens/);
    // Over a slow line what is read again comes late. Whoever presses on at once must not be told that a colleague was quicker.
    await a.page.route(`**/api/data/countries/${code}`, async (route) => {
      if (route.request().method() === 'GET') await new Promise((ok) => setTimeout(ok, 1200));
      await route.continue().catch(() => {}); // the walk has gone on, and the line is quick again
    });
    await a.press('Open the country');
    await dialog(a).getByText(`Open ${name}?`).waitFor();
    await dialog(a).getByText(/^None of its institutions is published yet.*who asked/).waitFor();
    await button(dialog(a), 'Open the country').click();
    await a.sees(`${name} is open`);
    await a.press('Hide');
    await button(dialog(a), 'Hide').click();
    await a.sees(`${name} is hidden`);
    await a.page.unroute(`**/api/data/countries/${code}`);
    await a.api('DELETE', `/data/institutions/${id}`);

    // Another name for it holds wherever the desk speaks of it.
    const full = `Republic of ${name}`;
    if (t.size === 'phone' || t.size === 'small') await a.press('More actions');
    await a.press('Edit');
    await dialog(a).getByLabel('Name in English').fill(full);
    await button(dialog(a), 'Save').click();
    await a.page.getByRole('heading', { name: full, level: 1 }).waitFor();
    await a.open(`/staff/data/log?country=${code}`);
    await a.page.getByRole('main').getByRole('link', { name: full, exact: true }).first().waitFor();
    const { country } = await a.api('GET', `/data/countries/${code}`);
    await a.api('PATCH', `/data/countries/${code}`, { was: country.updated_at, name_en: name });
  },

  'what our staff have compared waits for an administrator, who publishes it': async (t) => {
    const a = await t.member('admin', 'en');
    const file = university();
    const id = await enters(a.api, file, { publish: false });
    const m = await t.member('staff', 'en');
    await m.open('/staff/data');
    await m.sees('Countries');
    t.check(!(await m.page.getByText(/ready to be published/).count()), 'staff cannot publish it');
    // The day of an administrator begins on another page: it says so as well.
    await a.open('/staff');
    await a.press(/\d institutions? (is|are) ready to be published/);
    await a.at(/^\/staff\/data\/[A-Z]{2}\?show=ready$/);
    // Others may be ready too, in another country.
    await pretend(a, '/data', (d) => ({ ...d, countries: d.countries.map((c) => (c.code === 'IT' ? c : { ...c, ready: 0 })) }));
    await a.open('/staff/data');
    await a.press(/ready to be published/);
    await a.at(/^\/staff\/data\/IT\?show=ready$/);
    await a.page.getByRole('main').getByRole('link', { name: file.name }).first().click();
    await a.at(new RegExp(`^/staff/data/u/${id}`));
    await a.press('Publish');
    await button(dialog(a), 'Publish').click();
    await dialog(a).waitFor({ state: 'detached' });
    await a.page.getByText('Published', { exact: true }).first().waitFor(); // «Not published» stands there before
    await a.open('/staff/data/IT?show=ready');
    await a.sees('Italy');
    t.check(!(await a.page.getByText(file.name).count()), 'it is published and still waits');

    // An official list cannot name fewer than we have.
    await pretend(a, '/data/countries/IT', (d) => ({ ...d, country: { ...d.country, institutions: 9, list: { name: 'DEMO register', url: 'https://demo-register.example/list', count: 3, at: '2026-01-10' } } }));
    await a.open('/staff/data/IT');
    await a.sees('More are entered than the list has. Check the number on the list.');
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'what is new waits by institution and page, and leads to the page it is compared with': async (t) => {
    const m = await t.member('staff', 'en');
    const file = university();
    const { id } = await m.api('POST', '/data/import', { file, by: 'ai' });
    await m.open('/staff/data/queue');
    await m.page.getByLabel('Country', { exact: true }).selectOption('IT');
    await m.at(/country=IT/);
    await m.sees(file.name);
    const group = () => m.page.locator('tbody, section').filter({ has: m.page.getByRole('link', { name: file.name, exact: true }) }).last();
    t.check((await group().getByRole('link').count()) === 3, 'its name and its two pages');
    await group().getByRole('link', { name: /^Call for applications 2027\/28/ }).click();
    await m.at(new RegExp(`^/staff/data/u/${id}\\?.*source=\\d+`));
    await m.page.getByRole('heading', { name: file.name }).first().waitFor();

    // What is confirmed waits no longer; the other page still does.
    const d = await m.api('GET', `/data/institutions/${id}`);
    const call = d.sources.find((x) => x.title.startsWith('Call'));
    const mine = [...d.accreditations, ...d.programs.flatMap((p) => [p, ...p.facts])].filter((x) => x.source_id === call.id);
    await m.api('POST', `/data/sources/${call.id}/open`);
    await m.api('POST', '/data/confirm', { facts: mine.map((x) => ({ table: x.table, id: x.id, was: x.updated_at })) });
    await m.open('/staff/data/queue?country=IT');
    await group().getByRole('link', { name: /^DEMO register/ }).waitFor();
    t.check((await group().getByRole('link').count()) === 2, 'a page without drafts still waits');
    await (await t.member('admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'a report is answered beside the facts it is about, and the student reads the answer': async (t) => {
    const a = await t.member('admin', 'en');
    const file = university();
    const id = await enters(a.api, file);
    const [s, g] = [await t.student({ name: 'Zilola Yusupova', lang: 'en' }), await t.guest('en')];
    const said = `The fee on the page is 200 euros a year (walk ${Date.now()})`;
    await s.api('POST', '/catalog/reports', { university: file.slug, program: 'master-data', part: 'price', text: said });
    await g.api('POST', '/catalog/reports', { university: file.slug, program: '', part: 'link', text: 'The site does not open.' });

    const m = await t.member('staff', 'en');
    await m.open('/staff/data/reports');
    const place = region(m, file.name);
    // The longest waiting come first.
    while (!(await place.count())) await m.press(/^Show \d+\smore$/);
    await place.getByText(said).waitFor();
    await place.getByText('Zilola Yusupova').first().waitFor();
    await place.locator('.da-card').filter({ hasText: /156/ }).first().waitFor();
    const one = place.locator('article').filter({ hasText: said });
    // Who is right only the page itself can tell.
    await one.getByRole('link', { name: /^Open the page: Call for applications/ }).waitFor();
    await button(one, 'Send the answer').click();
    await one.getByText('Choose one.').waitFor();
    await one.getByText('We have corrected it', { exact: true }).click();
    await one.getByLabel('Answer', { exact: true }).fill('Thank you. The page says 200 euros now, and so do we.');
    await button(one, 'Send the answer').click();
    await one.waitFor({ state: 'detached' });
    const other = place.locator('article').filter({ hasText: 'The site does not open.' });
    await other.getByText('It is right as it stands', { exact: true }).click();
    await other.getByLabel('Note for our staff').fill('It opens again.');
    await button(other, 'Close the report').click();
    await place.waitFor({ state: 'detached' });

    await m.press(/^Answered/);
    await m.at(/show=done/);
    const answered = m.page.locator('.dl-answered > li').filter({ hasText: said });
    await answered.getByText('Corrected').waitFor();
    await answered.getByText('Price, Data and Management', { exact: true }).waitFor(); // by its name, not by its code
    await answered.getByText('Thank you. The page says 200 euros now, and so do we.').waitFor();
    await s.open('/notifications');
    await s.sees('Thank you. The page says 200 euros now, and so do we.');
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'the log says who did what with an institution, and what stood there before': async (t) => {
    const [a, m] = [await t.member('admin', 'en'), await t.member('staff', 'en')];
    const file = university();
    const id = await enters(m.api, file, { publish: false });
    await a.api('POST', `/data/institutions/${id}/state`, { state: 'published' });
    const { updated_at: was } = await m.api('GET', `/data/institutions/${id}`);
    await m.api('PATCH', `/data/institutions/${id}`, { was, city: 'Newtown' });

    await m.open('/staff/data');
    await m.press('Change history');
    await m.at('/staff/data/log');
    await m.page.getByLabel('Country', { exact: true }).selectOption('IT');
    await m.page.getByLabel('Institution', { exact: true }).selectOption(String(id));
    await m.at(new RegExp(`institution=${id}`));
    await m.sees('Published the institution');
    const line = (what) => m.page.locator('.dl-log > li').filter({ hasText: what }).first();
    const changed = line('Corrected the general part of the institution');
    await changed.getByText('What changed').click();
    const change = (await changed.locator('.da-changes').innerText()).replace(/\s+/g, ' ');
    t.check(/City.*Valfiorita.*Newtown/.test(change), `the city before and after: ${change}`);
    await m.sees(/^Entered from a file: \d+\snew, 0\schanged/);
    await m.sees('Written by AI');
    await m.sees(/^Confirmed \d+\sfacts/);
    const many = line(/Confirmed \d+\sfacts/);
    t.check(!/master-data|bachelor-economia/.test(await m.page.locator('.dl-log').innerText()), 'a programme is called by its code');
    await many.getByText('One by one').click();
    await t.until(async () => (await many.locator('li').filter({ visible: true }).count()) > 5, 'what was confirmed is not named');
    // Everybody by name.
    const people = new Set(await m.page.locator('.dl-log > li > b').allInnerTexts());
    t.check(people.size === 2, `an administrator and a member of staff have worked on it: ${[...people]}`);
    await a.api('DELETE', `/data/institutions/${id}`);

    // It is gone with its programmes: one deed, told by the name it had.
    await m.open('/staff/data/log');
    await m.page.locator('.dl-log > li').filter({ hasText: `Deleted the institution ${file.name}` }).filter({ hasText: /with its \d+\sprogrammes/i }).first().waitFor();

    // Older ones come when they are asked for.
    const count = () => m.page.locator('.dl-log > li').count();
    const first = await count();
    const { more } = await m.api('GET', '/data/log');
    if (more) {
      await m.press('Show older ones');
      await m.page.waitForFunction((n) => document.querySelectorAll('.dl-log > li').length > n, first);
    }
  },

  'a wish becomes an institution, and the student reads that it is there': async (t) => {
    const s = await t.student({ lang: 'en' });
    const name = `DEMO ${word()} Politecnico`;
    await s.api('POST', '/requests', { name: name.toLowerCase(), country: 'IT', note: 'Is there anything about design?' });
    await s.api('POST', '/requests', { name, country: 'IT' });
    const m = await t.member('staff', 'en');
    await m.open('/staff/requests');
    const wish = m.page.locator('.dl-wish', { hasText: name });
    await wish.getByText('Is there anything about design?').waitFor();
    await button(wish, `Add to the catalog: ${name}`).click();
    const sheet = dialog(m);
    t.check((await sheet.getByLabel('Name', { exact: true }).inputValue()) === name, 'the name is not filled in');
    t.check((await sheet.getByLabel('Country', { exact: true }).inputValue()) === 'IT', 'the country is not chosen');
    await sheet.getByLabel('City', { exact: true }).fill('Demoville');
    await sheet.getByLabel('Website').fill('https://demo-politecnico.example/');
    await button(sheet, 'Add an institution').click();
    await m.at(/^\/staff\/data\/u\/\d+$/);
    const id = Number(m.page.url().split('/').at(-1));

    // Entered is not yet to be seen: nobody is told so.
    await m.open('/staff/requests');
    await wish.getByText('Entered, students do not see it yet').waitFor();
    await button(wish, `Answer: ${name}`).click();
    await dialog(m).getByText('It is on the list now', { exact: true }).click();
    await dialog(m).getByText(`${name} is entered, but students do not see it yet.`).waitFor();
    await m.page.keyboard.press('Escape');
    await dialog(m).waitFor({ state: 'detached' });
    await wish.getByRole('link', { name: `Open its page: ${name}` }).click();
    await m.at(`/staff/data/u/${id}`);

    const a = await t.member('admin', 'en');
    const { place } = await a.api('GET', `/data/institutions/${id}`);
    await enters(a.api, university(name, place.slug));
    await m.open('/staff/requests');
    await wish.getByText('It is on the list now').waitFor();
    await button(wish, `Answer: ${name}`).click();
    const answer = dialog(m);
    await answer.getByText(name, { exact: true }).waitFor();
    t.check((await answer.getByLabel('Answer to the student').inputValue()).startsWith(`${name} is on the list now.`), 'the answer should be ready');
    await button(answer, 'Send to 1 student').click();
    await m.sees('The answer is sent');
    await wish.waitFor({ state: 'detached' });
    await s.open('/requests');
    await s.sees(/is on the list now\. Open its page/);
    await s.open('/notifications');
    await s.sees(/is on the list now\. Open its page/);
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'two who ask for the same get one answer, each in their own language, with the reason why not': async (t) => {
    t.allow(/^40[49] POST \/api\/staff\/requests/); // one was taken back meanwhile, another answered by a colleague
    const name = word();
    const [s, other] = [await t.student({ name: 'Zilola Yusupova' }), await t.student({ name: 'Bekzod Rahimov', lang: 'ru' })];
    await s.api('POST', '/requests', { name: `${name} University`, country: 'PL' });
    await other.api('POST', '/requests', { name: `${name.toLowerCase()} universiteti`, note: 'Grant bormi?' });
    const { id: again } = await other.api('POST', '/requests', { name, note: 'Javobni kutyapman.' });
    const m = await t.member('staff');
    await m.open('/staff/requests');
    const wish = m.page.locator('.dl-wish', { hasText: name });
    await wish.getByText('2 ta talaba so‘ragan').waitFor(); // three requests, one has asked twice
    await button(wish, /^Javob berish/).click();
    const sheet = dialog(m);
    const send = () => button(sheet, '2 ta talabaga yuborish').click();
    await send();
    await m.sees('Ikkala javobdan birini tanlang.');
    await t.until(async () => await m.page.evaluate(() => document.activeElement.matches('input[type=radio]')), 'the cursor should be where something is missing');
    await sheet.getByText('Qo‘sha olmaymiz', { exact: true }).click();
    await send();
    await m.sees('Javob yozing yoki tayyor javobni bosing.');
    await button(sheet, /chet ellik talabalar uchun qabul topmadik/).click();
    await sheet.getByText('Har bir talabaga bildirishnoma bo‘lib, o‘z tilida boradi.').waitFor();
    await m.ctx.setOffline(true);
    await send();
    await sheet.getByText(/^Internetga ulanib bo‘lmadi/).waitFor();
    await m.ctx.setOffline(false);
    await other.api('DELETE', `/requests/${again}`);
    await send();
    await m.sees('Javob yuborildi');
    await m.sees('1 ta so‘rov javobsiz qoldi: talaba uni qaytarib olgan.');
    await wish.waitFor({ state: 'detached' });
    for (const [p, words] of [[s, /chet ellik talabalar uchun qabul topmadik/], [other, /приёма иностранных студентов/]]) {
      const { requests: [r] } = await p.api('GET', '/requests');
      t.check(r.status === 'declined' && words.test(r.answer) && !('student' in r), JSON.stringify(r));
    }

    // One student's own page: the answer is changed by hand, and nothing typed gets lost.
    const { user } = await s.api('GET', '/auth/state');
    await m.open(`/staff/requests?student=${user.id}`);
    await m.sees('Faqat Zilola Yusupova so‘rovlari');
    await m.sees(/qabul topmadik/); // there is no open one: the answered are shown
    await m.press(/^Javobni o‘zgartirish/);
    const text = sheet.getByLabel('Talabaga javob');
    await text.fill('Endi topdik, tez orada yozamiz.');
    await m.page.keyboard.press('Escape');
    await m.sees('Saqlanmagan o‘zgarishlar bor');
    await button(dialog(m), 'Qolish').click();
    await button(sheet, 'Javobni yuborish').click();
    await m.sees('Endi topdik, tez orada yozamiz.');

    // The next time a colleague is quicker: that answer stays.
    await m.press(/^Javobni o‘zgartirish/);
    await text.fill('Hali topmadik.');
    const { requests: [r] } = await s.api('GET', '/requests');
    await m.api('POST', `/staff/requests/${r.id}`, { status: 'declined', answer: 'Qabul martda ochiladi.' });
    await button(sheet, 'Javobni yuborish').click();
    await m.sees('1 ta so‘rovga hamkasbingiz javob berib bo‘lgan. Uning javobi qoldi.');
    await m.sees('Qabul martda ochiladi.');
    await m.press('Hammanikini ko‘rish');
    await m.at('/staff/requests');
  },

  'an institution of a country we do not have: an administrator adds the country first': async (t) => {
    const s = await t.student({ lang: 'en' });
    const name = `DEMO ${word()} Haskoli`;
    const { id } = await s.api('POST', '/requests', { name, country: 'IS' });
    const m = await t.member('staff', 'en');
    await m.open('/staff/requests');
    const mine = m.page.locator('.dl-wish', { hasText: name });
    await mine.getByText('This country is not in the catalog yet. An administrator adds the countries.').waitFor();
    t.check(!(await mine.getByRole('button', { name: /^Add to the catalog/ }).count()), 'it cannot be entered without its country');
    const a = await t.member('admin', 'en');
    await a.open('/staff/requests');
    await a.page.locator('.dl-wish', { hasText: name }).getByRole('link', { name: 'Add a country' }).click();
    await a.at('/staff/data');
    await dialog(a).getByText('Add a country').first().waitFor();
    t.check((await dialog(a).getByLabel('Name in English').inputValue()) === 'Iceland', 'the country they asked for should be chosen');
    t.check((await dialog(a).getByLabel('Name in Uzbek').inputValue()) === 'Islandiya', 'a browser knows no Uzbek names: we do');
    await a.page.keyboard.press('Escape');
    await dialog(a).waitFor({ state: 'detached' });
    await s.api('DELETE', `/requests/${id}`);
    // No code of a country in the address: nothing to add, and the page is there as ever.
    await a.open('/staff/data?add=constructor');
    await a.press('Add a country');
    await dialog(a).waitFor();
  },

  'a catalog with nothing in it says what to do first, and a list that does not load can be asked for again': async (t) => {
    const a = await t.member('admin', 'en');
    await pretend(a, '/data', (d) => ({ countries: d.countries.map((c) => ({ ...c, ...NOTHING })), queue: { drafts: 0, old: 0, reports: 0 } }));
    await pretend(a, '/data/queue', () => ({ groups: [] }));
    await pretend(a, '/data/reports', () => ({ reports: [], more: false }));
    await pretend(a, '/data/log', () => ({ lines: [], more: false }));
    await pretend(a, '/staff/requests', () => ({ requests: [], more: false }));
    await a.open('/staff/data');
    await a.sees('0 institutions entered');
    await a.sees('No programme is entered yet');
    for (const [path, words] of [
      ['/staff/data/queue', 'Nothing new to compare'], ['/staff/data/queue?kind=old', 'Nothing is outdated'], ['/staff/data/reports', 'Every report is answered'], ['/staff/data/reports?show=done', 'No report has been answered yet'],
      ['/staff/data/log', 'Nothing here yet'], ['/staff/requests', 'No requests are waiting'], ['/staff/requests?show=answered', 'No request has been answered yet'],
    ]) {
      await a.open(path);
      await a.sees(words);
    }

    t.allow(/500 GET/);
    const m = await t.member('staff', 'en');
    for (const [path, api] of [['/staff/data', '/data'], ['/staff/data/queue', '/data/queue'], ['/staff/data/reports', '/data/reports'], ['/staff/data/log', '/data/log'], ['/staff/data/IT', '/data/countries/IT'], ['/staff/requests', '/data']]) {
      const at = (url) => url.pathname === `/api${api}`;
      await m.page.route(at, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server"}' }));
      await m.open(path);
      await button(m.page, 'Try again').waitFor();
      await m.page.unroute(at);
      await button(m.page, 'Try again').click();
      await button(m.page, 'Try again').waitFor({ state: 'detached' });
    }
  },
};
