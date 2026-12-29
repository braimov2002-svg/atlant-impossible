// One institution on the desk, from its draft file to the visitor who finds it: /staff/data/import and /staff/data/u/:id.
// Each walk brings in something of its own and takes it away again at the end.
import { moved, movedTerm } from '../../scripts/calendar.mjs';
import { demoFiles } from '../../scripts/invent.mjs';

const PRICE = 'Tuition 3100000 KRW per semester';
const copy = (x) => JSON.parse(JSON.stringify(x));
/** The invented college once more, under a name nobody else has. */
const college = () => {
  const word = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 7).padEnd(7, 'q');
  const like = demoFiles().find((f) => f.slug === 'demo-haedong');
  return { ...JSON.parse(JSON.stringify(like).replaceAll('demo-haedong', `demo-yol-${word}`)), name: `DEMO ${word[0].toUpperCase()}${word.slice(1)}`, aliases: [] };
};
/** One of our staff, in English. The official pages do not exist: a new tab opens on an empty one. */
const member = async (t, role) => {
  const p = await t.member(role, 'en');
  await p.ctx.route(/^https:\/\/[^/]+\.example\//, (r) => r.fulfill({ contentType: 'text/html', body: '<title>.</title>' }));
  return p;
};
/** Files put into the page as [name, what is in it]. */
const chooses = (p, ...files) =>
  p.page.locator('input[type=file]').setInputFiles(files.map(([name, x]) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)) })));
const card = (p, words) => p.page.locator('.da-card').filter({ hasText: words }).first();
const press = (p, words, label) => card(p, words).getByRole('button', { name: label, exact: true }).click();
/** Waits until this card says this. */
const says = (p, words, text) => card(p, words).getByText(text).first().waitFor();
/** Opens the official page in its own tab, and comes back. */
const looks = async (p) => {
  const [tab] = await Promise.all([p.ctx.waitForEvent('page'), p.page.getByRole('link', { name: 'Open the page' }).first().click()]);
  await tab.close();
  await p.sees(/^You opened it/);
};
/** The answer in a sheet or a question. */
const answers = (p, label) => p.page.getByRole('dialog').last().getByRole('button', { name: label, exact: true }).click();
const gone = (p) => p.page.locator('dialog[open]').waitFor({ state: 'detached' });
/** The number loses its spaces when one comes to it: only then is it replaced. */
const price = async (p, n) => {
  const field = p.page.getByLabel('Price, from');
  await field.focus();
  await field.fill(n);
};
const focused = (p, css) => p.page.waitForFunction((x) => document.activeElement?.matches(x), css);
const enters = async (p, file) => {
  const { id, problems } = await p.api('POST', '/data/import', { file, by: 'ai' });
  if (problems.length) throw new Error(`the file is refused: ${problems}`);
  return id;
};
const read = (p, id) => p.api('GET', `/data/institutions/${id}`);
const facts = async (p, id) => {
  const x = await read(p, id);
  return [...x.accreditations, ...x.programs.flatMap((y) => [y, ...y.facts])];
};
/** Confirms everything the way the screen does it, without the screen. */
const confirms = async (p, id, leave = () => false) => {
  const all = (await facts(p, id)).filter((x) => x.state === 'draft' && !leave(x));
  for (const s of new Set(all.map((x) => x.source_id))) await p.api('POST', `/data/sources/${s}/open`);
  const { refused } = await p.api('POST', '/data/confirm', { facts: all.map((x) => ({ table: x.table, id: x.id, was: x.updated_at })) });
  if (refused.length) throw new Error(`not confirmed: ${JSON.stringify(refused)}`);
};
/** One that students see: compared, but for what is left, and published. `a` deletes it at the end. */
const stands = async (t, leave) => {
  const a = await member(t, 'admin');
  const file = college();
  const id = await enters(a, file);
  await confirms(a, id, leave);
  await a.api('POST', `/data/institutions/${id}/state`, { state: 'published' });
  return { a, id, file };
};
const long = (fn, seconds) => Object.assign(fn, { limit: seconds * 1000 });
const flat = (s) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

