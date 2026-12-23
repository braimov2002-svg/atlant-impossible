import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEWEST } from '../src/client/desktop';
import { SECURITY } from '../src/server/headers';
import worker from '../src/server/index';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

it('the static pages carry the same protection as the answers of the server', () => {
  const [, ...rules] = read('public/_headers').split('\n').filter((l) => l && !l.startsWith('#'));
  expect(Object.fromEntries(rules.map((l) => l.trim().split(/: (.*)/, 2)))).toStrictEqual({ ...SECURITY, 'cache-control': 'no-cache' });
});
it('the page has no script or style of its own, which the policy would stop', () => {
  const html = read('index.html');
  expect(html.match(/<script(?![^>]*\bsrc=)/g)).toBeNull();
  expect(html).not.toMatch(/<style|\sstyle=|\son\w+=/);
});

it('the desktop program on offer is the one that is built', () => {
  expect(NEWEST).toBe(JSON.parse(read('../applyfuture-desktop/package.json')).version);
});

it('a file sent here before the app was ever opened leads to the documents page', async () => {
  // Otherwise Cloudflare's file server answers, which takes no POST.
  expect(JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')).assets.run_worker_first).toContain('/share');
  const share = JSON.parse(read('public/manifest.webmanifest')).share_target;
  const ask = (path: string, method: string) => worker.fetch(new Request(`https://example.com${path}`, { method }) as never, {} as never, {} as never);
  const res = await ask(share.action, share.method);
  expect([res.status, res.headers.get('location')]).toEqual([303, 'https://example.com/docs?shared=1']);
  expect((await ask('/api/nothing', 'GET')).status).toBe(401);
});

describe('the app as it is kept on the phone (public/sw.js)', () => {
  /** A phone right after its first visit, and the site: `version` is published, `ready` says whether its script is there yet. */
  async function phone() {
    const site = { version: 'a', ready: true, online: true, status: 200, wifi: false };
    const kept = new Map<string, Response>();
    const path = (x: string | { url: string }) => new URL(typeof x === 'string' ? x : x.url, 'https://example.com').pathname;
    const box = {
      match: async (x: string) => kept.get(path(x))?.clone(),
      put: async (x: string, res: Response) => void kept.set(path(x), res),
      delete: async (x: string) => kept.delete(path(x)),
      keys: async () => [...kept.keys()].map((p) => ({ url: `https://example.com${p}` })),
    };
    const ask = async (x: string | { url: string }) => {
      if (!site.online) throw new TypeError('Failed to fetch');
      const at = path(x);
      const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (site.status !== 200) return html('<h1>Error 1027</h1>', site.status);
      if (site.wifi) return html('<h1>Welcome to our hotel</h1>');
      if (at === '/theme.js' || (site.ready && at === `/assets/index-${site.version}.js`)) return new Response(site.version, { headers: { 'content-type': 'text/javascript' } });
      // As Cloudflare does it: an address without a file is answered with the page.
      return html(`<script src="/theme.js"></script><script src="/assets/index-${site.version}.js"></script>`);
    };
    const on: Record<string, (e: object) => void> = {};
    new Function('self', 'caches', 'fetch', 'location', read('public/sw.js'))(
      { addEventListener: (type: string, fn: () => void) => (on[type] = fn), skipWaiting() {} },
      { open: async () => box, match: box.match }, ask, { origin: 'https://example.com' },
    );
    const fire = async (type: string, more: object = {}) => {
      const work: Promise<unknown>[] = [];
      let answer: Promise<Response> | undefined;
      on[type]({ ...more, waitUntil: (p: Promise<unknown>) => work.push(p), respondWith: (p: Promise<Response>) => (answer = p) });
      const res = await answer;
      for (const p of work) await p; // more may come while waiting
      return res;
    };
    const get = async (url: string, more: object = {}) => {
      const request = { url: `https://example.com${url}`, method: 'GET', mode: 'cors', cache: 'default', ...more };
      return (await fire('fetch', { request })) ?? ask(request);
    };
    /** What somebody sees who opens the app: the version whose script comes with the page, or nothing at all. */
    const open = async () => {
      const page = await (await get('/docs', { mode: 'navigate' })).text();
      const script = await get(/\/assets\/[^"]+/.exec(page)?.[0] ?? '/').catch(() => null);
      return script?.headers.get('content-type') === 'text/javascript' ? script.text() : 'blank';
    };
    await fire('install');
    return { site, get, open, scripts: () => [...kept.keys()].filter((p) => p.startsWith('/assets/')) };
  }

  it('opens without internet after a single visit', async () => {
    const { site, open } = await phone();
    site.online = false;
    expect(await open()).toBe('a');
  });

  it('is told of a new version at once, and keeps it whole and in place of the old one', async () => {
    const { site, get, open, scripts } = await phone();
    site.version = 'b';
    // hasNewVersion in src/client/data.ts. Asking alone changes nothing on the phone.
    expect(await (await get('/', { cache: 'no-store' })).text()).toContain('index-b.js');
    site.online = false;
    expect(await open()).toBe('a');
    site.online = true;
    // On a bad line the old page is shown and nobody asks for the new script.
    await get('/', { mode: 'navigate' });
    site.online = false;
    expect(await open()).toBe('b');
    expect(scripts()).toEqual(['/assets/index-b.js']);
  });

  it('never keeps the page in place of a script that is not there yet', async () => {
    const { site, open } = await phone();
    Object.assign(site, { version: 'b', ready: false });
    expect(await open()).toBe('blank');
    site.online = false;
    expect(await open()).toBe('a');
    Object.assign(site, { ready: true, online: true });
    expect(await open()).toBe('b');
  });

  it('is not pushed out by the page of a wifi that wants something first', async () => {
    const { site, get, open } = await phone();
    site.wifi = true;
    expect(await (await get('/', { mode: 'navigate' })).text()).toContain('hotel');
    Object.assign(site, { wifi: false, online: false });
    expect(await open()).toBe('a');
  });

  it('opens although the server is ill or has no requests left for today', async () => {
    const { site, open } = await phone();
    for (site.status of [429, 503]) expect(await open()).toBe('a');
  });
});
