import { describe, expect, it, vi } from 'vitest';
import { CITIZENSHIPS, countryName, uzText } from '../src/shared/names';
import { findUniversities, fold, type Findable } from '../src/shared/search';
import { demoFiles } from './demo';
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

describe('among many, in several countries', () => {
  // The invented ones of /demo, and names as they are in life.
  const all = [
    ...(demoFiles() as unknown as Findable[]),
    ...([
      ['sejong', 'KR', 'Seoul', 'Sejong University', '세종대학교'], ['yonsei', 'KR', 'Seoul', 'Yonsei University', '연세대학교'], ['ajou', 'KR', 'Suwon', 'Ajou University', '아주대학교'],
      ['woosong', 'KR', 'Daejeon', 'Woosong University', '우송대학교'], ['chungnam', 'KR', 'Daejeon', 'Chungnam National University', '충남대학교'], ['keimyung', 'KR', 'Daegu', 'Keimyung University', '계명대학교'],
      ['arizona-state', 'US', 'Tempe', 'Arizona State University'], ['american', 'US', 'Washington', 'American University'], ['south-carolina', 'US', 'Columbia', 'University of South Carolina'],
      ['coventry', 'GB', 'Coventry', 'Coventry University'], ['greenwich', 'GB', 'London', 'University of Greenwich'], ['aachen', 'DE', 'Aachen', 'RWTH Aachen University'],
      ['toronto', 'CA', 'Toronto', 'University of Toronto'], ['british-columbia', 'CA', 'Vancouver', 'University of British Columbia'],
    ] as const).map(([slug, country, city, name, name_local = '']) => ({ slug, country, city, name, name_local, aliases: [] })),
  ];
  const found = (q: string) => findUniversities(q, all);

  it('a country is found by every name people have for it', () => {
    for (const [c, names] of Object.entries({
      KR: ['koreya', 'Janubiy Koreya', 'корея', 'koreya universitetlari', 'koreys', 'корейские вузы'],
      US: ['amerika', 'usa', 'США', 'aqsh', 'Америка'],
      GB: ['angliya', 'uk', 'Англия', 'britaniya'],
      DE: ['germaniya', 'olmoniya', 'Германия'],
      IT: ['italiya', 'Италия'],
    })) for (const q of names) {
      // All of them, first; after them at most one that has the word in its name.
      const there = all.filter((u) => u.country === c).map((u) => u.slug).sort();
      const slugs = found(q).map((u) => u.slug);
      expect(slugs.slice(0, there.length).sort(), q).toEqual(there);
      expect([[], ['british-columbia']], q).toContainEqual(slugs.slice(there.length));
    }
  });

  it('cities and names the way they are heard', () => {
    const cities = (q: string) => [...new Set(found(q).map((u) => u.city))];
    expect(cities('tejon')).toEqual(['Daejeon']);
    expect(cities('тэджон')).toEqual(['Daejeon']);
    expect(cities('tegu')).toEqual(['Daegu']);
    expect(cities('pusan')).toEqual(['Busan']);
    const first = (q: string) => found(q)[0]?.slug;
    for (const [q, slug] of [
      ['sezhong', 'sejong'], ['Сечжон', 'sejong'], ['azhu', 'ajou'], ['Аджу', 'ajou'], ['toronto universiteti', 'toronto'], ['yonsey', 'yonsei'], ['vusong', 'woosong'],
      ['xangan', 'demo-hangang'], ['Ханган', 'demo-hangang'], ['데모한강대학교', 'demo-hangang'], ['Хэдон', 'demo-haedong'], ['lindental universiteti', 'demo-lindental'],
    ]) expect(first(q), q).toBe(slug);
  });
});

describe('Uzbek typography', () => {
  it('knows every country by name where the browser knows none', () => {
    vi.stubGlobal('Intl', Object.create(Intl, { DisplayNames: { value: class { constructor() { throw new RangeError('no names in uz'); } } } }));
    const names = CITIZENSHIPS.map((code) => [code, countryName(code, 'uz')]);
    vi.unstubAllGlobals();
    expect(names.filter(([code, name]) => code === name)).toEqual([]);
    expect(['NO', 'AF', 'EG'].map((code) => uzText(countryName(code, 'uz')))).toEqual(['Norvegiya', 'Afg‘oniston', 'Misr']);
  });
  it('uses the right marks', () => {
    expect(uzText("O'qish uchun ma'lumot, bo'ladi, g'alaba")).toBe('O‘qish uchun ma’lumot, bo‘ladi, g‘alaba');
    expect(uzText("'iqtibos'")).toContain('iqtibos');
  });
});
