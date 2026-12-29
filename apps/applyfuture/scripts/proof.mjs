// What speaks against a row, going by its own quote. A person looking at it would see more; what is not plain here is left to them.
import { CURRENCIES, scoreText, TESTS } from '../src/shared/names.ts';
import { MONEY_UNITS, own, plain, unquoted } from './quotes.mjs';

const text = (quote) => own(quote).normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/\s+/g, ' ').toLowerCase();
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- sums and scores ---------------------------------------------------------

const WORDS = [['one', 'first', 'once'], ['two', 'second', 'twice'], ['three', 'third'], ['four', 'fourth'], ['five', 'fifth'], ['six', 'sixth'], ['seven'], ['eight'], ['nine'], ['ten'], ['eleven'], ['twelve']];
/** Where a number stands as itself: 6 is not in "6.5", nor 300 in "4,300,000". */
function places(n, quote) {
  const [whole, part = ''] = String(n).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, "[,.'’ ]?");
  return [...quote.matchAll(new RegExp(`(?<!\\d|\\d[.,'’])${grouped}${part ? `[.,]${part}0*` : '(?:[.,]0{1,2}(?!\\d))?'}(?!\\d|[.,'’]\\d)`, 'g'))];
}
const UNITS = { ...MONEY_UNITS, 천만: 1e7, 백만: 1e6 };
/** "430만", "1천만", "3.1 million" */
const inUnits = (n, quote) => [...quote.matchAll(/(\d[\d,.]*)\s*(천만|백만|만|천|억|thousand|million)/g)].filter(([, x, unit]) => Math.round(Number(x.replace(/,/g, '')) * UNITS[unit]) === n);
const NOTHING = /(?<![\p{L}\d])(?:0|no|not|free|without|exempt(?:ed)?|waived?|nothing|abolished|doesn't|don't|kein[a-z]*|kostenlos|kostenfrei|gebührenfrei|gratuit[a-z]*|esonerat[ioae]|non|nessun[a-z]*|senza)(?![\p{L}\d.,]*\d)(?!\p{L})|무료|면제|없/u;
const isLevel = (test) => test.startsWith('cefr_') || test === 'jlpt' || !!TESTS[test]?.levels;

// --- days ------------------------------------------------------------------------

