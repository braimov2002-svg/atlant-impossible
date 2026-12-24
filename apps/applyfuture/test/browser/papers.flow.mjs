import { createHash } from 'node:crypto';
import { LEFT_SCHOOL, moved } from '../../scripts/calendar.mjs';
import { pdf, photo, sends } from '../../scripts/people.mjs';
import { certNeeded, certsFor } from '../../src/shared/catalog.ts';

const file = (name, mimeType, buffer) => ({ name, mimeType, buffer });
const pdfFile = async (title, name = 'MALIKA KARIMOVA') => {
  const f = pdf(title, name);
  return file(f.name, f.type, Buffer.from(await f.arrayBuffer()));
};
const portrait = async () => file('rasm.png', 'image/png', Buffer.from(await photo().arrayBuffer()));
/** A photographed page, drawn by the browser itself. */
const shot = async (p, name, words, [width, height] = [1500, 2000]) => {
  const url = await p.page.evaluate(([text, w, h]) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const x = c.getContext('2d');
    x.fillStyle = '#f7f5ee';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#1c2b56';
    x.font = `${Math.round(w / 12)}px serif`;
    x.fillText(text, w / 10, h / 5);
    return c.toDataURL('image/jpeg', 0.8);
  }, [words, width, height]);
  return file(name, 'image/jpeg', Buffer.from(url.split(',')[1], 'base64'));
};
/** Presses a button that opens the list of files, and chooses these. */
const choose = async (p, files, button = 'Fayl tanlash') => {
  const [list] = await Promise.all([p.page.waitForEvent('filechooser'), p.press(button)]);
  await list.setFiles(files);
};
const sheet = (p, title) => p.page.getByRole('dialog', { name: title }).waitFor();
const papers = async (p) => (await p.api('GET', '/documents')).documents;
const rows = async (p) => (await p.api('GET', '/applications')).applications;
const left = async (p) => Number(/^Yana (\d+)\sta hujjat kerak$/.exec(await p.page.locator('.answer').innerText())?.[1]);
/** The message comes in over the foot of the page once the sheet has gone: a press begun before would end on it. */
const settled = (p) => p.page.waitForFunction(() => !document.querySelector('dialog') && !document.querySelector('.toasts')?.getAnimations({ subtree: true }).length);
/** On a phone what is uploaded has a tab of its own; on a computer it stands beside the list. */
const mine = (t, p) => t.phone && p.press(/^Yuklangan \d+$/);
const sent = async (p) => {
  await p.press('Yuklash');
  await p.sees('Hujjat yuklandi');
};
/** Applies to this many universities with such a programme. */
const applies = async (t, p, such, many = 1, level = 'bachelor') => {
  const { universities } = await t.catalog(p);
  const of = (x) => universities.find((u) => u.id === x.university_id).programs.find((y) => y.code === x.program_code);
  const places = t.openPlaces(universities, level).filter((x) => such(of(x))).slice(0, many);
  for (const x of places) Object.assign(x, await p.api('POST', '/applications', { university_id: x.university_id, program_code: x.program_code }));
  t.check(places.length === many, `only ${places.length} such programmes`);
  return places;
};

