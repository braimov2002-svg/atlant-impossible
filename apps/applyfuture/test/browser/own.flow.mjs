// Applications that the student enters at the university themselves: the guide, what they write down afterwards, and what they hear then.
import { unzipSync } from 'fflate';

const day = (n) => new Date(Date.now() + n * 864e5 + 5 * 36e5).toISOString().slice(0, 10);
const one = (p, id) => p.api('GET', `/applications/${id}`);
const mark = (p, id, from, to, more) => p.api('POST', `/applications/${id}/mark`, { from, to, ...more });
/** Our staff have looked at it and give it back. */
const giveBack = async (t, id) => (await t.member()).api('POST', `/applications/${id}/status`, { status: 'preparing' });
const programOf = (universities, { university_id, program_code }) => universities.find((u) => u.id === university_id).programs.find((x) => x.code === program_code);
/** An application at the first university that takes them this way. */
const apply = async (t, s, { method = 'portal', ...o } = {}) => {
  const { universities } = await t.catalog(s);
  const nth = t.openPlaces(universities, 'bachelor', 'student').findIndex((x) => programOf(universities, x).method === method);
  t.check(nth >= 0, `no university of the demo takes applications by ${method}`);
  return t.application(s, { by: 'student', nth, ...o });
};
/** The same, checked by our staff: from here on it is up to the student. */
const ready = async (t, s, method) => {
  const a = await apply(t, s, { sent: true, method });
  await giveBack(t, a.id);
  return a;
};
/** The page as time or another university would make it. */
const stands = (p, id, change) => p.page.route(`**/api/applications/${id}`, async (r) => {
  const response = await r.fetch();
  const x = await response.json();
  await r.fulfill({ response, json: { ...x, ...change(x) } });
});

const says = (p, text) => p.page.locator('.answer', { hasText: text }).waitFor();
const button = (p, name) => p.page.getByRole('button', { name, exact: true }).filter({ visible: true });
const dialog = (p, title) => p.page.getByRole('dialog', { name: title });
const inside = (p, title, name) => dialog(p, title).getByRole('button', { name, exact: true }).click();
/** A date is three fields. */
const dated = async (box, date) => {
  const [y, m, d] = date.split('-').map(Number);
  await box.getByLabel('Kun', { exact: true }).fill(String(d));
  await box.getByLabel('Oy', { exact: true }).selectOption(String(m));
  await box.getByLabel('Yil', { exact: true }).fill(String(y));
};
const ANSWER = 'Universitet nima deb javob berdi?';
const SENT = 'Arizani qachon topshirdingiz?';
/** Writes down what the university has answered, and `more` that belongs to it. */
const answers = async (p, name, more, open = 'Universitet javob berdi') => {
  await p.press(open);
  await dialog(p, ANSWER).getByRole('radio', { name, exact: true }).check();
  await more?.(dialog(p, ANSWER));
  await inside(p, ANSWER, 'Saqlash');
  await dialog(p, ANSWER).waitFor({ state: 'detached' });
};

