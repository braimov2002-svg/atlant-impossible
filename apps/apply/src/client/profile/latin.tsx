// Uzbek names in Cyrillic → the way Uzbek passports write them in Latin letters.
const LETTERS: Record<string, string> = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Ё: 'YO', Ж: 'J', З: 'Z', И: 'I', Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U',
  Ф: 'F', Х: 'X', Ц: 'TS', Ч: 'CH', Ш: 'SH', Щ: 'SHCH', Ъ: "'", Ы: 'I', Ь: '', Э: 'E', Ю: 'YU', Я: 'YA', Ў: "O'", Қ: 'Q', Ғ: "G'", Ҳ: 'H',
};
export const hasCyrillic = (s: string) => /[Ѐ-ӿ]/.test(s);
/** The `lang` of words somebody typed: without it our typeface gives Cyrillic letters their Bulgarian shapes. */
export const langOf = (s: string) => (hasCyrillic(s) ? 'ru' : undefined);
export const toLatin = (s: string) =>
  s.trim().toUpperCase()
    // «Е» sounds as YE at the beginning and after a vowel: ЕЛЕНА → YELENA, АЛИЕВ → ALIYEV.
    .replace(/(^|[^А-ЯЁЎҚҒҲ]|[АЕЁИОУЎЭЮЯЪЬ])Е/g, '$1YE')
    .replace(/[Ѐ-ӿ]/g, (c) => LETTERS[c] ?? '');
