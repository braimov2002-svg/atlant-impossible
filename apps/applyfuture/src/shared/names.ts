// Every fixed list of the app with its names in [Uzbek, Russian, English].
// Shared by the screens, the server (mails, notifications) and the catalog checker.
// Uzbek is written with plain apostrophes here; `uzText` turns them into ‘ and ’.

export const LANGS = ['uz', 'ru', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export type Names = readonly [uz: string, ru: string, en: string];

/** Free text in up to three languages; Uzbek is always there. */
export interface Text3 {
  uz: string;
  ru?: string;
  en?: string;
}

export const LEVELS = {
  language: ["Til kursi", 'Языковой курс', 'Language course'],
  foundation: ['Tayyorlov yili', 'Подготовительный год', 'Foundation year'],
  college: ["Kollej (2–3 yil)", 'Колледж (2–3 года)', 'College (2–3 years)'],
  bachelor: ['Bakalavr', 'Бакалавриат', "Bachelor's"],
  master: ['Magistratura', 'Магистратура', "Master's"],
  phd: ['Doktorantura (PhD)', 'Докторантура (PhD)', 'PhD'],
} as const satisfies Record<string, Names>;
export type Level = keyof typeof LEVELS;
/** Studies that build on a university. */
export const isUpper = (level: Level | '') => level === 'master' || level === 'phd';

export const FIELDS = {
  business: ["Biznes va iqtisod", 'Бизнес и экономика', 'Business and economics'],
  it: ['IT va dasturlash', 'IT и программирование', 'IT and computer science'],
  engineering: ['Muhandislik', 'Инженерия', 'Engineering'],
  science: ['Tabiiy fanlar', 'Естественные науки', 'Natural sciences'],
  health: ["Tibbiyot va sog'liq", 'Медицина и здоровье', 'Medicine and health'],
  humanities: ['Gumanitar fanlar', 'Гуманитарные науки', 'Humanities'],
  languages: ['Tillar va tarjima', 'Языки и перевод', 'Languages and translation'],
  social: ['Ijtimoiy fanlar', 'Социальные науки', 'Social sciences'],
  law: ['Huquq', 'Право', 'Law'],
  education: ['Pedagogika', 'Педагогика', 'Education'],
  design: ["San'at va dizayn", 'Искусство и дизайн', 'Art and design'],
  media: ['Media va jurnalistika', 'Медиа и журналистика', 'Media and journalism'],
  hospitality: ['Turizm va mehmonxona', 'Туризм и гостиничное дело', 'Tourism and hospitality'],
  architecture: ['Arxitektura', 'Архитектура', 'Architecture'],
  agriculture: ["Qishloq xo'jaligi", 'Сельское хозяйство', 'Agriculture'],
  sport: ['Sport', 'Спорт', 'Sport'],
  aviation: ['Aviatsiya va transport', 'Авиация и транспорт', 'Aviation and transport'],
  beauty: ["Go'zallik va kosmetologiya", 'Красота и косметология', 'Beauty and cosmetology'],
} as const satisfies Record<string, Names>;
export type Field = keyof typeof FIELDS;

/** Those a country of the catalog may have: all of which the Central Bank of Uzbekistan publishes a rate. The first are offered first. */
export const CURRENCIES = [
  'USD', 'EUR', 'KRW', 'GBP', 'JPY', 'CNY', 'SGD', 'MYR', 'TRY', 'AED', 'CHF', 'SEK', 'PLN', 'CZK', 'HUF', 'CAD', 'AUD', 'NZD', 'UZS', 'RUB', 'KZT',
  'AFN', 'AMD', 'ARS', 'AZN', 'BDT', 'BHD', 'BND', 'BRL', 'BYN', 'CUP', 'DKK', 'DZD', 'EGP', 'GEL', 'HKD', 'IDR', 'ILS', 'INR', 'IQD', 'IRR', 'ISK', 'JOD',
  'KGS', 'KHR', 'KWD', 'LAK', 'LBP', 'LYD', 'MAD', 'MDL', 'MMK', 'MNT', 'MXN', 'NOK', 'OMR', 'PHP', 'PKR', 'QAR', 'RON', 'RSD', 'SAR', 'SDG', 'SYP', 'THB',
  'TJS', 'TMT', 'TND', 'UAH', 'UYU', 'VES', 'VND', 'YER', 'ZAR',
] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * A country by its two letters (ISO 3166-1). Which of them the catalog has, and what they are called there, stands in
 * the database (table `countries`): the admin adds one without new code. The names here serve where the
 * catalog is not at hand; every other country is named by the system.
 */
export type Country = string;
export const COUNTRIES: Readonly<Record<Country, Names>> = {
  KR: ['Janubiy Koreya', 'Южная Корея', 'South Korea'],
  DE: ['Germaniya', 'Германия', 'Germany'],
  IT: ['Italiya', 'Италия', 'Italy'],
  CN: ['Xitoy', 'Китай', 'China'],
  JP: ['Yaponiya', 'Япония', 'Japan'],
  TR: ['Turkiya', 'Турция', 'Türkiye'],
  PL: ['Polsha', 'Польша', 'Poland'],
  HU: ['Vengriya', 'Венгрия', 'Hungary'],
  US: ['AQSH', 'США', 'United States'],
  CA: ['Kanada', 'Канада', 'Canada'],
  GB: ['Buyuk Britaniya', 'Великобритания', 'United Kingdom'],
  AU: ['Avstraliya', 'Австралия', 'Australia'],
  FR: ['Fransiya', 'Франция', 'France'],
  SG: ['Singapur', 'Сингапур', 'Singapore'],
  MY: ['Malayziya', 'Малайзия', 'Malaysia'],
  AE: ['BAA', 'ОАЭ', 'United Arab Emirates'],
  ES: ['Ispaniya', 'Испания', 'Spain'],
  NL: ['Niderlandiya', 'Нидерланды', 'Netherlands'],
  AT: ['Avstriya', 'Австрия', 'Austria'],
  CH: ['Shveytsariya', 'Швейцария', 'Switzerland'],
  SE: ['Shvetsiya', 'Швеция', 'Sweden'],
  FI: ['Finlandiya', 'Финляндия', 'Finland'],
  IE: ['Irlandiya', 'Ирландия', 'Ireland'],
  CZ: ['Chexiya', 'Чехия', 'Czechia'],
  NZ: ['Yangi Zelandiya', 'Новая Зеландия', 'New Zealand'],
  LV: ['Latviya', 'Латвия', 'Latvia'],
  LT: ['Litva', 'Литва', 'Lithuania'],
  EE: ['Estoniya', 'Эстония', 'Estonia'],
  UZ: ["O'zbekiston", 'Узбекистан', 'Uzbekistan'],
  KZ: ["Qozog'iston", 'Казахстан', 'Kazakhstan'],
  KG: ["Qirg'iziston", 'Кыргызстан', 'Kyrgyzstan'],
  TJ: ['Tojikiston', 'Таджикистан', 'Tajikistan'],
  TM: ['Turkmaniston', 'Туркменистан', 'Turkmenistan'],
  RU: ['Rossiya', 'Россия', 'Russia'],
};
/** The others in Uzbek, as Unicode's CLDR has them: browsers bring no names of countries in it. */
const IN_UZBEK: Readonly<Record<Country, string>> = Object.fromEntries((
  "AD Andorra|AF Afg'oniston|AG Antigua va Barbuda|AL Albaniya|AM Armaniston|AO Angola|AR Argentina|AZ Ozarbayjon|BA Bosniya va Gertsegovina|BB Barbados|BD Bangladesh|BE Belgiya|" +
  "BF Burkina-Faso|BG Bolgariya|BH Bahrayn|BI Burundi|BJ Benin|BN Bruney|BO Boliviya|BR Braziliya|BS Bagama orollari|BT Butan|BW Botsvana|BY Belarus|BZ Beliz|CD Kongo – Kinshasa|" +
  "CF Markaziy Afrika Respublikasi|CG Kongo – Brazzavil|CI Kot-d'Ivuar|CL Chili|CM Kamerun|CO Kolumbiya|CR Kosta-Rika|CU Kuba|CV Kabo-Verde|CY Kipr|DJ Jibuti|DK Daniya|DM Dominika|" +
  "DO Dominikan Respublikasi|DZ Jazoir|EC Ekvador|EG Misr|ER Eritreya|ET Efiopiya|FJ Fiji|FM Mikroneziya|GA Gabon|GD Grenada|GE Gruziya|GH Gana|GM Gambiya|GN Gvineya|" +
  "GQ Ekvatorial Gvineya|GR Gretsiya|GT Gvatemala|GW Gvineya-Bisau|GY Gayana|HN Gonduras|HR Xorvatiya|HT Gaiti|ID Indoneziya|IL Isroil|IN Hindiston|IQ Iroq|IR Eron|IS Islandiya|" +
  "JM Yamayka|JO Iordaniya|KE Keniya|KH Kambodja|KI Kiribati|KM Komor orollari|KN Sent-Kits va Nevis|KP Shimoliy Koreya|KW Quvayt|LA Laos|LB Livan|LC Sent-Lyusiya|LI Lixtenshteyn|" +
  "LK Shri-Lanka|LR Liberiya|LS Lesoto|LU Lyuksemburg|LY Liviya|MA Marokash|MC Monako|MD Moldova|ME Chernogoriya|MG Madagaskar|MH Marshall orollari|MK Shimoliy Makedoniya|ML Mali|" +
  "MM Myanma (Birma)|MN Mongoliya|MR Mavritaniya|MT Malta|MU Mavrikiy|MV Maldiv orollari|MW Malavi|MX Meksika|MZ Mozambik|NA Namibiya|NE Niger|NG Nigeriya|NI Nikaragua|NO Norvegiya|" +
  "NP Nepal|NR Nauru|OM Ummon|PA Panama|PE Peru|PG Papua – Yangi Gvineya|PH Filippin|PK Pokiston|PS Falastin|PT Portugaliya|PW Palau|PY Paragvay|QA Qatar|RO Ruminiya|RS Serbiya|" +
  "RW Ruanda|SA Saudiya Arabistoni|SB Solomon orollari|SC Seyshel orollari|SD Sudan|SI Sloveniya|SK Slovakiya|SL Syerra-Leone|SM San-Marino|SN Senegal|SO Somali|SR Surinam|" +
  "SS Janubiy Sudan|ST San-Tome va Prinsipi|SV Salvador|SY Suriya|SZ Svazilend|TD Chad|TG Togo|TH Tailand|TL Timor-Leste|TN Tunis|TO Tonga|TT Trinidad va Tobago|TV Tuvalu|TW Tayvan|" +
  "TZ Tanzaniya|UA Ukraina|UG Uganda|UY Urugvay|VA Vatikan|VC Sent-Vinsent va Grenadin|VE Venesuela|VN Vyetnam|VU Vanuatu|WS Samoa|XK Kosovo|YE Yaman|ZA Janubiy Afrika Respublikasi|" +
  "ZM Zambiya|ZW Zimbabve"
).split('|').map((x) => [x.slice(0, 2), x.slice(3)]));
/** Every country a person can be a citizen of. */
export const CITIZENSHIPS = (
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR ' +
  'GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV ' +
  'MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ ' +
  'UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'
).split(' ');
export const isCountry = (v: unknown): v is Country => typeof v === 'string' && /^[A-Z]{2}$/.test(v);
export function countryName(code: Country, lang: Lang): string {
  const own = COUNTRIES[code];
  if (own) return nameOf(own, lang);
  if (lang === 'uz' && IN_UZBEK[code]) return IN_UZBEK[code];
  try {
    return new Intl.DisplayNames([lang, 'en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const TEACH_LANGS = {
  en: ['ingliz', 'английский', 'English'],
  ko: ['koreys', 'корейский', 'Korean'],
  de: ['nemis', 'немецкий', 'German'],
  it: ['italyan', 'итальянский', 'Italian'],
  fr: ['fransuz', 'французский', 'French'],
  es: ['ispan', 'испанский', 'Spanish'],
  pt: ['portugal', 'португальский', 'Portuguese'],
  pl: ['polyak', 'польский', 'Polish'],
  cs: ['chex', 'чешский', 'Czech'],
  sk: ['slovak', 'словацкий', 'Slovak'],
  hu: ['venger', 'венгерский', 'Hungarian'],
  lv: ['latish', 'латышский', 'Latvian'],
  lt: ['litva', 'литовский', 'Lithuanian'],
  et: ['eston', 'эстонский', 'Estonian'],
  nl: ['niderland', 'нидерландский', 'Dutch'],
  tr: ['turk', 'турецкий', 'Turkish'],
  ja: ['yapon', 'японский', 'Japanese'],
  zh: ['xitoy', 'китайский', 'Chinese'],
  ru: ['rus', 'русский', 'Russian'],
  ar: ['arab', 'арабский', 'Arabic'],
  sv: ['shved', 'шведский', 'Swedish'],
  fi: ['fin', 'финский', 'Finnish'],
  da: ['dan', 'датский', 'Danish'],
  no: ['norveg', 'норвежский', 'Norwegian'],
  el: ['grek', 'греческий', 'Greek'],
  ro: ['rumin', 'румынский', 'Romanian'],
  bg: ['bolgar', 'болгарский', 'Bulgarian'],
  hr: ['xorvat', 'хорватский', 'Croatian'],
  sr: ['serb', 'сербский', 'Serbian'],
  sl: ['sloven', 'словенский', 'Slovenian'],
  uk: ['ukrain', 'украинский', 'Ukrainian'],
  he: ['ivrit', 'иврит', 'Hebrew'],
  fa: ['fors', 'персидский', 'Persian'],
  hi: ['hind', 'хинди', 'Hindi'],
  id: ['indonez', 'индонезийский', 'Indonesian'],
  ms: ['malay', 'малайский', 'Malay'],
  th: ['tay', 'тайский', 'Thai'],
  vi: ['vyetnam', 'вьетнамский', 'Vietnamese'],
  ka: ['gruzin', 'грузинский', 'Georgian'],
  az: ['ozarbayjon', 'азербайджанский', 'Azerbaijani'],
  kk: ['qozoq', 'казахский', 'Kazakh'],
  uz: ["o'zbek", 'узбекский', 'Uzbek'],
} as const satisfies Record<string, Names>;
export type TeachLang = keyof typeof TEACH_LANGS;

/** The parts of a language test that a university may set a score of its own for. */
export const SECTIONS = {
  listening: ['Tinglab tushunish', 'Аудирование', 'Listening'],
  reading: ["O'qish", 'Чтение', 'Reading'],
  writing: ['Yozish', 'Письмо', 'Writing'],
  speaking: ['Gapirish', 'Говорение', 'Speaking'],
} as const satisfies Record<string, Names>;
export type Section = keyof typeof SECTIONS;

interface TestInfo {
  name: string;
  /** '' – no language test. */
  lang: TeachLang | '';
  min: number;
  max: number;
  step: number;
  /** How far above the minimum counts as "well above". */
  strong: number;
  /** For how many years a result holds; 0 – without an end. */
  years: number;
  /** The highest score of one section, where the report gives them. */
  section?: number;
  /** The certificates commonly handed in at this level. */
  also?: string;
  /** Its name, where that is not the same in every language. */
  names?: Names;
  /** What its levels are called, from `min` on. */
  levels?: readonly Names[];
  /** A finished course and no exam: whose courses count, each institution says itself, in the note beside it. */
  course?: true;
}
const cefr = (lang: TeachLang, also = ''): TestInfo => ({ name: 'CEFR', lang, min: 1, max: 6, step: 1, strong: 1, years: 0, ...(also ? { also } : {}) });
/**
 * Certificates. Those at a level of the common European scale use numbers: A1=1, A2=2, B1=3, B2=4, C1=5, C2=6;
 * so does JLPT (N5=1 … N1=5) and DSH (DSH-1=1 …). Screens say `testName` and `testLabel`, in the language of the reader.
 */
const TEST_LIST = {
  ielts: { name: 'IELTS', lang: 'en', min: 0, max: 9, step: 0.5, strong: 0.5, years: 2, section: 9 },
  toefl: { name: 'TOEFL iBT', lang: 'en', min: 0, max: 120, step: 1, strong: 10, years: 2, section: 30 },
  toefl6: { name: 'TOEFL iBT (1–6)', lang: 'en', min: 1, max: 6, step: 0.5, strong: 0.5, years: 2, section: 6 },
  duolingo: { name: 'Duolingo', lang: 'en', min: 10, max: 160, step: 5, strong: 10, years: 2 },
  pte: { name: 'PTE Academic', lang: 'en', min: 10, max: 90, step: 1, strong: 6, years: 2, section: 90 },
  toeic: { name: 'TOEIC', lang: 'en', min: 10, max: 990, step: 5, strong: 80, years: 2 },
  teps: { name: 'New TEPS', lang: 'en', min: 0, max: 600, step: 1, strong: 40, years: 2 },
  cefr_en: cefr('en', 'Cambridge, LanguageCert'),
  topik: { name: 'TOPIK', lang: 'ko', min: 1, max: 6, step: 1, strong: 1, years: 2 },
  kiip: { name: 'KIIP', lang: 'ko', min: 1, max: 5, step: 1, strong: 1, years: 0 },
  // Both follow the national curriculum: levels 1 and 2 are for beginners, 3 and 4 the middle ones.
  ko_course: {
    name: 'Korean course', lang: 'ko', min: 1, max: 6, step: 1, strong: 1, years: 0, course: true,
    names: ['Koreya universitetidagi koreys tili kursi', 'Курс корейского при корейском университете', 'Korean course at a Korean university'],
    levels: [1, 2, 3, 4, 5, 6].map((n): Names => [`${n}-daraja`, `уровень ${n}`, `level ${n}`]),
  },
  sejong: {
    name: 'King Sejong Institute', lang: 'ko', min: 1, max: 4, step: 1, strong: 1, years: 0, course: true,
    names: ['Qirol Sejong instituti', 'Институт короля Седжона', 'King Sejong Institute'],
    levels: [["boshlang'ich 1", 'начальный 1', 'Beginner 1'], ["boshlang'ich 2", 'начальный 2', 'Beginner 2'], ["o'rta 1", 'средний 1', 'Intermediate 1'], ["o'rta 2", 'средний 2', 'Intermediate 2']],
  },
  jlpt: { name: 'JLPT', lang: 'ja', min: 1, max: 5, step: 1, strong: 1, years: 0 },
  hsk: { name: 'HSK', lang: 'zh', min: 1, max: 9, step: 1, strong: 1, years: 2 },
  testdaf: { name: 'TestDaF', lang: 'de', min: 3, max: 5, step: 1, strong: 1, years: 0, section: 5 },
  dsh: { name: 'DSH', lang: 'de', min: 1, max: 3, step: 1, strong: 1, years: 0 },
  cefr_de: cefr('de', 'Goethe, telc, ÖSD'),
  cefr_fr: cefr('fr', 'DELF, DALF, TCF'),
  cefr_it: cefr('it', 'CILS, CELI, PLIDA'),
  cefr_es: cefr('es', 'DELE, SIELE'),
  cefr_pt: cefr('pt', 'CAPLE'),
  cefr_pl: cefr('pl'),
  cefr_cs: cefr('cs', 'CCE'),
  cefr_sk: cefr('sk'),
  cefr_hu: cefr('hu', 'ECL, Origó'),
  cefr_lv: cefr('lv'),
  cefr_lt: cefr('lt'),
  cefr_et: cefr('et'),
  cefr_nl: cefr('nl', 'NT2, CNaVT'),
  cefr_sv: cefr('sv', 'Tisus, Swedex'),
  cefr_fi: cefr('fi', 'YKI'),
  cefr_da: cefr('da'),
  cefr_no: cefr('no'),
  cefr_el: cefr('el'),
  cefr_ro: cefr('ro'),
  cefr_bg: cefr('bg'),
  cefr_hr: cefr('hr'),
  cefr_sr: cefr('sr'),
  cefr_sl: cefr('sl'),
  cefr_uk: cefr('uk'),
  cefr_ru: cefr('ru', 'TORFL'),
  cefr_tr: cefr('tr', 'TÖMER, YDS'),
  cefr_ar: cefr('ar'),
  cefr_ko: cefr('ko'),
  cefr_ja: cefr('ja'),
  cefr_zh: cefr('zh'),
  cefr_he: cefr('he'),
  cefr_ms: cefr('ms'),
  sat: { name: 'SAT', lang: '', min: 400, max: 1600, step: 10, strong: 80, years: 5 },
  act: { name: 'ACT', lang: '', min: 1, max: 36, step: 1, strong: 3, years: 5 },
  gre: { name: 'GRE', lang: '', min: 260, max: 340, step: 1, strong: 10, years: 5 },
  gmat: { name: 'GMAT', lang: '', min: 205, max: 805, step: 10, strong: 40, years: 5 },
} as const satisfies Record<string, TestInfo>;
export type TestKey = keyof typeof TEST_LIST;
export const TESTS: Readonly<Record<TestKey, TestInfo>> = TEST_LIST;
const CEFR = ['', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
/** 3 → 'B1' */
export const levelName = (n: number) => CEFR[n] ?? '';
const isCefr = (test: TestKey) => test.startsWith('cefr_');
/** 'nemis tili', 'немецкий', 'German' */
const cefrLang = (test: TestKey, lang: Lang) => `${nameOf(TEACH_LANGS[TESTS[test].lang as TeachLang], lang)}${lang === 'uz' ? ' tili' : ''}`;
/** 'IELTS', 'CEFR (nemis tili)' */
export const testName = (test: TestKey, lang: Lang) => (isCefr(test) ? `CEFR (${cefrLang(test, lang)})` : TESTS[test].names ? nameOf(TESTS[test].names, lang) : TESTS[test].name);
/** '6.5', '4', 'B2', 'N3', 'Intermediate 1' */
export const scoreText = (test: TestKey, score: number, lang: Lang = 'en') => {
  const { levels, min, step } = TESTS[test];
  const level = levels?.[score - min];
  return level ? (lang === 'uz' ? uzText(nameOf(level, lang)) : nameOf(level, lang)) : isCefr(test) ? (CEFR[score] ?? String(score)) : test === 'jlpt' ? `N${6 - score}` : test === 'dsh' ? `DSH-${score}` : step < 1 ? score.toFixed(1) : String(score);
};
/** 'IELTS 6.5', 'CEFR B2 (nemis tili)', 'DSH-2', 'King Sejong Institute (Intermediate 1)' — how a result is written, in the middle of a sentence too. */
export const testLabel = (test: TestKey, score: number, lang: Lang) => {
  const got = scoreText(test, score, lang);
  if (test === 'dsh') return got;
  return isCefr(test) ? `CEFR ${got} (${cefrLang(test, lang)})` : `${testName(test, lang)} ${TESTS[test].levels ? `(${got})` : got}`;
};
/** The exam has to be taken, and that is all: the lowest score of its scale is enough. Of levels the first one is a level like the others. */
export const anyScore = (test: TestKey, min: number) => min <= TESTS[test].min && (TESTS[test].step < 1 || TESTS[test].max > 9);

/**
 * Documents a university may ask for. `by: 'staff'` ones are filled in by our staff.
 * `parts`: whether an apostille and a translation make sense for it.
 */
export const DOC_TYPES = {
  passport: { by: 'student', parts: false, names: ["Xorijga chiqish pasporti", 'Загранпаспорт', 'Passport'] },
  photo: { by: 'student', parts: false, names: ['Foto', 'Фотография', 'Photo'] },
  school_diploma: { by: 'student', parts: true, names: ['Attestat yoki kollej diplomi', 'Аттестат или диплом колледжа', 'School leaving certificate'] },
  school_transcript: { by: 'student', parts: true, names: ['Attestat ilovasi (baholar)', 'Приложение к аттестату', 'School transcript'] },
  uni_diploma: { by: 'student', parts: true, names: ['Universitet diplomi', 'Диплом университета', 'University diploma'] },
  uni_transcript: { by: 'student', parts: true, names: ['Diplom ilovasi (baholar)', 'Приложение к диплому', 'University transcript'] },
  enrollment: { by: 'student', parts: true, names: ["O'qish joyidan ma'lumotnoma", 'Справка с места учёбы', 'Enrolment certificate'] },
  language_cert: { by: 'student', parts: false, names: ['Til sertifikati', 'Языковой сертификат', 'Language certificate'] },
  moi: { by: 'student', parts: false, names: ["O'qish qaysi tilda bo'lgani haqida ma'lumotnoma (MOI)", 'Справка о языке обучения (MOI)', 'Medium of instruction letter (MOI)'] },
  motivation: { by: 'student', parts: false, names: ["Motivatsion xat va o'quv reja", 'Мотивационное письмо и план учёбы', 'Personal statement and study plan'] },
  recommendation: { by: 'student', parts: false, names: ['Tavsiyanoma', 'Рекомендательное письмо', 'Recommendation letter'] },
  cv: { by: 'student', parts: false, names: ['Rezyume (CV)', 'Резюме (CV)', 'CV'] },
  bank_statement: { by: 'student', parts: false, names: ["Bankdagi pul haqida ma'lumotnoma", 'Банковская справка об остатке', 'Bank balance certificate'] },
  sponsor_letter: { by: 'student', parts: true, names: ['Homiylik xati', 'Спонсорское письмо', 'Letter of financial support'] },
  parents_income: { by: 'student', parts: true, names: ["Ota-ona ish joyi yoki daromadi ma'lumotnomasi", 'Справка о работе или доходе родителей', "Parents' employment or income certificate"] },
  birth_certificate: { by: 'student', parts: true, names: ["Tug'ilganlik haqida guvohnoma", 'Свидетельство о рождении', 'Birth certificate'] },
  family_certificate: { by: 'student', parts: true, names: ["Oila tarkibi haqida ma'lumotnoma", 'Справка о составе семьи', 'Family relation certificate'] },
  parents_passport: { by: 'student', parts: false, names: ['Ota-ona pasporti nusxasi', 'Копия паспортов родителей', "Copy of parents' passports"] },
  medical: { by: 'student', parts: true, names: ["Tibbiy ma'lumotnoma", 'Медицинская справка', 'Medical certificate'] },
  criminal_record: { by: 'student', parts: true, names: ["Sudlanmaganlik haqida ma'lumotnoma", 'Справка о несудимости', 'Police clearance certificate'] },
  portfolio: { by: 'student', parts: false, names: ['Portfolio', 'Портфолио', 'Portfolio'] },
  experience: { by: 'student', parts: true, names: ['Ish staji hujjati', 'Подтверждение стажа', 'Proof of work experience'] },
  application_form: { by: 'staff', parts: false, names: ['Universitet ariza shakli', 'Бланк заявления университета', 'University application form'] },
  consent_form: { by: 'staff', parts: false, names: ['Hujjatlarni tekshirishga rozilik shakli', 'Согласие на проверку документов', 'Consent for document verification'] },
  other: { by: 'student', parts: true, names: ['Boshqa hujjat', 'Другой документ', 'Other document'] },
} as const satisfies Record<string, { by: 'student' | 'staff'; parts: boolean; names: Names }>;
export type DocType = keyof typeof DOC_TYPES;

export const nameOf = (names: Names, lang: Lang) => names[LANGS.indexOf(lang)] ?? names[0];

/** The text in the chosen language, or in Uzbek when it was not translated. */
export const text3 = (t: Text3 | null | undefined, lang: Lang) => (t ? t[lang] || t.uz : '');

/**
 * Uzbek typography: o' g' become o‘ g‘ and any other apostrophe inside a word ’.
 * (The app's typeface has no U+02BB, so the widely used ‘ stands in for it.)
 */
export const uzText = (s: string) => s.replace(/([oOgG])['`ʻ‘’ʼ]/g, '$1‘').replace(/(\p{L})['`ʼ]/gu, '$1’');
