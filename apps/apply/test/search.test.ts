import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { University } from '../src/shared/catalog';
import { findUniversities, fold } from '../src/shared/search';
import { uzText } from '../src/shared/names';
import { university } from './sample';

const list = [
  university({ slug: 'yonsei', name: 'Yonsei University', name_local: '연세대학교', aliases: [], city: 'Seoul' }),
  university({ slug: 'woosong', name: 'Woosong University', name_local: '우송대학교', aliases: ['usong'], city: 'Daejeon' }),
  university({ slug: 'warsaw', name: 'University of Warsaw', name_local: 'Uniwersytet Warszawski', country: 'PL', aliases: ['varshava'], city: 'Warsaw' }),
  university({ slug: 'coventry', name: 'Coventry University', name_local: '', country: 'GB', aliases: [], city: 'Coventry' }),
];
const find = (q: string) => findUniversities(q, list).map((u) => u.slug);

describe('typed names', () => {
  it('finds the usual spellings', () => {
    expect(find('yonsei')).toEqual(['yonsei']);
    expect(find('yonsey')).toEqual(['yonsei']);
    expect(findUniversities('tejon', [university({ name: 'Sejong University' }), list[1]])).toEqual([list[1]]); // the city, not a name one letter away
    expect(find('Йонсей')).toEqual(['yonsei']);
    expect(find('vusong')).toEqual(['woosong']);
    expect(find('우송')).toEqual(['woosong']);
    expect(find('koventri')).toEqual(['coventry']);
    expect(find('варшава')).toEqual(['warsaw']);
  });
  it('forgives one wrong letter', () => expect(find('yonsai')).toEqual(['yonsei']));
  it('finds by city and country', () => {
    expect(find('seul')).toEqual(['yonsei']);
    expect(find('polsha')).toEqual(['warsaw']);
  });
  it('the word "university" alone finds everything, nonsense finds nothing', () => {
    expect(find('universitet')).toHaveLength(4);
    expect(find('qwertyuiop')).toEqual([]);
    expect(find('')).toHaveLength(4);
  });
  it('folds letters', () => expect(fold("O'zbekiston Г‘ишт")).toBe(fold('Oʻzbekiston Gʻisht')));
});

describe('in the real catalog', () => {
  const folder = new URL('../catalog/', import.meta.url);
  const all = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /^[a-z]{2}\/.*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(new URL(f, folder), 'utf8')) as University);
  const found = (q: string) => findUniversities(q, all);

  it('a country is found by every name people have for it', () => {
    for (const [c, names] of Object.entries({
      KR: ['koreya', 'Janubiy Koreya', 'корея', 'koreya universitetlari', 'koreys', 'корейские вузы'],
      US: ['amerika', 'usa', 'США', 'aqsh', 'Америка'],
      GB: ['angliya', 'uk', 'Англия', 'britaniya'],
      DE: ['germaniya', 'olmoniya', 'Германия'],
    })) for (const q of names) {
      // All of that country at the top, with room for one that has the word in its name: British Columbia.
      const there = all.filter((u) => u.country === c).length;
      expect(found(q).slice(0, there + 1).filter((u) => u.country === c).length, q).toBe(there);
      expect(found(q).length - there, q).toBeLessThan(4);
    }
  });

  it('cities and names the way they are heard', () => {
    const cities = (q: string) => [...new Set(found(q).map((u) => u.city))];
    expect(cities('tejon')).toEqual(['Daejeon']);
    expect(cities('тэджон')).toEqual(['Daejeon']);
    expect(cities('tegu')).toEqual(['Daegu']);
    const first = (q: string) => found(q)[0]?.slug;
    for (const [q, slug] of [['sezhong', 'sejong'], ['Сечжон', 'sejong'], ['azhu', 'ajou'], ['Аджу', 'ajou'], ['toronto universiteti', 'toronto'], ['yonsey', 'yonsei'], ['vusong', 'woosong']]) expect(first(q), q).toBe(slug);
  });
});

describe('Uzbek typography', () => {
  it('uses the right marks', () => {
    expect(uzText("O'qish uchun ma'lumot, bo'ladi, g'alaba")).toBe('O‘qish uchun ma’lumot, bo‘ladi, g‘alaba');
    expect(uzText("'iqtibos'")).toContain('iqtibos');
  });
});
