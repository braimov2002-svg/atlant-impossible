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
      (await until(name, () => named(name, CLICKS))).click();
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
      const head = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\n%';
      const list = new DataTransfer();
      list.items.add(new File([head, 'x'.repeat(size - head.length - 14), '\n%%EOF trailer'], name, { type }));
      input.files = list.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
  };

  (async () => {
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
