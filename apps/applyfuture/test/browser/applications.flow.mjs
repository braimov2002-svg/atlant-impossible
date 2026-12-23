import { pdf } from '../../scripts/people.mjs';

const pdfFile = async (title, name = 'MALIKA KARIMOVA') => {
  const f = pdf(title, name);
  return { name: f.name, mimeType: f.type, buffer: Buffer.from(await f.arrayBuffer()) };
};
const day = (n) => new Date(Date.now() + n * 864e5 + 5 * 36e5).toISOString().slice(0, 10);
const one = (p, id) => p.api('GET', `/applications/${id}`);
const dialog = (p, title) => p.page.getByRole('dialog', { name: title });
const inside = (p, title, button) => dialog(p, title).getByRole('button', { name: button, exact: true }).click();
/** What the page answers. */
const says = async (p, text) => {
  await p.page.locator('.answer', { hasText: text }).waitFor();
};
const uploads = async (p, title, file) => {
  await dialog(p, title).waitFor();
  await p.page.locator('input[type=file]').first().setInputFiles(file);
  await inside(p, title, 'Yuklash');
  await p.sees('Hujjat yuklandi');
};
/** Our staff move an application on, step by step. */
const moves = async (staff, id, ...steps) => {
  for (const [status, more] of steps) await staff.api('POST', `/applications/${id}/status`, { status, ...more });
};
const atUni = [['preparing'], ['sent', { number: 'HS-27-0091' }]];
/** What the page asks of the server from now on. */
const asked = (p, what) => {
  const seen = [];
  p.page.on('request', (r) => what.test(`${r.method()} ${new URL(r.url()).pathname}`) && seen.push(r));
  return seen;
};
/** Something happens elsewhere just before a request of the page arrives. */
const meanwhile = (p, method, path, act) => p.page.route(`**/api${path}`, async (r) => {
  if (r.request().method() === method) await act();
  await r.continue();
});
/** The page as time would make it: what the server says, but for these fields. */
const stands = (p, id, change) => p.page.route(`**/api/applications/${id}`, async (r) => {
  const response = await r.fetch();
  await r.fulfill({ response, json: { ...(await response.json()), ...change } });
});
/** The name of what has the focus. */
const focus = (p) => p.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');

