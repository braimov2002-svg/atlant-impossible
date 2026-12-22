export default {
  'a new student sees the way ahead and starts with the profile': async (t) => {
    const s = await t.student();
    await s.open('/');
    await s.sees('O‘zingiz haqingizda yozing');
    await s.press('Profilni to‘ldirish');
    await s.at(/^\/profile/);
  },
  'with a full profile the home page names universities and opens one': async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/');
    await s.sees(/Sizga mos|Eng yaqin/);
    await s.page.locator('a[href^="/u/"]').first().click();
    await s.at(/^\/u\//);
  },
  'an application waiting for papers leads to its page': async (t) => {
    const s = await t.student({ profile: true });
    const a = await t.application(s);
    await s.open('/');
    await s.page.locator(`a[href="/apps/${a.id}"]`).first().click();
    await s.at(`/apps/${a.id}`);
  },
  'a page opened without internet says so, and opens by itself when it is back': async (t) => {
    t.allow(/dynamically imported module|net::ERR_INTERNET_DISCONNECTED/);
    const s = await t.student();
    await s.open('/');
    await s.ctx.setOffline(true);
    await s.press('Hujjatlar');
    await s.sees(/^Internetga ulanib bo‘lmadi/);
    await s.ctx.setOffline(false);
    await s.page.getByRole('heading', { name: 'Hujjatlar', exact: true }).first().waitFor();
    await s.seesNot(/^Internetga ulanib bo‘lmadi/);
  },
};
