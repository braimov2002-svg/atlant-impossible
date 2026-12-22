// Finding a university by the way a student in Uzbekistan types its name:
// "yonsey", "Йонсей", "vusong", "우송", with a letter wrong here and there.
import type { University } from './catalog.ts';
import { COUNTRIES } from './names.ts';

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
    .replace(/dj|dzh/g, 'j')
    .replace(/oo|ou/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/w/g, 'v')
    .replace(/q|c(?!h)/g, 'k')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}

const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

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
  if (q.length >= 3 && w.includes(q)) return 3;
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
      places: words([u.city, ...(COUNTRIES[u.country]?.names ?? [])].join(' ')),
    };
    index.set(u, hit);
  }
  return hit;
};

/** Every word typed must be found; names count for more than places. The best match first. */
export function findUniversities<T extends Findable>(query: string, list: T[]): T[] {
  const typed = words(query);
  if (!typed.length) return list;
  return list
    .map((u) => {
      const { names, places } = wordsOf(u);
      let sum = 0;
      for (const q of typed) {
        const best = Math.max(0, ...names.map((w) => wordScore(q, w) * 2), ...places.map((w) => wordScore(q, w)));
        if (!best) return { u, sum: 0 };
        sum += best;
      }
      return { u, sum };
    })
    .filter((x) => x.sum > 0)
    .sort((a, b) => b.sum - a.sum)
    .map((x) => x.u);
}
