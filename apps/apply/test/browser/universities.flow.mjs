import { readFileSync } from 'node:fs';

/** A word nobody else uses: the demo fills up with universities and requests. */
const word = () => `Q${Array.from({ length: 8 }, () => 'abdeiklmnorstuz'[Math.floor(Math.random() * 15)]).join('')}`;
const day = (n) => new Date(Date.now() + (n * 24 + 5) * 3_600_000).toISOString().slice(0, 10);
/** In Latvia, because the other walks apply to Korea and must not meet it. */
const university = (x = {}) => {
  const name = `${word()} Institute`;
  const slug = name.split(' ')[0].toLowerCase();
  return {
    slug, name, country: 'LV', city: 'Ventspils', kind: 'private', website: `https://${slug}.example.edu`, aliases: [], qs_rank: null, about: { uz: 'Ventspils shahridagi xususiy institut.' }, accept: { high: false },
    sources: [{ url: `https://${slug}.example.edu/guide`, title: 'Admission Guide', official: true }], checked_at: day(0),
    programs: [{
      code: 'bachelor-en', level: 'bachelor', name: { uz: 'Bakalavr, ingliz tilida' }, teach: ['en'], fields: ['it'], tuition: { min: 3000, max: 4000, currency: 'EUR', per: 'year' }, tests: [], tests_required: null,
      docs: [{ type: 'passport', required: true }], intakes: [{ term: day(240).slice(0, 7), open: day(-10), close: day(60), sure: true }], method: 'portal', interview: '', confidence: 'official',
    }],
    ...x,
  };
};
const add = async (a, x) => {
  const data = university(x);
  const { id } = await a.api('POST', '/admin/universities', { data });
  return { id, data, name: data.name, slug: data.slug, file: `/admin/universities/${id}`, path: `/staff/catalog/${id}` };
};
const read = async (a, u) => (await a.api('GET', u.file)).data;
const listed = async (p, u) => (await p.api('GET', '/catalog')).universities.some((x) => x.slug === u.slug);

/** What lies on top of the page, and the answer to its question: the page behind it may have a button of the same name. */
const sheet = (p) => p.page.getByRole('dialog').last();
const yes = (p, label) => sheet(p).getByRole('button', { name: label, exact: true }).click();
const menu = async (p, name, item) => {
  await p.page.getByRole('button', { name, exact: true }).click();
  await p.page.getByRole('menuitem', { name: item, exact: true }).click();
};
/** The parts of the form stand beside it on a computer, on a phone behind the button above it. */
const part = async (t, p, name) => {
  if (t.phone) await p.page.locator('.un-strip h2 button').click();
  await p.page.getByRole('navigation', { name: 'Bo‘limlar' }).getByRole('button', { name }).click();
};
/** The field at this place in the document: many have the same label. */
const at = (p, path, kind = 'input') => p.page.locator(`[data-at="${path}"] ${kind}`);
const amount = async (p, label, value) => {
  const field = p.page.getByLabel(label);
  await field.click();
  await field.fill(String(value));
};
const pickDay = async (p, path, value) => {
  const [y, m, d] = value.split('-').map(Number);
  await at(p, path).first().fill(String(d));
  await at(p, path, 'select').selectOption(String(m));
  await at(p, path).last().fill(String(y));
};
const focus = (p, what) => p.page.waitForFunction((s) => document.activeElement?.matches(s), what);
/** What went wrong is said where one is looking, not somewhere below. */
const says = (p, words) =>
  p.page.waitForFunction((w) => [...document.querySelectorAll('.field-error, .toast')].some((x) => {
    const { top, bottom } = x.getBoundingClientRect();
    return x.innerText.includes(w) && top >= 0 && bottom <= innerHeight;
  }), words);
const NO_ANSWER = 'Internetga ulanib bo‘lmadi.';
/** Once, the server does what it is asked and only its answer does not arrive. */
const loseAnswer = async (p, method) => {
  let left = 1;
  await p.page.route('**/api/**', async (r) => {
    if (r.request().method() !== method || !left--) return r.fallback();
    await r.fetch();
    await r.abort('connectionreset');
  });
};
/** What a new university with a name and a country still needs. */
const fillIn = async (p) => {
  await p.type('Shahar', 'Daugavpils');
  await p.type('Universitet sayti', 'https://example.edu');
  await at(p, 'about.uz', 'textarea').fill('Daugavpils shahridagi universitet.');
  await p.press(/^Keyingi bo‘lim/);
  await p.press('Manba qo‘shish');
  await p.type('Havola', 'https://example.edu/guide');
  await p.type('Sahifa nomi', 'Admission Guide');
  await p.press('Dastur qo‘shish');
  for (const x of ['Bakalavr', 'Ingliz', 'IT va dasturlash']) await p.press(x);
  await p.press(/^Izoh va ma’lumot manbai/);
  await p.press('Rasmiy sahifalardan');
};

