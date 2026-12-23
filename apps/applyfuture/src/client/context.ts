import { createContext, useContext, useMemo } from 'react';
import {
  CURRENCIES, DOC_TYPES, FIELDS, LEVELS, SECTIONS, TEACH_LANGS, countryName, nameOf, scoreText, testLabel, testName, text3, uzText,
  type Country, type Currency, type DocType, type Field, type Lang, type Level, type Names, type Section, type TeachLang, type TestKey, type Text3,
} from '../shared/names';
import { daysBetween, tashkentToday } from '../shared/dates';
import { dayText, hoursText, momentText } from '../shared/notify';
import { SCALES, type Scale } from '../shared/profile';
import { STATUSES, type Status } from '../shared/status';
import type { Fee } from '../shared/catalog';
import type { AuthState, Features, Hours, Me, Org, Pulse } from '../shared/types';
import { errorText } from './i18n/errors';
import { common } from './i18n/common';
import { translator, type Texts, type Tr } from './i18n';

export type Theme = 'auto' | 'light' | 'dark';
export interface AppCtx {
  user: Me | null;
  features: Features;
  org: Org;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Counters for the bell and the menu; null until the first answer. */
  pulse: Pulse | null;
  online: boolean;
  /** Reads who is signed in once more (after changing the account). */
  reload: () => Promise<AuthState | undefined>;
  signOut: () => Promise<void>;
  /** Which versions of the phone app there are; only told to that app. */
  versions: AuthState['phone'];
}
export const Ctx = createContext<AppCtx>(null as never);
export const useApp = () => useContext(Ctx);
/** The signed-in person, on pages that are only for them. */
export const useMe = () => useContext(Ctx).user!;

/** The words of one area and the common ones, in the chosen language. */
export function useT<const D extends Texts>(texts: D): Tr<D & typeof common> {
  const { lang } = useApp();
  return useMemo(() => translator<D & typeof common>(lang, texts, common), [lang, texts]);
}
export function useErrorText() {
  const { lang } = useApp();
  return (e: unknown) => errorText(e, lang);
}

const NBSP = '\u00a0';
/** 4300000 → 4 300 000 and in English 4,300,000; 62.5 → 62,5 and in English 62.5 */
export const num = (n: number, digits = 0, lang: Lang = 'uz') => {
  const [a, b] = n.toFixed(digits).split('.');
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'en' ? ',' : NBSP) + (b && Number(b) ? `${lang === 'en' ? '.' : ','}${b.replace(/0+$/, '')}` : '');
};

/** «24-dekabr» must not break after its hyphen, nor «24 декабря» or «30 %» after the number, nor «14 600» inside; no line begins with a dash. */
const keep = (s: string) => s.replace(/(\d)-(?=\p{L})/gu, '$1\u2011').replace(/(\d) (?=\p{L}|%|\d{3}(?!\d))/gu, `$1${NBSP}`).replace(/ (?=[–—] )/g, NBSP);

