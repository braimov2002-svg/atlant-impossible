// From the results to «everything is sent»: choosing universities and an intake, one list of papers, the drafts, one press.
import { movedFile } from '../../scripts/calendar.mjs';
import { demoFiles, enters } from '../../scripts/invent.mjs';
import { photo } from '../../scripts/people.mjs';
import { ielts, pdf } from './paper.mjs';

const KEY = 'apply_choice';
/** What the browser itself keeps of papers: the list, and how many files. */
const device = (p) => p.page.evaluate(() => new Promise((done, no) => {
  const ask = indexedDB.open('apply_papers');
  ask.onerror = () => no(ask.error);
  ask.onsuccess = () => {
    const tx = ask.result.transaction(['papers', 'files']);
    const [papers, files] = [tx.objectStore('papers').getAll(), tx.objectStore('files').count()];
    tx.oncomplete = () => (ask.result.close(), done({ types: papers.result.map((x) => x.type), files: files.result }));
  };
}));
/** Adds a file in the first field and waits until it is read. */
const reads = async (p, file) => {
  await p.page.locator('.wy input[type=file]').setInputFiles(file);
  const box = p.page.locator('.wy-papers');
  await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).waitFor({ timeout: 60_000 });
  return box;
};
/** Two universities of the walk's own, whose master takes an IELTS of 5.0 and nothing instead of it, with two intakes: no invented one asks for so little. */
const milder = async (admin) => {
  const like = demoFiles().find((f) => f.slug === 'demo-hangang');
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const word = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 7).padEnd(7, 'q');
    const file = { ...JSON.parse(JSON.stringify(like).replaceAll('demo-hangang', `demo-${word}`)), name: `DEMO ${word[0].toUpperCase()}${word.slice(1)}`, name_local: `DEMO ${word}`, aliases: [] };
    const master = file.programs.find((x) => x.level === 'master');
    master.language_routes = [{ kind: 'certificate', test: 'ielts', min_total: 5, source: 'guide', quote: 'ielts 5 or higher' }];
    master.intakes = file.programs.find((x) => x.level === 'bachelor').intakes;
    file.programs = [master];
    ids.push({ id: await enters(admin.api, movedFile(file)), name: file.name });
  }
  return ids;
};
const registers = async (p, t) => {
  await p.at(/^\/register/);
  await p.type('Ism va familiya', 'Malika Karimova');
  await p.type('Email', `c${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`);
  await p.type('Parol', t.PASSWORD);
  await p.page.getByRole('checkbox').check();
  await p.press('Ro‘yxatdan o‘tish');
};
const tells = async (p, text = 'IELTS 7, maktabni 2025 yilda tugatganman, bakalavrda o‘qimoqchiman') => {
  await p.open('/');
  await p.page.locator('.wy textarea').fill(text);
  await p.page.locator('.wy button[type=submit]').click();
  await p.page.locator('.wy-result[aria-busy=false]').waitFor();
};
const kept = (p) => p.page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), KEY);
const chosen = async (p, choice) => {
  await p.open('/');
  await p.page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, choice]);
  await p.open('/choose');
  await p.page.locator('.ch-list').waitFor();
};
const papers = (p) => p.page.locator('.ch-paper[data-paper=passport]');
const go = (p) => p.page.locator('.ch-bar .btn');
const mine = async (p) => (await p.api('GET', '/applications')).applications;

