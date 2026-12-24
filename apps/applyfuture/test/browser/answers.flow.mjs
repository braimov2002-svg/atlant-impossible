// The questionnaire (/study/answers): five steps, numbers that move with every answer, and the way back to where an answer was missing.
import { LEFT_SCHOOL } from '../../scripts/calendar.mjs';

const STEPS = ['You and your studies', 'What you want', 'Languages', 'Money', 'Documents and experience'];
/** Every question, and the step it stands in. */
const QUESTIONS = {
  citizenship: 0, parents: 0, birth: 0, education: 0, end_year: 0, grade: 0,
  level: 1, fields: 1, countries: 1, term: 1,
  certs: 2, levels: 2, interview: 2, studied_in: 2,
  budget: 3, grant: 3, savings: 3,
  ready: 4, work: 4, gap: 4,
};
const DUNNO = /^(I don't know( yet)?|I don't mind|I have no certificate yet)$/;
const SAFE = 'Your answers are safe.';

const question = (p, q) => p.page.locator(`[data-q='${q}']`);
/** An answer to choose, under its question: many questions can be answered with «No». */
const answer = (p, q, name) => question(p, q).getByText(name, { exact: typeof name === 'string' }).first().click();
/** Entered first: a sum loses its spaces then, and all of it is replaced. */
const fill = async (p, label, value) => {
  const field = p.page.getByLabel(label).filter({ visible: true }).first();
  await field.focus();
  await field.fill(value);
};
const day = async (p, label, date) => {
  const [y, m, d] = date.split('-').map(Number);
  const box = p.page.getByRole('group', { name: label });
  await box.getByLabel('Day').fill(String(d));
  await box.getByLabel('Month').selectOption(String(m));
  await box.getByLabel('Year').fill(String(y));
};
const step = (p, n) => p.page.locator('.an-form > h2', { hasText: STEPS[n] }).waitFor();
/** On to the next step, with the button that names it. */
const onward = async (p, n) => {
  await p.press(`Next: ${STEPS[n]}`);
  await step(p, n);
};
/** What the page moves when it gets shorter has come to rest. */
const still = async (at) => {
  for (let was = '', same = 0; same < 3; await at.page().waitForTimeout(100)) {
    const now = JSON.stringify(await at.boundingBox());
    same = now === was ? same + 1 : 0;
    was = now;
  }
};
const focused = (p, css) => p.page.waitForFunction((x) => document.activeElement?.matches(x), css);
/** A, B and C as they stand beside the questions, or in the bar of a phone. */
const numbers = async (p) => {
  const found = await p.page.waitForFunction(() => {
    const list = [...document.querySelectorAll('.an-rows, .an-three')].find((x) => x.offsetParent);
    return list?.ariaBusy === 'false' && [...list.querySelectorAll('.an-n')].map((x) => Number(x.textContent.replace(/\D/g, '')));
  });
  return found.jsonValue();
};
/** Waits until an answer has moved them. */
const moved = async (p, was) => {
  await p.page.waitForFunction((old) => {
    const list = [...document.querySelectorAll('.an-rows, .an-three')].find((x) => x.offsetParent);
    return list && [...list.querySelectorAll('.an-n')].map((x) => x.textContent.replace(/\D/g, '')).join() !== old;
  }, was.join());
  return numbers(p);
};
const guestSays = (p) => p.page.evaluate(() => JSON.parse(localStorage.getItem('apply_guest') ?? 'null'));
/** Answers given on an earlier visit. */
const said = (p, told) => p.ctx.addInitScript((x) => localStorage.getItem('apply_guest') ?? localStorage.setItem('apply_guest', x), JSON.stringify(told));
const told = async (p) => (await p.api('GET', '/profile')).profile;
/** Another catalog than the one of the demo: `change` gets the head of it, or the institutions of a country. */
const catalog = (p, change) => p.page.route(/\/api\/catalog/, async (r) => {
  const res = await r.fetch();
  await r.fulfill({ response: res, json: change(await res.json()) });
});
/** As it is on the first day: countries, and not one institution. */
const bare = (x) => (x.countries ? { ...x, places: [], countries: x.countries.map((k) => ({ ...k, entered: 0, state: k.code === 'KR' ? 'open' : 'soon' })) } : { ...x, universities: [] });
/** Whoever takes IELTS has a minimum for each part of it too. */
const strict = (x) => {
  for (const r of (x.universities ?? []).flatMap((u) => u.programs.flatMap((y) => y.routes))) if (r.test === 'ielts') r.sections = { listening: 5.5, reading: 5.5, writing: 5.5, speaking: 5.5 };
  return x;
};