export default {
  'the first application begins with a university': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/apps');
    await says(s, 'Hali arizangiz yo‘q');
    await s.press('Universitet tanlash');
    await s.at('/study');
  },

  'a draft is filled paper by paper and sent with one press': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const { docs } = await one(s, a.id);
    await s.open('/apps');
    await says(s, '1 ta ariza sizni kutmoqda');
    await s.press(new RegExp(a.name));
    await s.at(`/apps/${a.id}`);
    await says(s, new RegExp(`Yana ${docs.total}\\sta hujjat kerak`));
    // The panel's button opens the first missing paper, and after it the next one is a press away.
    await s.press(/^Yuklash Xorijga chiqish pasporti$/);
    await uploads(s, 'Xorijga chiqish pasporti', await pdfFile('Passport'));
    await says(s, new RegExp(`Yana ${docs.total - 1}\\sta hujjat kerak`));
    await s.press('Keyingisi');
    await s.page.getByRole('dialog').waitFor();
    await s.page.keyboard.press('Escape');

    await t.hands(s.api, a.id, s.person);
    await s.open(`/apps/${a.id}`);
    await says(s, 'Hammasi tayyor');
    await s.press('Arizani yuborish');
    await dialog(s, 'Arizani yuborasizmi?').getByText('KARIMOVA MALIKA').waitFor();
    const sent = asked(s, /^POST .*submit$/);
    await dialog(s, 'Arizani yuborasizmi?').getByRole('button', { name: 'Arizani yuborish' }).dblclick();
    await says(s, 'Arizangiz yuborildi');
    t.check(sent.length === 1, `pressed twice, it was sent ${sent.length} times`);
    t.check((await one(s, a.id)).status === 'submitted', 'it did not reach our staff');
    // Coming back later.
    await s.open(`/apps/${a.id}`);
    await says(s, 'Arizangizni tekshiryapmiz');
    await s.open('/apps');
    await says(s, 'Hozir sizdan hech narsa kerak emas');
    await s.page.getByRole('heading', { name: 'Navbat bizda' }).waitFor();
  },

  'an apostille that is asked for only after admission says so beside its paper': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const { items } = await one(s, a.id);
    const stamp = items.find((i) => i.part === 'apostille' && i.required);
    await stands(s, a.id, { items: items.map((i) => (i === stamp ? { ...i, later: true } : i)) });
    await s.open(`/apps/${a.id}`);
    const said = s.page.locator('#ap-papers').getByRole('listitem').filter({ hasText: 'Keyinroq kerak bo‘ladi' });
    await said.waitFor();
    t.check(/apostil/i.test(await said.innerText()), `it stands at ${(await said.innerText()).split('\n')[0]}`);
    // One that may be left out counts as one paper, with its apostille and translation, here and among the documents.
    const twin = (i) => i.key.split(':')[0];
    const free = (i) => (twin(i) === twin(stamp) ? { ...i, required: false, state: 'optional' } : i);
    await s.page.unrouteAll();
    await stands(s, a.id, { items: items.map(free) });
    await s.page.route('**/api/applications/needed', async (r) => {
      const got = await (await r.fetch()).json();
      await r.fulfill({ json: { ...got, needed: got.needed.map(free) } });
    });
    const count = () => s.page.getByText(/^Shart bo‘lmagan hujjatlar: \d+ ta$/).innerText();
    await s.open(`/apps/${a.id}`);
    const here = await count();
    await s.open('/docs');
    t.check((await count()) === here, `«${here}» there, «${await count()}» among the documents`);
  },

  'when something has gone missing in the meantime, nothing is sent and the page says what': async (t) => {
    t.allow(/409 POST/);
    const s = await t.student({ profile: true });
    const a = await t.application(s, { papers: true });
    await s.open(`/apps/${a.id}`);
    await s.press('Arizani yuborish');
    await dialog(s, 'Arizani yuborasizmi?').waitFor();
    const { documents } = await s.api('GET', '/documents');
    await s.api('DELETE', `/documents/${documents.find((d) => d.type === 'passport').id}`);
    await inside(s, 'Arizani yuborasizmi?', 'Arizani yuborish');
    await s.sees('Ariza yuborilmadi');
    await says(s, /Yana 1\sta hujjat kerak/);
    t.check((await one(s, a.id)).status === 'draft', 'it was sent all the same');
  },

  'what was sent in another window, or without an answer coming back, is shown as sent': async (t) => {
    t.allow(/409 POST/);
    const s = await t.student({ profile: true });
    const a = await t.application(s, { papers: true });
    await s.open(`/apps/${a.id}`);
    await meanwhile(s, 'POST', `/applications/${a.id}/submit`, () => s.api('POST', `/applications/${a.id}/submit`));
    await s.press('Arizani yuborish');
    await inside(s, 'Arizani yuborasizmi?', 'Arizani yuborish');
    await says(s, 'Arizangizni tekshiryapmiz');
    await s.seesNot('Ariza yuborilmadi');

    const b = await t.application(s, { papers: true, by: 'student' });
    await s.page.route('**/submit', async (r) => (await r.fetch(), await r.abort()));
    await s.open(`/apps/${b.id}`);
    // Only for a check: at this university they submit it themselves.
    await s.press('Tekshiruvga yuborish');
    await inside(s, 'Arizani tekshiruvga yuborasizmi?', 'Tekshiruvga yuborish');
    await says(s, 'Arizangizni tekshiryapmiz');
    await dialog(s, 'Arizani tekshiruvga yuborasizmi?').waitFor({ state: 'detached' });
  },

  'without a connection nothing is lost, and the second press sends it': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { papers: true });
    await s.open(`/apps/${a.id}`);
    await s.press('Arizani yuborish');
    const sheet = dialog(s, 'Arizani yuborasizmi?');
    await s.ctx.setOffline(true);
    await sheet.getByText('Yuborish uchun internetga ulaning.').waitFor();
    t.check(await sheet.getByRole('button', { name: 'Arizani yuborish' }).isDisabled(), 'it can be sent without the internet');
    await s.ctx.setOffline(false);
    // The line is dead, and the device does not know it.
    await s.page.route('**/submit', (r) => r.abort());
    await inside(s, 'Arizani yuborasizmi?', 'Arizani yuborish');
    await sheet.getByText(/Internetga ulanib bo‘lmadi/).waitFor();
    await s.page.unroute('**/submit');
    await inside(s, 'Arizani yuborasizmi?', 'Arizani yuborish');
    await says(s, 'Arizangiz yuborildi');
  },

  'what is wrong in the profile is named and leads to its place, and from there back again': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { papers: true });
    await s.api('PATCH', '/profile', { school: { grade: 7, scale: '5' } });
    await s.open(`/apps/${a.id}`);
    await says(s, /Profilda 1\sta ma’lumotni tuzating/);
    await s.sees(/Bu baho tanlangan tizimga to‘g‘ri kelmaydi/);
    await s.press(/^Profilda tuzatish Attestatdagi o‘rtacha baho$/);
    await s.at('/profile/study');
    await s.page.locator('[data-at="school.grade"] input').fill('4.6');
    await s.press('Arizaga qaytish');
    await s.at(`/apps/${a.id}`);
    await says(s, 'Hammasi tayyor');
  },

  'an application that came back is corrected and sent again': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    const { documents } = await s.api('GET', '/documents');
    await staff.api('POST', `/documents/${documents.find((d) => d.type === 'passport').id}/review`, { status: 'rejected', reason: 'Pastki qatori ko‘rinmayapti' });
    await s.open(`/apps/${a.id}`);
    await says(s, /1\sta hujjatni almashtiring/);
    await s.sees(/Pastki qatori ko‘rinmayapti/);
    await s.press(/^Almashtirish Xorijga chiqish pasporti$/);
    await uploads(s, 'Xorijga chiqish pasporti', await pdfFile('Passport 2'));
    await says(s, 'Endi qayta yuboring');
    await s.press('Qayta yuborish');
    await inside(s, 'Arizani qayta yuborasizmi?', 'Qayta yuborish');
    await says(s, 'Arizangiz yuborildi');
  },

  'what the university sent back goes to it again, and what it has seen stays': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    await moves(staff, a.id, ...atUni, ['fix', { note: 'Motivatsion xatga sana qo‘ying.' }]);
    await s.open(`/apps/${a.id}`);
    await says(s, 'Tuzatib, qayta yuboring');
    await s.sees('Motivatsion xatga sana qo‘ying.');
    await s.press('Tahrirlash');
    const edit = dialog(s, 'Arizani o‘zgartirish');
    await edit.getByLabel(/^Xodimimizga izoh/).waitFor();
    t.check(!(await edit.getByLabel(/^Yo‘nalish/).count()), 'the major can still be changed');
    await s.page.keyboard.press('Escape');
    await s.press('Qayta yuborish');
    await inside(s, 'Arizani qayta yuborasizmi?', 'Qayta yuborish');
    await says(s, 'Arizangiz yuborildi');
    await s.open(`/apps/${a.id}`);
    await says(s, 'Topshirishga tayyorlayapmiz');
    await s.sees(/^Tuzatilgan arizani universitetga/);
  },

  'a passed day and a closed door are called by their names': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    await moves(staff, a.id, ['fix', { note: 'Pasport nusxasi xira.' }]);
    await stands(s, a.id, { shut: 'closed', blocks: ['closed'], intakes: [] });
    await s.open(`/apps/${a.id}`);
    await says(s, 'Bu qabul yopilgan');
    await s.sees('Keyingi qabulni kutyapmiz');
    // Only drafts are moved by themselves.
    await s.seesNot(/o‘zimiz o‘tkazamiz/);
    await s.page.unrouteAll();
    await s.api('POST', `/applications/${a.id}/submit`);
    await moves(staff, a.id, ...atUni, ['accepted', { offer_until: day(9) }]);
    await stands(s, a.id, { offer_until: day(-2) });
    await s.open(`/apps/${a.id}`);
    await says(s, 'Javob muddati o‘tgan');
    await s.page.locator('.answer').getByRole('button', { name: 'O‘rinni tasdiqlash' }).waitFor({ state: 'detached' });
    await s.press('Savol berish');
    await dialog(s, 'Savol berish').waitFor();
  },

  'a programme that is no longer listed leads to others, at its university only while that is listed': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const gone = { shut: 'gone', blocks: ['program_gone'] };
    await stands(s, a.id, gone);
    await s.open(`/apps/${a.id}`);
    await says(s, 'Bu dastur endi ro‘yxatimizda yo‘q');
    await s.sees('Boshqa universitetlarni ko‘rish');
    await s.sees('Shu universitetning dasturlari');
    await s.page.unrouteAll();
    await stands(s, a.id, { ...gone, listed: false });
    await s.open(`/apps/${a.id}`);
    await says(s, 'Bu dastur endi ro‘yxatimizda yo‘q');
    // The programmes that can be had stand below as soon as the catalog has come.
    await s.page.getByRole('link', { name: 'Hammasini ko‘rish' }).waitFor();
    await s.seesNot('Shu universitetning dasturlari');
    await s.press('Boshqa universitetlarni ko‘rish');
    await s.at('/study');
  },

  'a university that is not shown for a while keeps the draft waiting': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const list = await s.api('GET', '/applications');
    await stands(s, a.id, { shut: 'hidden', blocks: ['hidden'], listed: false, intakes: [] });
    await s.page.route('**/api/applications', (r) => r.fulfill({ json: { ...list, applications: list.applications.map((x) => (x.id === a.id ? { ...x, shut: 'hidden' } : x)) } }));
    await s.open('/apps');
    await s.sees('Hozir yuborib bo‘lmaydi');
    await s.press(new RegExp(a.name));
    await says(s, 'Universitet hozircha ko‘rsatilmayapti');
    await s.sees(/hujjatlaringiz saqlangan/);
    // Its own page would only say that it is not on the list.
    await s.seesNot('Talablar va manbalar');
    t.check(!(await s.page.locator('a.ap-head').count()), 'the head leads to a page that is not there');
    await s.seesNot('Bu dastur endi ro‘yxatimizda yo‘q');
  },

  'when the answers have changed, the draft says what they do not meet any more, before it is sent': async (t) => {
    const s = await t.student({ profile: true });
    // One that nothing but a certificate opens.
    const u = (await t.catalog(s)).universities.find((x) => x.programs.some((p) => p.code === 'bachelor-en'));
    const { id } = await s.api('POST', '/applications', { university_id: u.id, program_code: 'bachelor-en' });
    await s.open(`/apps/${id}`);
    await s.sees('Talablar va manbalar');
    await s.seesNot(/Javoblaringizga ko‘ra/);
    await s.api('PATCH', '/profile', { certs: [], no_certs: true });
    await s.open(`/apps/${id}`);
    await s.sees(/Javoblaringizga ko‘ra, hali bajarilmagan: IELTS \d/);
    await s.press('Talablar va manbalar');
    await s.at(`/u/${u.slug}/bachelor-en`);
    await s.sees(/Nima yetishmaydi/);
  },

  'a place is offered and accepted': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    await moves(staff, a.id, ...atUni, ['accepted', { offer_until: day(9) }]);
    await s.open('/apps');
    await s.sees('Taklifga javob bering');
    await s.press(new RegExp(a.name));
    await says(s, 'Siz qabul qilindingiz');
    await s.sees('9 kun qoldi');
    await s.press('O‘rinni tasdiqlash');
    await inside(s, 'O‘rinni tasdiqlaysizmi?', 'Hali o‘ylayman');
    t.check((await one(s, a.id)).status === 'accepted', 'answered without a yes');
    await s.press('O‘rinni tasdiqlash');
    await inside(s, 'O‘rinni tasdiqlaysizmi?', 'Ha, tasdiqlayman');
    await says(s, 'O‘rningiz tasdiqlandi');
    await s.sees('Universitet yo‘riqnomasini kuting');
    await s.open('/apps');
    await says(s, 'O‘rningiz tasdiqlangan');
  },

  'a place is declined': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    await moves(staff, a.id, ...atUni, ['accepted', {}]);
    await s.open(`/apps/${a.id}`);
    await s.press('Voz kechish');
    await inside(s, 'Bu o‘rindan voz kechasizmi?', 'Ha, voz kechaman');
    await says(s, 'Siz bu taklifdan voz kechgansiz');
    await s.press('Yangi ariza boshlash');
    await s.at(`/u/${a.slug}`);
    // Its own page is only there while the university is listed.
    await stands(s, a.id, { listed: false });
    await s.open(`/apps/${a.id}`);
    await s.press('Yangi ariza boshlash');
    await s.at('/study');
    // Beside an open one it lies folded away, and stays unfolded for whoever comes back from it.
    await t.application(s, { by: 'student' });
    await s.open('/apps');
    await s.seesNot(a.name);
    await s.page.getByText('Yakunlangan arizalar: 1 ta').click();
    await s.press(new RegExp(a.name));
    await s.at(`/apps/${a.id}`);
    await s.page.goBack();
    await says(s, '1 ta ariza sizni kutmoqda');
    await s.sees(a.name);
  },

  'an interview goes into the calendar': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member()];
    const a = await t.application(s, { sent: true });
    await moves(staff, a.id, ...atUni, ['interview', { interview_at: `${day(4)} 05:00:00`, interview_place: 'https://example.com/zoom' }]);
    await s.open(`/apps/${a.id}`);
    await says(s, /^Suhbat .*10:00$/);
    await s.sees('Suhbatga kirish');
    const file = await s.file(() => s.press('Taqvimga qo‘shish'));
    const text = file.bytes.toString('utf8');
    t.check(file.name.endsWith('.ics') && text.includes(`DTSTART:${day(4).replaceAll('-', '')}T050000Z\r\n`) && text.includes('LOCATION:https://example.com/zoom'), `the calendar file is ${file.name}:\n${text}`);
  },

  'a draft is changed, kept and at last deleted': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    await s.open(`/apps/${a.id}`);
    await s.press('Tahrirlash');
    await s.type(/^Yo‘nalish/, 'Computer Science');
    await s.type(/^Xodimimizga izoh/, 'Yotoqxona ham kerak');
    await inside(s, 'Arizani o‘zgartirish', 'Saqlash');
    await dialog(s, 'Arizani o‘zgartirish').waitFor({ state: 'detached' });
    await s.open(`/apps/${a.id}`);
    await s.sees('Yotoqxona ham kerak');
    await s.sees('Computer Science');
    await s.press('Yana');
    await s.press('Qoralamani o‘chirish');
    await inside(s, 'Qoralamani o‘chirasizmi?', 'Qolsin');
    await dialog(s, 'Qoralamani o‘chirasizmi?').waitFor({ state: 'detached' });
    t.check((await focus(s)) === 'Yana', `the focus is lost at «${await focus(s)}»`);
    await s.press('Yana');
    await s.press('Qoralamani o‘chirish');
    await inside(s, 'Qoralamani o‘chirasizmi?', 'Ha, o‘chirilsin');
    await s.at('/apps');
    await says(s, 'Hali arizangiz yo‘q');
  },

  '«back» closes what lies over the page, and the page stays': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    await s.open('/apps');
    await s.press(new RegExp(a.name));
    await s.at(`/apps/${a.id}`);
    await s.press('Tahrirlash');
    await dialog(s, 'Arizani o‘zgartirish').waitFor();
    await s.page.goBack();
    await dialog(s, 'Arizani o‘zgartirish').waitFor({ state: 'detached' });
    await s.at(`/apps/${a.id}`);
    // With something typed it asks first; a second «back» answers the question, not the page.
    await s.press('Tahrirlash');
    await s.type(/^Xodimimizga izoh/, 'Yotoqxona ham kerak');
    await s.page.goBack();
    await dialog(s, 'Saqlanmagan o‘zgarishlar bor').waitFor();
    await s.page.goBack();
    await dialog(s, 'Saqlanmagan o‘zgarishlar bor').waitFor({ state: 'detached' });
    await s.at(`/apps/${a.id}`);
    t.check((await dialog(s, 'Arizani o‘zgartirish').getByLabel(/^Xodimimizga izoh/).inputValue()) === 'Yotoqxona ham kerak', 'what was typed is lost');
    await s.page.goBack();
    await inside(s, 'Saqlanmagan o‘zgarishlar bor', 'Chiqib ketish');
    await dialog(s, 'Arizani o‘zgartirish').waitFor({ state: 'detached' });
    await s.at(`/apps/${a.id}`);
    // Nothing lies over it any more: now it is the page before.
    await s.page.goBack();
    await s.at('/apps');
  },

  'a draft deleted in another window is gone here too': async (t) => {
    t.allow(/404 (GET|PATCH)/);
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    await s.open(`/apps/${a.id}`);
    await meanwhile(s, 'PATCH', `/applications/${a.id}`, () => s.api('DELETE', `/applications/${a.id}`));
    await s.press('Tahrirlash');
    await s.type(/^Xodimimizga izoh/, 'Yotoqxona ham kerak');
    await inside(s, 'Arizani o‘zgartirish', 'Saqlash');
    await s.sees('Bu ariza topilmadi');
    await s.press('Arizalarni ko‘rish');
    await s.at('/apps');
  },

  'an application that was sent is withdrawn, once, however slow the line is': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s, { sent: true });
    await s.open(`/apps/${a.id}`);
    await s.page.route('**/withdraw', async (r) => (await new Promise((ok) => setTimeout(ok, 1200)), await r.continue()));
    await s.press('Yana');
    await s.press('Arizani bekor qilish');
    const gone = asked(s, /^POST .*withdraw$/);
    await dialog(s, 'Arizani bekor qilasizmi?').getByRole('button', { name: 'Ha, bekor qilinsin' }).dblclick();
    await says(s, 'Bu ariza bekor qilingan');
    await dialog(s, 'Arizani bekor qilasizmi?').waitFor({ state: 'detached' });
    t.check(gone.length === 1, `it was withdrawn ${gone.length} times`);
    await s.page.waitForFunction(() => document.activeElement?.classList.contains('answer'));
    await s.open('/apps');
    await says(s, 'Ochiq arizangiz yo‘q');
    await s.sees('Yakunlangan arizalar: 1 ta');
    await s.press(new RegExp(a.name));
    await s.at(`/apps/${a.id}`);
    // A university that is not shown has no page to begin at.
    await stands(s, a.id, { listed: false });
    await s.open(`/apps/${a.id}`);
    await s.press('Yangi ariza boshlash');
    await s.at('/study');
  },

  'a question about an application is answered in the messages': async (t) => {
    const [s, staff] = [await t.student({ profile: true }), await t.member('admin')];
    const a = await t.application(s);
    await s.open(`/apps/${a.id}`);
    await s.press('Savol berish');
    await dialog(s, 'Savol berish').getByLabel('Xabar yozing').fill('Apostil shart-mi?');
    await inside(s, 'Savol berish', 'Yuborish');
    await dialog(s, 'Savol berish').getByText('Apostil shart-mi?').waitFor();
    await s.page.locator('.chat-msg.going').waitFor({ state: 'detached' });
    const { student } = await s.api('GET', '/messages');
    const { messages } = await staff.api('GET', `/messages?student=${student.id}`);
    t.check(messages.at(-1).application_id === a.id, 'our staff do not see which application it is about');
    await staff.api('POST', '/messages', { student_id: student.id, body: 'Ha, attestat uchun shart.' });
    await s.open('/messages');
    await s.sees('Ha, attestat uchun shart.');
    await s.type('Xabar yozing', 'Rahmat!');
    await s.press('Yuborish');
    await s.sees('Rahmat!');
    await s.press('Ariza haqida');
    await s.at(`/apps/${a.id}`);
  },

  'a question is not lost, half written or stuck on the way': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    const sheet = dialog(s, 'Savol berish');
    const field = s.page.locator('.chat textarea');
    const holds = async (text) => t.check((await field.inputValue()) === text, `the field holds «${await field.inputValue()}»`);
    await s.open(`/apps/${a.id}`);
    await s.press('Savol berish');
    await field.fill('Apostil');
    await s.page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    await s.press('Savol berish');
    await holds('Apostil');
    // Closed before the answer of the server, which never comes.
    let give;
    const closed = new Promise((ok) => { give = ok; });
    await s.page.route('**/api/messages', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      await closed;
      await r.abort();
    });
    await field.fill('Apostil shart-mi?');
    await inside(s, 'Savol berish', 'Yuborish');
    await s.page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    give();
    await s.sees(/^Xabaringiz yuborilmadi/);
    await s.page.unroute('**/api/messages');
    await s.press('Savol berish');
    await s.sees('Apostil shart-mi?');
    await holds('');
    await inside(s, 'Savol berish', 'Qayta urinish');
    await sheet.locator('.chat-msg time').waitFor();
    // The messages have a field of their own, and it waits as well.
    await s.open('/messages');
    await holds('');
    await field.fill('Yana bir savol');
    await s.page.getByRole('link', { name: 'Hujjatlar' }).filter({ visible: true }).first().click();
    await s.at('/docs');
    await s.page.goBack();
    await field.waitFor();
    await holds('Yana bir savol');
  },

  'an application that is not there leads back to the list': async (t) => {
    t.allow(/404 GET/);
    const s = await t.student({ profile: true });
    await s.open('/apps/999999');
    await s.sees('Bu ariza topilmadi');
    await s.press('Arizalarni ko‘rish');
    await s.at('/apps');
  },
};
