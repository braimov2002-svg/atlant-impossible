import { pdf, sends } from '../../scripts/people.mjs';

// Whatever the day is and whichever intakes are open, one of these begins an application.
const APPLY = /^(Shu universitetga topshirish|Ariza boshlash)$/;
const CAN = /^\d+\sta universitetdan \d+\stasiga topshira olasiz$/;
const EN = { level: 'bachelor', countries: [], fields: [], teach: ['en'], budget: null, term: '' };

const top = async (locator) => (await locator.first().boundingBox()).y;
const programs = async (p) => (await p.api('GET', '/catalog')).universities.flatMap((u) => u.programs.map((of) => ({ u, of, path: `/u/${u.slug}?p=${of.code}` })));
const signUp = async (t, p) => {
  await p.at('/register');
  await p.type('Ism va familiya', 'Dilnoza Yusupova');
  await p.type('Email', `u${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await p.type('Parol', t.PASSWORD);
  await p.page.getByRole('checkbox').check();
  await p.press('Ro‘yxatdan o‘tish');
};

export default {
  'one press opens an application, and only one': async (t) => {
    const s = await t.student({ profile: { goals: EN } });
    await s.open('/u/woosong');
    await s.press(APPLY);
    await s.at(/^\/apps\/\d+$/);
    const made = new URL(s.page.url()).pathname;
    await s.page.goBack();
    await s.at('/u/woosong');
    await s.press('Arizani ochish');
    await s.at(made);
    const { applications } = await s.api('GET', '/applications');
    t.check(applications.length === 1 && applications[0].program.code === 'bachelor-en', `applications: ${JSON.stringify(applications.map((a) => a.program.code))}`);
  },

  'without a connection an application waits; pressed twice, it is sent once': async (t) => {
    const s = await t.student({ profile: true });
    const [place] = t.openPlaces((await s.api('GET', '/catalog')).universities);
    await s.open(`/u/${place.slug}?p=${place.program_code}`);
    await s.ctx.setOffline(true);
    await s.press(APPLY);
    await s.page.getByRole('alert').filter({ hasText: 'Internetga ulanib bo‘lmadi' }).waitFor();
    await s.ctx.setOffline(false);
    await s.page.getByRole('button', { name: APPLY }).dblclick();
    await s.at(/^\/apps\/\d+$/);
    const { applications } = await s.api('GET', '/applications');
    t.check(applications.length === 1, `${applications.length} applications from two presses`);
  },

  'a visitor answers four questions, chooses a programme and signs up without losing either': async (t) => {
    const g = await t.guest();
    await g.open('/study');
    await g.sees('Qaysi universitetga topshira olasiz?');
    await g.press('Javob berish');
    // The filter column behind the sheet has the same words.
    await g.page.getByRole('dialog').getByText('Bakalavr', { exact: true }).click();
    await g.press('Ha, tugatganman');
    await g.type('O‘rtacha baho', '46');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('ielts');
    await g.page.getByLabel('Ballingiz').selectOption('6.5');
    // A mark that cannot be is said at once and counts as no answer.
    await g.sees('Yana 1 ta savol qoldi');
    await g.type('O‘rtacha baho', '4.6');
    await g.sees(/^\d+\sta universitetga topshira olasiz$/);
    await g.press('Ro‘yxatni ko‘rish');
    await g.sees(CAN);
    await g.page.reload();
    await g.ready();
    await g.sees(/IELTS\s6\.5/);

    await g.type('Universitet nomi yoki shahar', 'woosong');
    await g.press('Woosong University');
    await g.at(/^\/u\/woosong/);
    await g.press(/^Bakalavr, koreys tilida/);
    await g.at(/p=bachelor-ko/);
    await g.press(APPLY);
    await signUp(t, g);
    await g.at(/^\/u\/woosong\?p=bachelor-ko/);
    // The answers have moved into the profile once there is something to press.
    await g.page.getByRole('button', { name: APPLY }).waitFor();
    const told = await g.api('GET', '/profile');
    t.check(told.profile.certs[0]?.score === 6.5 && told.profile.school.grade === 4.6, `the profile has ${JSON.stringify(told.profile.certs)}`);
    await g.press(APPLY);
    await g.at(/^\/apps\/\d+$/);
    const { applications } = await g.api('GET', '/applications');
    t.check(applications[0].program.code === 'bachelor-ko', `applied for ${applications[0].program.code}`);
  },

  'a visitor opens one university from a link and gets the answer right there': async (t) => {
    const g = await t.guest();
    await g.open('/u/woosong?p=bachelor-en');
    await g.sees('Shu universitetga topshira olasizmi?');
    await g.press('Javob berish');
    await g.press('Ha, tugatganman');
    await g.type('O‘rtacha baho', '4.6');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('none');
    await g.press('Natijani ko‘rish');
    await g.sees('IELTS 5.5 kerak');
    await g.press('Javoblarni o‘zgartirish');
    await g.page.getByLabel('Til sertifikatingiz').selectOption('ielts');
    await g.page.getByLabel('Ballingiz').selectOption('7');
    await g.press('Natijani ko‘rish');
    await g.sees(/talablarga .*javob berasiz$|^Sizga mos, lekin/);
  },

  'an application begun on another device is opened, not begun again': async (t) => {
    t.allow(/^409 POST \/api\/applications/);
    const s = await t.student({ profile: true });
    const [place] = t.openPlaces((await s.api('GET', '/catalog')).universities);
    // The app asks now and then whether anything has changed. Left without an answer, the page goes on offering to begin.
    await s.page.route(/\/api\/pulse$/, () => {});
    await s.open(`/u/${place.slug}?p=${place.program_code}`);
    await s.page.getByRole('button', { name: APPLY }).waitFor();
    const { id } = await t.application(s);
    await s.press(APPLY);
    await s.at(`/apps/${id}`);
    await s.page.unroute(/\/api\/pulse$/);

    // Opened again over a slow connection the button is right from the first moment: it is asked for with the rest, not after it.
    await s.page.addInitScript(() => {
      window.shown = [];
      new MutationObserver(() => {
        const now = document.querySelector('.pl-panel') && [...document.querySelectorAll('.pl-panel .btn, .pl-dock .btn')].map((e) => e.textContent).join();
        if (now && now !== window.shown.at(-1)) window.shown.push(now);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await s.page.route(/\/api\/(applications|documents)$/, async (r) => { await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });
    await s.open(`/u/${place.slug}?p=${place.program_code}`);
    await s.sees('Arizani ochish');
    const shown = await s.page.evaluate(() => window.shown);
    t.check(shown.length === 1, `the button said ${shown.join(', then ')}`);
    await s.page.unrouteAll({ behavior: 'ignoreErrors' });
  },

  'one university: the answer first, free is free, a closed round has no dates to wait for': async (t) => {
    const s = await t.student({ profile: true });
    const all = await programs(s);
    await s.open('/u/woosong');
    const [answer, about, head] = [await top(s.page.locator('.pl-panel')), await top(s.page.getByRole('link', { name: 'Universitet sayti' })), await top(s.page.locator('.pl-head'))];
    t.check(t.phone ? head < answer && answer < about : Math.abs(answer - head) < 24, `head ${head}, answer ${answer}, about ${about}`);
    // Read aloud and with the keyboard it comes first too, though it stands in the column on the right.
    const early = await s.page.evaluate(() => !!(document.querySelector('.pl-panel').compareDocumentPosition(document.querySelector('.prose a')) & Node.DOCUMENT_POSITION_FOLLOWING));
    t.check(early, 'the answer is read after the text about the university');

    const free = all.find(({ of }) => of.tuition?.max === 0);
    await s.open(free.path);
    await s.sees('O‘qish bepul');
    await s.seesNot(/\b0\sUSD/);

    // One whose last round is over, and none after it has been announced.
    const today = new Date().toISOString().slice(0, 10);
    const over = all.find(({ of }) => of.intakes.length && of.intakes.every((i) => i.close && !i.soft && i.close < today));
    if (!over) return;
    await s.open(over.path);
    await s.sees('Keyingi qabul sanalari hali aniqlanmagan.');
    t.check(!(await s.page.locator('.pl-two .steps').count()), 'a line of dates for a round that is over');
  },

  'the last day of a round is called that, and on the day after it the round is gone': async (t) => {
    const s = await t.student({ profile: true });
    const today = new Date().toISOString().slice(0, 10);
    const all = (await programs(s)).flatMap((x) => x.of.intakes.map((i) => ({ ...x, i })));
    const found = all.find(({ i }) => i.sure && !i.soft && i.close > today && (!i.open || i.open <= today));
    if (!found) return;
    const { path, of, i } = found;
    // Only the browser's clock is moved: noon in Tashkent, so many days from the closing day.
    const on = async (days) => {
      await s.page.clock.setFixedTime(new Date(Date.parse(`${i.close}T07:00:00Z`) + days * 864e5));
      await s.open(`${path}&t=${i.term}`);
      // The answer, and the line of the chosen programme.
      return Promise.all(['.pl-panel', '.pl-way-row.one, .pl-way-row:has(:checked)'].map((x) => s.page.locator(x).innerText()));
    };
    for (const [days, words] of [[-1, /ertaga\soxirgi\skun/], [0, /bugun\soxirgi\skun/]]) {
      const said = await on(days);
      t.check(said.every((x) => words.test(x)), `${days}: ${said.join(' | ')}`);
    }
    await s.press(APPLY);
    await s.at(/^\/apps\/\d+$/);
    const { applications } = await s.api('GET', '/applications');
    t.check(applications[0].program.code === of.code && applications[0].term === i.term, `applied for ${applications[0].program.code}, ${applications[0].term}`);
    const after = await on(1);
    t.check(!after.some((x) => /oxirgi\skun/.test(x)), `the day after: ${after.join(' | ')}`);
  },

  'a certificate in the wrong language or with too low a score is not among the papers that are ready': async (t) => {
    const s = await t.student({ profile: true });
    const ready = async (code) => {
      await s.open(`/u/woosong?p=${code}`);
      return (await s.page.getByText(/ta hujjatdan \d+\stasi tayyor$/).textContent()).match(/dan (\d+)/)[1];
    };
    t.check((await ready('bachelor-en')) === '0', 'something is ready before anything was sent');
    await s.seesNot('Yuklash kerak');
    await sends(s.api, { type: 'language_cert', about: 'ielts', file: pdf('IELTS', 'MALIKA KARIMOVA') });
    t.check((await ready('bachelor-en')) === '1', 'the certificate does not count');
    await s.sees('Yuklash kerak');
    t.check((await ready('bachelor-ko')) === '0', 'IELTS counts where Korean is asked for');
    await s.api('PATCH', '/profile', { certs: [{ test: 'ielts', score: 4.5, date: '2026-10-10', number: '26UZ001234' }] });
    t.check((await ready('bachelor-en')) === '0', 'IELTS 4.5 counts where 5.5 is asked for');
  },

  'too little known: the page asks for it, and an address that is no university says so': async (t) => {
    const s = await t.student();
    // The list is read a second time first; while that fails, nobody can say there is no such university.
    let read = 0;
    await s.page.route('**/api/catalog*', (r) => (++read === 2 ? r.abort() : r.continue()));
    // As soon as the server answers anything again, the page reads it by itself: here a person is quicker.
    await s.page.route(/\/api\/pulse$/, () => {});
    await s.open('/u/no-such-university');
    await s.press('Qayta urinish');
    await s.sees('Bu universitet ro‘yxatda yo‘q');
    await s.press('Hamma universitetlarni ko‘rish');
    await s.at('/study');
    await s.sees('O‘rtacha baho va til sertifikatingizni yozing');
    await s.press('O‘qish joyi va bahoni yozish');
    await s.at('/profile/study');
  },

  'our staff read the same pages without an answer for a student': async (t) => {
    const p = await t.member('staff');
    await p.open('/u/woosong');
    await p.sees('Talablar');
    await p.seesNot(APPLY);
    await p.seesNot('talabga javob berasiz');
  },
};
