import { monthOf, movedTerm } from '../../scripts/calendar.mjs';
import { pdf, sends } from '../../scripts/people.mjs';

const PLACE = '/u/demo-hangang';
const ENGLISH = `${PLACE}/bachelor-en`;
const KOREAN = `${PLACE}/bachelor-ko`;
const MASTER = `${PLACE}/master-en`;

/** Somebody who has no certificate yet, and one who has not learnt Korean. */
const NO_TEST = { certs: [], no_certs: true, extra: { citizenship: 'UZ', parents: 'same', levels: { ko: 0, en: 3 } } };

/** The institution, changed on its way to this browser: what the sample data has no example of. */
const alter = (p, change, slug = 'demo-hangang') =>
  p.page.route(`**/api/catalog/KR/${slug}`, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    change(json.university);
    await route.fulfill({ response, json });
  });
const programOf = (u, path) => u.programs.find((x) => x.code === path.split('/').at(-1));

/** What stands in one part of the page. */
const part = async (p, id) => {
  await p.unfold(id);
  return p.page.locator(`#${id}`).innerText();
};
const has = async (t, p, id, ...words) => {
  const text = (await part(p, id)).replace(/\u00a0/g, ' ');
  for (const w of words) t.check(w instanceof RegExp ? w.test(text) : text.includes(w), `"${w}" is not in ${id}: ${text.slice(0, 600)}`);
};
const count = (p, css) => p.page.locator(css).filter({ visible: true }).count();
/** The loud ones: there is room for one of them. */
const MAIN = '.pg .btn:not(.soft, .line, .quiet, .danger)';
/** The answer in the panel: "A", "B", "C" or "–". */
const letter = async (p) => (await p.page.locator('.pg-answer .letter').first().innerText()).trim();
const heading = (p, name) => p.page.getByRole('heading', { name, level: 1 }).waitFor();
const tells = (p, told) => p.page.evaluate((x) => localStorage.setItem('apply_guest', JSON.stringify(x)), told);

/** Every proof in it, however deep. */
const proofs = (x) => (x && typeof x === 'object' ? [...('src' in x && 'at' in x ? [x] : []), ...Object.values(x).flatMap(proofs)] : []);