export default {
  'new dates and a new price are read over, saved, and students see them at once': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    const s = await t.student();
    await s.open(`/u/${u.slug}`);
    await s.sees(/4\s000\sEUR/);
    await a.open('/staff/catalog');
    await a.type('Universitet nomi yoki shahar', u.name.toUpperCase());
    await a.page.keyboard.press('Enter'); // on a computer to the first one found, on a phone the keyboard goes
    await (t.phone ? a.press(u.name) : a.page.keyboard.press('Enter'));
    await a.at(u.path);
    await part(t, a, /^Bakalavr/);
    await a.press(/^Narxlar/);
    await amount(a, 'Eng ko‘p narxi', 4500);
    await a.press(/^Sanalar/);
    await at(a, 'programs[0].intakes[0]', 'button').first().click();
    await pickDay(a, 'programs[0].intakes[0].close', day(45));
    await a.press('Saqlash');
    await sheet(a).getByText('Nima o‘zgaradi').waitFor();
    const said = await sheet(a).innerText();
    t.check(/4\s000\sEUR[^]*4\s500\sEUR/.test(said) && said.includes('qabul tugashi'), `before saving it says: ${said}`);
    await yes(a, 'Saqlash');
    await a.sees('Saqlandi');
    await a.seesNot('Saqlanmagan o‘zgarishlar bor');
    const [p] = (await read(a, u)).programs;
    t.check(p.tuition.max === 4500 && p.intakes[0].close === day(45), JSON.stringify([p.tuition, p.intakes]));
    await s.page.reload();
    await s.sees(/4\s500\sEUR/);
    await a.api('DELETE', u.file);
  },

  'a mistake is named at its field, and the list of mistakes leads there': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    await a.open(u.path);
    await a.type('Universitet sayti', 'example.edu');
    await a.page.keyboard.press('Tab');
    await a.sees('Havolani to‘liq yozing: https:// bilan boshlanadi.');
    await part(t, a, /^Bakalavr/);
    await a.press(/^Narxlar/);
    await amount(a, 'Eng ko‘p narxi', 2000);
    await a.press(/^Narxlar/);
    await part(t, a, /^Umumiy/);
    await a.press('Saqlash');
    await a.sees('2 ta joyni tuzating');
    await a.press(/Eng ko‘p narx eng kamidan past/);
    await a.at(/part=1$/);
    await focus(a, '[data-at="programs[0].tuition.max"] input');
    await amount(a, 'Eng ko‘p narxi', 5000);
    await a.sees('1 ta joyni tuzating');
    await a.press(/Havolani to‘liq yozing/);
    await focus(a, '[data-at="website"] input');
    await a.type('Universitet sayti', 'https://example.edu');
    await a.type(/^Boshqa yozilishlari/, 'ventspils, вентспилс, vua');

    // What somebody else sends to the university needs a word on who that is.
    await part(t, a, /^Bakalavr/);
    await a.press(/^Kerakli hujjatlar/);
    await a.page.getByLabel('Hujjat turi').selectOption('recommendation');
    await a.press('Hujjat qo‘shish');
    await a.press('Boshqa odam o‘zi yuboradi');
    await a.press(/^Kerakli hujjatlar/);
    await a.press('Saqlash');
    await a.press(/Kim va qanday yuborishini yozing/);
    await focus(a, '[data-at="programs[0].docs[1].note.uz"] textarea');
    await a.page.keyboard.type('Uni o‘qituvchi yuboradi.');
    await a.press('Saqlash');
    await yes(a, 'Saqlash');
    await a.sees('Saqlandi');
    const now = await read(a, u);
    t.check(now.website === 'https://example.edu' && now.programs[0].tuition.max === 5000, JSON.stringify([now.website, now.programs[0].tuition]));
    t.check(now.aliases.join('|') === 'ventspils|вентспилс|vua', JSON.stringify(now.aliases));
    t.check(JSON.stringify(now.programs[0].docs[1]) === '{"type":"recommendation","required":true,"direct":true,"note":{"uz":"Uni o‘qituvchi yuboradi."}}', JSON.stringify(now.programs[0].docs));
    await a.api('DELETE', u.file);
  },

  'nobody leaves unsaved changes by mistake, and a reload opens the same part': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    await a.open(u.path);
    await part(t, a, /^Bakalavr/);
    const type = async () => {
      await a.press(/^Topshirish/);
      await a.type(/^Ariza shaklining havolasi/, 'https://example.edu/form');
      await a.press('Orqaga');
      await a.sees('Chiqib ketsangiz, ular yo‘qoladi.');
    };
    await type();
    await yes(a, 'Qolish');
    await at(a, 'programs[0].apply_url').press('Enter');
    await sheet(a).getByText('Nima o‘zgaradi').waitFor();
    await a.page.keyboard.press('Escape');
    await focus(a, '[data-at="programs[0].apply_url"] input'); // back where one was typing
    t.check((await at(a, 'programs[0].apply_url').inputValue()) === 'https://example.edu/form', 'what was typed is gone');
    await a.page.reload();
    await a.ready();
    await a.sees('Bakalavr, ingliz tilida');
    await a.seesNot('Saqlanmagan o‘zgarishlar bor');
    await type();
    await yes(a, 'Chiqib ketish');
    await a.at('/staff/catalog');
    t.check(!(await read(a, u)).programs[0].apply_url, 'it was saved without being asked for');
    await a.api('DELETE', u.file);
  },

  'what a colleague saved meanwhile is shown and kept': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    await a.open(u.path);
    await a.type('Shahar', 'Riga');
    await part(t, a, /^Manbalar/);
    await a.press('Manba qo‘shish');
    await a.type('Havola', 'https://example.edu/fees');
    await a.type('Sahifa nomi', 'Fees');
    await part(t, a, /^Bakalavr/);
    await a.press(/^Narxlar/);
    await amount(a, 'Eng ko‘p narxi', 4500);
    const theirs = await read(a, u);
    theirs.website = 'https://new.example.edu';
    theirs.sources.push({ url: 'https://example.edu/dates', title: 'Dates', official: true });
    theirs.programs[0].tuition.max = 4200;
    await a.api('PUT', u.file, { data: theirs });
    await a.press('Saqlash');
    await yes(a, 'Saqlash');
    await sheet(a).getByText('Shu orada boshqa xodim ham o‘zgartirgan').waitFor();
    const said = await sheet(a).innerText();
    // Where both have changed the same, both are said, and mine is written.
    t.check(/4\s200\sEUR[^]*Siz ham o‘zgartirgansiz[^]*4\s500\sEUR/.test(said) && said.includes('new.example.edu') && !said.includes('Riga'), `it says: ${said}`);
    await yes(a, 'Ikkalasini saqlash');
    await a.sees('Saqlandi');
    const now = await read(a, u);
    t.check(now.city === 'Riga' && now.website === theirs.website && now.programs[0].tuition.max === 4500, JSON.stringify([now.city, now.website, now.programs[0].tuition]));
    t.check(now.sources.map((x) => x.title).join() === 'Admission Guide,Dates,Fees', JSON.stringify(now.sources));
    await a.api('DELETE', u.file);
  },

  'a programme is copied, moved, and taken out again': async (t) => {
    const a = await t.member('admin');
    const u = await add(a, { name: `${word()} Technische Universität, Fakultät für Mathematik, Informatik und Naturwissenschaften` });
    const codes = async () => (await read(a, u)).programs.map((p) => p.code).join();
    const save = async (says) => {
      await a.press('Saqlash');
      await sheet(a).getByText(says).waitFor();
      await yes(a, 'Saqlash');
      await a.page.getByRole('dialog').waitFor({ state: 'detached' });
    };
    await a.open(`${u.path}?part=1`);
    if (t.phone) {
      // However long the name: the way to the other parts does not vanish behind it.
      await a.page.evaluate(() => window.scrollTo(0, 300));
      await a.page.waitForFunction(() => window.scrollY > 0);
      const [name, strip] = await Promise.all(['.page-head', '.un-strip'].map((x) => a.page.locator(x).boundingBox()));
      t.check(strip.y >= name.y + name.height - 1, `the name covers the parts: ${JSON.stringify([name, strip])}`);
    }
    await menu(a, 'Dastur amallari', 'Nusxasini yaratish');
    await a.at(/part=2$/);
    await at(a, 'programs[1].name.uz').fill('Bakalavr, dizayn');
    await menu(a, 'Dastur amallari', 'Yuqoriga surish');
    await a.at(/part=1$/);
    await save('Yangi dastur qo‘shiladi');
    t.check((await codes()) === 'bachelor-en-2,bachelor-en', await codes());
    await menu(a, 'Dastur amallari', 'Dasturni o‘chirish');
    await sheet(a).getByText('«Bakalavr, dizayn» o‘chirilsinmi?').waitFor();
    await yes(a, 'O‘chirish');
    await save('Dastur o‘chiriladi');
    t.check((await codes()) === 'bachelor-en', await codes());
    await a.api('DELETE', u.file);
  },

  'a university with applications is hidden and shown again, one without is deleted': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    const s = await t.student();
    const { id } = await s.api('POST', '/applications', { university_id: u.id, program_code: 'bachelor-en' });
    await a.open(u.path);
    await menu(a, 'Universitet amallari', 'O‘chirish');
    await a.sees('Buni o‘chirib bo‘lmaydi');
    await yes(a, 'Talabalardan yashirish');
    await a.sees('Talabalardan yashirilgan');
    t.check(!(await listed(s, u)), 'students still see it');
    await a.open('/staff/catalog?show=hidden');
    const tab = await a.page.getByRole('tab', { selected: true }).boundingBox();
    t.check(tab.x >= 0 && tab.x + tab.width <= a.page.viewportSize().width, 'the chosen tab is out of sight');
    await a.press(u.name);
    await a.at(u.path);
    await menu(a, 'Universitet amallari', 'Talabalarga ko‘rsatish');
    await yes(a, 'Talabalarga ko‘rsatish');
    await a.sees('Talabalarga ko‘rinadi');
    t.check(await listed(s, u), 'students do not see it');

    await s.api('DELETE', `/applications/${id}`);
    await a.page.reload();
    await a.ready();
    t.allow(/^404 GET \/api\/admin\/universities/);
    await menu(a, 'Universitet amallari', 'O‘chirish');
    await a.sees(`${u.name} butunlay o‘chirilsinmi?`);
    await yes(a, 'O‘chirish');
    await a.at('/staff/catalog');
    await a.sees('O‘chirildi');
    await a.open(u.path);
    await a.sees('Bunday universitet yo‘q');
    await a.press('Ro‘yxatga qaytish');
    await a.at('/staff/catalog');
  },

  'the numbers are compared with the site and confirmed from the list': async (t) => {
    const a = await t.member('admin');
    const u = await add(a);
    await a.open('/staff/catalog');
    await a.press('Tekshirishni boshlash');
    const first = await sheet(a).getByRole('heading').first().innerText();
    await yes(a, 'Keyinroq');
    await a.page.waitForFunction((was) => [...document.querySelectorAll('dialog h2')].at(-1)?.innerText !== was, first);
    await a.page.keyboard.press('Escape');

    await a.type('Universitet nomi yoki shahar', u.name);
    await a.at(/q=/);
    await a.press(`Tekshirish: ${u.name}`);
    await sheet(a).getByText(/4\s000\sEUR/).waitFor();
    await sheet(a).getByRole('link', { name: /Admission Guide/ }).waitFor();
    await yes(a, 'To‘g‘ri, tekshirdim');
    await a.sees(`${u.name} tekshirilgan deb belgilandi`);
    await a.sees('Xodimimiz tekshirgan');
    await focus(a, '.un-open'); // on with the keyboard from the same line
    t.check((await read(a, u)).checked_by === 'staff', 'nothing was written down');
    await a.press(/^Tasdiqlash kerak/);
    await a.sees('Bunday universitet topilmadi');
    await a.page.reload();
    await a.ready();
    await a.sees('Bunday universitet topilmadi'); // words and filter are still there
    await a.press('Filtrni tozalash');
    await a.seesNot(u.name);
    await a.api('DELETE', u.file);
  },

  'a file adds what is new, leaves alone what was edited here, and names what is wrong': async (t) => {
    const a = await t.member('admin');
    const [fresh, own, wrong] = [university(), await add(a), university({ city: '' })];
    const file = (x) => ({ name: 'catalog.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(x)) });
    const choose = (x) => sheet(a).locator('input[type=file]').setInputFiles(file(x));
    await a.open('/staff/catalog');
    await menu(a, 'Fayl bilan ishlash', 'Fayldan yuklash');
    await choose({ people: 3 });
    await a.sees(/^Bu faylda universitetlar topilmadi/);
    await choose({ universities: [fresh, { ...own.data, city: 'Liepaja' }, wrong] });
    await a.sees('Faylda 3 ta universitet bor');
    await a.sees('1 tasida xato bor, ular yuklanmaydi');
    await sheet(a).getByText('Bu joyni to‘ldiring.').waitFor();
    await yes(a, '2 tasini yuklash');
    await a.sees('Fayl yuklandi');
    const said = (await sheet(a).innerText()).replace(/\s+/g, ' ');
    t.check(said.includes('Qo‘shildi 1') && said.includes('Qo‘lda tahrirlangan, tegilmadi 1') && said.includes(own.name), `it says: ${said}`);
    await yes(a, 'Tayyor');
    t.check((await read(a, own)).city === 'Ventspils', 'the file has overwritten what was edited here');
    await a.type('Universitet nomi yoki shahar', fresh.name);
    await a.press(fresh.name);
    await a.at(/^\/staff\/catalog\/\d+$/);
    const made = { file: `/admin/universities/${a.page.url().split('/').at(-1)}` };
    await a.press('Orqaga');
    await a.at(/^\/staff\/catalog\?q=/);

    const [download] = await Promise.all([a.page.waitForEvent('download'), menu(a, 'Fayl bilan ishlash', 'Faylga saqlash')]);
    const { universities } = JSON.parse(readFileSync(await download.path(), 'utf8'));
    t.check([fresh, own].every((u) => universities.some((x) => x.slug === u.slug)), 'the saved file is not whole');
    for (const u of [own, made]) await a.api('DELETE', u.file);
  },

  'when an answer of the server gets lost, nothing is done twice and nothing is said wrong': async (t) => {
    const a = await t.member('admin');
    const name = `${word()} Kolleji`;
    await a.open(`/staff/catalog/new?name=${encodeURIComponent(name)}&country=LV`);
    await fillIn(a);
    await a.press('Qo‘shish');
    await loseAnswer(a, 'POST');
    await yes(a, 'Qo‘shish');
    await says(a, NO_ANSWER);
    t.allow(/^409 POST \/api\/admin\/universities/);
    await yes(a, 'Qo‘shish');
    await a.at(/^\/staff\/catalog\/\d+$/); // and not «there is one like this already»
    await a.sees(`${name} qo‘shildi`);

    await a.sees('Talabalarga ko‘rinadi');
    await loseAnswer(a, 'PUT');
    await menu(a, 'Universitet amallari', 'Talabalardan yashirish');
    await yes(a, 'Talabalardan yashirish');
    await says(a, NO_ANSWER);
    await a.sees('Talabalardan yashirilgan'); // as it is now, whatever was said

    await loseAnswer(a, 'DELETE');
    t.allow(/^404 (GET|DELETE) \/api\/admin\/universities/);
    for (const last of [false, true]) {
      await menu(a, 'Universitet amallari', 'O‘chirish');
      await yes(a, 'O‘chirish');
      await (last ? a.sees('O‘chirildi') : says(a, NO_ANSWER));
    }
    await a.at('/staff/catalog');
  },

  'a wish becomes a university, and the student reads that it is there': async (t) => {
    const s = await t.student();
    const name = `${word()} Politexnika`;
    await s.api('POST', '/requests', { name, country: 'LV', note: 'IT yo‘nalishi bormi?' });
    const a = await t.member('admin');
    await a.open('/staff/requests');
    await a.page.locator('.un-wish', { hasText: name }).getByRole('link', { name: 'Ro‘yxatga qo‘shish' }).click();
    await a.at(/^\/staff\/catalog\/new\?/);
    t.check((await a.page.getByLabel('Nomi', { exact: true }).inputValue()) === name, 'the name is not filled in');
    await a.press('Qo‘shish');
    await a.sees(/^\d ta joyni tuzating$/);
    await fillIn(a);
    t.check((await at(a, 'programs[0].name.uz').inputValue()) === 'Bakalavr, ingliz tilida', 'the programme has not got its usual name');
    await a.press('Qo‘shish');
    await sheet(a).getByText(`${name} ro‘yxatga qo‘shilsinmi?`).waitFor();
    await yes(a, 'Qo‘shish');

    await a.at(/^\/staff\/requests\?answer=/);
    await sheet(a).getByText(`${name}: javob`).waitFor();
    await yes(a, 'Javobni yuborish');
    await a.sees('Javob yuborildi');
    await a.at('/staff/requests');
    await s.open('/requests');
    await s.sees(/ro‘yxatga qo‘shildi\. Dasturlari, narxi/);
    await s.press('Universitetni ko‘rish');
    await s.at(new RegExp(`^/u/${name.split(' ')[0].toLowerCase()}`));
    const { requests: [r] } = await s.api('GET', '/requests');
    await a.api('DELETE', `/admin/universities/${r.university.id}`);
  },

  'two who ask for the same get one answer, with the reason why not': async (t) => {
    t.allow(/^40[49] POST \/api\/staff\/requests/); // one was taken back meanwhile, another answered by a colleague
    const name = word();
    const [s, other] = [await t.student({ name: 'Zilola Yusupova' }), await t.student({ name: 'Bekzod Rahimov' })];
    await s.api('POST', '/requests', { name: `${name} University`, country: 'PL' });
    await other.api('POST', '/requests', { name: `${name.toLowerCase()} universiteti`, note: 'Grant bormi?' });
    const { id: again } = await other.api('POST', '/requests', { name, note: 'Javobni kutyapman.' });
    const m = await t.member('staff');
    await m.open('/staff/requests');
    const wish = m.page.locator('.un-wish', { hasText: name });
    await wish.getByText('2 ta talaba so‘ragan').waitFor(); // three requests, one has asked twice
    t.check(!(await wish.getByText('Ro‘yxatga qo‘shish').count()), 'only an administrator can add one');
    await wish.getByRole('button', { name: /^Javob berish/ }).click();
    await yes(m, '2 ta talabaga yuborish');
    await m.sees('Qo‘shganimiz yoki qo‘sha olmasligimizni tanlang.');
    await focus(m, 'input[type=radio]');
    await m.press('Qo‘sha olmaymiz');
    await sheet(m).getByRole('button', { name: /chet ellik talabalar uchun qabul topmadik/ }).click();
    const answer = sheet(m).getByLabel('Talabaga javob');
    await answer.fill(`${await answer.inputValue()} Savolingiz bo‘lsa, yozing.`);
    await m.page.keyboard.press('Escape');
    await m.sees('Saqlanmagan o‘zgarishlar bor');
    await yes(m, 'Qolish');
    await m.ctx.setOffline(true);
    await yes(m, '2 ta talabaga yuborish');
    await says(m, NO_ANSWER);
    await m.ctx.setOffline(false);
    await other.api('DELETE', `/requests/${again}`);
    await yes(m, '2 ta talabaga yuborish');
    await m.sees('Javob yuborildi');
    await m.sees('1 ta so‘rov javobsiz qoldi: talaba uni qaytarib olgan.');
    await wish.waitFor({ state: 'detached' });
    for (const p of [s, other]) {
      const { requests: [r] } = await p.api('GET', '/requests');
      t.check(r.status === 'declined' && /qabul topmadik[^]*yozing\.$/.test(r.answer), JSON.stringify(r));
    }
    const { user } = await s.api('GET', '/auth/state');
    await m.open(`/staff/requests?student=${user.id}`);
    await m.sees('Faqat Zilola Yusupova so‘rovlari');
    await m.sees(/Savolingiz bo‘lsa, yozing\.$/); // there is no open one: the answered are shown
    await m.press(/^Javobni o‘zgartirish/);
    await answer.fill('Endi topdik, tez orada yozamiz.');
    await yes(m, 'Javobni yuborish');
    await m.sees('Endi topdik, tez orada yozamiz.');

    // The next time a colleague is quicker: that answer stays.
    await m.press(/^Javobni o‘zgartirish/);
    await answer.fill('Hali topmadik.');
    const { requests: [r] } = await s.api('GET', '/requests');
    await m.api('POST', `/staff/requests/${r.id}`, { status: 'declined', answer: 'Qabul martda ochiladi.' });
    await yes(m, 'Javobni yuborish');
    await m.sees('1 ta so‘rovga hamkasbingiz javob berib bo‘lgan. Uning javobi qoldi.');
    await m.sees('Qabul martda ochiladi.');
    await m.press('Hammanikini ko‘rish');
    await m.at('/staff/requests');
  },
};
