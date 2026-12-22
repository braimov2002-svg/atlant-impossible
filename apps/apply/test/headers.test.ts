import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SECURITY } from '../src/server/headers';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

it('the static pages carry the same protection as the answers of the server', () => {
  const [all] = read('public/_headers').split('\n/assets/*');
  const sent = Object.fromEntries(all.split('\n').slice(1).filter(Boolean).map((l) => l.trim().split(/: (.*)/)));
  expect(sent).toEqual({ ...SECURITY, 'cache-control': 'no-cache' });
});
it('the page has no script or style of its own, which the policy would stop', () => {
  const html = read('index.html');
  expect(html.match(/<script(?![^>]*\bsrc=)/g)).toBeNull();
  expect(html).not.toMatch(/<style|\sstyle=|\son\w+=/);
});