export default {
  'what only a program has compared is never told as checked by a person, and that is said once': async (t) => {
    const words = {
      en: [/checked automatically on \d+/, 'no person has checked', 'was checked automatically on'],
      uz: [/avtomatik tekshirilgan/, 'hali odam tekshirmagan', 'avtomatik tekshirilgan'],
      ru: [/проверено автоматически \d+/, 'человек их ещё не проверял', 'проверены автоматически'],
    };
    for (const [lang, [mark, note, oldest]] of Object.entries(words)) {
      const g = await t.guest(lang);
      await alter(g, (u) => proofs(u).filter((x) => x.at).forEach((x) => (x.auto = true)));
      await g.open(ENGLISH);
      await g.page.locator('.auto-note').waitFor();
      t.check((await g.page.locator('.auto-note').count()) === 1, `${lang}: the sentence stands more than once`);
      t.check((await g.page.locator('.auto-note').innerText()).includes(note), `${lang}: ${await g.page.locator('.auto-note').innerText()}`);
      await has(t, g, 'requirements', mark);
      await has(t, g, 'sources', oldest);
      if (lang === 'en') t.check(!/(?<!automatically )(?:checked on \d)/.test(await part(g, 'requirements')), 'a fact is still told as if a person had checked it');
      await g.open(PLACE);
      await g.page.locator('.auto-note').waitFor();
      t.check((await g.page.locator('.auto-note').count()) === 1, `${lang}: the sentence stands more than once at the university`);
    }
    // Where people have checked it all there is no such sentence.
    const g = await t.guest('en');
    await g.open(ENGLISH);
    await heading(g, "Bachelor's in English");
    t.check(!(await count(g, '.auto-note')), 'the sentence stands where people have checked everything');
  },

  'a guest reads what is asked, answers the questions and finds the verdict on the card': async (t) => {
    const g = await t.guest('en');
    await g.open(ENGLISH);
    await heading(g, "Bachelor's in English");
    await g.sees('Is this programme for you?');
    // The calendar is the same for everybody; all the rest is only told.
    t.check(!(await count(g, '.pg .letter')) && (await count(g, '#requirements .checks > li:not(.plain):not(:has(.inner))')) <= 1, 'a verdict on somebody who has said nothing');
    await has(t, g, 'programme', 'Bachelor\'s', 'English', '4 years', 'DEMO Ministry of Education', 'QS ranking', 'Official register');
    await has(t, g, 'requirements', 'like their parents, are not citizens', 'IELTS 5.5', 'TOEFL iBT 71', /checked on \d+/);
    await has(t, g, 'papers', 'Passport', 'School leaving certificate', 'Its apostille');
    await has(t, g, 'costs', /KRW a semester/, /≈ \$[\d,]+ a year/, 'Application fee', 'Not determined yet:', 'Grants');
    await has(t, g, 'dates', `Studies start: ${monthOf(movedTerm('2027-03'))}`, 'Applications close', `Studies start: ${monthOf(movedTerm('2027-09'))}`, 'Not published yet');
    await has(t, g, 'how', 'You submit it yourself', 'External portal', "An online form on the university's site");
    await has(t, g, 'visa', /set by the country, not by the university/i, 'Proof of language', '20,000,000 KRW');
    await has(t, g, 'sources', /oldest fact on this page was checked on/, 'Admission guide');
    // What the country asks for stands on a page of its own, not of the university: the link says which.
    await has(t, g, 'visa', 'DEMO visa rules');

    await g.press('Answer the questions');
    await g.at('/study/answers');
    await g.ready();
    await g.press(/Uzbekistan/);
    await g.press(/^(Back to the programme|Go back)$/);
    await g.at(ENGLISH);
    await g.ready();
    await g.page.locator('.pg-answer .verdict').waitFor();
    t.check((await letter(g)) === 'C', `with one answer the verdict is ${await letter(g)}`);
    // A question that is still open is answered from here, and the way back is the card.
    await g.press('Answer');
    await g.at(/^\/study\/answers\?q=.*next=%2Fu%2Fdemo-hangang%2Fbachelor-en/);
  },

  'a guest who may apply signs up and is back on the card with all answers': async (t) => {
    const g = await t.guest('en');
    await g.open('/login');
    await tells(g, t.profileOf('KARIMOVA', 'MALIKA'));
    await g.open(ENGLISH);
    await g.sees('You can apply now');
    t.check((await letter(g)) === 'A', 'an IELTS of 6.5 is enough here');
    await g.press('Start an application');
    await g.at(/^\/register\?next=%2Fu%2Fdemo-hangang%2Fbachelor-en$/);
    await g.type('First name and surname', 'Malika Karimova');
    await g.type('Email', `t${Date.now()}-${t.size}@example.com`);
    await g.type('Password', t.PASSWORD);
    await g.page.getByRole('checkbox').check();
    await g.press('Create an account');
    await g.at(ENGLISH);
    await g.sees('You can apply now');
    await g.press('Start an application');
    await g.at(/^\/apps\/\d+$/);
  },

  'a student applies from the card and later finds the application there': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(ENGLISH);
    await s.sees('You can apply now');
    await s.sees(/Open until \d+/);
    t.check((await count(s, MAIN)) === 1, 'there has to be exactly one main button');
    await s.press('Start an application');
    await s.at(/^\/apps\/\d+$/);
    await s.ready();
    const here = new URL(s.page.url()).pathname;
    await s.open(ENGLISH);
    await s.sees('You already have an application here');
    t.check(!(await s.page.getByRole('button', { name: /Start an application/ }).filter({ visible: true }).count()), 'it can be started twice');
    await s.press('Open the application');
    await s.at(here);
    // A draft that was thrown away no longer stands in the way of a new one.
    await s.api('DELETE', here.replace('/apps', '/applications'));
    await s.open(ENGLISH);
    await s.seesNot('You already have an application here');
  },

  'whoever was refused finds that on the card, and may still begin anew': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const place = (await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang');
    const { id } = await s.api('POST', '/applications', { university_id: place.id, program_code: 'bachelor-en' });
    for (const [from, to] of [['draft', 'sent'], ['sent', 'rejected']]) await s.api('POST', `/applications/${id}/mark`, { from, to });
    await s.open(ENGLISH);
    await s.sees('Start an application');
    await s.page.locator('.pg-answer').getByText('Not admitted').waitFor();
    await s.page.locator('.pg-answer').getByRole('link', { name: /^Studies start: / }).click();
    await s.at(`/apps/${id}`);
  },

  'without a connection an application waits; pressed twice, it is begun once': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(ENGLISH);
    await s.sees('You can apply now');
    await s.ctx.setOffline(true);
    await s.press('Start an application');
    await s.page.getByRole('alert').filter({ hasText: 'No connection' }).filter({ visible: true }).first().waitFor();
    await s.ctx.setOffline(false);
    await s.page.getByRole('button', { name: 'Start an application', exact: true }).filter({ visible: true }).first().dblclick();
    await s.at(/^\/apps\/\d+$/);
    const { applications } = await s.api('GET', '/applications');
    t.check(applications.length === 1, `${applications.length} applications from two presses`);
  },

  'an application begun on another device is opened, not begun again': async (t) => {
    t.allow(/^409 POST \/api\/applications/);
    const s = await t.student({ profile: true, lang: 'en' });
    // The app asks now and then whether anything has changed. Left without an answer, the page goes on offering to begin.
    await s.page.route(/\/api\/pulse$/, () => {});
    await s.open(ENGLISH);
    await s.sees('Start an application');
    const place = (await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang');
    const { id } = await s.api('POST', '/applications', { university_id: place.id, program_code: 'bachelor-en' });
    await s.press('Start an application');
    await s.at(`/apps/${id}`);
    await s.page.unroute(/\/api\/pulse$/);

    // Over a slow connection nothing is offered that is taken back a moment later.
    await s.page.addInitScript(() => {
      window.shown = [];
      new MutationObserver(() => {
        const now = [...document.querySelectorAll('.pg-answer .btn, .pg-dock .btn')].map((e) => e.textContent.trim()).join();
        if (now && now !== window.shown.at(-1)) window.shown.push(now);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await s.page.route(/\/api\/(applications|documents)$/, async (r) => { await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });
    await s.open(ENGLISH);
    await s.sees('You already have an application here');
    const shown = await s.page.evaluate(() => window.shown);
    t.check(!shown.join().includes('Start an application'), `the buttons said ${shown.join(', then ')}`);
    await s.page.unrouteAll({ behavior: 'ignoreErrors' });
  },

  'the last day of a round is called that, and on the day after it the round is gone': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const place = programOf((await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang'), ENGLISH);
    const round = place.intakes.find((i) => i.close >= new Date().toISOString().slice(0, 10));
    // Whoever still has to gather them is told that the time is too short.
    await s.api('PATCH', '/profile', { extra: { citizenship: 'UZ', parents: 'same', ready: [...new Set(place.docs.map((d) => d.type))] } });
    // Only the browser's clock is moved: noon in Tashkent, so many days after the closing day.
    // The server would say what day it really is.
    await s.page.route('**/api/**', async (r) => {
      const response = await r.fetch();
      const { date: _, ...headers } = response.headers();
      await r.fulfill({ response, headers });
    });
    const on = async (days) => {
      await s.page.clock.setFixedTime(new Date(Date.parse(`${round.close}T07:00:00Z`) + days * 864e5));
      await s.open(ENGLISH);
      return (await Promise.all(['.pg-answer', '#dates'].map((x) => s.page.locator(x).innerText()))).join('\n').replace(/\u00a0/g, ' ');
    };
    const before = await on(-1);
    t.check(/Open until [^\n]*tomorrow/.test(before) && /You can apply now/.test(before), `the day before: ${before}`);
    // The hour it closes at stands only on the page of the university: that day it is a question, and one may apply all the same.
    const last = await on(0);
    t.check(!/You can apply now/.test(last) && /last day/i.test(last), `on the day: ${JSON.stringify(last)}`);
    await s.press('Start an application anyway');
    await s.at(/^\/apps\/\d+$/);
    const { applications: [made] } = await s.api('GET', '/applications');
    t.check(made.program.code === 'bachelor-en' && made.term === round.term, `applied for ${made.program.code}, ${made.term}`);
    // Its own page would ask for it once more.
    await s.open(ENGLISH);
    await s.api('DELETE', `/applications/${made.id}`);
    const after = await on(1);
    t.check(!/You can apply now|today|tomorrow/.test(after), `the day after: ${after}`);
  },

  'where something is missing the step comes first, and one may apply all the same': async (t) => {
    const s = await t.student({ profile: NO_TEST, lang: 'en' });
    await s.open(ENGLISH);
    t.check((await letter(s)) === 'C', `without a certificate the verdict is ${await letter(s)}`);
    await s.sees('What is missing:');
    await s.sees(/^Get (IELTS|TOEFL)/);
    await s.sees(/the official page asks for the points above/);
    t.check(!(await count(s, MAIN)), 'nothing should be louder than the step');
    const [steps, anyway] = await Promise.all(['.pg-answer .todo', '.pg-answer .pg-quiet .btn'].map((x) => s.page.locator(x).first().boundingBox()));
    t.check(steps.y < anyway.y, 'the way to apply stands before the step');
    await s.press('Start an application anyway');
    await s.at(/^\/apps\/\d+$/);
  },

  'a point that is not clear, or a round that has not opened, is not held against anybody': async (t) => {
    const g = await t.guest('en');
    await g.open('/login');
    await tells(g, t.profileOf('KARIMOVA', 'MALIKA'));
    // Everything we have compared is met; the list of the page is not complete yet.
    await g.open('/u/demo-haedong/bachelor-hospitality');
    t.check((await letter(g)) === 'C', `with an open question the verdict is ${await letter(g)}`);
    await g.sees('Ask the university');
    await g.sees(/some points are not clear yet/);
    await g.seesNot(/asks for the points above/);
    await alter(g, (u) => {
      const p = programOf(u, ENGLISH);
      const [year] = p.intakes[0].term.split('-');
      p.intakes = [{ ...p.intakes[0], term: `${+year + 1}-03`, open: `${year}-10-01`, close: `${year}-11-01`, docs_by: null }];
    });
    await g.open(ENGLISH);
    await g.sees('Wait until applications open');
    await g.sees('Applications are not open yet. You can get yours ready here already.');
    // Nor when the university has not published the days yet: they can find out no more than we do.
    await alter(g, (u) => {
      const p = programOf(u, ENGLISH);
      p.intakes = [{ ...p.intakes[0], open: null, close: null, docs_by: null }];
    });
    await g.open(ENGLISH);
    await g.sees('Wait for the next intake');
    await g.sees('Applications are not open yet. You can get yours ready here already.');
    await g.press('Start an application');
    await g.at(/^\/register\?next=/);
  },

  'what cannot be met is said with its reason, and still nobody is stopped': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(MASTER);
    await s.sees('Not possible for now');
    await s.sees(/Requirement not met:/);
    await s.sees(/one requirement of the official page cannot be met/);
    await s.press('Start an application anyway');
    await s.at(/^\/apps\/\d+$/);
  },

  'where the language course of the same university comes first, the card leads there': async (t) => {
    const s = await t.student({ profile: NO_TEST, lang: 'en' });
    await s.open(KOREAN);
    t.check((await letter(s)) === 'B', `with a course of its own the verdict is ${await letter(s)}`);
    await s.sees('The language course here first');
    await s.sees('For a later intake, after the course');
    await s.sees(/You can prepare that application already/);
    await s.sees('Start an application');
    const main = await s.page.locator(MAIN).locator('visible=true').allInnerTexts();
    t.check(main.length && main.every((x) => x.trim() === 'See that course'), `the loud button reads "${main}"`);
    await s.press('See that course');
    await s.at(`${PLACE}/language-ko`);
    await heading(s, 'Korean language course');
  },

  'with a conditional admission one applies now, and the course follows': async (t) => {
    const s = await t.student({ profile: NO_TEST, lang: 'en' });
    await alter(s, (u) => {
      const p = programOf(u, KOREAN);
      const way = { ...p.routes[0], kind: 'conditional', course: 'language-ko' };
      delete way.test;
      delete way.min;
      p.routes = [p.routes[0], way];
    });
    await s.open(KOREAN);
    t.check((await letter(s)) === 'B', `with a conditional admission the verdict is ${await letter(s)}`);
    await s.sees('Conditional admission: a language course first');
    await s.sees(/admits you on condition that you finish a language course/);
    await s.seesNot(/applied for after the course/);
    const main = await s.page.locator(MAIN).locator('visible=true').allInnerTexts();
    t.check(main.length && main.every((x) => x.trim() === 'Start an application'), `the loud button reads "${main}"`);
    await s.press('See that course');
    await s.at(`${PLACE}/language-ko`);
    // A course that is not in the catalog is not led to.
    await alter(s, (u) => {
      const p = programOf(u, KOREAN);
      const way = { ...p.routes[0], kind: 'conditional', course: 'gone' };
      delete way.test;
      delete way.min;
      p.routes = [p.routes[0], way];
    });
    await s.open(KOREAN);
    await s.sees('Conditional admission: a language course first');
    t.check(!(await count(s, 'text=See that course')), 'a course that is not there is led to');
  },

  'an exam on the spot is asked about, and what the page does not say is told': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const text = (en) => ({ en, uz: en, ru: en });
    await alter(s, (u) => {
      const p = programOf(u, ENGLISH);
      const ahead = (value, more) => ({ kind: 'interview', value, proof: p.checked, ...more });
      p.needs = [...p.needs.filter((n) => n.kind !== 'interview'), ahead({ form: 'exam', place: 'onsite' }, { note: text('In Seoul, on 20 February.') }), ahead({}, { soft: true }), ahead({ form: 'exam' }, { soft: true })];
    });
    await s.open(ENGLISH);
    // The next step says what it is about, not only where.
    await s.sees(/entrance exam, on site: can you be there in person\? In Seoul, on 20\sFebruary/);
    await has(t, s, 'requirements', 'Can you be there in person?', 'There may be an interview', 'There may be an entrance exam of the university');
    await s.press('Yes, I can');
    await s.sees('Change the answer');
    t.check((await letter(s)) === 'B', `with an exam ahead the verdict is ${await letter(s)}`);
    await s.press('Change the answer');
    await s.sees('Yes, I can');

    await alter(s, (u) => {
      const p = programOf(u, ENGLISH);
      p.unlisted = [{ type: 'school_diploma', required: true, unlisted: true, proof: { ...p.checked, state: 'unknown' } }];
    });
    await s.open(ENGLISH);
    await s.sees('it is not your papers that are missing');
    await has(t, s, 'papers', 'The official page does not name all the documents');
    t.check((await letter(s)) === 'C', `with an unknown list of papers the verdict is ${await letter(s)}`);
  },

  'what is of no usual kind bears a name of its own, and long lists are opened by a press': async (t) => {
    const g = await t.guest('en');
    const text = (en) => ({ en, uz: en, ru: en });
    await alter(g, (u) => {
      const p = programOf(u, ENGLISH);
      p.majors = Array.from({ length: 12 }, (_, i) => `Subject ${String.fromCharCode(65 + i)}`);
      p.needs = [...p.needs, { kind: 'other', note: text('One official exam result is a must: SAT, ACT or AP, whichever you have, and it must be at hand when you apply. Ask us.'), proof: p.checked }];
    });
    await g.page.route('**/api/catalog', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const korea = json.countries.find((c) => c.code === 'KR');
      const [rule] = korea.visa;
      korea.visa = [rule, ...Array.from({ length: 8 }, (_, i) => ({ ...rule, kind: 'other', amount: null, citizenship: '', levels: [], note: text(`Rule number ${i + 1}. And what it means.`) }))];
      await route.fulfill({ response, json });
    });
    await g.open(ENGLISH);
    await has(t, g, 'requirements', 'One official exam result is a must\n', 'SAT, ACT or AP, whichever you have');
    await has(t, g, 'visa', 'Rule number 4\n', 'And what it means.', '4 more rules');
    await g.seesNot('Rule number 5');
    await g.page.getByText('4 more rules').click();
    await g.sees('Rule number 8');
    await has(t, g, 'programme', 'Subject A, Subject B, Subject C, Subject D, Subject E\n', '7 more');
    await g.seesNot(/Subject F/);
    await g.page.getByText('7 more', { exact: true }).click();
    await g.sees('Subject F, Subject G, Subject H, Subject I, Subject J, Subject K, Subject L');
  },

  'a condition in words is answered by the person themselves, and the verdict follows': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const place = programOf((await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang'), ENGLISH);
    await s.api('PATCH', '/profile', { extra: { citizenship: 'UZ', parents: 'same', ready: [...new Set(place.docs.map((d) => d.type))] } });
    await alter(s, (u) => {
      const p = programOf(u, ENGLISH);
      const words = ['Home schooling is not accepted. Neither are online schools.', 'Whoever studies elsewhere has to leave it first.'];
      p.needs = [...p.needs, ...words.map((en) => ({ kind: 'other', note: { en, uz: en, ru: en }, proof: p.checked }))];
    });
    const line = (words) => s.page.locator('#requirements .checks > li').filter({ hasText: words });
    const say = (words, name) => line(words).getByRole('button', { name, exact: true }).click();
    const [HOME, LEAVE] = ['Home schooling is not accepted', 'Whoever studies elsewhere'];
    await s.open(ENGLISH);
    t.check((await letter(s)) === 'C', `two conditions nobody has answered, and the verdict is ${await letter(s)}`);
    await s.sees('Say whether 2 conditions suit you');
    await s.sees('What is missing: an answer to the conditions');
    // The step leads to where they stand, and to the first button there.
    await s.page.locator('.pg-answer').getByRole('button', { name: 'Answer', exact: true }).click();
    await t.until(async () => await line(HOME).evaluate((el) => el.contains(document.activeElement)), 'the step should lead to the first condition');
    await say(HOME, 'Yes, it does');
    await line(HOME).getByText('Suits, according to the answer given').waitFor();
    t.check(await line(HOME).evaluate((el) => el.contains(document.activeElement)), 'whoever answers should stay in the same place');
    await s.sees('Say whether the condition suits you');
    await say(LEAVE, 'Yes, it does');
    await s.sees('You can apply now');
    t.check((await letter(s)) === 'A', `both suit, and the verdict is ${await letter(s)}`);

    // It is kept with the account, and may be taken back.
    await t.until(async () => Object.values((await s.api('GET', '/profile')).profile.extra.conditions).join() === 'true,true', 'the answers should be on the server');
    await s.page.reload();
    await s.ready();
    t.check((await letter(s)) === 'A', `after a reload the verdict is ${await letter(s)}`);
    await s.unfold('requirements');
    await say(HOME, 'Change the answer');
    await say(HOME, 'No');
    await s.sees('Does not suit, according to the answer given');
    await s.sees(/whether it makes exceptions/);
    t.check((await letter(s)) === 'C', `one does not suit, and the verdict is ${await letter(s)}`);
  },

  'where only an ordinary school counts, an extern is told so, and everybody else is asked nothing': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const place = programOf((await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang'), ENGLISH);
    const RULE = 'Ordinary schools only: external, home and online schooling do not count';
    const finished = (kind) => s.api('PATCH', '/profile', { school: { kind } });
    await s.api('PATCH', '/profile', { extra: { citizenship: 'UZ', parents: 'same', ready: [...new Set(place.docs.map((d) => d.type))] } });
    await alter(s, (u) => {
      const p = programOf(u, ENGLISH);
      p.needs = [...p.needs, { kind: 'ordinary', value: {}, proof: p.checked }];
    });
    await s.open(ENGLISH);
    await s.unfold('requirements');
    await s.sees(RULE);
    t.check((await letter(s)) === 'A', `after a school like others the verdict is ${await letter(s)}`);

    await finished('extern');
    await s.page.reload();
    await s.ready();
    await s.unfold('requirements');
    await s.sees('External, home or online schooling');
    await s.sees(/whether it makes exceptions/);
    t.check(!['A', 'B'].includes(await letter(s)), `after an exam for externs the verdict is ${await letter(s)}`);

    // Nobody has said: the question stands where the rule is.
    await finished('');
    await s.page.reload();
    await s.ready();
    t.check((await letter(s)) === 'C', `nobody has said, and the verdict is ${await letter(s)}`);
  },

  'between two intakes whoever met the last one is told so, and that the next one is all there is to wait for': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const place = programOf((await t.catalog(s)).universities.find((u) => u.slug === 'demo-hangang'), ENGLISH);
    await s.api('PATCH', '/profile', { extra: { citizenship: 'UZ', parents: 'same', ready: [...new Set(place.docs.map((d) => d.type))] } });
    const LAST = place.intakes[0].term;
    const NEXT = `${Number(LAST.slice(0, 4)) + 1}${LAST.slice(4)}`;
    const name = (term) => new Date(`${term}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    await alter(s, (u) => {
      const p = programOf(u, ENGLISH);
      for (const key of ['needs', 'routes', 'docs', 'fees']) p[key] = p[key].map((x) => ({ ...x, term: LAST }));
      p.intakes = [{ term: NEXT, open: null, close: null, docs_by: null, result: null, start: null, sure: false, proof: { state: 'unknown', src: 0, at: p.checked.at } }];
    });
    await s.open(ENGLISH);
    t.check((await letter(s)) === 'C', `nothing of the next intake is published, and the verdict is ${await letter(s)}`);
    await s.sees(`all requirements of the ${name(LAST)} intake are met`);
    await s.sees('the dates and requirements of the next intake (not published yet)');
    await s.unfold('requirements');
    await s.sees(`The requirements for the ${name(NEXT)} intake are not fully published yet. What is marked “for ${name(LAST)}” may change.`);
    const steps = await s.page.locator('.pg-answer .todo > li').allInnerTexts();
    t.check(steps.length === 1 && steps[0].includes('Wait for the next intake'), `there is more to do than to wait: ${steps.join(' | ')}`);
    // The rule itself is still told, with the intake it is of; nothing of it is called unknown.
    const rules = (await s.page.locator('#requirements').innerText()).replaceAll('\u00a0', ' ');
    t.check(rules.includes(`for ${name(LAST)}, checked on`) && rules.includes('or higher') && !/Not determined: we have/.test(rules), `the requirements read "${rules}"`);
  },

  'the papers a student has uploaded are ticked off, in the list and in the verdict': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await sends(s.api, { type: 'passport', part: 'main', file: pdf('Passport', 'MALIKA KARIMOVA') });
    await s.open(ENGLISH);
    await has(t, s, 'papers', /^1 of \d+ are ready$/m);
    const line = await s.page.locator('#papers .pg-part').filter({ hasText: 'Passport' }).innerText();
    t.check(line.includes('Uploaded'), `the passport reads "${line}"`);
    await has(t, s, 'requirements', /Still to prepare: (?!.*passport)/);
    await s.press('Upload documents');
    await s.at('/docs');
  },

  'a certificate for another language is not among the documents that are ready, and too low a score is told above them': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    const ready = async (path) => {
      await s.open(path);
      return Number((await part(s, 'papers')).replace(/\u00a0/g, ' ').match(/(\d+) of \d+ are ready/)[1]);
    };
    t.check((await ready(ENGLISH)) === 0, 'something is ready before anything was sent');
    await sends(s.api, { type: 'language_cert', about: 'ielts', file: pdf('IELTS', 'MALIKA KARIMOVA') });
    t.check((await ready(ENGLISH)) === 1, 'the certificate does not count');
    t.check((await ready(KOREAN)) === 0, 'IELTS counts where Korean is asked for');
    const { profile } = await s.api('GET', '/profile');
    await s.api('PATCH', '/profile', { certs: profile.certs.map((c) => ({ ...c, score: 4.5 })) });
    // Nobody is kept from sending it; but nobody can overlook either that it is not enough.
    await s.open(ENGLISH);
    t.check((await letter(s)) === 'C', `with IELTS 4.5 the verdict is ${await letter(s)}`);
    await has(t, s, 'requirements', 'IELTS 5.5', 'Now IELTS 4.5');
  },

  'three ways to apply: into the system, handed over by us, by yourself': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    let change;
    await alter(s, (u) => change(u, programOf(u, ENGLISH)));
    const look = async (to, ...words) => {
      change = to;
      await s.open(ENGLISH);
      await has(t, s, 'how', ...words);
    };
    await look((u) => (u.submit = 'api'), "straight into the university's system", 'Partner, straight into its system', /If you apply without us\s+An online form/);
    // There who does what is no question: all of it happens here, and nothing loud leads past it.
    t.check(!(await count(s, '.pg-shared, #how .btn.soft')), 'a partner looks like a stranger');
    await look((u) => (u.submit = 'cabinet'), 'You send it here, and we hand it over to the university', 'Partner, we hand the application over');
    await look((u, p) => ((p.method = 'national'), (p.interview = 'yes')), 'fill in the application on the national portal and submit it', 'mark here that it is submitted', 'The national admissions portal', /Interview\s+Yes/);
    await look((u, p) => ((p.method = 'email'), (p.fees = p.fees.map((f) => (f.kind === 'application' ? { ...f, min: 0, max: 0 } : f)))), 'submit the application to the university', 'Outside ApplyFuture', 'By email');
    t.check(!(await part(s, 'how')).includes('pay the application fee'), 'there is nothing to pay');
    await look((u, p) => ((p.method = ''), (p.interview = '')), /Interview\s+Not determined/, /How applications are taken\s+Not determined/);
  },

  'what nobody has determined, and what is over, is said to be so': async (t) => {
    const g = await t.guest('en');
    let change;
    await alter(g, (u) => change(u, programOf(u, ENGLISH)));
    change = (u, p) => {
      Object.assign(p, { fees: [], grants: [], docs: [], months: null, interview: '', intakes: p.intakes.map((i) => ({ ...i, open: '2026-01-10', close: '2026-02-10', docs_by: null })) });
      Object.assign(u, { accreditations: [], qs_rank: null, type: 'college' });
    };
    await g.open(ENGLISH);
    await has(t, g, 'programme', /Length\s+Not determined/, 'None in force on');
    t.check(!(await part(g, 'programme')).includes('Ranking'), 'a ranking that is not there');
    await has(t, g, 'papers', "This programme's list of documents is not determined yet.");
    await has(t, g, 'costs', /Tuition\s+Not determined/, /Application fee\s+Not determined/, 'We have no confirmed information about grants');
    await has(t, g, 'dates', 'The intakes we know of are over.');
    t.check(!(await g.page.getByRole('link', { name: 'Start an application' }).count()), 'one can apply to a round that is over');
    // No rule is entered for these studies: that is no promise that there is none.
    await g.page.unroute('**/api/catalog/KR/demo-hangang');
    await g.page.route('**/api/catalog', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.countries.find((c) => c.code === 'KR').visa = [];
      await route.fulfill({ response, json });
    });
    await g.open(ENGLISH);
    await has(t, g, 'visa', 'We have not entered the visa rules for this level yet');
  },

  'a mistake is reported in a sheet, and our staff get it': async (t) => {
    t.allow(/net::ERR_FAILED|^429 POST/);
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(ENGLISH);
    await s.press('Report a mistake');
    const box = s.page.getByRole('dialog', { name: 'Report a mistake' });
    await box.waitFor();
    await s.press('Send the report');
    await s.sees('Choose which part is wrong.');
    await s.sees('Write in a few words what is wrong.');
    await s.press('Price');
    const words = `Tuition is 4,900,000 won on the page (walk ${Date.now()})`;
    await s.type('What is wrong with it?', words);
    // What is typed does not vanish with a slip of the hand.
    await s.page.keyboard.press('Escape');
    await s.sees('You have unsaved changes');
    await s.press('Stay');
    // It arrives, only its answer is lost: pressing again does not make it two, not even after a refusal in between.
    const first = [async (r) => (await r.fetch(), await r.abort()), (r) => r.fulfill({ status: 429, json: { error: 'too_many' } })];
    await s.page.route('**/api/catalog/reports', (r) => (first.shift() ?? (() => r.fallback()))(r));
    await s.press('Send the report');
    await s.sees(/^No connection/);
    await s.press('Send the report');
    await s.sees(/^Too many attempts/);
    await s.press('Send the report');
    await s.sees('Thank you, your report is sent');
    await s.sees(/You will find our answer in your notifications/);
    await s.press('Close');
    await box.waitFor({ state: 'hidden' });

    const m = await t.member('staff', 'en');
    const { reports } = await m.api('GET', '/data/reports');
    const mine = reports.find((r) => r.text === words);
    t.check(mine && mine.part === 'price' && mine.program === 'bachelor-en', `it did not arrive: ${JSON.stringify(mine ?? reports.length)}`);
    t.check(reports.filter((r) => r.text === words).length === 1, 'it arrived twice');
    await m.api('POST', `/data/reports/${mine.id}`, { state: 'right', answer: 'Compared with the page: the price is right.' });
  },

  'our staff read the card without a person, and get to its data': async (t) => {
    const m = await t.member('staff', 'en');
    await m.open(ENGLISH);
    await m.sees('The page students see');
    t.check(!(await count(m, '.pg .letter, .pg-dock')), 'a verdict or a button for somebody who does not apply');
    await m.seesNot('Report a mistake');
    await m.seesNot('Start an application');
    t.check(!(await m.page.getByRole('button', { name: /^Keep|^Save/ }).count()), 'our staff keep no universities');
    const [{ id }] = (await m.api('GET', '/catalog')).places.filter((x) => x.slug === 'demo-hangang');
    t.check((await m.page.getByRole('link', { name: 'Open its data' }).getAttribute('href')) === `/staff/data/u/${id}`, 'the link to the data leads elsewhere');
    await m.open(PLACE);
    await m.sees('Open its data');
    await m.seesNot('Answer the questions');
  },

  'the page of an institution shows its programmes by what they say to the reader': async (t) => {
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(PLACE);
    await heading(s, 'DEMO Hangang University');
    await s.sees('데모한강대학교');
    await s.sees(/An invented university/);
    await s.sees('demo-hangang.example');
    const heads = await s.page.locator('.pg-main h3.h2').allInnerTexts();
    t.check(heads[0] === 'You can apply now' && heads.at(-1) === 'Not possible for now', `the groups are ${heads.join(', ')}`);
    await s.press(/Bachelor's in English/);
    await s.at(ENGLISH);
    await heading(s, "Bachelor's in English");
    await s.press('DEMO Hangang University');
    await s.at(PLACE);

    const g = await t.guest('en');
    await g.open(PLACE);
    await g.sees('Which of these can you apply to?');
    t.check(!(await count(g, '.pg .letter')) && (await count(g, '.pg-main .fr')) === 4, 'a guest sees all four, without letters');
    await g.press('Report a mistake');
    await g.page.getByRole('dialog').waitFor();
    await g.press('Close');
    await g.press('Answer the questions');
    await g.at(/^\/study\/answers\?next=%2Fu%2Fdemo-hangang$/);
  },

  'addresses that lead nowhere say so and lead on': async (t) => {
    const g = await t.guest('en');
    await g.open('/u/no-such-place');
    await g.sees('This university is not on the list');
    await g.press('See other programmes');
    await g.at('/study');
    await g.open('/u/no-such-place/bachelor-en');
    await g.sees('This university is not on the list');
    await g.open(`${PLACE}/no-such-programme`);
    await g.sees('This programme is not on the list');
    await g.press('Programmes at DEMO Hangang University');
    await g.at(PLACE);
    await heading(g, 'DEMO Hangang University');
  },

  'a university hidden while somebody looks at the list is gone from the list too': async (t) => {
    t.allow(/404 GET \/api\/catalog\/KR\/demo-hangang/);
    const g = await t.guest('en');
    let hidden = false;
    const others = (x) => x.slug !== 'demo-hangang';
    const answers = (path, change) => g.page.route(path, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: hidden ? change(json) : json });
    });
    await answers('**/api/catalog', (x) => ({ ...x, places: x.places.filter(others) }));
    await answers('**/api/catalog/KR', (x) => ({ ...x, universities: x.universities.filter(others) }));
    await g.page.route(`**/api/catalog/KR${PLACE.slice(2)}`, (route) => (hidden ? route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' }) : route.continue()));
    await g.open('/study?q=Hangang');
    hidden = true;
    await g.page.locator('.fr-title').first().click();
    await g.sees('This university is not on the list');
    await g.page.goBack();
    await g.at('/study');
    await g.page.waitForFunction(() => !document.querySelector('.fr'));
  },

  'a catalog that cannot be read is read again': async (t) => {
    t.allow(/503 GET \/api\/catalog/);
    const g = await t.guest('en');
    let broken = true;
    await g.page.route('**/api/catalog/KR/*', (route) => (broken ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"server"}' }) : route.continue()));
    for (const path of [ENGLISH, PLACE]) {
      broken = true;
      await g.open(path);
      const again = g.page.getByRole('button', { name: 'Try again' });
      await again.waitFor();
      await g.seesNot('is not on the list');
      broken = false;
      await again.click();
      await g.page.locator('.pg').waitFor();
    }
  },

  'what went wrong is said above the button at the foot of a phone, not over it': async (t) => {
    if (!t.phone) return;
    const s = await t.student({ profile: true, lang: 'en' });
    await s.open(ENGLISH);
    await s.page.locator('.pg-dock .btn').first().waitFor();
    await s.ctx.setOffline(true);
    await s.page.locator('.rs-star').first().click();
    const said = s.page.locator('.toast').filter({ hasText: 'No connection' });
    await said.waitFor();
    // It rises into its place.
    await said.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    const [message, foot] = [await said.boundingBox(), await s.page.locator('.pg-dock').boundingBox()];
    t.check(message.y + message.height <= foot.y, `the message ends at ${message.y + message.height}, the bar begins at ${foot.y}`);
    await s.ctx.setOffline(false);
  },

  'on a phone each part says in one line what is in it, opens by a press and stays open in the next programme': async (t) => {
    if (!t.phone) return;
    const g = await t.guest('en');
    await g.open(ENGLISH);
    await g.sees('Is this programme for you?');
    const line = (id) => g.page.locator(`#${id} > summary`);
    const says = async (id, ...words) => {
      const text = (await line(id).innerText()).replace(/\u00a0/g, ' ').trim();
      for (const w of words) t.check(w instanceof RegExp ? w.test(text) : text.includes(w), `the line of ${id} says: ${text}`);
    };
    const open = () => g.page.locator('details.pg-fold[open]').evaluateAll((all) => all.map((d) => d.id).join());
    await says('programme', "Bachelor's, English, 4 years");
    await says('requirements', /\d+ requirements/);
    await says('papers', /\d+ documents/);
    await says('costs', /≈ \$[\d,]+ a year$/);
    await says('dates', /Open until \d+/);
    await says('how', 'You submit it yourself, we help');
    await says('visa', 'Set by the country, not by the university', /\d+ rules/);
    await says('sources', /\d+ pages?, the oldest fact checked on/);
    t.check((await open()) === '', `open by themselves: ${await open()}`);
    // The whole of the page is seen in a few looks, and a mistake can be told without opening anything.
    const looks = await g.page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
    t.check(looks < 3, `the closed page is ${looks.toFixed(1)} screens long`);
    await g.page.getByRole('button', { name: 'Report a mistake' }).waitFor();

    await line('papers').click();
    await g.sees('School leaving certificate');
    // Far down in it the line is still there, below the head of the page, and closes it from where one is.
    await g.page.locator('#papers li').last().scrollIntoViewIfNeeded();
    const at = async (id) => g.page.evaluate((x) => {
      const box = document.querySelector(`#${x} > summary`).getBoundingClientRect();
      return { y: box.y, seen: !!document.elementFromPoint(box.x + 30, box.y + box.height / 2)?.closest(`#${x} > summary`) };
    }, id);
    t.check((await at('papers')).seen, `the line of the open part is gone: ${JSON.stringify(await at('papers'))}`);
    await line('papers').click();
    await t.until(async () => (await open()) === '', 'the part closes');
    t.check((await at('papers')).seen, `closed, its line is out of sight: ${JSON.stringify(await at('papers'))}`);

    // Whoever compares prices finds them open in the next one.
    await line('costs').press('Enter');
    await g.sees('Application fee');
    await g.page.locator('.pg').getByRole('link', { name: /Hangang/ }).first().click();
    await g.at(PLACE);
    await g.press(/Bachelor's in Korean/);
    await g.at(KOREAN);
    await g.sees('Application fee');
    t.check((await open()) === 'costs', `open in the next programme: ${await open()}`);
    await says('costs', /≈ \$[\d,]+( – [\d,]+)? a year, 1 grant$/);
  },

  'a long page: one press leads to a part of it, and back leaves the page': async (t) => {
    if (t.phone) return; // there its parts are lines that open
    const g = await t.guest('en');
    await g.open(PLACE);
    await g.press(/Bachelor's in English/);
    await g.at(ENGLISH);
    await g.ready();
    await g.page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [name, id] of [['Costs', 'costs'], ['Visa', 'visa'], ['Documents', 'papers']]) {
      await g.page.locator('.pg-jump').getByRole('link', { name, exact: true }).click();
      await g.page.waitForFunction((x) => document.activeElement?.closest(`#${x}`), id);
      // Neither the head of the page nor the row of headings may lie over it.
      const at = await g.page.evaluate((x) => {
        const head = document.querySelector(`#${x} h2`).getBoundingClientRect();
        const top = document.elementFromPoint(head.x + 4, head.y + head.height / 2);
        return { y: head.y, seen: !!top?.closest(`#${x}`) };
      }, id);
      t.check(at.seen && at.y < 400, `${name}: the heading is at ${Math.round(at.y)}, ${at.seen ? 'seen' : 'covered'}`);
    }
    t.check(new URL(g.page.url()).hash === '', 'the address must not change');
    await g.page.goBack();
    await g.at(PLACE);
  },
};