/** The step that is next, and all of those that are ticked. */
const step = (p, name) => p.page.locator('.gd-list > [aria-current=step]').getByRole('button', { name, exact: typeof name === 'string' }).waitFor();
const ticked = (p) => p.page.locator('.gd-list').getByRole('checkbox', { checked: true }).count();
/** What is copied stays with this page: the clipboard belongs to all of them. */
const pockets = (p) => p.page.addInitScript(() => {
  navigator.clipboard.writeText = async (x) => void (window.copied = x);
});
const copied = (p) => p.page.evaluate(() => window.copied);
/** The official page opens beside this one, which stays where it is. */
const opens = async (p, name) => {
  await p.ctx.route(/\.example\//, (r) => r.fulfill({ contentType: 'text/html', body: '<title>A form</title>' }));
  const [tab] = await Promise.all([p.ctx.waitForEvent('page'), p.press(name)]);
  await tab.waitForLoadState();
  const url = tab.url();
  await tab.close();
  return url;
};
/** Every paper of an application, as the server keeps it. */
const papersOf = async (p, id) => {
  const ids = [...new Set((await one(p, id)).items.map((i) => i.doc_id).filter(Boolean))];
  const { origin } = new URL(p.page.url());
  const headers = { origin, ...(p.around && { authorization: `Bearer ${p.around.safe.key}` }) };
  return Promise.all(ids.map(async (x) => (await p.ctx.request.get(`${p.around?.site ?? origin}/api/documents/${x}/file`, { headers })).body()));
};

const alone = async (t) => {
  const s = await t.student({ profile: true });
  const a = await apply(t, s, { papers: true });
  await s.open(`/apps/${a.id}`);
  await says(s, 'Hammasi tayyor');
  await s.sees(/Keyin arizani universitet saytida o‘zingiz topshirasiz/);
  await s.press('Tekshiruvga yuborish');
  await inside(s, 'Arizani tekshiruvga yuborasizmi?', 'Tekshiruvga yuborish');
  await says(s, 'Ariza tekshiruvga yuborildi');

  // --- our staff have checked it: from here on it is up to the student
  await giveBack(t, a.id);
  await s.open('/');
  await says(s, /^Arizani .+gacha topshiring$/);
  await s.press('Qanday topshirishni ko‘rish');
  await s.at(`/apps/${a.id}`);
  await says(s, /^Arizani .+gacha topshiring .+ qoldi$/);
  await s.sees('Arizangizga yordam beradi');
  const { apply: way } = await one(s, a.id);
  await step(s, 'Rasmiy sahifani oching');
  t.check((await opens(s, 'Sahifani ochish')) === way.url, 'another page was opened');
  await step(s, 'O‘zingizga hisob oching');
  for (const next of ['Ariza shaklini to‘ldiring', 'Hujjatlarni biriktiring', /^Ariza to‘lovini to‘lang/, 'Arizani topshirib, raqamini yozib oling']) {
    await s.press('Tayyor');
    await step(s, next);
  }

  // --- submitted there, and marked here
  await s.press('Arizani topshirdim');
  await dialog(s, SENT).getByLabel(/^Ariza raqami/).fill('2027-08412');
  await inside(s, SENT, 'Arizani topshirdim');
  await says(s, 'Universitetga topshirildi');
  await s.sees('2027-08412');
  await s.open('/apps');
  await says(s, 'Hozir sizdan hech narsa kerak emas');
  await s.press(new RegExp(a.name));

  // --- what it answers
  await answers(s, 'Arizani ko‘rib chiqyapti');
  await says(s, 'Universitet ko‘rib chiqyapti');
  await answers(s, 'Suhbatga taklif qildi', async (box) => {
    await dated(box, day(4));
    await box.getByLabel(/^Vaqt/).selectOption('10');
    await box.getByLabel(/^Suhbat joyi/).fill('https://example.com/room');
  });
  await says(s, /^Suhbat .*10:00$/);
  t.check((await one(s, a.id)).interview_at.slice(0, 16) === `${day(4)} 05:00`, 'the interview stands at another time');
  // It was moved to an earlier day, and is behind them now.
  await s.press('Kun yoki joyni o‘zgartirish');
  await dated(dialog(s, ANSWER), day(-1));
  await inside(s, ANSWER, 'Saqlash');
  await says(s, 'Suhbat vaqti o‘tdi');
  await answers(s, 'Qabul qildi', (box) => dated(box, day(20)));
  await says(s, 'Siz qabul qilindingiz');
  await s.open('/');
  await s.sees(/Uni .+gacha universitetning o‘zida tasdiqlang/);
  await s.open(`/apps/${a.id}`);
  await s.press('O‘rinni tasdiqladim');
  await inside(s, 'O‘rinni universitetda tasdiqladingizmi?', 'Hali yo‘q');
  t.check((await one(s, a.id)).status === 'accepted', 'confirmed without a yes');
  await s.press('O‘rinni tasdiqladim');
  await inside(s, 'O‘rinni universitetda tasdiqladingizmi?', 'Ha, tasdiqladim');
  await says(s, 'O‘rningiz tasdiqlandi');
};

export default {
  'from the last document to a confirmed place, everything by the student alone but our check': Object.assign(alone, { limit: 180_000 }),

  'who has submitted it without waiting for us says so, and adds the number later': async (t) => {
    const [s, m] = [await t.student({ profile: true }), await t.member()];
    const a = await apply(t, s);
    await s.open(`/apps/${a.id}`);
    await s.press('Arizani allaqachon topshirganman');
    const sheet = dialog(s, SENT);
    await sheet.getByText(/^Shundan keyin bu arizani tekshirmaymiz/).waitFor();
    await dated(sheet, day(2));
    await inside(s, SENT, 'Arizani topshirdim');
    await sheet.locator('.field-error').waitFor();
    t.check((await one(s, a.id)).status === 'draft', 'submitted on a day that is still to come');
    await dated(sheet, day(-3));
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
    const { line, turn } = await one(s, a.id);
    t.check(turn === 'university' && line.find((x) => x.key === 'sent').at.slice(0, 10) === day(-3), `${turn}, ${JSON.stringify(line)}`);
    // Our staff see it, and nothing is left for them to do.
    t.check((await one(m, a.id)).due === null, 'our staff have something to do');
    await s.press('Ariza raqamini qo‘shish');
    await dialog(s, 'Ariza raqami').getByLabel(/^Ariza raqami/).fill('KB-77');
    await inside(s, 'Ariza raqami', 'Saqlash');
    await s.sees('KB-77');
    await s.seesNot('Ariza raqamini qo‘shish');
  },

  'a wrong «submitted» is taken back by the student alone, who then stands where they stood': async (t) => {
    const BACK = 'Ariza hali topshirilmaganmi?';
    const [s, m] = [await t.student({ profile: true }), await t.member()];
    const a = await ready(t, s);
    await s.open(`/apps/${a.id}`);
    await s.press('Arizani topshirdim');
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
    // Where they would add its number; and they may think better of it.
    await s.press('Ariza raqamini qo‘shish');
    await inside(s, 'Ariza raqami', 'Hali topshirmaganman');
    await inside(s, BACK, 'Qolsin');
    await dialog(s, BACK).waitFor({ state: 'detached' });
    t.check((await one(s, a.id)).status === 'sent', 'taken back without a yes');
    await s.press('Yana');
    await s.press('Hali topshirmaganman');
    await inside(s, BACK, 'Belgini olib tashlash');
    await says(s, /^Arizani .+gacha topshiring/);
    await s.sees('Hali topshirilmagan ekan');
    // Our staff find it in the history, and nothing of it is theirs to do.
    await m.open(`/staff/queue/${a.id}`);
    await m.sees('Hali topshirilmagan ekan');
    t.check((await one(m, a.id)).due === null, 'our staff have something to do');
    // Once the university has answered there is no such way any more.
    await mark(s, a.id, 'preparing', 'sent');
    await mark(s, a.id, 'sent', 'review');
    await s.open(`/apps/${a.id}`);
    await says(s, 'Universitet ko‘rib chiqyapti');
    await s.press('Yana');
    await s.sees('Arizani bekor qilish');
    await s.seesNot('Hali topshirmaganman');
  },

  'on the good news the way up behind the words crosses none of them': async (t) => {
    const s = await t.student({ profile: true });
    const a = await apply(t, s);
    await mark(s, a.id, 'draft', 'sent', { number: 'KR-2027-0003117' });
    await mark(s, a.id, 'sent', 'accepted');
    for (const width of [360, 820, 1440]) {
      await s.page.setViewportSize({ width, height: 900 });
      await s.open(`/apps/${a.id}`);
      await says(s, 'Siz qabul qilindingiz');
      const crossed = await s.page.locator('.ap-won').evaluate((panel) => {
        // The way must not cross a button, and the mountain itself must not lie behind small words.
        const on = (x, of) => {
          const words = document.createRange();
          words.selectNodeContents(x);
          const [r, box] = [x.matches('.btn') ? x.getBoundingClientRect() : words.getBoundingClientRect(), panel.querySelector(of).getBoundingClientRect()];
          return r.right > box.left && r.left < box.right && r.bottom > box.top;
        };
        return [...panel.querySelectorAll('.btn, .ap-strip b:not(:has(.tab-num)), .ap-strip span')].filter((x) => on(x, x.matches('.btn') ? '.summit-way' : '.summit')).map((x) => x.textContent);
      });
      t.check(!crossed.length, `at ${width} it crosses: ${crossed.join(', ')}`);
    }
  },

  'who submitted it before the round closed can still keep track of it here': async (t) => {
    const s = await t.student({ profile: true });
    // To this browser the only round is over.
    await s.page.route('**/api/catalog/KR/demo-hangang', async (r) => {
      const response = await r.fetch();
      const x = await response.json();
      for (const p of x.university.programs) p.intakes = p.intakes.slice(0, 1).map((i) => ({ ...i, open: day(-90), close: day(-1) }));
      await r.fulfill({ response, json: x });
    });
    await s.open('/apps');
    await s.sees(/^Arizani o‘zingiz topshirib bo‘lgan bo‘lsangiz, dasturni toping va shuni belgilang/);
    await s.open('/u/demo-hangang/bachelor-en');
    await s.sees('Keyingi qabulni kuting');
    await s.press('Arizani allaqachon topshirganman');
    await dated(dialog(s, SENT), day(-2));
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
    // Whoever comes back to this address is not asked again.
    await s.at(/^\/apps\/\d+$/);
    await s.open('/u/demo-hangang/bachelor-en');
    await s.sees('Bu dasturga arizangiz bor');
    await s.seesNot('Arizani allaqachon topshirganman');
  },

  'a mark whose answer was lost on the way is there, and nobody is asked again': async (t) => {
    t.allow(/net::ERR_FAILED/);
    const s = await t.student({ profile: true });
    const a = await ready(t, s);
    await s.open(`/apps/${a.id}`);
    await s.page.route('**/mark', async (r) => (await r.fetch(), await r.abort()));
    await s.press('Arizani topshirdim');
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
    await s.page.getByRole('dialog').waitFor({ state: 'detached' });
  },

  'a wrong answer is put right, also when it was changed in another window meanwhile': async (t) => {
    t.allow(/409 POST/);
    const s = await t.student({ profile: true });
    const a = await apply(t, s, { papers: true });
    await mark(s, a.id, 'draft', 'sent');
    await s.open(`/apps/${a.id}`);
    await s.press('Universitet javob berdi');
    await inside(s, ANSWER, 'Saqlash');
    await dialog(s, ANSWER).getByText('Bittasini tanlang.').waitFor();
    await dialog(s, ANSWER).getByRole('radio', { name: 'Qabul qilmadi', exact: true }).check();
    await inside(s, ANSWER, 'Saqlash');
    await says(s, 'Bu safar qabul qilinmadingiz');
    await answers(s, 'Kutish ro‘yxatiga qo‘ydi', null, 'Javobni o‘zgartirish');
    await says(s, 'Siz kutish ro‘yxatidasiz');
    // An interview without a day, and the answer that came after it all the same.
    await answers(s, 'Suhbatga taklif qildi');
    await says(s, 'Sizni suhbat kutmoqda');
    await button(s, 'Kun va soatni qo‘shish').waitFor();
    await answers(s, 'Kutish ro‘yxatiga qo‘ydi');
    await says(s, 'Siz kutish ro‘yxatidasiz');
    // Nothing has come yet after all.
    await s.press('Yana');
    await answers(s, 'Hali javob yo‘q', null, 'Javobni o‘zgartirish');
    await says(s, 'Universitetga topshirildi');

    await s.press('Universitet javob berdi');
    await dialog(s, ANSWER).getByRole('radio', { name: 'Qabul qildi', exact: true }).check();
    await mark(s, a.id, 'sent', 'review');
    await inside(s, ANSWER, 'Saqlash');
    await dialog(s, ANSWER).getByRole('alert').waitFor();
    t.check((await one(s, a.id)).status === 'review', 'what was written in the other window is lost');
  },

  'what the university asks for goes to it, not to us': async (t) => {
    const s = await t.student({ profile: true });
    const a = await apply(t, s, { papers: true });
    await mark(s, a.id, 'draft', 'sent');
    await s.open(`/apps/${a.id}`);
    await s.press('Universitet javob berdi');
    const sheet = dialog(s, ANSWER);
    await sheet.getByRole('radio', { name: 'Yana nimadir so‘rayapti', exact: true }).check();
    await inside(s, ANSWER, 'Saqlash');
    await sheet.locator('.field-error').waitFor();
    await sheet.getByLabel(/^Aniq nima so‘radi/).fill('Diplomning apostilli tarjimasi');
    await inside(s, ANSWER, 'Saqlash');
    await says(s, 'Universitet yana nimadir so‘radi');
    await s.sees('Diplomning apostilli tarjimasi');
    await s.seesNot('Qayta yuborish');
    await s.open('/');
    await says(s, 'Universitet yana nimadir so‘radi');
    await s.press('Nima so‘ralganini ko‘rish');
    await s.at(`/apps/${a.id}`);
    await s.press('Yubordim');
    await says(s, 'Universitet ko‘rib chiqyapti');
    t.check((await one(s, a.id)).turn === 'university', 'it has come to us');
  },

  'the documents come as one ZIP and one by one, each of them whole': async (t) => {
    t.allow(/503 GET .*\/file/);
    const s = await t.student({ profile: true });
    const a = await ready(t, s, 'email');
    await s.open(`/apps/${a.id}`);
    // On a phone they lie in their step, on a computer beside all of them.
    if (t.phone) await s.press('Hujjatlarni yuklab oling');
    const kept = (await papersOf(s, a.id)).map((x) => x.toString('base64')).sort();
    const file = await s.file(() => s.press('Hammasini yuklab olish'));
    t.check(/^KARIMOVA_MALIKA_[\w-]+\.zip$/.test(file.name), `the file is called ${file.name}`);
    const papers = Object.entries(unzipSync(new Uint8Array(file.bytes)));
    t.check(papers.map(([, bytes]) => Buffer.from(bytes).toString('base64')).sort().join() === kept.join(), `${papers.length} files in the ZIP are not the ${kept.length} documents`);
    t.check(papers.every(([name], n) => new RegExp(`^${String(n + 1).padStart(2, '0')}_\\w+_KARIMOVA_MALIKA\\.(pdf|png|jpg)$`).test(name)), `names: ${papers.map(([name]) => name).join(', ')}`);
    const single = s.page.getByRole('link', { name: /: yuklab olish$/ }).filter({ visible: true });
    t.check((await single.count()) === kept.length, `${await single.count()} of ${kept.length} documents can be downloaded alone`);
    const alone = await s.file(() => single.first().click());
    t.check(kept.includes(alone.bytes.toString('base64')), `${alone.name} is not whole`);
    // One that does not come is named, and nothing half is handed over.
    await s.page.route('**/api/documents/*/file', (r) => r.fulfill({ status: 503, json: {} }));
    await s.press('Hammasini yuklab olish');
    await s.sees(/^«.+» yuklab olinmadi/);
  },

  'the form is filled in beside the steps, and nothing is lost on coming back': async (t) => {
    const s = await t.student({ profile: true });
    const a = await ready(t, s);
    await pockets(s);
    await s.open(`/apps/${a.id}`);
    await opens(s, 'Sahifani ochish');
    await step(s, 'O‘zingizga hisob oching');
    await s.page.locator('.gd-in').getByRole('button', { name: s.email }).click();
    t.check((await copied(s)) === s.email, `copied: ${await copied(s)}`);
    await s.press('Tayyor');
    await step(s, 'Ariza shaklini to‘ldiring');
    const line = s.page.locator('.ty-lines > div').filter({ visible: true }).filter({ has: s.page.locator('dt', { hasText: /^Familiya$/ }) });
    await line.getByRole('button').click();
    t.check((await copied(s)) === 'KARIMOVA', `copied: ${await copied(s)}`);
    // The phone has closed the page meanwhile.
    await s.open('/apps');
    await s.page.reload();
    await s.press(new RegExp(a.name));
    await step(s, 'Ariza shaklini to‘ldiring');
    t.check((await ticked(s)) === 2, `${await ticked(s)} steps are ticked`);
    // Beside the sign for copying stands the tick.
    await line.locator('button .icon').nth(1).waitFor();
    // A tick set by mistake is taken off again.
    await s.page.locator('.gd-list').getByRole('checkbox', { checked: true }).last().uncheck({ force: true });
    await step(s, 'O‘zingizga hisob oching');
    // Marked as submitted, nobody needs them any more.
    await s.press('Arizani topshirdim');
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
    const left = await s.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('apply:ticks:')));
    t.check(!left.length, `left behind: ${left}`);
  },

  'without internet the steps can still be read, and marking waits for it': async (t) => {
    const s = await t.student({ profile: true });
    const a = await ready(t, s);
    await s.open(`/apps/${a.id}`);
    await s.ctx.setOffline(true);
    await s.sees('Belgilash uchun internetga ulaning.');
    t.check(await button(s, 'Arizani topshirdim').isDisabled(), 'it can be marked without the internet');
    await s.press('Ariza shaklini to‘ldiring');
    await s.sees('KARIMOVA');
    await s.ctx.setOffline(false);
    await s.press('Arizani topshirdim');
    // The line is dead, and the device does not know it.
    await s.page.route('**/mark', (r) => r.abort());
    await dialog(s, SENT).getByLabel(/^Ariza raqami/).fill('KB-78');
    await inside(s, SENT, 'Arizani topshirdim');
    await dialog(s, SENT).getByText(/Internetga ulanib bo‘lmadi/).waitFor();
    await s.page.unroute('**/mark');
    await inside(s, SENT, 'Arizani topshirdim');
    await s.sees('KB-78');
  },

  'a last day that is near, only expected, unknown or gone is called what it is': async (t) => {
    const s = await t.student({ profile: true });
    const a = await ready(t, s);
    const look = async (change, text) => {
      await s.page.unrouteAll();
      await stands(s, a.id, () => change);
      await s.open(`/apps/${a.id}`);
      await says(s, text);
    };
    await look({ close_on: day(0), close_sure: true }, /^Arizani bugun topshiring .*oxirgi kun$/);
    await look({ close_on: day(12), close_sure: false }, /^Arizani taxminan .+gacha topshiring/);
    await s.sees(/Aniq kunni universitet hali e’lon qilmagan/);
    await look({ close_on: null, close_sure: false }, 'Arizani imkon qadar tezroq topshiring');
    const closed = { close_on: day(-2), close_sure: true };
    await look(closed, /^Qabul .+ yopilgan$/);
    // In the list of our staff a day that was only expected closes nothing.
    const m = await t.member();
    let sure = true;
    await m.page.route('**/api/staff/queue?**', async (r) => {
      const response = await r.fetch();
      const x = await response.json();
      await r.fulfill({ response, json: { ...x, applications: x.applications.map((one) => (one.id === a.id ? { ...one, ...closed, close_sure: sure } : one)) } });
    });
    const line = async (text) => {
      await m.open('/staff/queue?filter=student');
      await m.page.locator(`a[href^="/staff/queue/${a.id}"]`).filter({ hasText: text, visible: true }).first().waitFor();
    };
    await line(/Qabul .+da yopildi, topshirilgani belgilanmagan/);
    sure = false;
    await line('Talabaning o‘zi topshiradi');
    // It may have been submitted in time, and only the mark is late.
    await s.press('Arizani topshirdim');
    await dated(dialog(s, SENT), day(-3));
    await s.page.unrouteAll();
    await inside(s, SENT, 'Arizani topshirdim');
    await says(s, 'Universitetga topshirildi');
  },

  'on the very last day a draft leads to the steps, and an answer that comes before the interview can be marked': async (t) => {
    const s = await t.student({ profile: true });
    const a = await apply(t, s);
    await stands(s, a.id, (x) => ({ close_on: day(0), close_sure: true, blocks: [], shut: null, missing: [], items: x.items.map((i) => ({ ...i, state: 'verified', reason: '' })) }));
    await s.open(`/apps/${a.id}`);
    await s.sees(/Bugun oxirgi kun/);
    await s.page.locator('.ap-do .btn').first().filter({ hasText: 'Qadamlarni ko‘rish' }).click();
    await s.page.locator('#ap-ahead > details[open]').waitFor();
    t.check(await s.page.evaluate(() => document.activeElement.matches('#ap-ahead summary')), 'the keyboard stays behind at the button');
    await s.page.unrouteAll();

    await mark(s, a.id, 'draft', 'sent');
    await mark(s, a.id, 'sent', 'interview', { interview_at: `${day(4)}T06:00:00.000Z` });
    await s.open(`/apps/${a.id}`);
    await answers(s, 'Qabul qildi', null, 'Universitet allaqachon javob berdi');
    await says(s, 'Siz qabul qilindingiz');
  },

  'the university closes while we are still checking: nobody has to wait for us, and afterwards our staff ask': async (t) => {
    const [s, m] = [await t.student({ profile: true }), await t.member()];
    const a = await apply(t, s, { sent: true });
    await s.open(`/apps/${a.id}`);
    await says(s, 'Arizangizni tekshiryapmiz');
    await s.sees(/Universitet arizalarni .+gacha qabul qiladi\.$/);
    const closes = async (close_on) => {
      for (const p of [s, m]) {
        await p.page.unrouteAll();
        await stands(p, a.id, () => ({ close_on }));
        await p.page.route('**/api/applications', async (r) => {
          const response = await r.fetch();
          const { applications } = await response.json();
          await r.fulfill({ response, json: { applications: applications.map((x) => ({ ...x, close_on })) } });
        });
      }
    };
    await closes(day(1));
    await s.open('/apps');
    await s.press(/Endi o‘zingiz topshiring/);
    await says(s, /^Arizani .+gacha topshiring ertaga oxirgi kun$/);
    await s.sees(/^Hujjatlaringizni hali tekshiryapmiz.+ bizni kutmay, arizani universitet saytida o‘zingiz topshiring/);
    await step(s, 'Rasmiy sahifani oching');
    await s.open('/');
    await says(s, /^Arizani .+gacha topshiring$/);
    await s.sees(/hali tekshiryapmiz.+ bizni kutmay/);

    await closes(day(-1));
    await s.open('/');
    await s.press(/Arizani topshirdingizmi\?/);
    await says(s, /^Qabul .+ yopilgan$/);
    await m.open(`/staff/queue/${a.id}`);
    await m.sees(/^Qabul .+ yopilgan$/);
    await m.sees(/^Talabadan o‘z vaqtida topshirgan-topshirmaganini so‘rang/);
    await m.sees('Qabul yopilgan');

    // Back with the student, and still not marked: that is no time to say that nothing is waiting for us.
    await giveBack(t, a.id);
    await m.open(`/staff/queue/${a.id}`);
    await m.sees('Hali topshirildi deb belgilanmagan.');
    await m.sees(/^Qabul .+ yopilgan$/);
    await m.sees(/^Talabadan o‘z vaqtida topshirgan-topshirmaganini so‘rang/);
  },

  'the first page calls nothing on track that is late': async (t) => {
    const s = await t.student({ profile: true });
    const a = await apply(t, s, { sent: true });
    const list = (change) => s.page.route('**/api/applications', async (r) => {
      const response = await r.fetch();
      const { applications } = await response.json();
      await r.fulfill({ response, json: { applications: applications.map((x) => ({ ...x, ...change(x) })) } });
    });
    await s.open('/');
    await says(s, 'Hammasi joyida');

    await list((x) => ({ line: x.line.map((l) => (l.state === 'now' ? { ...l, due: day(-1) } : l)) }));
    await s.open('/');
    await says(s, 'Biz kechikyapmiz');
    await s.sees(/bizni kutmay, o‘zingiz topshiring\.$/);

    await giveBack(t, a.id);
    await mark(s, a.id, 'preparing', 'sent');
    await list(() => ({ expected_on: day(-3) }));
    await s.open('/');
    await says(s, 'Emailingizni tekshiring');
    await s.sees(/Hali kelmagan bo‘lsa, qabul bo‘limiga yozing\.$/);

    // The interview is over: the university decides, and nobody is sent to look for another programme.
    await mark(s, a.id, 'sent', 'interview', { interview_at: `${day(-2)}T06:00:00.000Z` });
    await list(() => ({ expected_on: day(20) }));
    await s.open('/');
    await says(s, 'Hammasi joyida');
    await s.sees(/ javobi taxminan .+da kutiladi\./);
  },

  'by email, by post and on a national portal the steps are others': async (t) => {
    const s = await t.student({ profile: true });
    const mail = await ready(t, s, 'email');
    await pockets(s);
    await s.open(`/apps/${mail.id}`);
    await s.press('Xatni o‘z emailingizdan yuboring');
    await s.press('Matnni nusxalash');
    const letter = await copied(s);
    t.check(letter.includes(mail.name) && letter.includes('MALIKA KARIMOVA') && !/undefined|null|[{}]/.test(letter), `the letter:\n${letter}`);

    const land = await ready(t, s, 'national');
    await s.open(`/apps/${land.id}`);
    await step(s, 'Davlatning umumiy qabul portalini oching');
    const { apply: { url } } = await one(s, land.id);
    await s.sees(new RegExp(new URL(url).host));

    // No university of the demo wants paper: this one does from now on.
    await stands(s, mail.id, (x) => ({ program: { ...x.program, method: 'post' }, apply: { ...x.apply, originals: true }, items: x.items.map((i) => (i.doc_id ? { ...i, original: true } : i)) }));
    await s.open(`/apps/${mail.id}`);
    await s.press('Hujjatlarni chop eting');
    await s.press('Hujjatlarni pochta orqali yuboring');
    await s.sees(/Trek raqami beriladigan xizmatni tanlang/);
  },

  'the originals follow by post, and where they are stays on the page': async (t) => {
    const s = await t.student({ profile: true });
    const a = await apply(t, s, { papers: true });
    await mark(s, a.id, 'draft', 'sent');
    await stands(s, a.id, (x) => ({ apply: { ...x.apply, originals: true }, marks: [...x.marks, 'mailed'], items: x.items.map((i) => (i.doc_id ? { ...i, original: true } : i)) }));
    await s.open(`/apps/${a.id}`);
    await s.sees(/^Endi bularning aslini pochta orqali yuboring/);
    await s.press('Asl hujjatlarni yubordim');
    const sheet = dialog(s, 'Asl hujjatlarni qanday yubordingiz?');
    await sheet.getByLabel(/^Yetkazib berish xizmati/).fill('EMS');
    await sheet.getByLabel(/^Trek raqami/).fill('EE123456789UZ');
    await sheet.getByRole('button', { name: 'Asl hujjatlarni yubordim', exact: true }).click();
    await says(s, 'Asl hujjatlar yo‘lda');
    await s.sees(/EE123456789UZ/);
    t.check((await one(s, a.id)).status === 'mailed', 'the server does not know it');
  },

  'at a partner our staff hand it over, and the student has nothing to mark': async (t) => {
    const [s, m] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { papers: true });
    const nothing = async () => {
      for (const name of ['Arizani allaqachon topshirganman', 'Arizani topshirdim', 'Universitet javob berdi', 'Rasmiy sahifani oching']) await s.seesNot(name);
    };
    await s.open(`/apps/${a.id}`);
    await says(s, 'Hammasi tayyor');
    await nothing();
    await s.api('POST', `/applications/${a.id}/submit`);
    for (const [status, text] of [['preparing', 'Topshirishga tayyorlayapmiz'], ['sent', 'Universitetga topshirildi'], ['review', 'Universitet ko‘rib chiqyapti']]) {
      await m.api('POST', `/applications/${a.id}/status`, { status });
      await s.open(`/apps/${a.id}`);
      await says(s, text);
      await s.sees('Arizangizni yuritadi');
      await nothing();
    }
  },
};
