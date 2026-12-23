// Interface text. Every area of the app has its own file with
//   export const home = dict({ next: ['Keyingi qadam', 'Следующий шаг', 'Next step'], … })
// and its pages say `const t = useT(home); t('next')`. The words in common.ts work everywhere.
//
// {name} is replaced by a value; {n:день|дня|дней} (Russian) and {n:day|days} (English)
// choose the word that goes with the number n. Uzbek is typed with plain apostrophes.
import { LANGS, uzText, type Lang } from '../../shared/names';
import { ruCount } from '../../shared/notify';

export type Texts = Record<string, readonly [uz: string, ru: string, en: string]>;
export type Params = Record<string, string | number>;

/** Every dictionary ever made: test/i18n.test.ts checks them all. */
export const ALL: Texts[] = [];

export function dict<const D extends Texts>(texts: D): D {
  const out = Object.fromEntries(Object.entries(texts).map(([k, [uz, ru, en]]) => [k, [uzText(uz), ru, en]])) as unknown as D;
  ALL.push(out);
  return out;
}

const NBSP = '\u00a0';
/** 4300000 → 4 300 000 and in English 4,300,000; 62.5 → 62,5 and in English 62.5 */
export const num = (n: number, digits = 0, lang: Lang = 'uz') => {
  const [a, b] = n.toFixed(digits).split('.');
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : NBSP) + (b && Number(b) ? `${lang === 'en' ? '.' : ','}${b.replace(/0+$/, '')}` : '');
};

export function fill(text: string, params: Params, lang: Lang) {
  return text.replace(/\{(\w+)(?::([^}]*))?\}/g, (whole, name: string, forms?: string) => {
    const v = params[name];
    if (v === undefined) return whole;
    if (forms === undefined) return name === 'n' && Number.isInteger(v) ? num(v as number, 0, lang) : String(v);
    const [one, few = one, many = few] = forms.split('|');
    const n = Number(v);
    return lang === 'ru' ? ruCount(n, one, few, many) : n === 1 ? one : few;
  });
}

export type Tr<D extends Texts> = (key: keyof D & string, params?: Params) => string;
export const translator =
  <D extends Texts>(lang: Lang, ...dicts: Texts[]): Tr<D> =>
  (key, params) => {
    const found = dicts.find((d) => Object.hasOwn(d, key))?.[key];
    if (!found) return key;
    return params ? fill(found[LANGS.indexOf(lang)], params, lang) : found[LANGS.indexOf(lang)];
  };
