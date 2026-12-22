import { pdf, photo, sends } from '../../scripts/people.mjs';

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
const left = async (p) => Number(/^Yana (\d+)\sta hujjat kerak$/.exec(await p.page.locator('.answer').innerText())?.[1]);
/** On a phone what is uploaded has a tab of its own; on a computer it stands beside the list. */
const mine = (t, p) => t.phone && p.press(/^Yuklangan \d+$/);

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
    const first = await t.application(s, { papers: true });
    await s.open('/docs');
    await s.sees('Hamma hujjatlar tayyor');
    const second = await t.application(s, { nth: 1 });
    await s.open('/docs');
    const { docs } = (await s.api('GET', '/applications')).applications.find((x) => x.id === second.id);
    const n = await left(s);
    t.check(n > 0 && n < docs.total, `${n} papers are asked for, though the second application needs ${docs.total} and some are here`);
    await s.sees(second.name);
    await t.hands(s.api, second.id, s.person);
    // Two universities that want «another document» want two different ones.
    await sends(s.api, { type: 'other', title: 'Boshqa', file: pdf('Boshqa', s.person) });
    await s.open('/docs');
    await s.sees('Hamma hujjatlar tayyor');
    await s.press(/^Arizani ochish$/);
    await s.at(new RegExp(`^/apps/(${first.id}|${second.id})$`));
  },

  'photographed pages are turned, put in order and become one PDF that opens as pictures': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Attestat yoki kollej diplomi: Yuklash');
    await choose(s, [await shot(s, '1.jpg', 'Birinchi'), await shot(s, '2.jpg', 'Ikkinchi', [2000, 1500]), await shot(s, '3.jpg', 'Uchinchi')]);
    await s.press('3-sahifa');
    await s.press('Olib tashlash');
    await s.sees(/2 sahifa bitta PDF bo‘lib yuklanadi/);
    await s.press('Burish');
    await s.press('Oldinga');
    // Leaving by mistake is asked about first.
    await s.page.keyboard.press('Escape');
    await sheet(s, '2 ta rasm hali yuklanmagan');
    await s.press('Qolish');
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    await mine(t, s);
    await s.press(/^Attestat yoki kollej diplomi/);
    const pages = s.page.locator('.view img');
    await pages.nth(1).waitFor();
    const sizes = await pages.evaluateAll((all) => Promise.all(all.map(async (x) => (await x.decode(), [x.naturalWidth, x.naturalHeight]))));
    t.check(JSON.stringify(sizes) === '[[1500,2000],[1500,2000]]', `the lying page was turned upright: ${JSON.stringify(sizes)}`);
  },

  'a file that will not do is explained, and the right one is taken afterwards': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    await choose(s, file('Pasport.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK')));
    await s.sees(/^Pasport\.docx to‘g‘ri kelmaydi: PDF, JPG yoki PNG kerak/);
    await choose(s, file('katta.pdf', 'application/pdf', Buffer.alloc(11 * 1024 * 1024, 1)));
    await s.sees(/^Fayl 11\sMB, 10\sMB gacha bo‘lishi kerak/);
    await choose(s, file('IMG_0007.HEIC', 'image/heic', Buffer.from('ftypheic')));
    await s.sees(/^IMG_0007\.HEIC ochilmadi\. Uni JPG yoki PDF qilib saqlab/);
    await choose(s, await pdfFile('Passport'));
    await s.seesNot(/ochilmadi/);
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    t.check((await papers(s)).length === 1, 'one paper should be there');
  },

  'when the connection is lost the chosen file stays, and a second try sends it once': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    await choose(s, await pdfFile('Passport'));
    let cut = true;
    await s.page.route('**/api/documents', (r) => (cut && r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.continue()));
    await s.press('Yuklash');
    await s.sees(/[Ii]nternet/);
    await s.sees('passport.pdf');
    cut = false;
    await s.page.getByRole('button', { name: 'Qayta urinish', exact: true }).dblclick();
    await s.sees('Hujjat yuklandi');
    t.check((await papers(s)).length === 1, 'it should be sent once');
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
    await s.press('Maktab baholari ilovasi: Almashtirish');
    await sheet(s, 'Maktab baholari ilovasi');
    await s.sees('Nega almashtirish kerak');
    await choose(s, await pdfFile('Transcript'));
    await s.press('Yuklash');
    await s.sees('Hamma hujjatlar tayyor');
    const { docs } = (await s.api('GET', '/applications')).applications.find((x) => x.id === a.id);
    t.check(docs.done === docs.total, `the application should have everything: ${JSON.stringify(docs)}`);
  },

  'an expired certificate is replaced only by one that is still valid': async (t) => {
    const day = (from) => new Date(Date.now() + from * 864e5).toISOString().slice(0, 10);
    const s = await t.student({ profile: true });
    await sends(s.api, { type: 'language_cert', file: pdf('IELTS', s.person), expires_on: day(-5) });
    await s.open('/docs');
    await s.press('Til sertifikati: Almashtirish');
    await s.sees(/^Muddati tugagan: /);
    await choose(s, await pdfFile('IELTS'));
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
  },

  'a link opens the paper itself, after a reload too, and «back» returns to the list': async (t) => {
    const s = await t.student({ profile: true });
    const { id } = await sends(s.api, { type: 'photo', file: photo() });
    await s.open(`/docs?doc=${id}`);
    await s.page.locator('.view img').waitFor();
    await s.sees('Xodimimiz hali tekshirmagan.');
    await s.page.reload();
    await s.page.locator('.view img').waitFor();
    await s.press(t.phone ? 'Yopish' : 'Kerakli hujjatlar');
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
    await s.press(/^Tavsiyanoma ?Fizika o‘qituvchisi/);
    await s.press('Hujjatni o‘chirish');
    await s.press('O‘chirish');
    await s.sees('Hujjat o‘chirildi');
    t.check(!(await papers(s)).some((x) => x.type === 'recommendation'), 'the letter should be gone');
  },

  'files sent from another app are named here and leave nothing behind': async (t) => {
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
    await s.press(/^Maktab baholari ilovasi$/);
    await s.press('Yuklash');
    await s.sees('Yana 3 ta hujjat kerak');
    await s.at('/docs');
    t.check((await s.page.evaluate(async () => (await (await caches.open('apply-shared')).keys()).length)) === 0, 'nothing should be left in the cache');
    t.check((await papers(s)).length === 2, 'both should be uploaded');
  },
};