export default {
  'a guest answers in five steps, sees the numbers move, finds them in the results and takes the answers into an account': Object.assign(async (t) => {
    const g = await t.guest('en');
    await g.open('/study/answers');
    await step(g, 0);
    const blank = await numbers(g);
    t.check(!blank[0] && !blank[1] && blank[2] > 0, `nothing is answered, and yet ${blank}`);
    if (!t.phone) await g.sees(/^So far all \d+ programmes are waiting for your answers\.$/);
    await answer(g, 'citizenship', 'Uzbekistan');
    await g.sees('Saved on this device');
    await answer(g, 'education', 'School');
    await answer(g, 'education', 'Yes, I have finished');
    await fill(g, 'Which year did you finish?', `${LEFT_SCHOOL}`);
    await fill(g, 'Average mark at school', '4,6');
    await g.sees(/^That is 90%/);

    await onward(g, 1);
    await focused(g, '.an-form > h2');
    await answer(g, 'level', "Bachelor's");
    await answer(g, 'fields', 'IT and computer science');
    await answer(g, 'fields', 'Business and economics');
    await answer(g, 'countries', 'South Korea');
    const wished = await numbers(g);
    t.check(wished[2] < blank[2], 'the wishes should leave fewer programmes');

    await onward(g, 2);
    await g.press('Add a certificate');
    await g.page.getByLabel('Exam').selectOption('ielts');
    await fill(g, 'Score', '6.5');
    await day(g, 'Test date', new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10));
    await g.sees(/^Valid until /);
    await g.press('Save');
    await g.page.getByRole('dialog').waitFor({ state: 'detached' });
    const proven = await moved(g, wished);
    await answer(g, 'interview', 'English');
    await answer(g, 'studied_in', 'Uzbek');

    await onward(g, 3);
    await fill(g, 'How much can you pay for tuition a year?', '6000');
    await g.sees(/6,000 is about [\d,]+ soums at the rate of/);
    await answer(g, 'grant', 'It would help, but I can do without');

    await onward(g, 4);
    await answer(g, 'ready', 'Passport');
    await answer(g, 'ready', 'Photo');
    await answer(g, 'work', 'No, or less than a year');
    await answer(g, 'gap', 'No');
    const now = await numbers(g);
    t.check(now[0] + now[1] > 0, `with all of this something should be open: ${now}, after the certificate ${proven}`);
    await g.sees('Right now they are only on this device. With an account you have them on your phone and on your computer.');

    // On another day everything is still there, and one goes on where something is missing.
    await g.page.reload();
    await g.ready();
    t.check(String(await numbers(g)) === String(now), 'the answers should still count after a reload');
    await g.press('See where you can apply');
    await g.at('/study');
    await g.page.locator('.rs-letters').waitFor();
    const there = await g.page.locator('.rs-count').evaluateAll((all) => all.slice(0, 3).map((x) => Number(x.textContent.replace(/\D/g, ''))));
    t.check(String(there) === String(now), `the results say ${there}, the questions said ${now}`);

    await g.open('/study/answers?step=papers');
    await g.press('Create an account');
    await g.at('/register');
    await g.type('First name and surname', 'Dilnoza Yusupova');
    await g.type('Email', `a${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
    await g.type('Password', t.PASSWORD);
    await g.page.getByRole('checkbox').check();
    await g.press('Create an account');
    await g.at('/study');
    await g.page.waitForFunction(() => !localStorage.getItem('apply_guest'));
    const { goals, school, certs, extra } = await told(g);
    t.check(goals.level === 'bachelor' && goals.fields.join() === 'it,business' && goals.countries.join() === 'KR' && goals.budget === 6000, `wishes in the profile: ${JSON.stringify(goals)}`);
    t.check(school.kind === 'school' && school.finished && school.end_year === LEFT_SCHOOL && school.grade === 4.6 && certs[0]?.score === 6.5, 'school and certificate in the profile');
    t.check(extra.citizenship === 'UZ' && extra.interview.join() === 'en' && extra.studied_in === 'uz' && extra.grant === 'nice' && extra.ready.join() === 'passport,photo' && extra.work_years === 0 && extra.gap_years === 0, `the rest: ${JSON.stringify(extra)}`);
    await g.open('/study/answers?step=money');
    t.check((await g.page.getByLabel('How much can you pay for tuition a year?').inputValue()).replace(/\D/g, '') === '6000', 'the same answers, now in the account');
    await g.sees('Answers are saved as you go');
  }, { limit: 200_000 }),

  'every question has an address: the page opens at it, in sight, with the focus on its answer': Object.assign(async (t) => {
    const g = await t.guest('en');
    for (const [q, n] of Object.entries(QUESTIONS)) {
      await g.open(`/study/answers?q=${q}`);
      await step(g, n);
      await g.page.waitForFunction((name) => document.activeElement?.closest('[data-q]')?.dataset.q === name, q).catch(() => { throw new Error(`${q}: the focus is not there`); });
      await numbers(g); // the catalog has come, and with it perhaps more questions above this one
      await g.page.waitForFunction((name) => {
        const el = document.activeElement;
        const box = el.closest('[data-q]');
        const { top, bottom } = el.getBoundingClientRect();
        const bar = document.querySelector('.an-bar')?.getBoundingClientRect().top ?? innerHeight;
        return box?.dataset.q === name && top >= 0 && bottom <= bar;
      }, q).catch(() => { throw new Error(`${q}: its answer is not in sight`); });
    }
    await g.open('/study/answers?q=nonsense');
    await step(g, 0);
  }, { limit: 200_000 }),

  'on a device of somebody else the answers are deleted at the end, and nothing stays': async (t) => {
    const g = await t.guest('en');
    await g.open('/study/answers?step=goals');
    await answer(g, 'level', "Bachelor's");
    await g.sees('Saved on this device');
    await g.open('/study/answers?step=papers');
    await answer(g, 'work', 'No, or less than a year');
    await g.press('Delete the answers');
    await g.page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    t.check(await g.page.evaluate(() => !!localStorage.getItem('apply_guest')), 'they are gone without a yes');
    await g.press('Delete the answers');
    await g.page.getByRole('dialog').getByRole('button', { name: 'Delete the answers' }).click();
    await g.sees('The answers are deleted');
    await step(g, 0);
    await g.page.waitForTimeout(400); // nothing that was still on its way brings them back
    t.check(await g.page.evaluate(() => !localStorage.getItem('apply_guest')), 'something of them stays on the device');
    await g.open('/study/answers?step=papers');
    await g.seesNot('Delete the answers');
  },

  'whoever was sent here for one answer goes back to where it was missing': async (t) => {
    const g = await t.guest('en');
    const place = t.openPlaces((await t.catalog(g)).universities)[0];
    await said(g, { goals: { level: 'bachelor' } });
    await g.open(`/study/answers?q=interview&next=${encodeURIComponent(`/u/${place.slug}`)}`);
    await answer(g, 'interview', 'English');
    await g.sees('Saved on this device');
    await onward(g, 3); // looking around does not lose the way
    await g.page.locator('.pf-next', { hasText: 'Back to the university' }).click();
    await g.at(`/u/${place.slug}`);

    await g.open('/study/answers?q=grade&next=/study');
    await g.press(t.phone ? 'Go back' : 'Back to the results');
    await g.at('/study');
    // Only to our own pages.
    for (const next of ['https://example.com/', '//example.com', '/\\example.com']) {
      await g.open(`/study/answers?step=papers&next=${encodeURIComponent(next)}`);
      await g.sees('See where you can apply');
    }
  },

  '«I don’t know» is an answer to every question, and nothing is asked twice': Object.assign(async (t) => {
    const g = await t.guest('en');
    await g.open('/study/answers');
    for (let n = 0; ; n++) {
      await step(g, n);
      await numbers(g);
      const asked = await g.page.locator('[data-q]').evaluateAll((all) => all.map((x) => x.dataset.q));
      for (const q of asked) await question(g, q).getByText(DUNNO).click();
      await g.page.waitForFunction((k) => document.querySelectorAll('.an-way .done').length === k + 1, n).catch(() => { throw new Error(`${STEPS[n]} is not done with «I don't know» everywhere`); });
      if (n === 4) break;
      await onward(g, n + 1);
    }
    const { extra, no_certs } = await guestSays(g);
    t.check(no_certs && extra.unsure.length === Object.keys(QUESTIONS).length - 1 - ['parents', 'birth', 'savings'].filter((q) => !extra.unsure.includes(q)).length, `not known: ${extra.unsure}`);
    await g.seesNot('Your results would be more exact with these answers:');
    // Any answer takes its place.
    await answer(g, 'work', '2 years');
    await g.sees('Saved on this device');
    const now = await guestSays(g);
    t.check(now.extra.work_years === 2 && !now.extra.unsure.includes('work'), 'an answer should take the place of «I don’t know»');
    await answer(g, 'work', "I don't know");
    t.check((await guestSays(g)).extra.work_years === null, 'and the other way round');
    await g.press('See where you can apply');
    await g.at('/study');
  }, { limit: 150_000 }),

  'only what programmes ask is asked, with the reason, and it stays when it is answered': async (t) => {
    const g = await t.guest('en');
    await said(g, { goals: { level: 'bachelor' }, school: { kind: 'school', finished: true, end_year: LEFT_SCHOOL, grade: 4.6, scale: '5' }, certs: [{ test: 'ielts', score: 6.5, date: '', number: '' }], extra: { citizenship: 'UZ' } });
    await g.open('/study/answers?step=you');
    await numbers(g);
    await question(g, 'parents').getByText(/^For foreign students some universities also look at the citizenship of the parents\. \d+ programmes? asks? for this\.$/).waitFor();
    await answer(g, 'parents', 'Yes');
    await g.sees('Saved on this device');
    await question(g, 'parents').getByText('Yes', { exact: true }).waitFor();
    await g.open('/study/answers?step=you');
    await numbers(g);
    t.check(await question(g, 'parents').getByRole('radio', { name: 'Yes' }).isChecked(), 'an answer once given can be changed here');

    // The certificate says itself what is still missing about it.
    await catalog(g, strict);
    await g.open('/study/answers?step=languages');
    await g.press(/^IELTS 6\.5 ?Add the test date/);
    await day(g, 'Test date', new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10));
    await g.press('Save');
    await g.press(/^IELTS 6\.5 ?Add the scores for each part: \d+ programmes? asks? for them/);
    const sheet = g.page.getByRole('dialog');
    await sheet.getByText(/^\d+ programmes? (has|have) a minimum for each part\.$/).waitFor(); // already open
    for (const part of ['Listening', 'Reading', 'Writing', 'Speaking']) await sheet.getByLabel(part).fill('6.5');
    await sheet.getByLabel('Listening').fill('12');
    await g.press('Save');
    await sheet.getByText('This part has no such score: from 0 to 9.').waitFor();
    await sheet.getByLabel('Listening').fill('6');
    await sheet.getByLabel('Listening').press('Enter');
    await g.sees(/^Valid until /);
    t.check((await guestSays(g)).certs[0].sections.listening === 6, 'the parts should be kept');
  },

  'the keyboard is enough, and a mistake is explained at its field': async (t) => {
    const g = await t.guest('en');
    const { keyboard } = g.page;
    await g.open('/study/answers?q=citizenship');
    await focused(g, "[data-q='citizenship'] input");
    await numbers(g);
    await keyboard.press('Space');
    await g.page.waitForFunction(() => document.activeElement?.checked);
    t.check((await guestSays(g)).extra.citizenship === 'UZ', 'a space should choose');
    await keyboard.press('ArrowDown');
    await g.sees('Which country?');
    await keyboard.press('Tab');
    await focused(g, "[data-q='citizenship'] select");

    await g.open('/study/answers?q=end_year');
    await numbers(g);
    await keyboard.type('1890');
    await keyboard.press('Enter');
    await question(g, 'end_year').getByText('Check the year.').waitFor();
    await focused(g, "[data-at='school.grade'] input"); // it does not stand in the way
    await keyboard.type('87');
    await keyboard.press('Enter');
    await g.sees('This mark is outside the chosen scale.');
    await focused(g, "[data-q='grade'] select");
    await keyboard.press('ArrowDown');
    await g.sees(/^That is 87%/);
    await keyboard.press('Enter');
    await focused(g, '.pf-next');
    await keyboard.press('Enter');
    await step(g, 1);
    await focused(g, '.an-form > h2');
    await g.page.locator(".an-way [aria-current='step']", { hasText: 'Goal' }).waitFor();
  },

  'a student’s answer that does not arrive is not lost: it is said, sent again, and nobody leaves without being asked': async (t) => {
    const s = await t.student({ name: 'Aziz Tursunov', profile: true, lang: 'en' });
    let down = true;
    await s.page.route('**/api/profile', (r) => (down && r.request().method() === 'PATCH' ? r.abort() : r.continue()));
    await s.open('/study/answers?step=money');
    await s.sees('Answers are saved as you go');
    await fill(s, 'How much can you pay for tuition a year?', '7500');
    await s.sees('What you wrote is still here, and the app will keep trying.');
    await onward(s, 4); // between the steps nothing is asked
    await answer(s, 'work', '2 years');
    await s.sees('Not saved');
    await s.press('See where you can apply');
    await s.sees('You have unsaved changes');
    await s.press('Stay');
    await s.at('/study/answers');
    down = false;
    await s.press('Try again');
    await s.sees(/^Saved/); // "Not saved" ends with it too
    await s.seesNot('Not saved');
    const { goals, extra } = await told(s);
    t.check(goals.budget === 7500 && extra.work_years === 2, `kept: ${goals.budget}, ${extra.work_years}`);
    await s.press('See where you can apply');
    await s.at('/study');
  },

  'without internet a guest goes on answering, and a browser that keeps nothing says so': async (t) => {
    const g = await t.guest('en');
    await g.open('/study/answers?step=money');
    await numbers(g);
    await g.ctx.setOffline(true);
    await answer(g, 'grant', "Yes, I can't study without one");
    await g.sees('Your results now show only programmes with a grant.');
    await g.sees('Saved on this device');
    await g.ctx.setOffline(false);
    await g.page.reload();
    await g.ready();
    t.check(await question(g, 'grant').getByRole('radio', { name: "Yes, I can't study without one" }).isChecked(), 'the answer should still be there');

    const closed = await t.guest('en');
    await closed.ctx.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await closed.open('/study/answers?step=money');
    await closed.sees(/^Your browser is not keeping these answers/);
    await answer(closed, 'grant', 'No');
    t.check(await question(closed, 'grant').getByRole('radio', { name: 'No', exact: true }).isChecked(), 'it counts all the same');
  },

  'before the first university is there the questions make sense and nothing is counted': async (t) => {
    const g = await t.guest('en');
    await catalog(g, bare);
    await g.open('/study/answers');
    await g.sees('No checked universities yet');
    if (!t.phone) await g.sees('Every requirement is being compared with the official page of the university. Your results appear here with the first universities.');
    t.check(!(await g.page.locator('.an-n').count()), 'there is nothing to count');
    await answer(g, 'citizenship', 'Uzbekistan');
    await g.sees('Saved on this device');
    for (const q of ['parents', 'birth']) t.check(!(await question(g, q).count()), `${q}: nobody asks for it`);
    await onward(g, 1);
    await answer(g, 'level', "Master's");
    await answer(g, 'countries', 'South Korea');
    await g.press('24 more countries, coming soon');
    await answer(g, 'countries', 'Japan');
    for (const n of [2, 3, 4]) await onward(g, n);
    await answer(g, 'ready', 'Passport');
    await g.page.locator('.pf-next', { hasText: 'See the countries' }).click();
    await g.at('/study');
    const { goals } = await guestSays(g);
    t.check(goals.level === 'master' && goals.countries.join() === 'KR,JP', `kept for the day they come: ${JSON.stringify(goals)}`);
  },

  'a country that is coming soon can be chosen, and the numbers say honestly that nothing is there yet': async (t) => {
    const g = await t.guest('en');
    await g.open('/study/answers?step=goals');
    const all = await numbers(g);
    await g.press(/^\d+ more countries, coming soon$/);
    await focused(g, "[data-q='countries'] .an-part input");
    await answer(g, 'countries', 'Japan');
    await g.sees('No checked universities there yet');
    if (!t.phone) await g.sees(/^You chose: Japan\. Add another country to see results now\./);
    await answer(g, 'countries', 'South Korea');
    const both = await numbers(g);
    t.check(both[2] > 0 && both[2] < all[2], `only the Korean ones: ${both} of ${all}`);
    await g.page.reload();
    await g.ready();
    t.check(await question(g, 'countries').getByRole('checkbox', { name: 'Japan' }).isChecked(), 'the chosen one should be in sight without a press');
  },

  'on a slow connection what needs no catalog can be answered at once, and no choice moves away from under a thumb': async (t) => {
    const g = await t.guest('en');
    let come;
    const slow = new Promise((r) => { come = r; });
    await g.page.route(/\/api\/catalog/, async (r) => (await slow, r.continue()));
    await g.open('/study/answers?step=money');
    await answer(g, 'grant', 'No');
    await g.sees('Saved on this device');
    await g.page.locator('.an-way a').nth(1).click();
    await step(g, 1);
    await answer(g, 'level', "Bachelor's");
    for (const q of ['fields', 'countries', 'term']) t.check(!(await question(g, q).locator('input').count()), `${q}: these would change their places when the catalog comes`);
    come();
    for (const q of ['fields', 'countries', 'term']) await question(g, q).locator('input').first().waitFor();
    t.check((await numbers(g))[2] > 0 && await question(g, 'level').getByRole('radio', { name: "Bachelor's" }).isChecked(), 'and the answer given meanwhile counts');
  },

  'when the numbers do not load, answers are still taken': async (t) => {
    t.allow(/500 GET \/api\/catalog/);
    const g = await t.guest('en');
    let down = true;
    await g.page.route('**/api/catalog*', (r) => (down ? r.fulfill({ status: 500, json: { error: 'server_error' } }) : r.continue()));
    await g.open('/study/answers?step=goals');
    await g.sees('The numbers did not load');
    if (!t.phone) await g.sees(SAFE);
    await answer(g, 'level', "Bachelor's");
    await answer(g, 'countries', 'Japan'); // without the list of the open ones every country is offered
    await g.sees('Saved on this device');
    down = false;
    await g.press('Try again');
    await question(g, 'countries').getByText('Coming soon', { exact: true }).waitFor();
    await still(question(g, 'countries').getByText('South Korea', { exact: true }).last()); // the countries are put in another order, and a press on its way would meet nothing
    await answer(g, 'countries', 'South Korea');
    t.check((await numbers(g))[2] > 0, 'the numbers should be there now');
  },

  'an applicant with a university is asked about it, and pressing the wrong button deletes nothing': async (t) => {
    const g = await t.guest('en');
    await said(g, { goals: { level: 'master' }, school: { kind: 'school', finished: true }, uni: { degree: 'bachelor', finished: false, end_year: LEFT_SCHOOL + 1, grade: 3.4, scale: '4' }, extra: { citizenship: 'UZ' } });
    await g.open('/study/answers?step=you');
    await g.sees('Where did you study before university?');
    t.check((await g.page.getByLabel('Which year will you finish?').inputValue()) === `${LEFT_SCHOOL + 1}`, 'the year of the university');
    t.check(await g.page.getByLabel('Average mark at university').isVisible(), 'its average');
    t.check(!(await g.page.getByLabel('Average mark at school').count()), 'for a master’s nobody asks for the average at school');
    // How they finished school is asked under it, and takes nothing away.
    await question(g, 'education').getByText('External, home or online schooling', { exact: true }).last().click();
    await g.sees('Saved on this device');
    const both = await guestSays(g);
    t.check(both.school.kind === 'extern' && both.uni.degree === 'bachelor', 'the school before the university');
    await question(g, 'education').getByText('Vocational college', { exact: true }).first().click();
    await g.sees('Delete your answers about the university?');
    await g.press('Cancel');
    t.check((await guestSays(g)).uni.grade === 3.4, 'nothing should be gone');
    await question(g, 'education').getByText('Vocational college', { exact: true }).first().click();
    await g.page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await g.page.getByLabel('Average mark at school').waitFor();
    const { uni, school } = await guestSays(g);
    t.check(uni === null && school.kind === 'college' && school.finished === null, 'the last school is another one now, and nobody has said whether it is over');
  },

  'the same questions in Uzbek and in Russian, in the words of the page': async (t) => {
    for (const [lang, words, first] of [['uz', ['Javoblaringiz', 'Siz va o‘qishingiz', 'Qaysi davlat fuqarosisiz?', 'Keyingisi: Nimani xohlaysiz'], 'O‘zbekiston'], ['ru', ['Ваши ответы', 'Вы и ваша учёба', 'Какое у вас гражданство?', 'Дальше: Чего вы хотите'], 'Узбекистан']]) {
      const g = await t.guest(lang);
      await g.open('/study/answers');
      for (const x of words) await g.sees(x);
      await answer(g, 'citizenship', first);
      await numbers(g);
      await g.sees({ uz: 'Shu qurilmada saqlandi', ru: 'Сохранено на этом устройстве' }[lang]);
    }
  },

  'our staff have nothing to answer here': async (t) => {
    const m = await t.member('staff', 'en');
    await m.open('/study/answers');
    await m.sees('These questions are for students');
    t.check(!(await m.page.locator('[data-q], .an-bar, .an-panel').count()), 'no questions for somebody without answers');
    await m.press('Open the list of students');
    await m.at('/staff/students');
  },
};