export default {
  'without an application one prepares what everybody needs, paper after paper': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.sees('Avval shu 5 ta hujjatni tayyorlang');
    await s.press('Yuklashni boshlash');
    await sheet(s, 'Xorijga chiqish pasporti');
    await choose(s, await pdfFile('Passport'));
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    await s.press('Keyingisi');
    await sheet(s, 'Foto');
    await choose(s, await portrait());
    await s.press('Yuklash');
    await s.sees('Yana 3 ta hujjat kerak');
    // The one after it is offered: the keyboard may go on at once.
    t.check(/^Attestat yoki kollej diplomi: Yuklash$/.test(await s.page.locator('.pa-next').getAttribute('aria-label')), 'the next paper should stand out');
    await s.open('/docs');
    await s.sees('5 ta hujjatdan 2 tasi tayyor');
    const [a, b] = await papers(s);
    t.check(a.expires_on === '2034-01-31' && b.mime === 'image/jpeg', `kept: ${JSON.stringify([a, b])}`);
  },

  'one paper serves every university that asks for it, and the last one leads to the application': async (t) => {
    const s = await t.student({ profile: true });
    await t.application(s, { papers: true });
    await s.open('/docs');
    await s.sees('Hamma hujjatlar tayyor');
    // Some ask for nothing that is not here already: go on to one that does.
    let second, docs;
    for (let nth = 0; !docs || docs.done === docs.total; nth++) {
      second = await t.application(s, { nth, by: 'student' });
      ({ docs } = (await rows(s)).find((x) => x.id === second.id));
    }
    await s.open('/docs');
    const n = await left(s);
    t.check(n > 0 && n < docs.total, `${n} papers are asked for, though the second application needs ${docs.total} and some are here`);
    await s.sees(second.name);
    await t.hands(s.api, second.id, s.person);
    await s.open('/docs');
    await s.sees('Hamma hujjatlar tayyor');
    await s.press(/^Arizani ochish$/);
    await s.at(new RegExp(`^/apps/(${(await rows(s)).map((x) => x.id).join('|')})$`));
  },

  'a certificate counts for its own exam only': async (t) => {
    const s = await t.student({ profile: { certs: [] } });
    await applies(t, s, (x) => certNeeded(x) && certsFor(x).every((y) => y.test === 'ielts'));
    await s.open('/docs');
    const n = await left(s);
    await s.press('IELTS sertifikati: Yuklash');
    await sheet(s, 'IELTS sertifikati');
    await choose(s, await pdfFile('TOPIK'));
    await s.page.getByLabel('Imtihon').selectOption({ label: 'TOPIK' });
    await s.sees('Bu yerga kerak: IELTS');
    await sheet(s, 'TOPIK sertifikati');
    await sent(s);
    // One we have no name for becomes a paper of its own.
    await mine(t, s);
    await s.press('Boshqa hujjat qo‘shish');
    await s.press(/^Til sertifikati/);
    await choose(s, await pdfFile('HSK'));
    await s.page.getByLabel('Imtihon').selectOption({ label: 'Boshqa sertifikat' });
    await s.type('Bu qanday hujjat', 'HSK 4');
    await sent(s);
    await s.sees('TOPIK sertifikati');
    await s.sees('HSK 4');
    t.check((await left(s)) === n, 'neither of them is what this university asks for');
    if (t.phone) await s.press(/^Kerak \d+$/);
    await s.press('IELTS sertifikati: Yuklash');
    await choose(s, await pdfFile('IELTS'));
    await sent(s);
    await s.sees(`Yana ${n - 1}\u00a0ta hujjat kerak`);
    const about = (await papers(s)).map((d) => `${d.type} ${d.type === 'other' ? d.title : d.about}`);
    t.check(about.join() === 'language_cert topik,language_cert ielts,other HSK 4', `kept as: ${about}`);
  },

  'a letter is for one university, a paper nobody asked for is for none': async (t) => {
    const s = await t.student({ profile: true });
    const [a, b] = await applies(t, s, (x) => x.docs.some((d) => d.type === 'motivation' && d.required && !d.later), 2, 'master');
    // A third one wants a paper that has no name of its own.
    const c = await t.application(s, { sent: true });
    await (await t.member()).api('POST', `/applications/${c.id}/status`, { status: 'fix', note: 'Universitet so‘radi.', ask: [{ type: 'other', note: 'Universitet shakli.' }] });
    await s.open('/docs');
    const n = await left(s);
    const letters = s.page.getByRole('button', { name: 'Motivatsion xat va o‘quv reja: Yuklash', exact: true });
    t.check((await letters.count()) === 2, 'each of the two should ask for a letter of its own');
    await letters.first().click();
    await choose(s, await pdfFile('Xat'));
    await sent(s);
    await s.sees(`Yana ${n - 1}\u00a0ta hujjat kerak`);
    t.check((await letters.count()) === 1, 'the other university still waits for its letter');
    await mine(t, s);
    await s.sees(new RegExp(`^(${a.name}|${b.name}) uchun$`));
    await s.press('Boshqa hujjat qo‘shish');
    await s.press(/^Boshqa hujjat$/);
    await s.sees('Qaysi universitet uchun?');
    await s.press('Bularning hech biri emas');
    await choose(s, await pdfFile('Diplom'));
    await s.type('Bu qanday hujjat', 'Olimpiada diplomi');
    await sent(s);
    await s.sees('Olimpiada diplomi');
    t.check((await left(s)) === n - 1, 'a paper of one’s own should not count for a university');
  },

  'a day the university has not announced is called an estimate': async (t) => {
    const s = await t.student({ profile: true });
    await t.application(s, { by: 'student' });
    let sure = false;
    let by = moved('2027-02-05');
    const said = `${+by.slice(8)}.${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][by.slice(5, 7) - 1]}gacha`;
    await s.page.route(/\/api\/applications(\/needed)?$/, async (r) => {
      const response = await r.fetch();
      const body = (await response.text()).replace(/"send_by":("[^"]*"|null)/g, `"send_by":"${by}"`).replace(/"close_sure":\w+/g, `"close_sure":${sure}`);
      await r.fulfill({ response, body });
    });
    await s.open('/docs');
    await s.sees(new RegExp(`Arizani bizga taxminan ${said} yuboring, aniq kun hali e’lon qilinmagan\\.`));
    await s.sees(new RegExp(`^Taxminan ${said}`));
    sure = true;
    await s.open('/docs');
    await s.sees(new RegExp(`Arizani bizga ${said} yuboring\\.`));
    await s.seesNot(/taxminan/i);
    // Our own day has passed: whoever submits it themselves is told the day of the university, as in the application.
    by = '2026-01-10';
    await s.open('/docs');
    await s.sees(/tekshirib ulgurmasligimiz mumkin\. Arizani bugunoq yuboring yoki bizni kutmay, o‘zingiz topshiring\./);
    await s.sees(/^Universitet \d+.\S+gacha qabul qiladi/);
    await s.seesNot(/muddati .* edi/);
  },

  'with many applications each one is on the page, two to one university can be told apart': async (t) => {
    const s = await t.student({ profile: true });
    const { universities } = await t.catalog(s);
    const twice = universities.map((u) => u.programs.flatMap((x) => t.openPlaces([{ ...u, programs: [x] }]).map((place) => ({ ...place, says: x.name.uz })))).find((x) => x.length > 1).slice(0, 2);
    for (const x of twice) await s.api('POST', '/applications', { university_id: x.university_id, program_code: x.program_code });
    for (let nth = 0; (await rows(s)).length < 9; nth++) await t.application(s, { nth, by: '' }).catch(() => {});
    await s.open('/docs');
    const fold = s.page.locator('.pa-line .fold');
    if (await fold.count()) await fold.locator('summary').click();
    await s.page.locator('.pa-line a[href^="/apps/"]').first().waitFor();
    const links = await s.page.locator('.pa-line a[href^="/apps/"]').evaluateAll((all) => [...new Set(all.filter((x) => x.checkVisibility()).map((x) => x.getAttribute('href')))].sort());
    t.check(links.join() === (await rows(s)).map((x) => `/apps/${x.id}`).sort().join(), `links: ${links}`);
    for (const x of twice) await s.sees(new RegExp(`^${x.says.replace(/['()]/g, '.')}, `));
  },

  'photographed pages are turned, put in order and become one PDF that opens as pictures': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Attestat yoki kollej diplomi: Yuklash');
    await choose(s, [await shot(s, '1.jpg', 'Birinchi'), await shot(s, '2.jpg', 'Ikkinchi', [2000, 1500]), await shot(s, '3.jpg', 'Uchinchi')]);
    await s.press('3-sahifa');
    await s.press('O‘chirish');
    await s.sees(/2 sahifa bitta PDF bo‘lib yuklanadi/);
    await s.press('Burish');
    await s.press('Oldinroq');
    // Leaving by mistake is asked about first.
    await s.page.keyboard.press('Escape');
    await sheet(s, '2 ta rasm hali yuklanmagan');
    await s.press('Qolish');
    // Told that it is uploaded, one presses it at once: by then the list no longer asks for it, however slow the line is.
    await s.page.route('**/api/documents', async (r) => (r.request().method() === 'GET' && (await new Promise((go) => setTimeout(go, 1500))), await r.fallback()));
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    await settled(s);
    await s.press(/^Attestat yoki kollej diplomi/);
    const pages = s.page.locator('.view img');
    await pages.nth(1).waitFor();
    const sizes = await pages.evaluateAll((all) => Promise.all(all.map(async (x) => (await x.decode(), [x.naturalWidth, x.naturalHeight]))));
    t.check(JSON.stringify(sizes) === '[[1500,2000],[1500,2000]]', `the lying page was turned upright: ${JSON.stringify(sizes)}`);
  },

  'photographed pages are not lost by «back», by a reload or by looking into the list of files': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/');
    await s.press('Hujjatlar');
    await s.press('Attestat yoki kollej diplomi: Yuklash');
    // Nobody listens, so the browser closes the list by itself, as «Cancel» does. Firefox leaves it open.
    if (t.engine !== 'firefox') {
      await s.press('Fayl tanlash');
      await s.page.waitForTimeout(300);
      await sheet(s, 'Attestat yoki kollej diplomi');
    }
    await choose(s, await shot(s, '1.jpg', 'Birinchi'));
    await s.sees('Burish');
    await s.page.goBack();
    await sheet(s, '1 ta rasm hali yuklanmagan');
    await s.press('Qolish');
    let asked = 0;
    s.page.on('dialog', (d) => (asked++, d.dismiss()));
    await s.page.reload({ timeout: 1500 }).catch(() => {});
    t.check(asked === 1, 'a reload should ask first');
    await s.sees('Burish');
    await s.page.goBack();
    await s.press('Chiqib ketish');
    await s.page.getByRole('dialog').waitFor({ state: 'detached' });
    await s.at('/docs');
    await s.page.goBack();
    await s.at('/');
    t.check((await papers(s)).length === 0, 'nothing should be uploaded');
  },

  'an upload that was stopped keeps its pages and is sent once more only when asked to': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Attestat yoki kollej diplomi: Yuklash');
    await choose(s, [await shot(s, '1.jpg', 'Birinchi'), await shot(s, '2.jpg', 'Ikkinchi')]);
    await s.sees(/2 sahifa bitta PDF/);
    let tries = 0;
    // The first one never gets through.
    await s.page.route('**/api/files', (r) => (++tries === 1 ? undefined : r.continue()));
    const send = s.page.getByRole('button', { name: 'Yuklash', exact: true });
    await Promise.all([s.page.waitForRequest((r) => r.method() === 'POST'), send.dblclick()]);
    // At once it would be the second press of a double one.
    await s.page.waitForTimeout(900);
    await s.press('To‘xtatish');
    await send.waitFor();
    await s.press('2-sahifa');
    t.check(tries === 1 && !(await papers(s)).length, `sent ${tries} times`);
    await send.click();
    await s.sees('Hujjat yuklandi');
    t.check(tries === 2 && (await papers(s)).length === 1, `sent ${tries} times`);
  },

  'whoever presses «Esc» again and again, or wants to leave just as it is done, loses nothing': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Attestat yoki kollej diplomi: Yuklash');
    await choose(s, await shot(s, '1.jpg', 'Birinchi'));
    await s.sees('Burish');
    const asked = s.page.getByRole('dialog', { name: '1 ta rasm hali yuklanmagan' });
    for (const state of ['visible', 'detached', 'visible', 'detached', 'visible']) {
      await s.page.keyboard.press('Escape');
      await asked.waitFor({ state });
    }
    await s.press('Qolish');
    await s.sees('Burish');
    let arrive;
    const road = new Promise((done) => (arrive = done));
    await s.page.route('**/api/documents', async (r) => (r.request().method() === 'POST' && (await road), r.continue()));
    await s.press('Yuklash');
    await s.press('Yopish');
    await sheet(s, 'Yuklash to‘xtatilsinmi?');
    arrive();
    await s.sees('Hujjat yuklandi');
    await s.page.waitForFunction(() => !document.querySelector('dialog') && !document.body.style.overflow);
    t.check((await papers(s)).length === 1, 'it should be there');
  },

  'the second tap of a double one chooses nothing in what has just come up': async (t) => {
    const s = await t.student({ profile: true });
    await s.open(t.phone ? '/docs?tab=mine' : '/docs');
    const add = s.page.getByRole('button', { name: 'Boshqa hujjat qo‘shish' });
    await add.scrollIntoViewIfNeeded();
    const box = await add.boundingBox();
    await s.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 2, delay: 40 });
    await sheet(s, 'Qaysi hujjat?');
    await s.press(/^Tavsiyanoma/);
    await sheet(s, 'Tavsiyanoma');
  },

  'a file that will not do is explained, and the right one is taken afterwards': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    await choose(s, file('bosh.pdf', 'application/pdf', Buffer.alloc(0)));
    await s.sees(/^bosh\.pdf bo‘sh yoki buzilgan PDF\./);
    await choose(s, file('Pasport.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK')));
    await s.sees(/^To‘g‘ri kelmaydi: Pasport\.docx\. PDF, JPG yoki PNG kerak/);
    await choose(s, file('katta.pdf', 'application/pdf', Buffer.alloc(11 * 1024 * 1024, 1)));
    await s.sees(/^Fayl 10\sMB dan katta/);
    await choose(s, file('IMG_0007.HEIC', 'image/heic', Buffer.from('ftypheic')));
    await s.sees(/^Ochilmadi: IMG_0007\.HEIC\. JPG yoki PDF qilib saqlab/);
    await choose(s, await pdfFile('Passport'));
    await s.seesNot(/^Ochilmadi/);
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    t.check((await papers(s)).length === 1, 'one paper should be there');
    // A PDF will not do for the portrait: nobody is sent to make one.
    await s.press('Keyingisi');
    await choose(s, file('Foto.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK')));
    await s.sees('Bu yerga PDF emas, JPG yoki PNG rasm kerak.');
  },

  'when the connection is lost it goes on by itself; after a refusal the chosen file stays, and a second try sends it once': async (t) => {
    t.allow(/^409 POST \/api\/documents/);
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    await choose(s, await pdfFile('Passport'));
    let files = 0;
    await s.page.route('**/api/files', (r) => (files++, r.continue()));
    const trouble = [(r) => r.abort('internetdisconnected'), (r) => r.fulfill({ status: 409, json: { error: 'storage_full' } })];
    await s.page.route('**/api/documents', (r) => (r.request().method() === 'POST' && trouble.length ? trouble.shift()(r) : r.continue()));
    await s.press('Yuklash');
    await s.sees(/^Internet uzildi\. Ulanishi bilan davom etamiz/);
    await s.sees(/^Hujjatlar uchun joy tugadi/);
    await s.sees('passport.pdf');
    await s.page.getByRole('button', { name: 'Qayta urinish', exact: true }).dblclick();
    await s.sees('Hujjat yuklandi');
    t.check(files === 1 && (await papers(s)).length === 1, `the file was sent ${files} times`);
  },

  'a large file goes on where the connection broke, and comes back as it was': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    const scan = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(Array.from({ length: 2_300_000 }, (_, i) => (i * 7 + (i >> 9)) % 251))]);
    await choose(s, file('Pasport.pdf', 'application/pdf', scan));
    const there = [];
    s.page.on('response', (r) => /\/api\/files/.test(r.url()) && r.ok() && there.push(r.url().split('/').pop()));
    // The third piece loses the connection for everything.
    let broken = false;
    await s.page.route('**/api/files/*/2', async (r) => {
      if (!broken) await s.ctx.setOffline((broken = true));
      await r.continue();
    });
    await s.press('Yuklash');
    await s.sees(/^Internet uzildi\. Ulanishi bilan davom etamiz/);
    await s.ctx.setOffline(false);
    await s.sees('Hujjat yuklandi');
    t.check(there.sort().join() === '1,2,3,4,files', `pieces: ${there}`);
    const [paper] = await papers(s);
    // As the page opens it, piece by piece.
    const [server, who] = [s.around?.site ?? '', s.around && { authorization: `Bearer ${s.around.safe.key}` }];
    const back = await s.page.evaluate(async ([id, size, part, server, who]) => {
      const all = [];
      for (let at = 0; at < size; at += part) {
        const res = await fetch(`${server}/api/documents/${id}/file`, { headers: { ...who, range: `bytes=${at}-${at + part - 1}` } });
        all.push(res.status, await res.arrayBuffer());
      }
      const sum = await crypto.subtle.digest('SHA-256', await new Blob(all.filter((x) => typeof x !== 'number')).arrayBuffer());
      return { sum: [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join(''), answers: all.filter((x) => typeof x === 'number').join() };
    }, [paper.id, paper.size, 512 * 1024, server, who]);
    t.check(paper.size === scan.length && back.sum === createHash('sha256').update(scan).digest('hex') && back.answers === '206,206,206,206,206', `it came back as ${JSON.stringify(back)}`);
  },

  'a paper sent back by our staff stands first with the reason and is replaced': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { sent: true });
    const d = (await papers(s)).find((x) => x.type === 'school_transcript' && x.part === 'main');
    const m = await t.member();
    await m.api('POST', `/documents/${d.id}/review`, { status: 'rejected', reason: 'Muhr ko‘rinmayapti.' });
    await s.open('/docs');
    await s.sees('1 ta hujjatni almashtiring');
    await s.sees('Muhr ko‘rinmayapti.');
    await s.press('Attestat ilovasi (baholar): Almashtirish');
    await sheet(s, 'Attestat ilovasi (baholar)');
    await s.sees('Nega almashtirish kerak');
    await choose(s, await pdfFile('Transcript'));
    await s.press('Yuklash');
    await s.sees('Hamma hujjatlar tayyor');
    const { docs } = (await rows(s)).find((x) => x.id === a.id);
    t.check(docs.done === docs.total, `the application should have everything: ${JSON.stringify(docs)}`);
  },

  'a new passport is asked for its own last day, and the page leads to the number in the profile': async (t) => {
    const day = (from) => new Date(Date.now() + from * 864e5).toISOString().slice(0, 10);
    const s = await t.student({ profile: true });
    await s.api('PATCH', '/profile', { person: { passport_expires: day(60) } });
    await sends(s.api, { type: 'passport', file: pdf('Passport', s.person) });
    const [d] = await papers(s);
    await s.open(`/docs?${t.phone ? 'tab=mine&' : ''}doc=${d.id}`);
    await s.press('Almashtirish');
    await choose(s, await pdfFile('Passport'));
    await s.sees(/^Pasport yangi bo‘lsa, raqami va sanalarini profilda ham almashtiring/);
    // The day of the old one would say at once that the new one ends too soon.
    await s.press('Yuklash');
    await s.sees('Yangi hujjatda yozilgan muddatni kiriting.');
    const [y, m, n] = day(3600).split('-').map(Number);
    await s.page.getByLabel('Kun').fill(String(n));
    await s.page.getByLabel('Oy').selectOption(String(m));
    await s.page.getByLabel('Yil').fill(String(y));
    await sent(s);
    t.check((await papers(s))[0].expires_on === day(3600), 'another last day than the one typed');
    await s.press('Profilni ochish');
    await s.at('/profile/person');
    await s.sees('Pasport raqami');
    // The same passport, only photographed better, changes nothing there: on to the next paper.
    await s.api('PATCH', '/profile', { person: { passport_expires: day(3600) } });
    await s.open(`/docs?${t.phone ? 'tab=mine&' : ''}doc=${(await papers(s))[0].id}`);
    await s.press('Almashtirish');
    await choose(s, await pdfFile('Passport'));
    await sent(s);
    await s.press('Keyingisi');
    await sheet(s, 'Foto');
  },

  'an application already sent asks for nothing, one that the university sent back comes before all others': async (t) => {
    // Whoever still goes to school brings the certificate later.
    const s = await t.student({ profile: { school: { name: 'School No. 17', city: 'Tashkent', end_year: LEFT_SCHOOL + 1, years: 11, finished: false, grade: 4.6, scale: '5' } } });
    const a = await t.application(s, { sent: true });
    await s.open('/docs');
    await s.sees('Hozir hujjat kerak emas');
    await s.sees('Keyinroq kerak bo‘ladi');
    await s.seesNot('Arizani ularsiz ham yuborsa bo‘ladi.');
    // The next one has all it needs; the one that was sent is not among those to be sent.
    await t.application(s, { by: 'student', papers: true });
    await s.open('/docs');
    await s.sees('Hamma hujjatlar tayyor');
    await s.sees('Arizani ularsiz ham yuborsa bo‘ladi.');
    await s.seesNot(/aniqlanmagan/i);
    const m = await t.member();
    for (const status of ['preparing', 'sent', 'review']) await m.api('POST', `/applications/${a.id}/status`, { status });
    await m.api('POST', `/applications/${a.id}/status`, { status: 'fix', note: 'Universitet so‘radi.', ask: [{ type: 'medical', note: 'Forma 086' }] });
    await s.open('/docs');
    await s.sees('Yana 1 ta hujjat kerak');
    await s.sees(`${a.name} uchun. Arizani bizga imkon qadar tez qayta yuboring.`);
    t.check((await s.page.locator('.pa-stop').first().innerText()).includes(a.name), 'it should stand first');
    await s.press('Tibbiy ma’lumotnoma: Yuklash');
    await choose(s, await pdfFile('Medical'));
    await sent(s);
    await s.sees(`Endi ${a.name} arizasini oching. Arizani bizga imkon qadar tez qayta yuboring.`);
  },

  'an expired certificate is replaced only by one that is still valid': async (t) => {
    // Ten days later: the server takes none that has run out already.
    const later = Date.now() + 10 * 864e5;
    const day = (from) => new Date(later + from * 864e5).toISOString().slice(0, 10);
    const s = await t.student({ profile: { certs: [] } });
    await sends(s.api, { type: 'language_cert', about: 'ielts', file: pdf('IELTS', s.person), expires_on: day(-5) });
    // The server would say what day it really is.
    await s.page.route('**/api/**', async (r) => {
      if (r.request().url().endsWith('/api/files')) return r.continue(); // not every engine lets a file pass through these hands
      const response = await r.fetch();
      const { date: _, ...headers } = response.headers();
      await r.fulfill({ response, headers });
    });
    await s.page.clock.setSystemTime(later);
    await s.open('/docs');
    await s.press('Til sertifikati: Almashtirish');
    await s.sees(/^Muddati .+ kuni o‘tgan$/);
    await choose(s, await pdfFile('IELTS'));
    t.check((await s.page.getByLabel('Imtihon').inputValue()) === 'ielts', 'it is a new one of the same exam');
    await s.press('Yuklash');
    await s.sees('Yangi hujjatda yozilgan muddatni kiriting.');
    const fill = async (date) => {
      const [y, m, d] = date.split('-').map(Number);
      await s.page.getByLabel('Kun').fill(String(d));
      await s.page.getByLabel('Oy').selectOption(String(m));
      await s.page.getByLabel('Yil').fill(String(y));
    };
    await fill(day(-1));
    await s.sees(/^Bu kun o‘tib ketgan/);
    await fill(day(300));
    await s.page.getByLabel('Yil').press('Enter');
    await s.sees('Hujjat yuklandi');
    const [d] = await papers(s);
    t.check(d.expires_on === day(300), `kept until ${d.expires_on}`);
    // Of the next one the profile knows the day of the test, and so its last day.
    await s.api('PATCH', '/profile', { certs: [{ test: 'topik', score: 4, date: day(-400), number: '' }] });
    await s.open(t.phone ? '/docs?tab=mine' : '/docs');
    await s.press('Boshqa hujjat qo‘shish');
    await s.page.getByRole('dialog').getByRole('button', { name: /^Til sertifikati/ }).click();
    await choose(s, await pdfFile('TOPIK'));
    t.check((await s.page.getByLabel('Imtihon').inputValue()) === 'topik', 'the only exam in the profile should be chosen');
    t.check((await s.page.getByLabel('Yil').inputValue()) === `${Number(day(-400).slice(0, 4)) + 2}`, 'its last year should be filled in');
  },

  'a link opens the paper itself, after a reload too, and «back» returns to the list': async (t) => {
    const s = await t.student({ profile: true });
    const { id } = await sends(s.api, { type: 'photo', file: photo() });
    await s.open(`/docs?doc=${id}`);
    await s.page.locator('.view img').waitFor();
    await s.sees('Xodimimiz hali tekshirmagan.');
    await s.page.reload();
    await s.page.locator('.view img').waitFor();
    await s.press(t.phone ? 'Yopish' : 'Orqaga');
    await s.at('/docs');
    await s.page.locator('.view').waitFor({ state: 'detached' });
    await mine(t, s);
    await s.press(/^Foto/);
    await s.page.locator('.view img').waitFor();
    await s.page.goBack();
    await s.page.locator('.view').waitFor({ state: 'detached' });
    await s.at(/^\/docs(\?tab=mine)?$/);
    await s.open('/docs?doc=1');
    await s.sees('Bu hujjat endi yo‘q');
  },

  'a link to a paper opens it after signing in': async (t) => {
    const s = await t.student({ profile: true });
    const { id } = await sends(s.api, { type: 'photo', file: photo() });
    const g = await t.guest();
    await g.open(`/docs?doc=${id}`);
    await g.at('/login');
    await g.type('Email', s.email);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at(new RegExp(`^/docs\\?doc=${id}$`));
    await g.page.locator('.view img').waitFor();
  },

  'a paper that went with an application is kept, one that nobody has is deleted': async (t) => {
    const s = await t.student({ profile: true });
    await t.application(s, { sent: true });
    const used = (await papers(s)).find((x) => x.used);
    await s.open(`/docs?doc=${used.id}`);
    await s.sees(/o‘chirib bo‘lmaydi\. Almashtirish mumkin\.$/);
    await s.seesNot('Hujjatni o‘chirish');
    await s.open(t.phone ? '/docs?tab=mine' : '/docs');
    await s.press('Boshqa hujjat qo‘shish');
    await s.press(/^Tavsiyanoma/);
    await choose(s, await shot(s, 'tavsiya.jpg', 'Tavsiyanoma'));
    await s.type('Kimdan', 'Fizika o‘qituvchisi');
    await s.page.keyboard.press('Enter');
    await s.sees('Hujjat yuklandi');
    await settled(s);
    await s.press(/^Tavsiyanoma ?Fizika o‘qituvchisi/);
    await s.press('Hujjatni o‘chirish');
    await s.press('O‘chirish');
    await s.sees('Hujjat o‘chirildi');
    t.check(!(await papers(s)).some((x) => x.type === 'recommendation'), 'the letter should be gone');
  },

  'files sent from another app are named here and leave nothing behind': async (t) => {
    if (t.engine !== 'chromium') return; // only Android's browsers hand files to a page
    const s = await t.student({ profile: true });
    await s.open('/docs');
    const page = await shot(s, '1.jpg', 'Attestat');
    await s.page.evaluate(() => navigator.serviceWorker.register('/sw.js'));
    await s.page.waitForFunction(() => navigator.serviceWorker.controller);
    // Android sends them as a form, which public/sw.js takes.
    await s.page.evaluate((data) => {
      const files = new DataTransfer();
      for (const name of ['Аттестат.jpg', "Ilova o'ng tomoni.jpg"]) files.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: 'image/jpeg' }));
      const form = Object.assign(document.createElement('form'), { method: 'POST', action: '/share', enctype: 'multipart/form-data' });
      const input = Object.assign(document.createElement('input'), { type: 'file', name: 'files', multiple: true });
      input.files = files.files;
      form.append(input);
      document.body.append(form);
      form.submit();
    }, page.buffer.toString('base64'));
    await sheet(s, 'Bu qaysi hujjat?');
    await s.page.getByRole('checkbox', { name: /^Ilova/ }).uncheck();
    await s.press(/^Attestat yoki kollej diplomi$/);
    await s.press('Yuklash');
    // The other one is still waiting for its name.
    await sheet(s, 'Bu qaysi hujjat?');
    await s.sees("Ilova o'ng tomoni.jpg");
    await s.press(/^Attestat ilovasi \(baholar\)$/);
    await s.press('Yuklash');
    await s.sees('Yana 3 ta hujjat kerak');
    await s.at('/docs');
    t.check((await s.page.evaluate(async () => (await (await caches.open('apply-shared')).keys()).length)) === 0, 'nothing should be left in the cache');
    t.check((await papers(s)).length === 2, 'both should be uploaded');
  },
};
