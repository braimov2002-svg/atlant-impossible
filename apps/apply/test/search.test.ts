import { describe, expect, it } from 'vitest';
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

describe('Uzbek typography', () => {
  it('uses the right marks', () => {
    expect(uzText("O'qish uchun ma'lumot, bo'ladi, g'alaba")).toBe('O‘qish uchun ma’lumot, bo‘ladi, g‘alaba');
    expect(uzText("'iqtibos'")).toContain('iqtibos');
  });
});
