import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL, dict, fill, translator } from '../src/client/i18n';
import { links } from '../src/client/i18n/office';

// Every file with texts: the dictionaries register themselves when they load.
import.meta.glob(['../src/client/i18n/*.ts', '../src/client/ui/*.tsx', '../src/client/pages/*.tsx', '../src/client/staff/*.tsx'], { eager: true });

const holes = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort().filter((x, i, a) => a.indexOf(x) === i);

describe('texts in three languages', () => {
  it('every text is there, with the same holes for values', () => {
    const wrong: string[] = [];
    expect(ALL.length).toBeGreaterThan(3);
    for (const d of ALL) {
      for (const [key, [uz, ru, en]] of Object.entries(d)) {
        if (![uz, ru, en].every((s) => s.trim())) wrong.push(`${key}: empty`);
        // A counted word may name {n} once more, or leave the number out: only unknown names are wrong.
        if (String(holes(uz)) !== String(holes(ru)) || String(holes(uz)) !== String(holes(en))) wrong.push(`${key}: ${holes(uz)} / ${holes(ru)} / ${holes(en)}`);
        for (const [i, s] of [uz, ru, en].entries()) {
          const forms = [...s.matchAll(/\{\w+:([^}]*)\}/g)].map((m) => m[1].split('|').length);
          if (forms.some((n) => n !== [1, 3, 2][i])) wrong.push(`${key}: ${s}`);
        }
        if (/['`]/.test(uz)) wrong.push(`${key}: ${uz}`);
        if (/[а-яё]/i.test(uz) || /[а-яё]/i.test(en)) wrong.push(`${key}: Cyrillic letters in ${uz} / ${en}`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it('counts in Russian and English, sets Uzbek letters', () => {
    const t = dict({ left: ["{n} kun bo'sh", '{n} {n:день|дня|дней}', '{n} {n:day|days}'] });
    expect(translator('uz', t)('left', { n: 3 })).toBe('3 kun bo‘sh');
    expect([1, 2, 5, 11, 21, 22].map((n) => fill(t.left[1], { n }, 'ru'))).toEqual(['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня']);
    expect([1, 2].map((n) => fill(t.left[2], { n }, 'en'))).toEqual(['1 day', '2 days']);
    // Large counts read as in the tables beside them.
    expect([fill(t.left[1], { n: 2520 }, 'ru'), fill(t.left[2], { n: 2520 }, 'en')]).toEqual(['2\u00a0520 дней', '2,520 days']);
  });
  it('the steps at Cloudflare name the app as it is called there', () => {
    const name = /"name": "([\w-]+)"/.exec(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))![1];
    for (const text of [...links.in_2, ...links.cf_open, ...links.job_1]) expect(text).toContain(`**${name}**`);
  });
});
