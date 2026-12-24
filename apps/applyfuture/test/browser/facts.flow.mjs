// The pieces of the catalog's desk, with the facts of an institution of their own, on its page /staff/data/u/:id
import { monthOf, moved, movedFile, movedTerm } from '../../scripts/calendar.mjs';
import { demoFiles } from '../../scripts/invent.mjs';

const SPRING = `Applications for ${monthOf(movedTerm('2027-03'))}`;
const AUTUMN = `Applications for ${monthOf(movedTerm('2027-09'))}`;
const AUTUMN_DAYS = `Applications ${moved('2027-04-26')} to ${moved('2027-06-11')}`;

/** The invented college once more, under a name of its own: everything in it is a draft of the AI. */
async function college(t, lang = 'en') {
  const own = `demo-yurish-${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 8)}`;
  const p = await t.member('staff', lang);
  // Its pages do not exist: the new tab opens on an empty one.
  await p.ctx.route(/^https:\/\/[^/]+\.example\//, (r) => r.fulfill({ contentType: 'text/html', body: '<title>.</title>' }));
  const file = JSON.parse(JSON.stringify(movedFile(demoFiles().find((f) => f.slug === 'demo-haedong'))).replaceAll('demo-haedong', own));
  const { id, problems } = await p.api('POST', '/data/import', { file: { ...file, name: `DEMO ${own}`, aliases: [] }, by: 'ai' });
  t.check(!problems.length, `the file is refused: ${problems}`);
  const read = () => p.api('GET', `/data/institutions/${id}`);
  const all = async () => { const d = await read(); return [...d.accreditations, ...d.programs.flatMap((x) => [x, ...x.facts])]; };
  /** The row whose page says this. */
  const row = async (quote, n = 0) => (await all()).filter((x) => x.row.quote === quote)[n];
  const card = (words) => p.page.locator('.da-card').filter({ hasText: words }).first();
  return {
    p, id, all, row, card, read,
    /** The page nearly all of its facts are from. */
    show: async () => p.open(`/staff/data/u/${id}?source=${(await read()).sources.find((s) => s.title === 'International admission').id}`),
    /** Opens the page the first group is from, and comes back. */
    look: async () => {
      const [tab] = await Promise.all([p.ctx.waitForEvent('page'), p.page.getByRole('link', { name: 'Open the page' }).first().click()]);
      await tab.close();
      await p.sees(/^You opened it/);
    },
    press: (words, label) => card(words).getByRole('button', { name: label, exact: true }).click(),
    /** Waits until this card says this. */
    says: (words, text) => card(words).getByText(text).first().waitFor(),
    form: p.page.locator('.da-form'),
    /** The number loses its spaces when one comes to it: only then is it replaced. */
    price: async (n) => { const at = p.page.getByLabel('Price, from'); await at.focus(); await at.fill(n); },
    foot: (label) => p.page.locator('.sheet-foot').getByRole('button', { name: label, exact: true }).click(),
    leave: async () => (await t.member('admin')).api('DELETE', `/data/institutions/${id}`),
  };
}
const gone = (p) => p.page.locator('.da-form').waitFor({ state: 'detached' });

export default {
  'nothing is confirmed before its page was opened, then one by one and several at once': async (t) => {
    const c = await college(t);
    await c.show();
    await c.p.sees('To confirm anything, open the page first and compare');
    t.check(await c.card(AUTUMN).getByRole('button', { name: 'Confirm', exact: true }).isDisabled(), 'one can confirm without having opened the page');
    await c.look();
    await c.press(AUTUMN, 'Confirm');
    await c.says(AUTUMN, /^Confirmed on/);
    t.check((await c.row(AUTUMN_DAYS)).state === 'confirmed', 'the server does not know that it is confirmed');
    // The same row of two programmes is read, and confirmed, once.
    await c.press(SPRING, 'Confirm');
    await c.p.sees('2 confirmed');
    t.check((await c.all()).filter((x) => x.table === 'intakes' && x.state === 'confirmed').length === 3, 'one of the two programmes was left out');
    for (const words of ['Passport', 'Photo']) await c.card(words).getByRole('checkbox').check();
    await c.p.press('Confirm 4 ticked');
    await c.says('Passport', /^Confirmed on/);
    await c.says('Photo', /^Confirmed on/);
    t.check((await c.row(`Listed as recognised until ${moved('2028-02-29')}.`)).state === 'draft', 'something from another page was confirmed with it');
    await c.leave();
  },

  'the page does not say it any more, is out of date, does not belong here': async (t) => {
    const c = await college(t);
    await c.show();
    await c.look();
    const answer = (label) => c.p.page.getByRole('dialog').last().getByRole('button', { name: label, exact: true }).click();
    // What was prepared goes with it: one is asked first, and can keep it.
    await c.press('School leaving certificate', 'The page does not say');
    await c.p.sees(/^Does the page not say/);
    await answer('Cancel');
    t.check((await c.all()).filter((x) => x.row.type === 'school_diploma').every((x) => x.state === 'draft' && x.row.said), 'it is wiped although one has said no');
    await c.press('School leaving certificate', 'The page does not say');
    await answer('The page does not say');
    await c.says('School leaving certificate', /^The page does not say, checked on/);
    const rows = (await c.all()).filter((x) => x.row.type === 'school_diploma');
    t.check(rows.length === 2 && rows.every((x) => x.state === 'unknown' && x.row.said === false), `it stands as ${rows.map((x) => x.state)}`);
    t.check(!(await c.card('School leaving certificate').getByText('No words of the page were copied').count()), 'it asks for the words of what the page does not say');
    // What the page tells instead can be put right as well.
    await c.press('School leaving certificate', 'Correct');
    await c.form.getByRole('group', { name: 'Note for the student' }).getByLabel('English').fill('Ask the admissions office.');
    await c.foot('Save and confirm');
    await gone(c.p);
    await c.says('School leaving certificate', 'Ask the admissions office.');
    await c.press('Culinary Arts', 'Confirm');
    await c.says('Culinary Arts', /^Confirmed on/);
    // What is settled keeps the rest in its menu.
    await c.card('Culinary Arts, taught in Korean').getByRole('button', { name: /^More actions/ }).click();
    await c.p.press('Mark as outdated');
    await c.says('Culinary Arts, taught in Korean', 'Outdated');
    await c.press('Culinary Arts, taught in Korean', 'Still right');
    await c.says('Culinary Arts, taught in Korean', /^Confirmed on/);
    // Of a season that is over nothing is "still right": only the next one helps.
    const fee = 'Tuition 3100000 KRW per semester';
    const x = await c.row(fee);
    await c.p.api('PUT', `/data/facts/tuition_fees/${x.id}`, { was: x.updated_at, source_id: x.source_id, row: { ...x.row, term: '2026-03' } });
    await c.show();
    await c.press(fee, 'Confirm');
    await c.says(fee, 'Press “Correct” and enter what the page says of the next intake');
    t.check(await c.card(fee).getByRole('button', { name: 'Still right', exact: true }).isDisabled(), 'what was said of a start that is over can be confirmed anew');
    // A way beside others cannot be "not said": it goes.
    await c.press('ielts 5 or higher', 'Delete');
    await c.p.sees('Delete “IELTS 5.0 or higher”?');
    await answer('Delete');
    await c.card('ielts 5 or higher').waitFor({ state: 'detached' });
    await c.leave();
  },

  'a draft is corrected, then a confirmed row, whose change waits beside it': async (t) => {
    const c = await college(t);
    await c.show();
    await c.look();
    const fee = 'Tuition 3100000 KRW per semester';
    await c.press(fee, 'Correct');
    // Copied from the page: the commas are thousands.
    await c.price('43,000');
    await c.form.getByText('43,000 KRW a semester').waitFor();
    await c.price('3,200,000');
    await c.form.getByText('3,200,000 KRW a semester').waitFor();
    await c.foot('Save and confirm');
    await gone(c.p);
    await c.says(fee, '3,200,000 KRW a semester');
    await c.says(fee, /^Confirmed on/);
    const now = await c.row(fee);
    t.check(now.state === 'confirmed' && now.row.amount_min === 3_200_000 && `${now.row.year}` === movedTerm('2027-03').slice(0, 4), `saved as ${JSON.stringify(now.row)}`);

    await c.press(fee, 'Correct');
    await c.price('3300000');
    await c.foot('Save as a draft');
    await gone(c.p);
    await c.says(fee, 'Change not confirmed yet');
    t.check((await c.card(fee).locator('.da-changes del').first().innerText()).includes('3,200,000') && (await c.card(fee).locator('.da-changes ins').first().innerText()).includes('3,300,000'), 'the card does not show what changes');
    await c.press(fee, 'Confirm');
    await c.says(fee, /^Confirmed on/);
    const then = await c.row(fee);
    t.check(then.id === now.id && then.row.amount_min === 3_300_000, 'the row has not taken the change over');
    await c.leave();
  },

  'somebody else was quicker: nothing typed is lost': async (t) => {
    const c = await college(t);
    t.allow(/^409 PUT/);
    t.allow(/^404 PUT/);
    await c.show();
    await c.look();
    const fee = 'Tuition 3100000 KRW per semester';
    await c.press(fee, 'Correct');
    await c.price('3500000');
    // A colleague writes another price meanwhile …
    const other = await t.member('other');
    const x = await c.row(fee);
    await other.api('PUT', `/data/facts/tuition_fees/${x.id}`, { was: x.updated_at, source_id: x.source_id, row: { ...x.row, amount_min: 3_400_000 } });
    await c.foot('Save as a draft');
    await c.p.sees('Somebody changed this while you were writing');
    t.check((await c.form.locator('.da-changes').innerText()).replace(/\s+/g, ' ').includes('3,400,000') && (await c.p.page.getByLabel('Price, from').inputValue()).replace(/\D/g, '') === '3500000', 'theirs is not shown, or mine is lost');
    await c.p.press('Keep mine');
    await c.foot('Save as a draft');
    await gone(c.p);
    t.check((await c.row(fee)).row.amount_min === 3_500_000, 'mine was not saved');

    // … and once more, but deletes it.
    await c.press(fee, 'Correct');
    await c.price('3600000');
    const y = await c.row(fee);
    await other.api('DELETE', `/data/facts/tuition_fees/${y.id}`, { was: y.updated_at });
    await c.foot('Save as a draft');
    await c.p.sees('Somebody deleted this row. If you save, it is added anew.');
    await c.foot('Save as a draft');
    await gone(c.p);
    t.check((await c.row(fee))?.row.amount_min === 3_600_000, 'it was not added anew');
    await c.leave();
  },

  'new facts are added one after the other, from a page that was not there yet': async (t) => {
    const c = await college(t);
    await c.show();
    await c.p.press('Add a fact');
    await c.form.getByText('Requirement', { exact: true }).click();
    await c.foot('Save as a draft');
    await c.p.sees('Choose one.');
    t.check((await c.all()).every((x) => x.row.kind !== 'grade'), 'something unfinished was saved');
    for (const name of ['Global Hospitality', 'Culinary Arts']) await c.form.locator('.choice').getByText(name, { exact: true }).click();
    await c.p.page.getByLabel('Kind').selectOption({ label: 'Average mark' });
    // An empty mark is not "there is no minimum".
    await c.foot('Save as a draft');
    const wrong = c.form.getByText('Enter a mark, or tick that there is no minimum.');
    await wrong.waitFor();
    t.check(await wrong.evaluate((el) => { const { top, bottom } = el.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), 'what is wrong stands out of sight');
    await c.p.type(/^100-point/, '70');
    await c.p.press('Add another page');
    await c.p.press('Add the page');
    await c.p.sees('Fill this in.');
    await c.p.type('Address', 'https://demo-boshqa.example/rules');
    await c.p.type('Title', 'Rules of admission');
    await c.p.press('Add the page');
    await c.p.sees(/^To confirm anything/);
    await c.p.type(/^Words of the page/, 'An average of at least 70%');
    await c.form.getByText('Add another one after saving').click();
    await c.foot('Save as a draft');
    await c.p.sees('Draft saved');
    // The next one: of the same page and the same programmes, everything else is empty.
    await t.until(async () => (await c.p.page.getByLabel(/^Words of the page/).inputValue()) === '', 'the words of the last one are still there');
    t.check((await c.form.locator('.da-proof select').first().locator('option:checked').innerText()) === 'Rules of admission', 'the page was forgotten');
    await c.p.page.getByLabel('Kind').selectOption({ label: 'Interview' });
    await c.form.getByText('Add another one after saving').click();
    await c.foot('Save as a draft');
    await gone(c.p);
    const mine = (await c.all()).filter((x) => x.table === 'admission_requirements' && ['grade', 'interview'].includes(x.row.kind));
    t.check(mine.length === 4 && mine.every((x) => x.state === 'draft' && x.drafted_by === 'staff'), `saved: ${mine.map((x) => x.row.kind)}`);
    await c.leave();
  },

  'a page is put right: under another address it has to be opened anew': async (t) => {
    const c = await college(t);
    await c.show();
    await c.look();
    const confirm = c.card(AUTUMN).getByRole('button', { name: 'Confirm', exact: true });
    t.check(await confirm.isEnabled(), 'the page is open and nothing can be confirmed');
    const page = (await c.read()).sources.find((s) => s.title === 'International admission');
    await c.p.press('Edit: International admission');
    await c.p.type('Title of the page', '');
    await c.p.press('Save');
    await c.p.sees('Fill this in.');
    await c.p.type('Title of the page', 'Admission for international students');
    await c.p.type('Address', `${page.url}/2027`);
    await c.p.press('Save');
    await c.p.sees('Admission for international students');
    await c.p.sees('To confirm anything, open the page first and compare');
    t.check(await confirm.isDisabled(), 'what was read at the old address counts for the new one');
    await c.look();
    t.check(await confirm.isEnabled(), 'opening the new address does not count');
    // Once something of it is confirmed, that is the page it was compared with.
    await confirm.click();
    await c.says(AUTUMN, /^Confirmed on/);
    await c.p.press('Edit: Admission for international students');
    await c.p.sees(/^Facts from this page are confirmed/);
    t.check(await c.p.page.getByLabel('Address').isDisabled(), 'the page of a confirmed fact can be exchanged');
    await c.p.type('Title of the page', 'International admission');
    await c.p.press('Save');
    await c.p.sees('International admission');
    // It has only moved: then what was confirmed from it is compared again, all at once.
    await c.p.press('Edit: International admission');
    await c.p.press('This page has a new address');
    await c.p.type('Address', `${page.url}/2028`);
    await c.p.press('Save');
    await c.says(AUTUMN, 'Outdated');
    await c.look();
    await c.press(AUTUMN, 'Still right');
    await c.says(AUTUMN, /^Confirmed on/);
    await c.leave();
  },

  'what is said of an institution itself waits for nobody to confirm it, and the form says so': async (t) => {
    const [m, g] = [await t.member('staff', 'en'), await t.guest('en')];
    const { id, slug } = (await m.api('GET', '/data/institutions?country=KR')).institutions.find((x) => x.active);
    const was = await m.api('GET', `/data/institutions/${id}`);
    await m.open(`/staff/data/u/${id}`);
    await m.press('General');
    await m.press('Edit');
    await m.sees('Students see this as soon as you save it.');
    const words = `It stands by the sea ${Date.now()}.`;
    await m.page.getByRole('dialog').locator('textarea[lang=en]').fill(words);
    await m.press('Save');
    await m.sees('Saved');
    await g.open(`/u/${slug}`);
    await g.sees(words);
    await m.api('PATCH', `/data/institutions/${id}`, { was: (await m.api('GET', `/data/institutions/${id}`)).updated_at, about: was.about });
  },

  'the keyboard alone is enough': async (t) => {
    if (t.phone) return;
    const c = await college(t);
    await c.show();
    const at = () => c.p.page.evaluate(() => document.activeElement?.closest('.da-card')?.querySelector('.da-name b')?.textContent ?? '');
    const key = (k) => c.p.page.keyboard.press(k);
    await c.p.page.locator('.da-card').first().focus();
    const first = await at();
    const [tab] = await Promise.all([c.p.ctx.waitForEvent('page'), key('o')]);
    await tab.close();
    await c.p.sees(/^You opened it/);
    await key('c');
    const second = await at();
    t.check(second && second !== first, `after confirming ${first} the keys are at “${second}”`);
    await c.says(first, /^Confirmed on/);
    await key('ArrowDown');
    const third = await at();
    t.check(third && third !== second, 'the arrow does not lead on');
    await key('x');
    await c.p.sees(/^Confirm \d+ ticked$/);
    await key('e');
    await c.form.waitFor();
    t.check(await c.p.page.evaluate(() => !!document.activeElement?.closest('.da-form')), 'the form does not take the keys');
    await key('Escape');
    await gone(c.p);
    t.check((await at()) === third, `after the form the keys are at “${await at()}”, not at “${third}”`);
    await c.leave();
  },

  'without a connection it says so at the row, and works again afterwards': async (t) => {
    const c = await college(t);
    await c.show();
    await c.look();
    t.allow(/ERR_|net::/);
    await c.p.ctx.route('**/api/data/confirm', (r) => r.abort());
    await c.press(AUTUMN, 'Confirm');
    await c.card(AUTUMN).locator('[role=alert]').waitFor();
    t.check((await c.row(AUTUMN_DAYS)).state === 'draft', 'it says one thing and does another');
    await c.p.ctx.unroute('**/api/data/confirm');
    await c.press(AUTUMN, 'Confirm');
    await c.says(AUTUMN, /^Confirmed on/);
    await c.leave();
  },
};