export default {
  'a file comes in, is compared with its pages, published and found; a newer one proposes a change': long(async (t) => {
    const file = college();
    const p = await member(t, 'staff');
    await p.open('/staff/data/import');
    await chooses(p, ['college.json', file]);
    await p.sees('Not in the catalog yet');
    t.check((await p.page.locator('.di-file .facts').innerText()).replace(/\s+/g, ' ').startsWith('Facts 25'), 'the page does not say how much is in the file');
    await p.press('Import as drafts');
    await p.sees('Imported, all of it as drafts');
    await p.press('Compare with the pages');
    await p.at(/^\/staff\/data\/u\/\d+$/);
    await p.ready();
    const id = Number(p.page.url().split('/').at(-1));
    await p.sees('Students do not see it.');
    await p.sees('25 facts to compare');

    // Nobody outside finds any of it.
    t.allow(/^404 GET \/api\/catalog\//);
    const g = await t.guest('en');
    const search = `/study?q=${encodeURIComponent(file.name)}`;
    await g.open(search);
    await g.sees(/^Nothing found for/);
    await g.open(`/u/${file.slug}`);
    t.check(!(await g.page.getByText('Global Hospitality').count()), 'a draft can be read at its address');

    // Before the page was opened nothing can be confirmed, and the head says so.
    if (t.phone) await p.press(/^International admission/);
    await p.sees('To confirm anything, open the page first and compare');
    t.check(await card(p, PRICE).getByRole('button', { name: 'Confirm', exact: true }).isDisabled(), 'one can confirm without having opened the page');
    await looks(p);
    // One value is wrong, one the page does not say at all, the others are right.
    await press(p, PRICE, 'Correct');
    await price(p, '3,200,000');
    await answers(p, 'Save and confirm');
    await gone(p);
    await says(p, PRICE, '3,200,000 KRW a semester');
    await says(p, PRICE, /^Confirmed on/);
    await press(p, 'Application fee', 'The page does not say');
    await answers(p, 'The page does not say');
    await says(p, 'Application fee', /^The page does not say, checked on/);
    await p.page.getByRole('checkbox', { name: 'Tick all' }).check();
    await p.press(/^Confirm \d+ ticked$/);
    await p.sees('This page is done');
    await p.press('Next page');
    await p.page.getByRole('heading', { name: /^DEMO register/ }).waitFor();
    await looks(p);
    await press(p, 'DEMO Ministry of Education', 'Confirm');
    await p.sees('All pages are compared');
    await p.sees('Everything it needs is confirmed. An administrator publishes it.');
    const states = (await facts(p, id)).map((x) => x.state);
    t.check(states.filter((x) => x === 'confirmed').length === 23 && states.filter((x) => x === 'unknown').length === 2, `the server has it as ${states}`);

    const a = await member(t, 'admin');
    await a.open(`/staff/data/u/${id}`);
    await a.press('Publish');
    await a.sees(`Publish ${file.name}?`);
    await a.sees(/^Students find it right away\. 2 programmes still have points that read “not determined”\.$/);
    await answers(a, 'Publish');
    await a.sees(/^Students see it\./);

    // A visitor who has answered the questions finds it, with the letter their answers earn.
    const v = await t.guest('en');
    await v.open('/login');
    await v.page.evaluate((x) => localStorage.setItem('apply_guest', JSON.stringify(x)), t.profileOf('KARIMOVA', 'MALIKA'));
    await v.open(search);
    const found = v.page.locator('.fr').filter({ hasText: 'Global Hospitality' });
    await found.getByText('You can apply now').waitFor();
    t.check(flat(await found.locator('.fr-title').innerText()) === file.name, 'somebody else is found');
    await found.locator('.fr-title').click();
    await v.at(`/u/${file.slug}/bachelor-hospitality`);
    await v.ready();
    const page = async (who) => (await who.unfold(), flat(await who.page.locator('main').innerText()));
    t.check(/3,200,000/.test(await page(v)) && !/3,100,000/.test(await page(v)), 'the corrected price is not the one that is read');

    // The page says another price now: what is confirmed stays until somebody has compared the new one.
    const newer = copy(file);
    Object.assign(newer.programs[0].tuition_fees[0], { amount_min: 3_300_000, quote: 'Tuition 3300000 KRW per semester' });
    await p.open('/staff/data/import');
    await chooses(p, ['newer.json', newer]);
    await p.sees(/^In the catalog already\./);
    await p.press('Import as drafts');
    await p.sees('Imported, all of it as drafts');
    const came = flat(await p.page.locator('.di-file .banner .facts').innerText());
    t.check(came === 'Added 1 Different from what was there 1 Unchanged 22 Left alone: changed or deleted by a colleague 2', `it came in as: ${came}`);
    await p.press('Compare with the pages');
    await p.at(`/staff/data/u/${id}`);
    await p.ready();
    if (t.phone) await p.press(/^International admission/);
    const change = 'Tuition 3300000 KRW per semester';
    await says(p, change, 'Change not confirmed yet');
    const [from, to] = [await card(p, change).locator('.da-changes del').first().innerText(), await card(p, change).locator('.da-changes ins').first().innerText()];
    t.check(from === '3,200,000' && to === '3,300,000', `the card says that ${from} becomes ${to}`);
    await v.page.reload();
    await v.ready();
    t.check(/3,200,000/.test(await page(v)) && !/3,300,000/.test(await page(v)), 'students read what nobody has confirmed');

    // Two moderators have it before them, and one is quicker.
    const o = await member(t, 'other');
    await o.open(`/staff/data/u/${id}`);
    if (t.phone) await o.press(/^International admission/);
    await looks(o);
    await press(p, change, 'Confirm');
    await says(p, change, /^Confirmed on/);
    await press(o, change, 'Confirm');
    await o.sees('A colleague has confirmed or deleted it in the meantime.');
    await says(o, change, /^Confirmed on/);
    await v.page.reload();
    await v.ready();
    t.check(/3,300,000/.test(await page(v)), 'the new price does not reach the students');

    // Away with it, and with it the page a visitor still has open.
    await a.open(`/staff/data/u/${id}?view=general`);
    await a.press('Delete the institution');
    await a.sees(`Delete ${file.name} for good?`);
    await answers(a, 'Delete the institution');
    await a.at('/staff/data/KR');
    await a.sees(`${file.name} is deleted`);
    await g.open(search);
    await g.sees(/^Nothing found for/);
  }, 260),

  'a file with mistakes says in words what to correct, and the corrected one takes its place': async (t) => {
    const file = college();
    const wrong = { ...copy(file), colour: 'blue' };
    delete wrong.programs[0].tuition_fees[0].currency;
    wrong.programs[1].language_routes = [];
    const p = await member(t, 'staff');
    await p.open('/staff/data/import');
    await chooses(p, ['college.json', wrong], ['cut-off.json', '{"slug": "demo-'], ['list.json', { universities: [] }], ['country.json', { country: 'AQ', sources: {}, country_visa_rules: [] }]);
    await p.sees('This file cannot be imported yet: 3 problems');
    await p.sees('Global Hospitality: Fee, row 1');
    await p.sees('Currency: Choose the currency.');
    await p.sees(/^Proof of language: At least one is needed\./);
    await p.sees('colour: There is no such field.');
    await p.sees('This is not JSON, or the file is cut off. Save it again and choose it anew.');
    await p.sees('This is not a file of the catalog.');
    await p.sees(/This country is not in the catalog yet/);
    t.check(!(await p.page.getByRole('button', { name: /^Import/ }).count()), 'a file with mistakes can be imported');
    await p.press('Copy the list of problems');
    const list = await p.page.evaluate(() => navigator.clipboard.readText());
    t.check(list.split('\n').sort().join() === 'colour:unknown,programs.0.tuition_fees.0.currency:required,programs.1.language_routes:required', `copied: ${list}`);

    await chooses(p, ['college.json', file]);
    await p.page.getByText('3 problems').waitFor({ state: 'detached' });
    for (const x of ['cut-off', 'list', 'country']) await p.press(`Leave this file out: ${x}.json`);
    t.check((await p.page.locator('.di-file').count()) === 1, 'more is left than the corrected file');
    await p.press('Import as drafts');
    await p.sees('Imported, all of it as drafts');
    // The button is gone; whoever hears the page goes on where the result stands.
    await focused(p, '.di-file');
    await p.press('Compare with the pages');
    await p.sees('25 facts to compare');
    await (await t.member('admin')).api('DELETE', `/data/institutions/${p.page.url().split('/').at(-1)}`);
  },

  'the visa rules of a country come in the same way': async (t) => {
    const { slug } = college();
    const rule = { source: 'visa', kind: 'document', citizenship: 'UZ', levels: ['phd'], note: { uz: `Hujjat ${slug}`, ru: `Документ ${slug}`, en: `A paper ${slug}` }, quote: 'One more paper is needed' };
    const file = { country: 'KR', sources: { visa: { url: `https://${slug}.example/visa`, title: `Visa ${slug}`, kind: 'official', lang: 'en', seen_at: moved('2026-12-01') } }, country_visa_rules: [rule, { ...rule, quote: '' }] };
    const p = await member(t, 'staff');
    await p.open('/staff/data/import');
    await chooses(p, ['country.json', file]);
    await p.sees('South Korea');
    await p.sees('This file cannot be imported yet: 1 problem');
    await p.sees('Visa rule, row 2');
    await chooses(p, ['country.json', { ...file, country_visa_rules: [rule] }]);
    await p.press('Import as drafts');
    await p.sees('Imported, all of it as drafts');
    await p.press('Go to the country');
    await p.at(/^\/staff\/data\/KR\?part=visa$/);
    await p.sees(`Visa ${slug}`);
    // The country is everybody's: it is left as it was.
    const mine = async () => {
      const { sources, visa } = await p.api('GET', '/data/countries/KR');
      const page = sources.find((s) => s.url.includes(slug));
      return { page, rules: visa.filter((x) => x.source_id === page?.id) };
    };
    const { page, rules } = await mine();
    t.check(rules.length === 1 && rules[0].state === 'draft', `added: ${rules.map((x) => x.state)}`);
    // The queue leads to this very page among all those of the country.
    await p.open('/staff/data/queue?country=KR');
    await p.press(new RegExp(`^Visa ${slug}`));
    await p.at(new RegExp(`^/staff/data/KR\\?part=visa&source=${page.id}$`));
    const top = await p.page.locator('.da-group').filter({ hasText: `Visa ${slug}` }).evaluate((el) => el.getBoundingClientRect().top / innerHeight);
    t.check(top >= 0 && top < 0.5, `the page one came for stands ${top} screens down`);
    await p.api('DELETE', `/data/facts/country_visa_rules/${rules[0].id}`, { was: rules[0].updated_at });
    await p.api('DELETE', `/data/sources/${page.id}`);
    t.check(!(await mine()).page, 'the page of the walk is still there');
  },

  'where the recognition is missing the last page says so, and only a register proves it': async (t) => {
    const p = await member(t, 'staff');
    const id = await enters(p, { ...college(), accreditations: [] });
    await confirms(p, id, (x) => x.row.quote === PRICE);
    await p.open(`/staff/data/u/${id}`);
    if (t.phone) await p.press(/^International admission/);
    await looks(p);
    await press(p, PRICE, 'Confirm');
    await p.sees('All pages are compared');
    await p.sees('Before students see it, it still needs: a confirmed accreditation. Enter it from the official register.');
    await p.page.locator('.di-after').getByRole('button', { name: 'Add an accreditation' }).click();
    const form = p.page.locator('.da-form');
    await form.getByLabel('Recognised by').fill('DEMO Ministry of Education');
    const opens = async () => (await Promise.all([p.ctx.waitForEvent('page'), form.getByRole('link', { name: 'Open the page' }).click()]))[0].close();
    const save = p.page.getByRole('button', { name: 'Save and confirm' });
    await opens();
    await save.waitFor();
    // The official list of the country stands there already.
    await p.press('Add another page');
    const { list } = (await p.api('GET', '/data/countries/KR')).country;
    await form.locator(`input[value="${list.url}"]`).waitFor();
    // What a college says of itself is no proof.
    await form.getByText('The institution itself', { exact: true }).click();
    await form.getByLabel('Address', { exact: true }).fill('https://demo-own.example/about');
    await form.getByLabel('Title of the page').fill('About us');
    await p.press('Add the page');
    await opens();
    await p.sees(/^An accreditation can be confirmed only from an official register/);
    t.check(!(await save.count()), 'a college recognises itself');
    // A register that is only typed in is kept with what is taken from it.
    await p.press('Add another page');
    await form.getByLabel('Address', { exact: true }).fill('https://demo-register.example/2027');
    await form.getByLabel('Title of the page').fill('DEMO register 2027');
    await p.press('Save as a draft');
    await gone(p);
    const now = await read(p, id);
    const typed = now.sources.find((s) => s.title === 'DEMO register 2027');
    t.check(typed?.kind === 'register' && now.accreditations.some((x) => x.source_id === typed.id), `the page that was typed is lost: ${JSON.stringify(typed)}`);
    await (await member(t, 'admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'what was said of an intake that is over goes in one press, once the next one is compared': async (t) => {
    const p = await member(t, 'staff');
    const id = await enters(p, college());
    const { programs } = await read(p, id);
    const old = programs.flatMap((of) => of.facts.filter((x) => x.table === 'tuition_fees' && x.row.kind === 'tuition').map((x) => ({ ...x, parent: of.id })));
    for (const x of old) {
      await p.api('POST', `/data/facts/${x.table}`, { parent: x.parent, source_id: x.source_id, row: { ...x.row, term: movedTerm('2027-03') } });
      await p.api('PUT', `/data/facts/${x.table}/${x.id}`, { was: x.updated_at, source_id: x.source_id, row: { ...x.row, term: '2026-03' } });
    }
    await confirms(p, id);
    const before = (await facts(p, id)).length;
    await p.open(`/staff/data/u/${id}?source=${old[0].source_id}`);
    await p.sees('The same has been compared for the next intake: this one is no longer needed');
    await p.press('Delete the 2 old ones');
    await p.sees('Delete 2 facts about the intake that is over?');
    await answers(p, 'Delete');
    await p.sees('Deleted');
    const left = await facts(p, id);
    t.check(left.length === before - 2 && !left.some((x) => x.row.term === '2026-03'), `${before} facts, now ${left.length}`);
    await (await member(t, 'admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'of a programme taken from many pages the first are shown, and no fact is left without its way': async (t) => {
    const file = college();
    // Each of these is from a page of its own.
    ['admission_requirements', 'language_routes', 'required_documents'].flatMap((k) => file.programs[0][k]).forEach((x, n) => {
      x.source = `part${n}`;
      file.sources[x.source] = { ...file.sources.guide, url: `${file.sources.guide.url}/${n}`, title: `Part ${n + 1}` };
    });
    const p = await member(t, 'staff');
    const id = await enters(p, file);
    await p.open(`/staff/data/u/${id}?view=programs`);
    if (t.phone) await p.press(/^Global Hospitality/);
    const more = p.page.getByRole('button', { name: /^Show \d+ more pages$/ });
    await more.waitFor();
    const shown = () => p.page.locator('.di-open > li:visible').count();
    t.check((await shown()) === 3, `${await shown()} pages stand above the facts`);
    const unsaid = () => p.page.locator('.da-card').filter({ hasText: 'Open the page first' }).count();
    t.check((await unsaid()) > 0, 'a fact whose page is out of sight does not say why it cannot be confirmed');
    await more.click();
    t.check((await shown()) > 4 && !(await unsaid()), 'the other pages do not come out');
    await (await t.member('admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'by programme one reads what students read, sees what is open, and adds what is missing': async (t) => {
    const { a, id, file } = await stands(t, (x) => x.row.quote === PRICE);
    const p = await member(t, 'staff');
    await p.open(`/staff/data/u/${id}?view=programs`);
    if (t.phone) await p.press(/^Global Hospitality/);
    await p.sees('Students read “not determined” for the tuition fee.');
    await looks(p);
    await press(p, PRICE, 'Confirm');
    await p.sees('Students read everything they need about this programme.');
    // What is added here belongs to this programme.
    await p.press('Add a document');
    const form = p.page.locator('.da-form');
    await form.getByLabel('Document', { exact: true }).selectOption({ label: 'Recommendation letter' });
    await p.type(/^Words of the page/, 'A letter of recommendation');
    await answers(p, 'Save and confirm');
    await gone(p);
    await says(p, 'Recommendation letter', /^Confirmed on/);
    const letters = (await read(p, id)).programs.map((x) => x.facts.filter((y) => y.row.type === 'recommendation').length);
    t.check(letters.join() === '1,0', `the letter belongs to ${letters}`);
    await p.press('See the programme as students do');
    await p.at(`/u/${file.slug}/bachelor-hospitality`);
    await p.unfold('papers');
    await p.sees('Recommendation letter');
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'the general part is edited by two at once; its file comes back with nothing new; it is hidden and shown again': long(async (t) => {
    const { a, id, file } = await stands(t);
    const p = await member(t, 'staff');
    t.allow(/^409 PATCH/);
    const theirs = async (some) => a.api('PATCH', `/data/institutions/${id}`, { was: (await read(a, id)).updated_at, ...some });
    await p.open(`/staff/data/u/${id}?view=general`);
    t.check(!(await p.page.getByRole('button', { name: /^(Hide from students|Delete the institution)$/ }).count()), 'a moderator is offered to hide or delete it');
    await p.press('Edit');
    await p.type('City', '');
    await answers(p, 'Save');
    await p.sees('Fill this in.');
    await p.type('City', 'Ulsan');
    // Another field changed meanwhile is no reason to ask.
    await theirs({ website: `https://${file.slug}.example/en` });
    await answers(p, 'Save');
    await gone(p);
    await p.sees('Ulsan');
    t.check((await read(p, id)).website.endsWith('/en'), 'what the colleague wrote is lost');
    // The same one is.
    await p.press('Edit');
    await p.type('City', 'Daegu');
    await theirs({ city: 'Gwangju' });
    await answers(p, 'Save');
    await p.sees('Somebody changed this while you were writing');
    await p.press('Keep mine');
    await answers(p, 'Save');
    await gone(p);
    t.check((await read(p, id)).place.city === 'Daegu', 'mine was not saved');
    // Who submits: our team or the student, and nothing we cannot do yet.
    await p.press('Edit');
    const who = p.page.getByRole('group', { name: /^Who submits the application/ }).getByRole('radio');
    t.check((await who.count()) === 2, 'two ways are offered');
    t.check(await who.nth(0).isChecked(), 'the file calls it a partner');
    await who.nth(1).check();
    await answers(p, 'Save');
    await gone(p);
    await p.sees('The student themselves');
    t.check((await read(p, id)).submit === 'portal', 'it is no partner any more');

    const saved = await p.file(() => p.press('Download the file'));
    const out = JSON.parse(saved.bytes.toString('utf8'));
    t.check(out.slug === file.slug && out.city === 'Daegu' && out.programs.length === 2, 'the file is about something else');
    await p.press('Import a newer file');
    await p.at('/staff/data/import');
    await chooses(p, [`${file.slug}.json`, out]);
    await p.press('Import as drafts');
    await p.sees('Nothing new: everything in the file is in the catalog already');
    await p.press('Go to the institution');
    await p.at(`/staff/data/u/${id}`);
    await p.press('General');
    await p.press('See the history');
    await p.at(new RegExp(`^/staff/data/log\\?institution=${id}$`));

    await a.open(`/staff/data/u/${id}`);
    await a.press('Hide from students');
    await a.sees(`Hide ${file.name} from students?`);
    await answers(a, 'Hide from students');
    await a.sees('Students do not see it.');
    const g = await t.guest('en');
    await g.open(`/study?q=${encodeURIComponent(file.name)}`);
    await g.sees(/^Nothing found for/);
    await a.press('Show to students again');
    await answers(a, 'Show to students again');
    await a.sees(/^Students see it\./);
    await a.api('DELETE', `/data/institutions/${id}`);
  }, 150),

  'what a student and a visitor say is wrong is answered beside the facts': async (t) => {
    const { a, id, file } = await stands(t);
    const says = (who, part, text) => who.api('POST', '/catalog/reports', { university: file.slug, program: 'bachelor-hospitality', part, text });
    const s = await t.student({ name: 'Malika Karimova', lang: 'en' });
    await says(s, 'price', 'The page shows another price now.');
    await says(await t.guest('en'), 'papers', 'They ask for a copy of the passport only.');
    const p = await member(t, 'staff');
    await p.open(`/staff/data/u/${id}`);
    await p.press(/^Reports/);
    const about = (words) => p.page.locator('.di-report').filter({ hasText: words });
    const first = about('The page shows another price now.');
    // What is written about it stands there too, and can be corrected on the spot.
    await first.getByText('3,100,000 KRW a semester').first().waitFor();
    await first.getByRole('button', { name: 'Send the answer' }).click();
    await first.getByText('Write the answer.').waitFor();
    await first.getByText('It is right as it stands', { exact: true }).click();
    await first.getByLabel('Answer').fill('The price is for the autumn, it has not changed.');
    await first.getByRole('button', { name: 'Send the answer' }).click();
    await p.sees('The answer is sent');
    await first.waitFor({ state: 'detached' });
    // Somebody without an account cannot be answered: what is written stays among us. And a colleague may be quicker.
    const other = about('They ask for a copy of the passport only.');
    await other.getByText('A guest cannot be answered, so only our staff read this.').waitFor();
    await other.getByText('We have corrected it', { exact: true }).click();
    await other.getByLabel('Note for our staff').fill('Corrected.');
    const [{ id: report }] = (await read(a, id)).reports;
    await a.api('POST', `/data/reports/${report}`, { state: 'right', answer: 'It is the page of last year.' });
    t.allow(/^409 POST \/api\/data\/reports/);
    await other.getByRole('button', { name: 'Close the report' }).click();
    await p.sees('A colleague has answered this report already');
    await p.sees('No report waits for an answer');
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'only the answer is lost on the way: sent once more it goes on, and no colleague is blamed for it': long(async (t) => {
    t.allow(/net::ERR_FAILED/);
    t.allow(/404 GET \/api\/data\/institutions\/\d+$/); // its page is still open when the second one is deleted
    const { a, id, file } = await stands(t);
    const loses = (path) => a.page.route(path, async (r) => (await r.fetch(), await r.abort()), { times: 1 });
    const NONE = 'No connection. Check your internet and try again.';
    await a.open('/staff/data/KR');
    await a.press('Add an institution');
    const other = `${file.name} Two`;
    for (const [label, value] of [['Name', other], ['City', 'Demoville'], ['Website', 'https://demo-ikki.example/']]) await a.page.getByRole('dialog').getByLabel(label, { exact: true }).fill(value);
    await loses('**/api/data/institutions');
    await answers(a, 'Add an institution');
    await a.sees(NONE);
    await answers(a, 'Add an institution');
    await a.at(/^\/staff\/data\/u\/\d+$/);
    await a.page.getByRole('heading', { name: other }).first().waitFor();
    await a.api('DELETE', `/data/institutions/${a.page.url().split('/').at(-1)}`);

    // A page that is saved leads to itself, and nobody is asked whether to leave something unsaved.
    await a.open(`/staff/data/u/${id}?view=pages`);
    await a.press('Add a page');
    await a.type('Address', 'https://demo-boshqa.example/rules');
    await a.type('Title', 'Rules of admission');
    await answers(a, 'Add the page');
    await a.sees('Saved');
    await gone(a);
    await a.at(/source=\d+/);
    await a.sees('demo-boshqa.example');

    // The fact, then the word that it is confirmed.
    const { sources } = await read(a, id);
    await a.open(`/staff/data/u/${id}?source=${sources.find((s) => s.title === 'International admission').id}`);
    await looks(a);
    await press(a, PRICE, 'Correct');
    await price(a, '3300000');
    await loses('**/api/data/facts/**');
    await answers(a, 'Save and confirm');
    await a.sees(NONE);
    await loses('**/api/data/confirm');
    await answers(a, 'Save and confirm');
    await gone(a);
    await says(a, PRICE, '3,300,000 KRW a semester');
    await says(a, PRICE, /^Confirmed on/);
    // The new rows are drawn first, what was said before goes right after.
    await t.until(async () => !(await a.page.getByText(NONE).count()), 'it is confirmed, and “no connection” stands beside it');

    // Only its first half has arrived: the change waits, and nobody reads that it is done.
    await loses('**/api/data/facts/**');
    await card(a, 'Application fee').getByRole('button', { name: /^More actions/ }).click();
    await a.press('The page does not say');
    await answers(a, 'The page does not say');
    await says(a, 'Application fee', 'The page no longer says it');
    t.check(!(await a.page.getByText(/^Noted: /).count()), 'it is told as done and waits to be confirmed');
    await press(a, 'Application fee', 'Confirm');
    await says(a, 'Application fee', /^The page does not say, checked on/);
    await t.until(async () => !(await a.page.locator('.da-card').filter({ hasText: 'The page does not say, checked on' }).filter({ hasText: NONE }).count()), 'it is settled, and “no connection” stands beside it');

    const s = await t.student({ lang: 'en' });
    await s.api('POST', '/catalog/reports', { university: file.slug, program: 'bachelor-hospitality', part: 'price', text: 'It is another price.' });
    await a.open(`/staff/data/u/${id}?view=reports`);
    await a.page.getByText('We have corrected it', { exact: true }).click();
    await a.type('Answer', 'Thank you, it is right now.');
    await loses('**/api/data/reports/*');
    await a.press('Send the answer');
    await a.sees('The answer is sent');
    await a.sees('No report waits for an answer');
    await a.api('DELETE', `/data/institutions/${id}`);
  }, 120),

  'the keyboard alone leads through a page and on to the next': async (t) => {
    if (t.phone) return;
    const p = await member(t, 'staff');
    const file = college();
    const id = await enters(p, file);
    await p.open(`/staff/data/u/${id}`);
    const key = (k) => p.page.keyboard.press(k);
    const opens = async () => {
      const [tab] = await Promise.all([p.ctx.waitForEvent('page'), key('o')]);
      await tab.close();
      await p.page.bringToFront();
      await p.sees(/^You opened it/);
    };
    await p.page.getByRole('link', { name: /^International admission/ }).press('Enter');
    await focused(p, '.di-one');
    await opens();
    await key('ArrowDown');
    await focused(p, '.da-card');
    // Row by row, until the button to the next page has the keys.
    let [asked, told] = [0, 0];
    const is = (r) => r.url().endsWith('/api/data/confirm');
    p.page.on('request', (r) => is(r) && asked++);
    p.page.on('response', (r) => is(r.request()) && told++);
    for (let n = 0; n < 30 && !(await p.page.evaluate(() => document.activeElement.matches('.di-after .btn'))); n++) {
      const before = await p.page.evaluate(() => document.activeElement.dataset.card);
      await key('c');
      await p.page.waitForFunction((k) => document.activeElement?.dataset.card !== k, before).catch(() => t.check(false, `the keys stay at row ${n + 1}, ${before}: ${asked} sent, ${told} answered`));
    }
    await p.sees('This page is done');
    await key('Enter');
    await p.page.getByRole('heading', { name: /^DEMO register/ }).waitFor();
    await focused(p, '.di-one');
    await opens();
    await key('ArrowDown');
    await key('c');
    await p.sees('All pages are compared');
    t.check((await facts(p, id)).every((x) => x.state === 'confirmed'), 'something is left');
    await (await t.member('admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'what a program has checked waits for nobody, says so, and a person can still confirm it': async (t) => {
    const { a, id } = await stands(t);
    const p = await member(t, 'staff');
    // The server knows these rows as confirmed by a person; until one of them is confirmed here they come as a program would leave them.
    let price = true;
    await p.page.route(`**/api/data/institutions/${id}`, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      for (const x of json.programs.flatMap((y) => y.facts)) if (x.table === 'tuition_fees' && x.state === 'confirmed' && price) Object.assign(x, { auto: true, checked_by: null });
      await route.fulfill({ response, json });
    });
    await p.open(`/staff/data/u/${id}`);
    await p.sees(/checked automatically, not confirmed by a person yet/);
    t.check(!(await p.page.getByText(/facts? to compare$/).count()), 'they are counted among what must still be compared');
    // Nothing waits on this page: it shows all it has.
    await p.open(`/staff/data/u/${id}?source=${(await facts(a, id)).find((x) => x.table === 'tuition_fees').source_id}`);
    const fee = p.page.locator('.da-card').filter({ hasText: 'Checked automatically' }).first();
    await fee.getByText(/by no person yet/).waitFor();
    t.check(!(await fee.getByText('Confirmed', { exact: true }).count()), 'it is called confirmed');
    const mark = await fee.locator('.mark').count();
    t.check(mark && (await fee.locator('.mark svg').count()), 'the mark has no picture: only its colour would tell');
    const button = fee.getByRole('button', { name: 'Confirm', exact: true });
    t.check((await button.boundingBox()).height >= 48, 'the button is too small for a finger');
    // Like everybody else's: not before the page has been opened.
    await button.click();
    await fee.getByRole('alert').waitFor();
    await looks(p);
    const sent = p.page.waitForResponse((r) => r.url().endsWith('/api/data/confirm') && r.request().method() === 'POST');
    price = false;
    await button.click();
    const { facts: asked } = (await sent).request().postDataJSON();
    t.check((await sent).ok() && asked.length >= 1 && asked.every((x) => x.table === 'tuition_fees'), `sent: ${JSON.stringify(asked)}`);
    await p.page.getByText(/by no person yet/).first().waitFor({ state: 'detached' });
    t.check((await facts(a, id)).every((x) => !x.auto), 'a row a person has confirmed is still marked');
    await a.api('DELETE', `/data/institutions/${id}`);
  },

  'an address of something that is not there, and a server that does not answer': async (t) => {
    const p = await member(t, 'staff');
    t.allow(/^404 GET \/api\/data\/institutions\//);
    await p.open('/staff/data/u/99999999');
    await p.sees('This institution is not in the catalog');
    await p.press('To the catalog');
    await p.at('/staff/data');
    t.allow(/^503 GET/);
    const id = await enters(p, college());
    await p.page.route(`**/api/data/institutions/${id}`, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }));
    await p.page.goto(p.page.url().replace(/\/staff.*/, `/staff/data/u/${id}`));
    await p.page.getByRole('button', { name: 'Try again' }).waitFor();
    await p.page.unroute(`**/api/data/institutions/${id}`);
    await p.press('Try again');
    await p.sees('25 facts to compare');
    await (await t.member('admin')).api('DELETE', `/data/institutions/${id}`);
  },

  'our staff see with the eyes of a student what nobody has checked yet, and nobody else does': long(async (t) => {
    const a = await member(t, 'admin');
    const file = college();
    const id = await enters(a, file);
    const p = await member(t, 'staff');
    // Others walk through the catalog too, and take away what they brought while it is read here.
    t.allow(new RegExp(`^404 GET /api/data/institutions/(?!${id}/)\\d+/rows$`));
    t.allow(/^404 GET \/api\/catalog\/LV$/);
    const writes = [];
    p.page.on('request', (r) => r.method() !== 'GET' && !/\/api\/(auth|notifications)/.test(r.url()) && writes.push(`${r.method()} ${r.url()}`));
    await p.open('/staff/data');
    await p.press(/^See it as a student/);
    await p.at('/staff/data/preview');
    await p.sees('For staff only: unchecked data');
    await p.sees('This is a preview, students see none of it');
    await p.page.getByText(/facts? entered in all/).waitFor({ timeout: 60_000 });
    await p.sees('Choose a level first.');
    const q = (name) => p.page.locator(`[data-q=${name}]`);
    await q('level').getByText('Bachelor', { exact: false }).first().click();
    await q('education').getByText('School', { exact: false }).first().click();
    await q('education').locator('.an-part label').first().click();
    await p.press('See the results');
    await p.at('/staff/data/preview');
    const line = () => p.page.locator('.fr').filter({ hasText: file.name });
    await p.page.getByLabel('University or programme').fill(file.name);
    await p.at(/[?&]q=/); // the address follows a moment after the typing
    await line().waitFor();
    t.check(/25 of 25 facts not checked/.test(flat(await line().innerText())), `the line says: ${flat(await line().innerText())}`);
    t.check(!(await p.page.locator('main a[href^="/u/"], main a[href^="/study"]').count()), 'a link leads out of the preview to the pages of students');
    // The mark stays in sight wherever the page has moved to.
    await p.page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const box = await p.page.locator('.pv-mark').boundingBox();
    t.check(box.y >= 0 && box.y < 120, `the mark has gone to ${box.y}`);
    await p.page.evaluate(() => scrollTo(0, 0));

    // A question from the results is answered here as well, and leads back to where it was asked.
    const ask = p.page.locator('main a[href*="ask="][href*="next="]').first();
    if (await ask.count()) {
      const from = new URL(p.page.url()).search;
      await ask.click();
      await p.sees('One more question');
      await p.press('See the results');
      await line().waitFor();
      t.check(new URL(p.page.url()).search === from, `back at ${p.page.url()} instead of ${from}`);
    }
    await line().getByRole('link', { name: `Open its data: ${file.name}` }).click();
    await p.at(`/staff/data/u/${id}`);
    await p.sees('25 facts to compare');
    t.check(!writes.length, `something was sent: ${writes}`);
    t.check(!(await p.page.evaluate(() => localStorage.getItem('apply_guest'))), 'the answers were kept as those of a visitor');

    // The results come back with the answers, and say which one could not be read.
    t.allow(/^503 GET/);
    await p.page.route(/\/api\/data\/institutions\/\d+\/rows/, (r) => (r.request().url().includes(`/${id}/rows`) ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }) : r.continue()));
    await p.open('/staff/data/preview?ask=all');
    await p.page.getByText(/facts? entered in all/).waitFor({ timeout: 60_000 }); // all of them are read anew
    await p.sees('1 could not be loaded');
    await p.sees(`The results are shown without them: ${file.name}`);
    await p.page.unrouteAll();
    await p.press('Try again');
    await p.page.getByText('1 could not be loaded').waitFor({ state: 'detached', timeout: 30_000 });

    // A visitor is asked to sign in, a student has no such page, and neither gets the rows.
    t.allow(/^40[13] GET \/api\/data/);
    const g = await t.guest('en');
    await g.open('/staff/data/preview');
    const s = await t.student({ lang: 'en' });
    await s.open('/staff/data/preview');
    for (const who of [g, s]) {
      t.check(!(await who.page.locator('.pv').count()), 'the preview opens for somebody who is not one of our staff');
      // As this person, who has a key instead of cookies in the phone app.
      const status = await who.api('GET', `/data/institutions/${id}/rows`).then(() => 200, (e) => Number(/→ (\d+)/.exec(e.message)?.[1]));
      t.check(status === (who === g ? 401 : 403), `the rows answer ${status}`);
    }
    await a.api('DELETE', `/data/institutions/${id}`);
  }, 180),
};