/** Dates, money and names of things in the chosen language. */
export function makeFmt(lang: Lang) {
  const t = translator<typeof common>(lang, common);
  const name = (n: Names) => (lang === 'uz' ? uzText(nameOf(n, lang)) : nameOf(n, lang));
  const text = (x: Text3 | null | undefined) => keep(lang === 'uz' || !x?.[lang] ? uzText(text3(x, lang)) : text3(x, lang));
  const inDays = (n: number) => (n === 0 ? t('today') : n === 1 ? t('tomorrow') : n > 1 ? t('days_left', { n }) : n === -1 ? t('yesterday') : t('days_ago', { n: -n }));
  const number = (n: number, digits = 0) => num(n, digits, lang);
  /** "4 300 000 KRW", "320 USD"; in English "4,300,000 KRW", "$320" */
  const money = (n: number, cur: Currency | string) => {
    const x = number(n, n < 100 && n % 1 ? 2 : 0);
    return lang === 'en' && cur === 'USD' ? `$${x}` : `${x}${NBSP}${cur}`;
  };
  /** "4 300 000 – 5 100 000 KRW" */
  const range = (min: number, max: number, cur: string) =>
    min === max ? money(min, cur) : lang === 'en' && cur === 'USD' ? `${money(min, cur)}${NBSP}– ${number(max)}` : `${number(min)}${NBSP}– ${money(max, cur)}`;
  /** Rates move every day: the last figure would only look exact. */
  const about = (n: number) => (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));
  return {
    /** '2027-05-21' or a timestamp → "21-may"; with the year when it is far away. */
    day: (d: string | null | undefined) => (d ? keep(dayText(d.length > 10 ? tashkentToday(new Date(`${d.replace(' ', 'T')}Z`)) : d, lang, tashkentToday())) : ''),
    /** A server moment → "10-yanvar, 14:00" (Tashkent). */
    moment: (at: string | null | undefined) => keep(momentText(at, lang, tashkentToday())),
    /** "bugun", "ertaga", "5 kun qoldi", "2 kun oldin" */
    inDays,
    until: (d: string) => inDays(daysBetween(tashkentToday(), d.slice(0, 10))),
    /** "5 daqiqa oldin" … "3 kun oldin", then the date itself. */
    ago(at: string) {
      const min = Math.floor((Date.now() - Date.parse(`${at.replace(' ', 'T')}Z`)) / 60_000);
      if (min < 1) return t('just_now');
      if (min < 60) return t('minutes_ago', { n: min });
      if (min < 60 * 24) return t('hours_ago', { n: Math.floor(min / 60) });
      const days = Math.floor(min / 1440);
      return days === 1 ? t('yesterday') : days < 7 ? t('days_ago', { n: days }) : keep(dayText(at, lang, tashkentToday()));
    },
    /** '2027-03' → "2027-yil mart" */
    term: (term: string) => keep(dayText(term, lang)).replace(/ (?=\d{4}$)/, NBSP),
    /** "Dushanba–shanba, 9:00–18:00" */
    hours: (h: Hours) => hoursText(h, lang),
    num: number,
    money,
    range,
    /** What came out of the exchange rates is never exact: "≈ 3 200 USD", in English "≈ $3,200". */
    usd: (min: number, max = min) => `≈${NBSP}${range(about(min), about(max), 'USD')}`,
    /** "4 300 000 – 5 100 000 KRW a semester", "free", "not determined" */
    fee: (x: Pick<Fee, 'min' | 'max' | 'currency' | 'per'> | null | undefined) =>
      !x || x.min === null ? t('unknown') : !x.min && !x.max ? t('free') : `${range(x.min, x.max ?? x.min, x.currency)}${x.per === 'once' ? '' : ` ${t(`per_${x.per}`)}`}`,
    /** An average on its own scale: "4.6 / 5", "GPA 3.2 / 4.3", "85%" */
    mark: (n: number, scale: Scale) => (scale === '100' ? `${number(n, 1)}%` : `${scale[0] === '4' ? 'GPA ' : ''}${number(n, 2)}${NBSP}/${NBSP}${number(SCALES[scale].max, 1)}`),
    size: (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}${NBSP}${lang === 'ru' ? 'КБ' : 'KB'}` : `${number(bytes / 1024 / 1024, 1)}${NBSP}${lang === 'ru' ? 'МБ' : 'MB'}`),
    /** +998901234567 → +998 90 123 45 67 */
    phone: (p: string) => p.replace(/^\+998(\d\d)(\d{3})(\d\d)(\d\d)$/, `+998${NBSP}$1${NBSP}$2${NBSP}$3${NBSP}$4`),
    name,
    /** For the beginning of a sentence. */
    upper: (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s),
    text,
    country: (c: Country) => text(called.get(c)) || (lang === 'uz' ? uzText(countryName(c, lang)) : countryName(c, lang)),
    level: (l: Level) => name(LEVELS[l]),
    field: (f: Field) => name(FIELDS[f]),
    teach: (l: TeachLang) => name(TEACH_LANGS[l]),
    /** "in English", "ingliz tilida", "на английском" */
    inLang: (l: TeachLang) => (lang === 'uz' ? `${name(TEACH_LANGS[l])} tilida` : lang === 'ru' ? `на ${name(TEACH_LANGS[l]).replace(/ий$/, 'ом').replace(/т$/, 'те')}` : `in ${name(TEACH_LANGS[l])}`),
    section: (s: Section) => name(SECTIONS[s]),
    doc: (d: DocType) => name(DOC_TYPES[d].names),
    /** 'IELTS', 'CEFR (nemis tili)' */
    test: (x: TestKey) => testName(x, lang),
    /** '6.5', 'B2', "o'rta 1" */
    score: (x: TestKey, score: number) => scoreText(x, score, lang),
    /** 'IELTS 6.5', 'CEFR B2 (nemis tili)' */
    result: (x: TestKey, score: number) => testLabel(x, score, lang),
    status: (s: Status) => name(STATUSES[s]),
  };
}
export type Fmt = ReturnType<typeof makeFmt>;
/** The countries of the catalog as an administrator has named them. */
const called = new Map<string, Text3>();
export const callCountries = (all: { code: string; name: Text3 }[] = []) => all.forEach((k) => called.set(k.code, k.name));
export function useFmt(): Fmt {
  const { lang } = useApp();
  return useMemo(() => makeFmt(lang), [lang]);
}
export { CURRENCIES };
