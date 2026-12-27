import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { placeOf, RANKING, rankOf } from '../src/shared/ranking.ts';

const drafts = ['kr', 'it', 'de'].flatMap((c) => {
  const dir = new URL(`../catalog/drafts/${c}/`, import.meta.url);
  return readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(new URL(n, dir), 'utf8')) as { slug: string; country: string }).filter((u) => u.slug);
});
const of = (slug: string, more = {}) => rankOf({ slug, ...more });

it('gives the place in the world and in the country, with the page to look it up', () => {
  expect(of('yonsei')).toEqual({ by: 'leiden', world: 104, country: 2, url: RANKING.url });
  expect(of('sapienza')).toMatchObject({ world: 95, country: 1 });
});
it('has no place for one that is not in the ranking, and puts it last', () => {
  expect(of('woosong')).toBeNull();
  expect([{ slug: 'woosong' }, { slug: 'hufs' }, { slug: 'kaist' }].sort((a, b) => placeOf(a) - placeOf(b)).map((u) => u.slug)).toEqual(['kaist', 'hufs', 'woosong']);
});
it('never gives an invented institution a real place', () => {
  expect(of('yonsei', { demo: true })).toBeNull();
  expect(of('yonsei', { demo: true, qs_rank: 5 })).toEqual({ by: 'qs', world: 5 });
});
it('takes the place in the QS ranking only where staff entered one and there is no other', () => {
  expect(of('woosong', { qs_rank: 900, qs_url: 'https://example.org/' })).toEqual({ by: 'qs', world: 900, url: 'https://example.org/' });
  expect(of('constructor')).toBeNull();
});
it('orders the two numbers alike within a country', () => {
  expect(drafts.filter((u) => of(u.slug)).length).toBeGreaterThan(30);
  for (const country of new Set(drafts.map((u) => u.country))) {
    const places = drafts.filter((u) => u.country === country).flatMap((u) => of(u.slug) ?? []).sort((a, b) => a.world - b.world);
    for (const [i, p] of places.entries()) {
      expect(p.world).toBeLessThanOrEqual(RANKING.of);
      if (i) expect(p.country!).toBeGreaterThan(places[i - 1]!.country!);
    }
  }
});