export default {
  'chosen in the results, kept over a reload, and taken away again': async (t) => {
    const g = await t.guest();
    await tells(g);
    const boxes = g.page.locator('.wy-group .ch-pick input');
    t.check((await boxes.count()) >= 3, 'there is nothing to choose');
    // A university's box is named, big enough for a thumb, and no link to its page.
    const first = boxes.first();
    t.check(/^Tanlash: DEMO /.test(await first.getAttribute('aria-label')), 'the box does not say whose it is');
    const size = await first.boundingBox();
    t.check(size.width >= 48 && size.height >= 48, `too small to press: ${JSON.stringify(size)}`);
    await first.click();
    await boxes.nth(1).click();
    await g.at('/');
    await g.sees('2 ta tanlandi');
    // The bar is in reach wherever the page stands.
    await g.page.evaluate(() => scrollTo(0, 400));
    const bar = await g.page.locator('.ch-bar').boundingBox();
    t.check(bar.y > 0 && bar.y + bar.height <= g.page.viewportSize().height + 1, `the bar is out of reach: ${JSON.stringify(bar)}`);
    await g.page.reload();
    await g.sees('2 ta tanlandi');
    await g.press('Davom etish');
    await g.at('/choose');
    await g.page.locator('.ch-list').waitFor();
    t.check((await g.page.locator('.ch-uni').count()) === 2, 'not both are here');
    await g.page.locator('.ch-uni').first().getByRole('button', { name: /^Tanlovdan olib tashlash: / }).click();
    await g.page.locator('.ch-uni').first().getByRole('button', { name: /^Tanlovdan olib tashlash: / }).click();
    await g.sees('Hali hech narsa tanlanmagan');
    t.check(!(await kept(g)).length, 'something is still kept');
    await g.press('Natijalarga o‘tish');
    await g.at('/');
  },

  'who has left the catalogue drops out, and clearing the answers clears the choice': async (t) => {
    const g = await t.guest();
    await tells(g);
    const id = Number((await t.catalog(g)).universities.find((u) => u.programs.some((x) => x.level === 'bachelor')).id);
    await chosen(g, [{ id }, { id: 987654 }]);
    await t.until(async () => (await kept(g)).map((x) => x.id).join() === `${id}`, 'a university that is gone is still chosen');
    await g.open('/');
    await g.sees('1 ta tanlandi');
    await g.press('Javoblarni o‘chirish');
    await t.until(async () => !(await kept(g)).length, 'the choice outlived the answers');
  },

  'every intake says its days, one is chosen with a reason, and the papers stand there once': async (t) => {
    const g = await t.guest();
    await tells(g);
    const all = (await t.catalog(g)).universities;
    const [a, b] = all.filter((u) => u.country === 'KR' && u.programs.some((x) => x.level === 'bachelor' && x.intakes.length > 1));
    await chosen(g, [{ id: a.id }, { id: b.id }]);
    const uni = g.page.locator(`.ch-uni[data-uni="${a.slug}"]`);
    t.check((await uni.locator('.ch-round').count()) >= 2, 'an intake is missing');
    t.check((await uni.getByRole('radio', { checked: true }).count()) === 1, 'no intake is chosen');
    await uni.locator('.ch-round:has(:checked) .ch-why').waitFor();
    // One passport for both of them.
    t.check((await papers(g).count()) === 1, 'the passport is asked for more than once');
    const other = uni.getByRole('radio', { checked: false }).first();
    const term = await other.getAttribute('value');
    await other.click();
    await t.until(async () => (await kept(g)).find((x) => x.id === a.id)?.term === term, 'the other intake is not kept');
    await g.page.reload();
    t.check((await uni.getByRole('radio', { checked: true }).getAttribute('value')) === term, 'the other intake is forgotten');
    t.check(!/kafolat|\d\s?%/.test(await g.page.locator('.ch').innerText()), 'something is promised, or counted in per cent');
    await g.sees(/Hali hech narsa yuborilmaydi/);
  },

  'a guest registers, comes back to the same choice, and the drafts are there': async (t) => {
    const g = await t.guest();
    await tells(g);
    const [a, b] = t.openPlaces((await t.catalog(g)).universities);
    await chosen(g, [{ id: a.university_id, program: a.program_code }, { id: b.university_id, program: b.program_code }]);
    const terms = await g.page.locator('.ch-round :checked').evaluateAll((all) => all.map((x) => x.value).sort());
    await g.press('Arizalarni tayyorlash');
    await registers(g, t);
    await g.at('/docs');
    const apps = await mine(g);
    t.check(apps.length === 2 && apps.every((x) => x.status === 'draft'), `not two drafts: ${JSON.stringify(apps.map((x) => [x.university.name, x.status]))}`);
    t.check(apps.map((x) => x.term).sort().join() === terms.join(), `another intake than the one shown: ${terms} became ${apps.map((x) => x.term)}`);
    t.check([a, b].every((x) => apps.some((y) => y.university.name === x.name)), 'other universities than the chosen ones');
    await t.until(async () => !(await kept(g)).length, 'what is begun is still in the choice');
  },

  'one draft fails: it is named, and trying again doubles nothing': async (t) => {
    t.allow(/500 POST \/api\/applications|status of 500/);
    const s = await t.student({ profile: true });
    const places = t.openPlaces((await t.catalog(s)).universities).slice(0, 3);
    // The first one is there already.
    await s.api('POST', '/applications', { university_id: places[0].university_id, program_code: places[0].program_code });
    const { term } = (await mine(s))[0];
    await chosen(s, places.map((x, i) => ({ id: x.university_id, program: x.program_code, ...(i ? {} : { term }) })));
    await s.sees('Ariza bor');
    let left = 1;
    await s.page.route('**/api/applications', (r) => (r.request().method() === 'POST' && r.request().postDataJSON().university_id === places[2].university_id && left-- > 0
      ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server"}' }) : r.fallback()));
    await go(s).click();
    const lost = s.page.getByRole('alert').filter({ hasText: places[2].name });
    await lost.waitFor();
    t.check(!(await lost.innerText()).includes(places[1].name), 'one that worked is called failed');
    t.check((await mine(s)).length === 2, 'the others were not begun');
    await s.press('Qayta urinish');
    await s.at('/docs');
    t.check((await mine(s)).length === 3, `doubled or missing: ${(await mine(s)).length}`);
  },

  'everything that is ready goes with one press, and what is not ready stays': async (t) => {
    const s = await t.student({ profile: true });
    const places = t.openPlaces((await t.catalog(s)).universities, 'bachelor', 'student').slice(0, 2);
    const us = t.openPlaces((await t.catalog(s)).universities, 'bachelor', 'us')[0];
    const ids = [];
    for (const x of [...places, us]) ids.push((await s.api('POST', '/applications', { university_id: x.university_id, program_code: x.program_code })).id);
    await s.open('/apps');
    await s.page.locator('.ap-top').waitFor();
    await s.seesNot('Tekshiruvga yuborish');
    for (const id of ids) await t.hands(s.api, id, s.person);
    const detail = await Promise.all(ids.map((id) => s.api('GET', `/applications/${id}`)));
    const ready = detail.filter((d) => !d.blocks.length);
    t.check(ready.length === 3, `not ready: ${JSON.stringify(detail.map((d) => [d.university.name, d.blocks, d.missing]))}`);
    // A master's needs papers that nobody has handed in.
    const [m] = t.openPlaces((await t.catalog(s)).universities, 'master');
    const late = await s.api('POST', '/applications', { university_id: m.university_id, program_code: m.program_code });
    t.check((await s.api('GET', `/applications/${late.id}`)).blocks.length > 0, 'the master is ready as well: nothing is left to tell apart');
    await s.open('/docs');
    await s.press('Tekshiruvga yuborish');
    const sheet = s.page.getByRole('dialog');
    // Before the press: to whom it goes, what they still do themselves, and whose name it is.
    await sheet.getByText(/Universitetga hali ketmaydi/).waitFor();
    await sheet.getByText(/oxirgi tugmani o‘zingiz bosasiz/).waitFor();
    await sheet.getByText(/^Tekshiruvdan keyin o‘zingiz topshirasiz: /).first().waitFor();
    await sheet.getByText('Tekshiruvdan keyin universitetga biz topshiramiz').first().waitFor();
    await sheet.getByText('KARIMOVA MALIKA').waitFor();
    await sheet.getByText('Bular yuborilmaydi.').waitFor();
    const waits = sheet.locator(`[data-app="${late.id}"]`);
    await waits.getByText(/^Hujjat yetishmaydi: ./).waitFor();
    t.check((await waits.getByRole('link').getAttribute('href')) === `/apps/${late.id}`, 'no way to what is missing');
    await sheet.getByRole('button', { name: '3 tasini tekshiruvga yuborish' }).click();
    await sheet.getByRole('heading', { name: 'Tekshiruvga yuborildi' }).waitFor();
    t.check((await sheet.locator('.ch-out.ok').count()) === 3, 'an outcome is missing');
    const now = await mine(s);
    t.check(now.filter((x) => x.status === 'submitted').length === 3, `not sent: ${JSON.stringify(now.map((x) => x.status))}`);
    t.check(now.find((x) => x.id === late.id).status === 'draft', 'one that was not ready was sent');
    await sheet.getByRole('button', { name: 'Arizalarimga' }).click();
    await s.at('/apps');
  },

  'with an application under way there is still a way to more universities': async (t) => {
    const s = await t.student({ profile: true });
    await t.application(s);
    await s.open('/');
    await s.page.locator('.home-next').waitFor();
    await s.press('Universitet qo‘shish');
    await s.page.locator('.wy-group .ch-pick input').first().click();
    await s.sees('1 ta tanlandi');
    await s.open('/');
    await s.page.locator('.home-next').waitFor();
    await s.press('Davom etish');
    await s.at('/choose');
    await s.page.locator('.ch-uni').waitFor();
  },

  'one that fails on the way is named, and sent again alone': async (t) => {
    t.allow(/500 POST \/api\/applications|status of 500/);
    const s = await t.student({ profile: true });
    const ids = [];
    for (const x of t.openPlaces((await t.catalog(s)).universities, 'bachelor', 'student').slice(0, 2)) ids.push((await s.api('POST', '/applications', { university_id: x.university_id, program_code: x.program_code })).id);
    for (const id of ids) await t.hands(s.api, id, s.person);
    let sent = 0;
    let left = 1;
    await s.page.route('**/api/applications/*/submit', (r) => (r.request().url().includes(`/${ids[1]}/`) && left-- > 0
      ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server"}' }) : (sent++, r.fallback())));
    await s.open('/apps');
    await s.press('Tekshiruvga yuborish');
    const sheet = s.page.getByRole('dialog');
    await sheet.getByText(/Universitetga hali ketmaydi/).waitFor();
    await sheet.getByRole('button', { name: '2 tasini tekshiruvga yuborish' }).click();
    await sheet.getByText(/^Yuborilmadi: /).waitFor();
    await sheet.getByRole('button', { name: 'Qayta yuborish' }).click();
    await sheet.getByRole('heading', { name: 'Tekshiruvga yuborildi' }).waitFor();
    t.check(sent === 2, `sent ${sent} times instead of twice`);
    t.check((await mine(s)).every((x) => x.status === 'submitted'), 'one is not sent');
  },

  'the whole way: a sentence and a certificate, two universities, an account, the papers, and one press sends': Object.assign(async (t) => {
    const admin = await t.member('admin');
    const ours = await milder(admin);
    try {
      const g = await t.guest();
      const sent = [];
      g.page.on('request', (r) => r.method() !== 'GET' && sent.push(`${r.method()} ${new URL(r.url()).pathname}`));
      await tells(g, 'IELTS 5, universitetni bitirganman, Koreyaga magistratura');
      // «Koreyaga magistratura» names no wish: it is asked once, and one press answers.
      await g.page.locator('.wy-ask .wy-options').getByRole('button', { name: /^Ha, .*Magistratura/ }).click();
      await g.page.waitForFunction(() => JSON.parse(localStorage.getItem('apply_guest') ?? '{}').goals?.level === 'master');
      // The certificate: read here, recognised, and kept on this device only.
      const box = await reads(g, ielts('5.0'));
      await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
      await box.getByText(/faqat shu qurilmada turadi/).waitFor();
      t.check((await box.getByLabel('Bu qaysi hujjat?').inputValue()) === 'language_cert', 'the certificate is not recognised');
      t.check((await box.getByLabel('Qaysi imtihon?').inputValue()) === 'ielts', 'the exam is not recognised');
      await box.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
      await box.waitFor({ state: 'detached' });
      await g.page.locator('.ch-held [data-held=language_cert]').waitFor();
      t.check(!sent.length, `something was sent before there was an account: ${sent}`);
      // Two universities from the results, over a reload.
      await g.page.reload();
      await g.page.locator('.wy-result[aria-busy=false]').waitFor();
      await g.page.locator('.ch-held [data-held=language_cert]').waitFor();
      t.check((await g.page.getByRole('tab', { name: /^Magistratura/ }).getAttribute('aria-selected')) === 'true', 'the master is not what is shown');
      for (const u of ours) {
        const pick = g.page.getByRole('checkbox', { name: `Tanlash: ${u.name}` });
        // A long list shows its first ones: the rest is behind its button.
        for (let i = 0; i < 6 && !(await pick.count()); i++) await g.page.locator('.wy-group').first().getByRole('button', { name: /yana/i }).last().click();
        await pick.check();
      }
      t.check((await kept(g)).length === 2, `not both are kept: ${JSON.stringify(await kept(g))}`);
      await g.press('Davom etish');
      await g.at('/choose');
      const cert = g.page.locator('.ch-paper[data-paper=language_cert]');
      await cert.waitFor().catch(async () => t.check(false, 'no certificate among: ' + (await g.page.locator('.ch-paper').evaluateAll((l) => l.map((x) => x.dataset.paper + ':' + x.dataset.state).join())) + ' | ' + (await g.page.locator('.ch-uni h2, .ch-uni h3').allInnerTexts()).join()));
      t.check((await cert.count()) === 1 && (await cert.getAttribute('data-state')) === 'here', 'the certificate is asked for although it is here');
      await g.sees(/1 tasi hozircha faqat shu qurilmada/);
      // At one of them the intake after the one we would take, and back; at the other what we would take.
      const rounds = g.page.locator('.ch-uni').first().getByRole('radio');
      t.check((await rounds.count()) === 2, `not two intakes to choose from: ${await rounds.count()}`);
      const [ours1, theirs] = [await rounds.evaluateAll((all) => all.findIndex((x) => x.checked)), await rounds.evaluateAll((all) => all.findIndex((x) => !x.checked))];
      await rounds.nth(theirs).check();
      t.check(!(await rounds.nth(ours1).isChecked()) && (await kept(g)).some((x) => x.term), 'the intake is not kept');
      await rounds.nth(ours1).check();
      const terms = Object.fromEntries((await kept(g)).map((x) => [x.id, x.term]));
      t.check(Object.keys(terms).length === 2 && Object.values(terms).some(Boolean), `the picked intake is not kept: ${JSON.stringify(terms)}`);
      await g.press('Arizalarni tayyorlash');
      await registers(g, t);
      await g.at('/docs');
      const apps = await mine(g);
      t.check(apps.length === 2 && apps.every((x) => x.status === 'draft'), `not two drafts: ${JSON.stringify(apps.map((x) => x.status))}`);
      for (const u of ours) if (terms[u.id]) t.check(apps.find((x) => x.university.name === u.name)?.term === terms[u.id], `another intake than the one picked: ${JSON.stringify([terms, apps.map((x) => x.term)])}`);
      // Only now, and only with their word, the certificate goes into the account.
      const bring = g.page.locator('.ch-held.bring');
      await bring.locator('[data-held=language_cert]').waitFor();
      t.check(!(await g.api('GET', '/documents')).documents.length, 'the certificate was uploaded without asking');
      await bring.getByRole('button', { name: 'Roziman, yuklansin' }).click();
      await bring.waitFor({ state: 'detached' });
      const docs = (await g.api('GET', '/documents')).documents;
      t.check(docs.length === 1 && docs[0].type === 'language_cert' && docs[0].about === 'ielts' && docs[0].name === 'ielts.pdf' && !!docs[0].expires_on, `not the certificate: ${JSON.stringify(docs)}`);
      t.check((await device(g)).files === 0, 'the certificate is still on the device');
      const { needed } = await g.api('GET', '/applications/needed');
      t.check(needed.length > 0 && !needed.some((i) => i.type === 'language_cert' && i.state === 'missing'), 'the certificate is asked for again');
      // The rest: the profile and the other papers. Then one press.
      const { person, family, school, extra } = t.profileOf('KARIMOVA', 'MALIKA');
      const { profile } = await g.api('GET', '/profile');
      t.check(profile.certs.length === 1 && profile.certs[0].score === 5 && !!profile.certs[0].date && profile.goals.level === 'master', `the profile lost what was said: ${JSON.stringify([profile.certs, profile.goals])}`);
      const year = new Date().getFullYear() - 1;
      await g.api('PATCH', '/profile', {
        person: { ...person, birth_date: `${year - 22}-04-12` }, family, school: { ...school, end_year: year - 4 }, extra: { ...profile.extra, citizenship: extra.citizenship },
        uni: { ...profile.uni, name: 'Demo universiteti', city: 'Tashkent', end_year: year, grade: 4.4, scale: '5' },
      });
      for (const a of apps) await t.hands(g.api, a.id, 'Malika Karimova');
      const detail = await Promise.all(apps.map((a) => g.api('GET', `/applications/${a.id}`)));
      t.check(detail.every((d) => !d.blocks.length), `not ready: ${JSON.stringify(detail.map((d) => [d.university.name, d.blocks, d.missing]))}`);
      await g.open('/docs');
      await g.press('Tekshiruvga yuborish');
      const sheet = g.page.getByRole('dialog');
      await sheet.getByText(/Universitetga hali ketmaydi|xodimlarimizga boradi/).first().waitFor();
      await sheet.getByRole('button', { name: '2 tasini tekshiruvga yuborish' }).click();
      await sheet.getByRole('heading', { name: 'Tekshiruvga yuborildi' }).waitFor();
      t.check((await mine(g)).every((x) => x.status === 'submitted'), 'not both are sent');
    } finally {
      for (const u of ours) await admin.api('POST', `/data/institutions/${u.id}/state`, { state: 'hidden' });
    }
  }, { limit: 150_000 }),

  'the kind of a paper is corrected, a second one takes its place, and deleting the answers deletes both': async (t) => {
    const g = await t.guest();
    await tells(g);
    // Nothing on it says what it is: then only the person knows.
    let box = await reads(g, { name: 'varaq.pdf', mimeType: 'application/pdf', buffer: pdf('Good morning, the weather is fine today and tomorrow.') });
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await box.getByText('Taniy olmadik, o‘zingiz tanlang.').waitFor();
    await box.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await box.getByText('Hujjat turini tanlang.').waitFor();
    await box.getByLabel('Bu qaysi hujjat?').selectOption('passport');
    await box.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await g.page.locator('.ch-held [data-held=passport]').getByText(/varaq\.pdf/).waitFor();
    // Recognised as a diploma, and it is none.
    box = await reads(g, { name: 'ikki.pdf', mimeType: 'application/pdf', buffer: pdf('BAKALAVR DIPLOMI', 'Toshkent davlat universiteti') });
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    t.check((await box.getByLabel('Bu qaysi hujjat?').inputValue()) === 'uni_diploma', 'the diploma is not recognised');
    await box.getByLabel('Bu qaysi hujjat?').selectOption('passport');
    await box.getByText('Shu turdagi avvalgi hujjat o‘rniga qo‘yiladi.').waitFor();
    // What the paper says is not wanted: only the paper itself.
    for (const x of (await box.getByRole('checkbox', { checked: true }).all()).reverse()) if (!/^Bu hujjatni saqlab/.test(await x.evaluate((e) => e.closest('label').innerText))) await x.uncheck();
    await box.getByRole('button', { name: 'Saqlash', exact: true }).click();
    await g.page.locator('.ch-held [data-held=passport]').getByText(/ikki\.pdf/).waitFor();
    t.check(JSON.stringify(await device(g)) === JSON.stringify({ types: ['passport'], files: 1 }), `not one passport: ${JSON.stringify(await device(g))}`);
    await g.press('Javoblarni o‘chirish');
    await g.page.locator('.ch-held').waitFor({ state: 'detached' });
    await t.until(async () => (await device(g)).files === 0, 'the papers outlived the answers');
    await g.page.reload();
    await g.page.locator('.wy textarea').waitFor();
    t.check(!(await g.page.locator('.ch-held').count()), 'the papers are back after a reload');
  },

  'a student keeps it at once in the account, and signing out leaves nothing of a visitor on the device': async (t) => {
    const s = await t.student();
    await tells(s);
    const box = await reads(s, ielts('6.0', 'natija.pdf'));
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await box.getByText(/hisobingizga yuklanadi/).waitFor();
    await box.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
    await box.waitFor({ state: 'detached' });
    const { documents } = await s.api('GET', '/documents');
    t.check(documents.length === 1 && documents[0].type === 'language_cert' && documents[0].about === 'ielts', `not in the account: ${JSON.stringify(documents)}`);
    t.check(!(await s.page.locator('.ch-held').count()), 'it is kept on the device as well');

    // Somebody keeps a paper as a visitor, signs up, does not agree, and leaves.
    const g = await t.guest();
    await tells(g);
    const kept = await reads(g, ielts('5.5'));
    await kept.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await kept.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
    await g.page.locator('.ch-held [data-held]').waitFor();
    await g.open('/register');
    await registers(g, t);
    await g.page.locator('.ch-held.bring').waitFor();
    await g.open('/settings');
    await g.press('Chiqish');
    await g.at('/');
    await t.until(async () => (await device(g)).files === 0, 'the paper is still there for the next person');
    await g.page.locator('.wy textarea').waitFor();
    t.check(!(await g.page.locator('.ch-held').count()), 'the paper is still shown');
  },

  'a paper that cannot be uploaded is named, stays, and goes at the second try': async (t) => {
    t.allow(/500 POST \/api\/documents|status of 500/);
    const g = await t.guest();
    await tells(g);
    const box = await reads(g, ielts('5.5'));
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await box.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
    await g.page.locator('.ch-held [data-held]').waitFor();
    await g.open('/register');
    await registers(g, t);
    const bring = g.page.locator('.ch-held.bring');
    await bring.waitFor();
    // The app itself tries three times.
    let left = 3;
    await g.page.route('**/api/documents', (r) => (r.request().method() === 'POST' && left-- > 0 ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server_error"}' }) : r.fallback()));
    await bring.getByRole('button', { name: 'Roziman, yuklansin' }).click();
    await bring.getByRole('alert').waitFor({ timeout: 20_000 });
    t.check((await device(g)).files === 1, 'it is gone although it did not arrive');
    await bring.getByRole('button', { name: 'Qolganini qayta yuklash' }).click();
    await bring.waitFor({ state: 'detached' });
    t.check((await g.api('GET', '/documents')).documents.length === 1, 'doubled or missing');
  },
  'a paper kept here belongs to one person: out of sight when the session ends, back for the same one, gone for another': async (t) => {
    t.allow(/401 /);
    const g = await t.guest();
    await tells(g);
    const box = await reads(g, ielts('5.5', 'sirli.pdf'));
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await box.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
    await g.page.locator('.ch-held [data-held]').waitFor();
    await g.open('/register');
    await registers(g, t);
    await g.page.locator('.ch-held.bring [data-held=language_cert]').waitFor();
    const { user } = await g.api('GET', '/auth/state');
    // The session ends by itself: a visitor at this device sees nothing of it.
    await g.ends();
    await g.open('/');
    await g.page.locator('.wy textarea').waitFor();
    t.check(!(await g.page.locator('.ch-held').count()), 'a visitor sees somebody else’s paper');
    t.check((await device(g)).files === 1, 'the paper is lost with the session');
    // The same person comes back.
    await g.api('POST', '/auth/login', { email: user.email, password: t.PASSWORD });
    await g.open('/docs');
    await g.page.locator('.ch-held.bring').getByText(/sirli\.pdf/).waitFor();
    // Somebody else signs in here.
    const other = await t.student();
    await g.ends();
    await g.as(await other.session());
    await g.open('/docs');
    await t.until(async () => (await device(g)).files === 0, 'the paper is still there for another person');
    t.check(!(await g.page.locator('.ch-held').count()), 'another person is offered the paper');
  },

  'whoever signs in to an account of their own is first asked whether the papers here are theirs': async (t) => {
    const s = await t.student();
    const g = await t.guest();
    await tells(g);
    const box = await reads(g, ielts('5.5', 'sirli.pdf'));
    await box.getByRole('checkbox', { name: /^Bu hujjatni saqlab qo‘yish/ }).check();
    await box.getByRole('button', { name: 'Qo‘shish va saqlash' }).click();
    await g.page.locator('.ch-held [data-held]').waitFor();
    await g.as(await s.session());
    await g.open('/docs');
    const bring = g.page.locator('.ch-held.bring');
    await bring.getByRole('heading', { name: 'Shu qurilmada 1 ta hujjat bor. Ular siznikimi?' }).waitFor();
    t.check(!/sirli|IELTS/.test(await bring.innerText()), 'the paper is named before anybody said that it is theirs');
    await bring.getByRole('button', { name: 'Ha, meniki' }).click();
    await bring.getByText(/sirli\.pdf/).waitFor();
    await g.page.reload();
    await bring.getByRole('button', { name: 'Roziman, yuklansin' }).waitFor();
  },

  'two photos of one diploma become one PDF, and two ready files are never cut to one in silence': async (t) => {
    const s = await t.student();
    await tells(s);
    const buffer = Buffer.from(await photo().arrayBuffer());
    const input = s.page.locator('.wy input[type=file]');
    const box = s.page.locator('.wy-papers');
    await input.setInputFiles([{ name: 'bir.jpg', mimeType: 'image/jpeg', buffer }, { name: 'ikki.jpg', mimeType: 'image/jpeg', buffer }]);
    const keeps = box.locator('.ch-keep');
    for (const i of [0, 1]) {
      await keeps.nth(i).getByRole('checkbox').check({ timeout: 90_000 });
      await keeps.nth(i).getByLabel('Bu qaysi hujjat?').selectOption('uni_diploma');
    }
    await keeps.nth(1).getByText(/^Bitta hujjatning sahifalari deb olamiz/).waitFor();
    await box.getByRole('button', { name: /saqlash$/i }).last().click();
    await box.waitFor({ state: 'detached', timeout: 30_000 });
    const { documents } = await s.api('GET', '/documents');
    t.check(documents.length === 1 && documents[0].type === 'uni_diploma' && documents[0].mime === 'application/pdf', `not one PDF: ${JSON.stringify(documents)}`);
    const file = (await s.paper(documents[0].id)).toString('latin1');
    t.check(/\/Count 2\b/.test(file), 'a page of it is lost');
    await input.setInputFiles(['a.pdf', 'b.pdf'].map((name) => ({ name, mimeType: 'application/pdf', buffer: pdf('BAKALAVR DIPLOMI', 'Toshkent davlat universiteti', name) })));
    for (const i of [0, 1]) await keeps.nth(i).getByRole('checkbox').check({ timeout: 60_000 });
    await box.getByRole('button', { name: /saqlash$/i }).last().click();
    await box.getByText(/^Bitta hujjatga ikkita fayl: a\.pdf, b\.pdf/).first().waitFor();
    t.check((await s.api('GET', '/documents')).documents.length === 1, 'one of two files was taken in silence');
  },

  'no answer to sending: it says so, looks again by itself, and sends nothing twice': async (t) => {
    t.allow(/ERR_|fetch/);
    const s = await t.student({ profile: true });
    const ids = [];
    for (const x of t.openPlaces((await t.catalog(s)).universities, 'bachelor', 'student').slice(0, 2)) ids.push((await s.api('POST', '/applications', { university_id: x.university_id, program_code: x.program_code })).id);
    for (const id of ids) await t.hands(s.api, id, s.person);
    // With two that can go the one press stands first, also on the home page.
    await s.open('/');
    await s.page.locator('.ch-ready.brand').getByText('2 ta ariza tekshiruvga tayyor').waitFor();
    t.check(!(await s.page.locator('.home-next').count()), 'a single one of them is named as the next step');
    await s.press('Tekshiruvga yuborish');
    const sheet = s.page.getByRole('dialog');
    let posts = 0;
    let away = true;
    // It arrives, and the answer is lost; then nobody can be asked.
    await s.page.route('**/api/applications/*/submit', async (r) => (posts++, await r.fetch(), r.abort()));
    await s.page.route(/\/api\/applications\/\d+$/, (r) => (away && posts ? r.abort() : r.fallback()));
    await sheet.getByRole('button', { name: '2 tasini tekshiruvga yuborish' }).click();
    await sheet.getByRole('heading', { name: 'Yetib borgani noma’lum' }).waitFor();
    t.check((await sheet.locator('.ch-out.warn').count()) === 2, 'it is called sent, or not sent');
    away = false;
    await sheet.getByRole('heading', { name: 'Tekshiruvga yuborildi' }).waitFor({ timeout: 40_000 });
    await sheet.getByText('Universitetga hali ketmadi.').waitFor();
    t.check(posts === 2, `sent ${posts} times instead of twice`);
  },

  'the page is laid out at once, in Safari too': async (t) => {
    const g = await t.guest();
    await tells(g);
    const places = t.openPlaces((await t.catalog(g)).universities).slice(0, 3);
    await chosen(g, places.map((x) => ({ id: x.university_id, program: x.program_code })));
    // Grids within grids are laid out several times over at every level there: at eight levels each change took seconds.
    const took = await g.page.evaluate(() => {
      const box = document.querySelector('.ch');
      const lay = () => {
        const all = [340, 350, 360].map((w) => {
          box.style.width = `${w}px`;
          const from = performance.now();
          void box.offsetHeight;
          return performance.now() - from;
        });
        box.style.width = '';
        return Math.round(Math.min(...all));
      };
      const out = { all: lay() };
      for (const part of ['.ch-unis', '.ch-list', '.ch-bar']) {
        const e = box.querySelector(part);
        e.style.display = 'none';
        out[`without ${part}`] = lay();
        e.style.display = '';
      }
      return out;
    });
    t.check(took.all < 150, `it takes too long: ${JSON.stringify(took)} ms`);
  },

  'the focus never hides behind the bar, the list is one press away, and one more university is found in the results': async (t) => {
    const g = await t.guest();
    await tells(g);
    const places = t.openPlaces((await t.catalog(g)).universities).slice(0, 3);
    await chosen(g, places.map((x) => ({ id: x.university_id, program: x.program_code })));
    const behind = async () => {
      const seen = [];
      for (let i = 0; i < 70; i++) {
        await g.page.keyboard.press('Tab');
        const look = () => g.page.evaluate(() => {
          const e = document.activeElement;
          const bar = document.querySelector('.ch-bar');
          if (!bar || e === document.body || bar.contains(e) || !e.closest('#main')) return '';
          const [a, b] = [e.getBoundingClientRect(), bar.getBoundingClientRect()];
          return a.bottom > b.top + 1 && a.top < b.bottom ? `${e.tagName} ${e.textContent.slice(0, 40)}` : '';
        });
        // Firefox moves the page to it in its own time.
        let x = await look();
        for (let k = 0; x && k < 10; k++) x = await g.page.waitForTimeout(100).then(look);
        if (x) seen.push(x);
      }
      return seen;
    };
    let bad = await behind();
    t.check(!bad.length, `behind the bar on /choose: ${bad.join(' | ')}`);
    await g.page.locator('.ch-to').click();
    await t.until(() => g.page.evaluate(() => { const y = document.querySelector('.ch-list > h2').getBoundingClientRect().top; return y >= 0 && y < 200; }), 'the list did not come into sight');
    await g.page.getByRole('main').getByRole('link', { name: 'Universitet qo‘shish' }).click();
    await g.page.waitForFunction(() => document.activeElement?.matches('.wy-result > h2'));
    const top = await g.page.locator('.wy-result > h2').evaluate((e) => e.getBoundingClientRect().top);
    t.check(top >= 0 && top < 250, `the results are out of sight: ${top}`);
    bad = await behind();
    t.check(!bad.length, `behind the bar in the results: ${bad.join(' | ')}`);
  },

  'whoever goes elsewhere while the drafts are made is not pulled back, and is told that they are there': async (t) => {
    const s = await t.student({ profile: true });
    const places = t.openPlaces((await t.catalog(s)).universities).slice(0, 2);
    await chosen(s, places.map((x) => ({ id: x.university_id, program: x.program_code })));
    let open;
    const gate = new Promise((ok) => (open = ok));
    await s.page.route('**/api/applications', async (r) => (r.request().method() === 'POST' && (await gate), r.fallback()));
    await go(s).click();
    await s.sees(/^Tayyorlanmoqda: 1/);
    await s.page.locator('.ch-head a').first().click();
    await s.at(/^\/(?!choose)./);
    open();
    await s.sees('2 ta ariza tayyorlandi, hali yuborilmadi. Endi hujjatlarni yuklang.');
    await s.at(/^\/(?!choose)./);
    t.check((await mine(s)).length === 2 && !(await kept(s)).length, 'not both are begun, or still in the choice');
  },

  'a question that is open is answered from the choice, and leads back to it': async (t) => {
    const g = await t.guest();
    await tells(g, 'bakalavrda o‘qimoqchiman');
    await g.page.locator('.wy-group[data-group=answers] .ch-pick input').first().click();
    await g.press('Davom etish');
    await g.at('/choose');
    await g.sees(/^Javob kerak: /);
    await g.press('Javob berish');
    await g.at(/^\/study\/answers\?q=.*next=%2Fchoose/);
  },
};
