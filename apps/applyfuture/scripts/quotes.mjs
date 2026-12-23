// What a quote proves: does it stand on its page, and do the figures and days of its row stand in it?
// scripts/check-catalog.mjs asks it of kept texts, scripts/compare-pages.mjs of the pages as they are today.
import { anyScore, TESTS } from '../src/shared/names.ts';

/** Line breaks, columns, soft hyphens and the control signs of a PDF do not count; the words and figures of a page do. */
export const plain = (s) => s.normalize('NFKC').replace(/[\u0000-\u001f\u00ad\u200b-\u200f\ufeff]/g, '').replace(/[‘’ʼ`´]/g, "'").replace(/[“”„]/g, '"').replace(/[‐-―−]/g, '-').replace(/\s+/g, '').toLowerCase();
/** Our translation for the moderator is no word of the page. */
export const own = (quote) => quote.replace(/\[English:[^\]]*\]/g, '');
/** " … " joins two places of the same page. */
export const partsOf = (quote) => own(quote).split(/\s*(?:…|\[\.\.\.\])\s*/).filter((x) => x.trim());
/** Does every part of a quote stand in this text (`plain`)? */
export function stands(quote, page) {
  const parts = partsOf(quote);
  return parts.length > 0 && parts.every((part) => page.includes(plain(part)));
}

export const MONEY_UNITS = { 만: 1e4, 천: 1e3, 억: 1e8, thousand: 1e3, million: 1e6 };
/** All figures of a text, however it writes thousands: "4,300,000", "4 300 000", "4.300.000", "430만". */
export function figures(text) {
  const found = new Set();
  const add = (s) => found.add(Number(s));
  for (const [all] of text.matchAll(/\d{1,3}(?:[,. '’]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g)) {
    add(all.replace(/[,. '’]/g, ''));
    add(all.replace(',', '.'));
    all.split(/[,. '’]/).forEach(add);
  }
  for (const [, n, unit] of text.matchAll(/(\d[\d,.]*)\s*(만|천|억|thousand|million)/gi)) found.add(Math.round(Number(n.replace(/,/g, '')) * MONEY_UNITS[unit.toLowerCase()]));
  ['one|first', 'two|second', 'three|third', 'four|fourth', 'five|fifth', 'six|sixth', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].forEach((w, i) => new RegExp(`\\b(${w})\\b`, 'i').test(text) && found.add(i + 1));
  return found;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Scores, sums and days of a row that its own quote does not show: mistyped, or proved elsewhere on the page. (0: "free", "no lowest score".) */
export function unquoted({ row }) {
  if (!row.quote) return [];
  const quote = row.quote.normalize('NFKC');
  const known = figures(quote);
  const levels = row.test && (row.test.startsWith('cefr_') || row.test === 'jlpt' || TESTS[row.test]?.levels);
  const any = row.test && [row.min_total, row.min].some((n) => typeof n === 'number' && anyScore(row.test, n));
  const numbers = levels || any ? [] : [row.min_total, row.min, row.max, row.years, row.amount, row.amount_min, row.amount_max, ...Object.values(row.sections ?? {}), ...Object.values(row.on ?? {})];
  const days = ['opens', 'closes', 'docs_by', 'result_on', 'starts_on', 'valid_from', 'valid_until', 'issued_from'].map((k) => row[k]).filter((d) => typeof d === 'string');
  const shown = (day) => {
    const [, m, d] = day.split('-').map(Number);
    return known.has(d) && (known.has(m) || quote.toLowerCase().includes(MONTHS[m - 1])) || new RegExp(`(^|\\D)0?${m}[./-]\\s?0?${d}(?!\\d)`).test(quote);
  };
  return [...numbers.filter((n) => typeof n === 'number' && n && !known.has(n)), ...days.filter((d) => !shown(d))];
}
