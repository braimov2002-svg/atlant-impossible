// «Tell about yourself, get your whole way»: from a sentence or a paper to the universities and the steps that lead there.
import { fileURLToPath } from 'node:url';

const submit = async (p, text) => {
  await p.page.locator('.wy textarea').fill(text);
  await p.page.locator('.wy button[type=submit]').click();
};
const chips = (p) => p.page.locator('.wy-chips > li .wy-fix').evaluateAll((all) => all.map((x) => x.textContent.replace(/\u00a0/g, ' ').trim()));
const has = (t, p, ...all) => t.until(async () => (await chips(p)).join() === all.join(), `not understood as ${all}`);
const result = (p) => p.page.locator('.wy-result[aria-busy=false]').waitFor();
const tab = (p, name) => p.page.locator('.wy-result').getByRole('tab', { name: new RegExp(`^${name}`) });
/** A PDF of one page with these lines: what an exam office gives out, without anybody's name. */
const pdf = (...lines) => {
  const text = `BT /F1 12 Tf 60 760 Td 18 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const at = parts.map((x, i) => { const n = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return n; });
  const xref = out.length;
  return Buffer.from(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
};
const add = (p, ...files) => p.page.locator('.wy input[type=file]').setInputFiles(files);

export default {
  '«IELTS 5, I have finished university» leads to levels, universities and a way, not to one heap of nothing': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'IELTS 5, universitetni tugatganman');
    await has(t, p, 'Bakalavr: tugatilgan', 'IELTS 5.0');
    await result(p);
    // The next level stands first, and what is only unanswered is no lack.
    t.check((await tab(p, 'Magistratura').getAttribute('aria-selected')) === 'true', 'the next level is not the one shown');
    const groups = await p.page.locator('.wy-group').evaluateAll((all) => all.map((x) => x.dataset.group));
    t.check(groups.includes('answers') && !groups.includes('more'), `the groups: ${groups}`);
    await p.page.locator('.wy-group[data-group=answers]').getByText(/^Javob kerak: /).first().waitFor();
    await p.page.locator('.wy-ways').getByText('Qolgan savollarga javob bering').waitFor();
    // What an exam would open is said with the score they have.
    await tab(p, 'Bakalavr').click();
    await p.page.locator('.wy-group[data-group=step]').getByText(/kursida o‘qing|yoki undan yuqorisini oling|o‘rganishni boshlang/).first().waitFor();
    await p.page.locator('.wy-ways').getByText(/IELTS [\d.]+ yoki undan yuqorisini oling/).first().waitFor();
    await p.seesNot(/«»/);
    await p.page.locator('.wy-ways').getByText('Hozir sizda: IELTS 5.0').first().waitFor();
    t.check(!/kafolat|\d\s?%/.test(await p.page.locator('.wy').innerText()), 'something is promised, or counted in per cent');
  },

  'the example shows how, and an empty or strange text says what is wanted': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await p.page.locator('.wy button[type=submit]').click();
    await p.sees('Avval bir-ikki so‘z yozing yoki hujjat qo‘shing.');
    await submit(p, 'salom qalaysiz');
    await p.sees(/^Bu matndan hech narsa tushunmadik/);
    t.check((await p.page.locator('.wy textarea').inputValue()) === 'salom qalaysiz', 'the text is gone');
    await p.page.locator('.wy textarea').fill('');
    await p.press('Misolni qo‘yish');
    await p.press('Yo‘limni ko‘rsatish');
    await has(t, p, 'Bakalavr: tugatilgan', 'IELTS 5.5', 'Maqsad: Magistratura', 'Tugatish yili: 2023');
  },

  'what was understood wrongly is corrected with a press, or taken away': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'IELTS 6, bakalavrda o‘qimoqchiman, Koreya yoki Italiya');
    await has(t, p, 'IELTS 6.0', 'Maqsad: Bakalavr', 'Janubiy Koreya', 'Italiya');
    await result(p);
    await p.page.getByRole('button', { name: 'Maqsad: Bakalavr: to‘g‘rilash' }).click();
    const sheet = p.page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Magistratura', exact: true }).check();
    await sheet.getByRole('button', { name: 'Tayyor' }).click();
    await has(t, p, 'IELTS 6.0', 'Maqsad: Magistratura', 'Janubiy Koreya', 'Italiya');
    t.check((await tab(p, 'Magistratura').getAttribute('aria-selected')) === 'true', 'the level has not followed');
    await p.page.getByRole('button', { name: 'Italiya: olib tashlash' }).click();
    await has(t, p, 'IELTS 6.0', 'Maqsad: Magistratura', 'Janubiy Koreya');
    await result(p);
    const flags = await p.page.locator('.wy-place').allInnerTexts();
    t.check(flags.length > 0 && flags.every((x) => /Janubiy Koreya/.test(x)), `other countries are still there: ${flags}`);
    // More can be told later, and nothing of before is lost.
    await p.press('Yana yozish');
    await submit(p, 'fuqaroligim O‘zbekiston');
    await has(t, p, 'IELTS 6.0', 'Maqsad: Magistratura', 'Janubiy Koreya', 'Fuqarolik: O‘zbekiston');
  },

  'what can be read in two ways is asked, and what is only wished for is not counted': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'Akam IELTS 7 olgan, men maktabni tugatganman, IELTS 6 olmoqchiman');
    await has(t, p, 'Maktab tugatilgan');
    await p.sees(/IELTS 6\.0 olmoqchi ekansiz/);
    const ask = p.page.locator('.wy-ask');
    await ask.getByRole('heading', { name: 'Bu siznikimi?' }).waitFor();
    await ask.getByRole('button', { name: 'Yo‘q', exact: true }).click();
    await ask.getByText(/^2-savol/).waitFor();
    t.check(!(await chips(p)).some((x) => /IELTS/.test(x)), 'the certificate of somebody else counts');
  },

  'a certificate is read on the device, shown, and counts only once it is confirmed': async (t) => {
    const p = await t.guest();
    const sent = [];
    p.page.on('request', (r) => r.method() !== 'GET' && sent.push(`${r.method()} ${r.url()}`));
    await p.open('/');
    const year = new Date(Date.now() - 100 * 864e5);
    const day = `${String(year.getUTCDate()).padStart(2, '0')}/${year.toLocaleString('en', { month: 'short', timeZone: 'UTC' }).toUpperCase()}/${year.getUTCFullYear()}`;
    await add(p, { name: 'natija.pdf', mimeType: 'application/pdf', buffer: pdf('International English Language Testing System', 'Test Report Form', `Date ${day}`, 'Listening 6.5 Reading 6.0 Writing 5.5 Speaking 6.0', 'Overall Band Score 6.0 CEFR Level B2') });
    const paper = p.page.locator('.wy-papers');
    const line = paper.getByRole('checkbox', { name: /^IELTS 6\.0, imtihon/ });
    await line.waitFor({ timeout: 60_000 });
    t.check(!(await chips(p)).length, 'it counts before anybody has looked at it');
    t.check(await line.isChecked(), 'what is read clearly is not ticked');
    await paper.getByRole('button', { name: 'Belgilanganlarini qo‘shish' }).click();
    await t.until(async () => (await chips(p)).some((x) => /^IELTS 6\.0, imtihon/.test(x)), 'the certificate has not come');
    await paper.waitFor({ state: 'detached' });
    await result(p);
    t.check(!sent.length, `something was sent: ${sent}`);
  },

  'a file that cannot be read says why, and can be put aside': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await add(p, { name: 'eslatma.txt', mimeType: 'text/plain', buffer: Buffer.from('salom') });
    await p.page.locator('.wy-papers').getByText('Bu PDF ham, rasm ham emas.').waitFor({ timeout: 60_000 });
    await p.page.getByRole('button', { name: 'eslatma.txt: olib tashlash' }).click();
    await p.page.locator('.wy-papers').waitFor({ state: 'detached' });
    await add(p, { name: 'xat.pdf', mimeType: 'application/pdf', buffer: pdf('Good morning, the weather is fine today.') });
    await p.sees(/^O‘qidik, lekin siz haqingizda aniq ma’lumot topmadik/);
  },

  'a photo is read too, and says that every number has to be compared': Object.assign(async (t) => {
    const p = await t.guest();
    await p.open('/');
    await add(p, fileURLToPath(new URL('../read-photo.png', import.meta.url)));
    const paper = p.page.locator('.wy-papers');
    await paper.getByText('Rasmdan o‘qildi: har bir sonni solishtiring.').waitFor({ timeout: 100_000 });
    // The photo does not name the exam: its form does, and that is for the person to confirm.
    const exam = paper.getByRole('checkbox', { name: /^IELTS 6\.0/ });
    t.check(!(await exam.isChecked()), 'what is only concluded is ticked already');
    await exam.check();
    await paper.getByRole('button', { name: 'Belgilanganlarini qo‘shish' }).click();
    await t.until(async () => (await chips(p)).some((x) => /^IELTS 6\.0/.test(x)), 'the certificate has not come');
  }, { limit: 150_000 }),

  'a student tells it on the home page, and it stands in the profile': async (t) => {
    const s = await t.student();
    await s.open('/');
    await submit(s, 'IELTS 6, maktabni tugatganman, bakalavrda o‘qimoqchiman');
    await has(t, s, 'Maktab tugatilgan', 'IELTS 6.0', 'Maqsad: Bakalavr');
    await result(s);
    await s.seesNot('Javoblarni o‘chirish');
    await t.until(async () => { const { goals, certs, school } = (await s.api('GET', '/profile')).profile; return goals.level === 'bachelor' && certs[0]?.score === 6 && school.finished === true; }, 'the profile does not have it');
    // A question answered here goes there as well.
    const ask = s.page.locator('.wy-ask');
    await ask.waitFor();
    await ask.locator('label:has(input:not(:disabled))').first().click();
    await ask.getByRole('button', { name: 'Keyingisi' }).click();
    const said = await chips(s);
    await s.open('/');
    await t.until(async () => (await chips(s)).join() === said.join(), `after a reload ${await chips(s)}, before ${said}`);
  },

  'an answer of a student that cannot be kept is not lost, and says so': async (t) => {
    t.allow(/^503 PATCH \/api\/profile/);
    const s = await t.student();
    await s.open('/');
    await s.page.route('**/api/profile', (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"server"}' }) : r.fallback()));
    await submit(s, 'IELTS 6, maktabni tugatganman');
    await s.page.locator('.wy-tell').getByRole('alert').filter({ hasText: /\S/ }).waitFor();
    t.check((await s.page.locator('.wy textarea').inputValue()).startsWith('IELTS 6'), 'the text is gone');
    await s.page.unroute('**/api/profile');
    await s.page.locator('.wy button[type=submit]').click();
    await has(t, s, 'Maktab tugatilgan', 'IELTS 6.0');
  },

  'an aim alone is no empty page: it is repeated, not counted, and the next question stands there': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'IELTS 7 olmoqchiman');
    await p.sees(/IELTS 7\.0 olmoqchi ekansiz/);
    await p.sees(/^Yo‘lingizni ko‘rsatish uchun/);
    t.check(!(await chips(p)).length && !(await p.page.locator('.wy-result').count()), 'a wish is counted');
    const ask = p.page.locator('.wy-ask');
    await ask.locator('[data-q=education]').waitFor();
    await ask.getByRole('radio', { name: 'Maktab', exact: true }).or(ask.getByRole('radio').first()).first().check();
    await result(p);
    await p.sees(/IELTS 7\.0 olmoqchi ekansiz/);
  },

  'a practice test and a General Training are asked about, and count only after a yes': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'Maktabni tugatganman, mock IELTS 6.5 oldim');
    await has(t, p, 'Maktab tugatilgan');
    const ask = p.page.locator('.wy-ask');
    await ask.getByRole('heading', { name: /^Bu haqiqiy imtihon natijasimi/ }).waitFor();
    await ask.getByRole('button', { name: 'Yo‘q', exact: true }).click();
    await has(t, p, 'Maktab tugatilgan');
    await p.press('Yana yozish');
    await submit(p, 'IELTS General 6.5');
    await ask.getByRole('heading', { name: /^Bu Academic IELTSmi/ }).waitFor();
    await ask.getByRole('button', { name: /^Ha, to‘g‘ri: IELTS 6\.5/ }).click();
    await has(t, p, 'Maktab tugatilgan', 'IELTS 6.5');
  },

  'what is unclear and will not be asked is named': async (t) => {
    const p = await t.guest('ru');
    await p.open('/');
    await submit(p, 'Мне 17 лет, учусь в 11 классе, хочу в Германию на бакалавриат, IELTS 6.5, бюджет 5000 долларов');
    await result(p);
    // Either it is one of the questions, or it stands in the line of what was not counted: never neither.
    const ask = p.page.locator('.wy-ask');
    let asked = 0;
    for (let i = 0; i < 3 && (await ask.count()); i++) {
      asked += Number(/17/.test(await ask.innerText()));
      if (!asked) await p.page.locator('.wy-out').getByText(/17 лет/).waitFor();
      const head = await ask.getAttribute('aria-label');
      await ask.getByRole('button', { name: 'Пропустить' }).click();
      await t.until(async () => !(await ask.count()) || (await ask.getAttribute('aria-label')) !== head, 'the question stays');
    }
    if (!asked) await p.page.locator('.wy-out').getByText(/^Не учтено, потому что неясно: .*17 лет/).waitFor();
  },

  'who has to wait reads which answers are open too, and what to do about a score that is too low': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'IELTS 5, universitetni tugatganman, magistraturada o‘qimoqchiman');
    await result(p);
    const waiting = p.page.locator('.wy-group[data-group=waiting]');
    const more = waiting.locator(':scope > div > .btn');
    if (await more.count()) await more.click();
    await waiting.getByText(/^Javob kerak: /).first().waitFor();
    await waiting.getByText(/: IELTS [\d.]+ yoki undan yuqorisini oling$/).first().waitFor();
  },

  'no certificate only on a condition: the page is quoted, and the certificate that is needed otherwise stands beside it': async (t) => {
    const p = await t.guest();
    const words = { uz: 'Professor tasdiqlasa, sertifikat kerak emas.', ru: 'Сертификат не нужен, если подтвердит профессор.', en: 'No certificate if a professor confirms it.' };
    // The invented institutions have no such note: every programme with a certificate is given one.
    await p.page.route(/\/api\/catalog\/[A-Z]+$/, async (r) => {
      const response = await r.fetch();
      const x = await response.json();
      const more = (y) => ({ ...y, routes: y.routes.some((k) => k.kind === 'certificate') ? [...y.routes.filter((k) => k.kind === 'certificate'), { kind: 'none', note: words, proof: y.routes[0].proof }] : y.routes });
      await r.fulfill({ response, json: { ...x, universities: x.universities.map((u) => ({ ...u, programs: u.programs.map(more) })) } });
    });
    await p.open('/');
    await submit(p, 'IELTS 4.5, universitetni tugatganman, magistraturada o‘qimoqchiman');
    await result(p);
    const row = p.page.locator('.wy-stand').filter({ hasText: `Rasmiy sahifadan: ${words.uz}` });
    await row.first().waitFor();
    await row.getByText(/^Bu sizga to‘g‘ri kelmasa: .*(yoki undan yuqorisini oling|kursida o‘qing|o‘rganishni boshlang)/).first().waitFor();
  },

  'a country that is not there yet is no dead end': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'Yaponiyada magistratura o‘qimoqchiman');
    await has(t, p, 'Maqsad: Magistratura', 'Yaponiya');
    await p.sees('Yaponiya: tekshirilgan universitet hali yo‘q');
    await p.sees(/^Tekshirilgan universitetlar hozir bu davlatlarda bor: .*Janubiy Koreya/);
    await p.page.getByRole('button', { name: 'Yaponiya: bu tanlovsiz ko‘rish' }).click();
    await has(t, p, 'Maqsad: Magistratura');
    await p.page.locator('.wy-group').first().waitFor();
    await p.seesNot('Yaponiya: tekshirilgan universitet hali yo‘q');
  },

  'a document that was chosen is in sight at once': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await add(p, { name: 'eslatma.txt', mimeType: 'text/plain', buffer: Buffer.from('salom') });
    const seen = () => p.page.locator('.wy-papers').evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight * 0.75 && document.activeElement === x; });
    await p.page.locator('.wy-papers').waitFor();
    await t.until(seen, 'the paper stands out of sight, or the focus is elsewhere');
  },

  'the answer stands in one line under what was understood, and leads to the whole of it': async (t) => {
    const p = await t.guest();
    await p.open('/');
    await submit(p, 'IELTS 5, universitetni tugatganman, magistraturada o‘qimoqchiman');
    await result(p);
    const line = p.page.locator('.wy-short');
    await line.getByText(/^Magistratura: \d+ ta universitet\. Hozir topshirish mumkin: \d+\./).waitFor();
    await t.until(() => line.evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'the answer is not in sight after telling');
    await line.getByRole('button', { name: 'Natijaga o‘tish' }).click();
    await t.until(() => p.page.locator('.wy-result > h2').evaluate((x) => { const r = x.getBoundingClientRect(); return document.activeElement === x && r.top >= 0 && r.bottom <= innerHeight; }), 'the press does not lead to the result');
    // The universities a way leads to can be hit with a thumb.
    await tab(p, 'Bakalavr').click();
    await p.page.locator('.wy-names > .link').first().waitFor();
    const low = await p.page.locator('.wy-names > .link').evaluateAll((all) => all.filter((x) => x.checkVisibility()).map((x) => [x.textContent, x.getBoundingClientRect().height]).filter(([, h]) => h < 48));
    t.check((await p.page.locator('.wy-names > .link').count()) > 0 && !low.length, `lower than 48 px: ${JSON.stringify(low)}`);
  },

  'without a connection the questions and corrections are still there, or say so in their own place': async (t) => {
    t.allow(/dynamically imported module|Importing a module script failed|net::ERR_/);
    // The code was on its way and did not come: only its own place says so, and it can be tried again.
    const p = await t.guest();
    let down = true;
    await p.page.route(/\/way\/(ordinary|fix)\.tsx/, (r) => (down ? r.abort() : r.fallback()));
    await p.open('/');
    await submit(p, 'IELTS 6, maktabni tugatganman, bakalavrda o‘qimoqchiman');
    await result(p);
    const ask = p.page.locator('.wy-ask');
    await ask.getByText(/^Internetga ulanib bo‘lmadi/).waitFor();
    t.check((await p.page.locator('.wy-group').count()) > 0 && (await chips(p)).length === 3, 'the result is gone with it');
    down = false;
    await ask.getByRole('button', { name: 'Qayta urinish' }).click();
    await ask.locator('[data-q]').first().waitFor();
    // And whoever loses the connection after the page has come can go on.
    const q = await t.guest();
    await q.open('/');
    await submit(q, 'IELTS 6, maktabni tugatganman, bakalavrda o‘qimoqchiman');
    await result(q);
    await q.page.waitForLoadState('networkidle');
    await q.page.waitForTimeout(3500);
    await q.ctx.setOffline(true);
    await q.page.getByRole('button', { name: 'Maqsad: Bakalavr: to‘g‘rilash' }).click();
    const sheet = q.page.getByRole('dialog');
    await sheet.getByRole('radio', { name: 'Magistratura', exact: true }).check();
    await sheet.getByRole('button', { name: 'Tayyor' }).click();
    await has(t, q, 'Maktab tugatilgan', 'IELTS 6.0', 'Maqsad: Magistratura');
    await result(q);
    await q.ctx.setOffline(false);
  },
};