const MONTHS = [
  'jan(?:uary|uar)?|gen(?:naio)?', 'feb(?:ruary|ruar|braio)?', 'mar(?:ch|zo)?|märz|mrz', 'apr(?:il|ile)?', 'may|mai|mag(?:gio)?', 'june?|juni|giu(?:gno)?', 'july?|juli|lug(?:lio)?',
  'aug(?:ust)?|ago(?:sto)?', 'sept?(?:ember)?|set(?:tembre)?', 'oct(?:ober)?|okt(?:ober)?|ott(?:obre)?', 'nov(?:ember|embre)?', 'dec(?:ember)?|dez(?:ember)?|dic(?:embre)?',
];
const NTH = '(?:st|nd|rd|th|º|°|\\.|일)?';
const YEAR = '(20\\d\\d)';
const WEEKDAY = '(?:\\s?\\([^)]{1,12}\\))?';
/** " 18:00 ~ ", " - ", " to " */
const UNTIL = `\\.?${WEEKDAY}(?:,?\\s?\\d{1,2}:\\d\\d(?:\\s?[ap]m)?)?\\s?(?:[-~]|to|until|through|bis|al)\\s?`;
/** Every place where a day stands, with the year beside it if there is one. Korea writes the month first, Germany and Italy the day. */
function daysIn(day, quote, dayFirst) {
  const [m, d] = day.split('-').slice(1).map(Number);
  const [M, D, name] = [`0?${m}`, `0?${d}`, `(?<!\\p{L})(?:${MONTHS[m - 1]})(?!\\p{L})\\.?`];
  const after = `(?:${WEEKDAY}\\.?,?\\s?(?:of\\s)?${YEAR}(?!\\d))?`;
  const before = `(?:${YEAR}(?:\\s?(?:[./,]|년)\\s?|\\s|-)?)?`;
  const list = [
    `(?<!\\d)${YEAR}\\s?(?:[./-]|년)\\s?${M}\\s?(?:[./-]|월)\\s?${D}(?!\\d)`,
    `${before}${name}\\s?${D}(?!\\d)${NTH}${after}`,
    `(?<!\\d)${D}${NTH}\\s?(?:of\\s|de[rl]?\\s)?${name}${after}`,
    // "15 - 30 April", "April 15 - 30", "2027. 9. 6. ~ 10."
    `(?<!\\d)${D}${NTH}\\s?(?:-|~|to|and|until|through|bis|al)\\s?(?:the\\s)?\\d{1,2}${NTH}\\s?(?:of\\s)?${name}${after}`,
    `${before}${name}\\s?\\d{1,2}${NTH}${UNTIL}${D}(?!\\d|[./]\\s?\\d|:)${NTH}${after}`,
    `(?:${YEAR}\\s?[./-]\\s?)?(?<!\\d)${M}\\s?[./월]\\s?\\d{1,2}${UNTIL}${D}(?!\\d|[./]\\s?\\d|:)`,
  ];
  if (dayFirst || d > 12) list.push(`(?<!\\d|20\\d\\d[./-]\\s?)${D}\\s?[./]\\s?${M}(?!\\d)(?:\\s?[./]\\s?${YEAR})?`);
  if (!dayFirst || d > 12) list.push(`(?<!\\d|20\\d\\d[./-]\\s?)${M}\\s?(?:[./]|월)\\s?${D}(?!\\d)(?:\\s?[./]\\s?${YEAR})?`);
  if (!dayFirst) list.push(`(?<!\\d|\\d[./]\\s?)(\\d\\d)[./]\\s?${M}[./]\\s?${D}(?!\\d)`);
  return list.flatMap((r) => [...quote.matchAll(new RegExp(r, 'gu'))].map((x) => {
    const year = x.slice(1).findLast(Boolean);
    if (year) return year.length === 2 ? `20${year}` : year;
    // "Aug 30 (Mon)": the day of the week tells the year as well.
    const [, w] = /^\.?\s?\(\s?(sun|mon|tue|wed|thu|fri|sat|[일월화수목금토])/.exec(quote.slice(x.index + x[0].length)) ?? [];
    if (!w) return null;
    return WEEK.findIndex((l) => l.includes(w)) === new Date(`${day}T00:00:00Z`).getUTCDay() ? day.slice(0, 4) : 'other';
  }));
}
const WEEK = [['sun', '일'], ['mon', '월'], ['tue', '화'], ['wed', '수'], ['thu', '목'], ['fri', '금'], ['sat', '토']];
/** All years a text names, "2027/28" and "26/27" too. */
const yearsIn = (s) => new Set([...s.matchAll(/(?<!\d)(20[1-4]\d)(?:\s?[/-]\s?(?:20)?(\d\d)(?!\d))?(?!\d)/g)].flatMap(([, a, b]) => (b && Number(b) === (Number(a) + 1) % 100 ? [a, `20${b}`] : [a])));

// --- currencies --------------------------------------------------------------------

const MARKS = { EUR: '€|euros?|eur', KRW: '₩|krw|won|원', USD: 'us\\$|\\$|usd|dollars?|달러', GBP: '£|gbp', JPY: 'jpy|yen', CNY: 'cny|rmb', CHF: 'chf|sfr' };
const money = [...Object.entries(MARKS), ...CURRENCIES.filter((c) => !MARKS[c]).map((c) => [c, c.toLowerCase()])];
const mark = (s) => money.find(([, m]) => new RegExp(`^(?:${m})$`).test(s))?.[0];
const ANY = `(?<!\\p{L})(?:${money.map(([, m]) => m).join('|')})(?!\\p{L})|원`;
/** The currency written right beside a sum, else null. */
function beside(quote, x) {
  const end = x.index + x[0].length;
  const [, next] = new RegExp(`^\\s?(?:천만|백만|만|천|억|million|thousand)?\\s?(${ANY})`, 'u').exec(quote.slice(end, end + 24)) ?? [];
  const [, last] = new RegExp(`(${ANY}|₩|€|\\$|£)\\s?[(:]?\\s?$`, 'u').exec(quote.slice(Math.max(0, x.index - 12), x.index)) ?? [];
  return [next, last].filter(Boolean).map(mark);
}

const DAYS = ['opens', 'closes', 'docs_by', 'result_on', 'starts_on', 'valid_from', 'valid_until', 'issued_from'];
const PERIODS = { semester: /semester|학기|semestre/, year: /year|annual|annum|jahr|jährlich|\banno\b|\bannu[aeio]/, month: /month(?!s)|monat|mese|mensil/ };

/** A register may put the words of a name in another order: "Università degli Studi “Federico II” – Napoli". Each of them has to be there, whatever they mean. */
const wordsOf = (x) => new Set((x.normalize('NFKC').toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !['di', 'de', 'of', 'the'].includes(w)));
const sameWords = (name, quote) => { const [a, b] = [wordsOf(name), wordsOf(quote)]; return a.size > 2 && a.isSubsetOf(b); };

/** The reasons, the first of them being enough. `page`: its whole text (`plain`). */
export function doubts(table, row, { country, names, page }) {
  const quote = text(row.quote);
  const out = [];
  const shown = (n) => places(n, quote).length > 0 || inUnits(n, quote).length > 0 || (n >= 1 && n <= 12 && WORDS[n - 1]?.some((w) => new RegExp(`\\b${w}\\b`).test(quote)));

  // Days are looked at more closely below.
  for (const n of unquoted({ row })) if (typeof n === 'number' && !shown(n)) out.push(`${n} is not in the quote`);
  for (const n of [row.min_total, row.min].filter((x) => typeof x === 'number')) {
    if (!row.test) { if (n && !shown(n)) out.push(`${n} is not in the quote`); continue; }
    if (isLevel(row.test)) {
      const level = scoreText(row.test, n).toLowerCase();
      const [, word, step] = /^(beginner|intermediate) (\d)$/.exec(level) ?? [];
      const said = word ? `(?:${word}|${word === 'beginner' ? '초급' : '중급'})\\s?(?:level\\s?)?${step}` : escaped(level);
      if (!new RegExp(`(?:(?<![\\p{L}\\d])|(?<![\\p{L}\\d])cefr)${said}(?:과정)?(?![\\p{L}\\d])`, 'u').test(quote) && !(row.test === 'ko_course' && places(n, quote).length)) out.push(`level ${level} is not in the quote`);
    } else if (n > TESTS[row.test].min || TESTS[row.test].max <= 9 && TESTS[row.test].step === 1) {
      if (!shown(n)) out.push(`${n} is not in the quote`);
    }
  }
  for (const n of [row.max, row.years, ...Object.values(row.sections ?? {}), ...Object.values(row.on ?? {})]) if (typeof n === 'number' && n && !shown(n)) out.push(`${n} is not in the quote`);
  if (row.max_months && !shown(row.max_months) && !(row.max_months % 12 === 0 && shown(row.max_months / 12))) out.push(`${row.max_months} months are not in the quote`);

  const sums = [row.amount, row.amount_min, row.amount_max].filter((x) => typeof x === 'number');
  for (const n of new Set(sums)) {
    if (n === 0) { if (!NOTHING.test(quote)) out.push('nothing in the quote says that it is free'); continue; }
    const at = [...places(n, quote), ...inUnits(n, quote)];
    if (!at.length) out.push(`${n} is not in the quote`);
    else if (at.map((x) => beside(quote, x)).every((l) => l.length && !l.includes(row.currency))) out.push(`${n} is in another currency than ${row.currency}`);
  }
  if (sums.some(Boolean)) {
    const all = new Set([...quote.matchAll(new RegExp(ANY, 'gu'))].map(([s]) => mark(s)));
    if (all.size && !all.has(row.currency)) out.push(`the quote does not speak of ${row.currency}`);
    const per = Object.keys(PERIODS).filter((k) => PERIODS[k].test(quote.replace(/academic year|study year|academic calendar|first[- ]year|\d(?:st|nd|rd|th) year|(?:per|each|every) [a-z]+ year/g, '')));
    if (row.per in PERIODS && per.length === 1 && per[0] !== row.per) out.push(`the price is per ${row.per}, the quote says ${per[0]}`);
  }

  const years = yearsIn(quote);
  for (const day of DAYS.map((k) => row[k]).filter((x) => typeof x === 'string')) {
    const at = daysIn(day, quote, country !== 'KR');
    const y = day.slice(0, 4);
    // "Taken within two years before 1 March 2027": the day itself is reckoned from what the quote says.
    if (row.issued_from === day && [1, 2, 3].some((n) => new RegExp(`(?<!\\d)${n}\\s?년 이내`).test(quote) && daysIn(`${+y + n}${day.slice(4)}`, quote, false).includes(String(+y + n)))) continue;
    if (!at.length) out.push(`${day} is not in the quote`);
    else if (at.every((x) => x && x !== y) || (years.size && !years.has(y) && !at.includes(y) && !(row.opens === day && row.closes > day && years.has(row.closes.slice(0, 4)) && row.closes.slice(5) < day.slice(5)))) out.push(`${day}: the quote is of another year`);
    else if (!years.size) {
      const told = yearsIn(page);
      if (told.size && ![...told].some((x) => x >= y)) out.push(`${day}: the page speaks only of earlier years`);
    }
  }
  if (table === 'accreditations' && names.length && !names.some((n) => plain(row.quote).includes(plain(n)) || sameWords(n, row.quote))) out.push('the name of the institution is not in the quote');
  return [...new Set(out)];
}
