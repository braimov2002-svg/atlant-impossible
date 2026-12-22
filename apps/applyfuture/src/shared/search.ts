// Finding a university by the way a student in Uzbekistan types its name:
// "yonsey", "Йонсей", "vusong", "우송", with a letter wrong here and there.
import type { University } from './catalog.ts';
import { countryName, LANGS, type Country } from './names.ts';

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: 'o', қ: 'k', ғ: 'g', ҳ: 'h',
};

/** One spelling for all the ways a word can be written. */
export function fold(s: string) {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[Ѐ-ӿ]/g, (c) => CYRILLIC[c] ?? c)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .replace(/['`’‘ʻʼ´]/g, '')
    .replace(/ł/g, 'l')
    .replace(/kh|x/g, 'h')
    .replace(/ph/g, 'f')
    .replace(/dj|dzh|chj|zh/g, 'j') // «Сечжон», «Тэджон»
    .replace(/oo|ou/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/w/g, 'v')
    .replace(/q|c(?!h)/g, 'k')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}

const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** What people also call these places. */
const COUNTRY_TOO: Partial<Record<Country, string>> = {
  KR: 'koreys korean корейский', US: 'usa сша amerika american американский', GB: 'uk angliya england английский', DE: 'olmoniya немецкий german',
};
const CITY_TOO: Record<string, string> = { Daejeon: 'tejon taejon', Daegu: 'tegu taegu', Busan: 'pusan', Incheon: 'inchxon', Gwangju: 'kvanju' };

/** Letters to change, add, drop or swap to turn one word into the other; stops counting above `max`. */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = row;
  }
  return prev[b.length];
}

/** 0 – no match; higher – closer. */
function wordScore(q: string, w: string) {
  if (q === w) return 5;
  if (w.startsWith(q)) return 4;
  if (q.length >= 4 && w.includes(q)) return 3;
  const max = q.length >= 8 ? 2 : q.length >= 5 ? 1 : 0;
  if (max && distance(q, w, max) <= max) return 2;
  if (max && w.length > q.length && distance(q, w.slice(0, q.length), max) <= 1) return 1;
  return 0;
}

export type Findable = Pick<University, 'slug' | 'name' | 'name_local' | 'aliases' | 'city' | 'country'>;
const index = new WeakMap<object, { names: string[]; places: string[] }>();
const wordsOf = (u: Findable) => {
  let hit = index.get(u);
  if (!hit) {
    hit = {
      // Everyone writes "university" in their own language.
      names: [...words([u.name, u.name_local ?? '', u.slug, ...u.aliases].join(' ')), ...words('universitet университет universitеti')],
      places: words([u.city, CITY_TOO[u.city] ?? '', ...LANGS.map((l) => countryName(u.country, l)), COUNTRY_TOO[u.country] ?? ''].join(' ')),
    };
    index.set(u, hit);
  }
  return hit;
};

/** Every word typed must be found; names count for more than places. The best match first, and guesses at a wrong letter only when nothing is written that way. */
export function findUniversities<T extends Findable>(query: string, list: T[]): T[] {
  // «Koreya universitetlari»: that they are universities goes without saying.
  const typed = words(query).filter((w) => !/^(universit|vuz|oligoh)/.test(w));
  if (!typed.length) return list;
  // The same words come again and again in a long list: each is compared once.
  const looks = typed.map((q) => {
    const seen = new Map<string, number>();
    return (list: string[]) => list.reduce((best, w) => {
      if (!seen.has(w)) seen.set(w, wordScore(q, w));
      return Math.max(best, seen.get(w)!);
    }, 0);
  });
  const found = list.flatMap((u) => {
    const { names, places } = wordsOf(u);
    let sum = 0;
    let guess = false;
    for (const best of looks) {
      const [name, place] = [best(names), best(places)];
      if (!name && !place) return [];
      // A country or a city written in full says more than the beginning of a name.
      sum += Math.max(name * 2, place === 5 ? 9 : place);
      guess ||= Math.max(name, place) < 3;
    }
    return [{ u, sum, guess }];
  });
  const sure = found.filter((x) => !x.guess);
  return (sure.length ? sure : found).sort((a, b) => b.sum - a.sum).map((x) => x.u);
}
