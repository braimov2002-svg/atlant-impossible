// Only in an app built for trying out (scripts/www.mjs --check): does on the pages what test/phone.mjs asks for, and tells
// what is to be seen there.
{
  const { applyFuturePhone: phone } = window;
  const desk = `${phone.site}/check/inside`;
  const wrong = [];
  addEventListener('error', (e) => wrong.push(e.message));
  addEventListener('unhandledrejection', (e) => wrong.push(String(e.reason)));
  document.addEventListener('securitypolicyviolation', (e) => wrong.push(`${e.violatedDirective} ${e.blockedURI}`));

  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const until = async (what, is, ms = 30_000) => {
    for (const end = Date.now() + ms; ;) {
      const it = is();
      if (it) return it;
      if (Date.now() > end) throw new Error(`${what} is not there. ${location.pathname}: ${document.body.innerText.slice(0, 1500)}`);
      await sleep(100);
    }
  };
  const words = (el) => (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim();
  /** What lies on top comes last in the page. */
  const named = (name, kinds) =>
    [...document.querySelectorAll(kinds)].filter((el) => el.getClientRects().length && !el.closest('[inert]') && (words(el) === name || words(el).startsWith(`${name} `))).at(-1);
  const CLICKS = 'a[href], button, [role=button], [role=tab], label, summary';
  /** What opens over a page shows what it holds. A script could press there what no finger reaches. */
  const flat = () => {
    for (const sheet of document.querySelectorAll('dialog[open]')) {
      const body = sheet.querySelector('.sheet-body');
      if (body && body.clientHeight + 4 < Math.min(body.scrollHeight, 200) && sheet.offsetHeight < innerHeight * 0.85) {
        throw new Error(`«${sheet.querySelector('h2')?.innerText}» shows ${body.clientHeight} of ${body.scrollHeight} points although there is room`);
      }
    }
  };
  /** A real document of exactly this many bytes: the phone's own reader is to open it. */
  const paper = (size) => {
    const page = 'BT /F1 24 Tf 40 110 Td (A document for trying out) Tj ET';
    const made = (fill) => {
      let out = '%PDF-1.4\n';
      const starts = [
        '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
        '<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 240]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
        `<</Length ${page.length}>>\nstream\n${page}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
        `<</Length ${fill}>>\nstream\n${'x'.repeat(fill)}\nendstream`,
      ].map((object, i) => {
        const at = out.length;
        out += `${i + 1} 0 obj\n${object}\nendobj\n`;
        return `${String(at).padStart(10, '0')} 00000 n \n`;
      });
      return `${out}xref\n0 7\n0000000000 65535 f \n${starts.join('')}trailer\n<</Size 7/Root 1 0 R>>\nstartxref\n${out.length}\n%%EOF`;
    };
    for (let fill = 2 * size - made(size).length; ; fill--) {
      const all = made(fill);
      if (all.length <= size) return all.padEnd(size, '\n');
    }
  };

  const can = {
    async state() {
      const styles = getComputedStyle(document.documentElement);
      const box = await caches.open('check').then(() => caches.delete('check'), (e) => String(e));
      return {
        platform: phone.platform, version: phone.version, path: location.pathname + location.search, origin: location.origin,
        secure: isSecureContext && !!crypto.subtle, caches: box, cookies: document.cookie, wrong,
        key: (await phone.get('key'))?.length ?? 0, mark: !!(await phone.get('mark')),
        dark: matchMedia('(prefers-color-scheme: dark)').matches, paper: getComputedStyle(document.body).backgroundColor,
        typed: [...document.querySelectorAll('input')].filter((i) => i.type !== 'password').map((i) => i.value),
        wide: innerWidth, high: innerHeight, over: document.documentElement.scrollWidth - innerWidth, main: styles.getPropertyValue('--main'),
        agent: navigator.userAgent,
      };
    },
    sees: ({ text, ms }) => until(`"${text}"`, () => document.body.innerText.includes(text), ms).then(() => true),
    gone: ({ text }) => until(`Without "${text}"`, () => !document.body.innerText.includes(text)).then(() => true),
    at: ({ path }) => until(path, () => location.pathname === path).then(() => true),
    left: ({ path }) => until(`Another page than ${path}`, () => location.pathname !== path).then(() => true),
    async press({ name }) {
      const el = await until(name, () => named(name, CLICKS));
      flat();
      el.click();
      return true;
    },
    /** For a real finger: in points of the page. */
    async spot({ name }) {
      const el = await until(name, () => named(name, CLICKS));
      el.scrollIntoView({ block: 'center' });
      await sleep(400);
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2, scale: devicePixelRatio };
    },
    async type({ label, value }) {
      const el = await until(label, () => [...document.querySelectorAll('input, textarea')].find((i) => i.getClientRects().length && [i.ariaLabel, ...[...(i.labels ?? [])].map(words)].some((x) => x?.startsWith(label))));
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    go({ path }) {
      const a = Object.assign(document.createElement('a'), { href: path });
      document.body.append(a);
      a.click();
      a.remove();
      return can.at({ path: path.split('?')[0] });
    },
    /** What the phone's own list of files would give: lists are not for trying out. */
    async pick({ name, type, size }) {
      const input = await until('A place for files', () => [...document.querySelectorAll('input[type=file]')].at(-1));
      const list = new DataTransfer();
      list.items.add(new File([paper(size)], name, { type }));
      input.files = list.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
  };

  // Until the app is drawn a link is nobody's but the browser's: it would load the page anew, and this one with it.
  const drawn = new Promise((done) => {
    const { ready } = phone;
    phone.ready = () => (ready(), setTimeout(done));
  });

  (async () => {
    await drawn;
    for (;;) {
      try {
        const job = await (await fetch(`${desk}/next`)).json();
        // Asking without a pause keeps a slow phone from doing anything else.
        if (!job.do) {
          await sleep(200);
          continue;
        }
        const answer = await Promise.resolve().then(() => can[job.do](job)).then((value) => ({ value }), (e) => ({ error: String(e?.message ?? e) }));
        await fetch(`${desk}/done`, { method: 'POST', body: JSON.stringify({ id: job.id, ...answer }) });
      } catch {
        // The desk is not open yet, or the phone has been asleep.
        await sleep(300);
      }
    }
  })();
}
