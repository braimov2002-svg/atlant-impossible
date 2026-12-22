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

export const REGIONS = {
  korea: ['Koreya', 'Корея', 'Korea'],
  europe: ['Yevropa', 'Европа', 'Europe'],
  america: ['Amerika', 'Америка', 'The Americas'],
  other: ['Boshqa davlatlar', 'Другие страны', 'Other countries'],
} as const satisfies Record<string, Names>;
export type Region = keyof typeof REGIONS;

export const CURRENCIES = ['USD', 'EUR', 'KRW', 'GBP', 'PLN', 'HUF', 'CZK', 'CAD', 'UZS', 'SEK', 'CHF', 'TRY', 'JPY', 'CNY', 'MYR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Countries the catalog may hold. Order here is the order in lists. */
export const COUNTRIES = {
  KR: { region: 'korea', names: ['Janubiy Koreya', 'Южная Корея', 'South Korea'] },
  LV: { region: 'europe', names: ['Latviya', 'Латвия', 'Latvia'] },
  LT: { region: 'europe', names: ['Litva', 'Литва', 'Lithuania'] },
  EE: { region: 'europe', names: ['Estoniya', 'Эстония', 'Estonia'] },
  PL: { region: 'europe', names: ['Polsha', 'Польша', 'Poland'] },
  HU: { region: 'europe', names: ['Vengriya', 'Венгрия', 'Hungary'] },
  CZ: { region: 'europe', names: ['Chexiya', 'Чехия', 'Czechia'] },
  SK: { region: 'europe', names: ['Slovakiya', 'Словакия', 'Slovakia'] },
  IT: { region: 'europe', names: ['Italiya', 'Италия', 'Italy'] },
  DE: { region: 'europe', names: ['Germaniya', 'Германия', 'Germany'] },
  AT: { region: 'europe', names: ['Avstriya', 'Австрия', 'Austria'] },
  GB: { region: 'europe', names: ['Buyuk Britaniya', 'Великобритания', 'United Kingdom'] },
  IE: { region: 'europe', names: ['Irlandiya', 'Ирландия', 'Ireland'] },
  FR: { region: 'europe', names: ['Fransiya', 'Франция', 'France'] },
  ES: { region: 'europe', names: ['Ispaniya', 'Испания', 'Spain'] },
  PT: { region: 'europe', names: ['Portugaliya', 'Португалия', 'Portugal'] },
  NL: { region: 'europe', names: ['Niderlandiya', 'Нидерланды', 'Netherlands'] },
  BE: { region: 'europe', names: ['Belgiya', 'Бельгия', 'Belgium'] },
  CH: { region: 'europe', names: ['Shveytsariya', 'Швейцария', 'Switzerland'] },
  SE: { region: 'europe', names: ['Shvetsiya', 'Швеция', 'Sweden'] },
  FI: { region: 'europe', names: ['Finlyandiya', 'Финляндия', 'Finland'] },
  RO: { region: 'europe', names: ['Ruminiya', 'Румыния', 'Romania'] },
  BG: { region: 'europe', names: ['Bolgariya', 'Болгария', 'Bulgaria'] },
  CY: { region: 'europe', names: ['Kipr', 'Кипр', 'Cyprus'] },
  US: { region: 'america', names: ['AQSh', 'США', 'United States'] },
  CA: { region: 'america', names: ['Kanada', 'Канада', 'Canada'] },
  MX: { region: 'america', names: ['Meksika', 'Мексика', 'Mexico'] },
  BR: { region: 'america', names: ['Braziliya', 'Бразилия', 'Brazil'] },
  AR: { region: 'america', names: ['Argentina', 'Аргентина', 'Argentina'] },
  TR: { region: 'other', names: ['Turkiya', 'Турция', 'Türkiye'] },
  JP: { region: 'other', names: ['Yaponiya', 'Япония', 'Japan'] },
  CN: { region: 'other', names: ['Xitoy', 'Китай', 'China'] },
  MY: { region: 'other', names: ['Malayziya', 'Малайзия', 'Malaysia'] },
  AE: { region: 'other', names: ['BAA', 'ОАЭ', 'United Arab Emirates'] },
} as const satisfies Record<string, { region: Region; names: Names }>;
export type Country = keyof typeof COUNTRIES;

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
} as const satisfies Record<string, Names>;
export type TeachLang = keyof typeof TEACH_LANGS;

/**
 * Language certificates (and SAT). `strong` is how far above the minimum counts
 * as "well above". CEFR certificates use numbers: A1=1, A2=2, B1=3, B2=4, C1=5, C2=6.
 * Screens say `testName` and `testLabel`, in the language of the reader.
 */
export const TESTS = {
  ielts: { name: 'IELTS', lang: 'en', min: 0, max: 9, step: 0.5, strong: 0.5, years: 2 },
  toefl: { name: 'TOEFL iBT', lang: 'en', min: 0, max: 120, step: 1, strong: 10, years: 2 },
  duolingo: { name: 'Duolingo', lang: 'en', min: 10, max: 160, step: 5, strong: 10, years: 2 },
  pte: { name: 'PTE Academic', lang: 'en', min: 10, max: 90, step: 1, strong: 6, years: 2 },
  toeic: { name: 'TOEIC', lang: 'en', min: 10, max: 990, step: 5, strong: 80, years: 2 },
  teps: { name: 'New TEPS', lang: 'en', min: 0, max: 600, step: 1, strong: 40, years: 2 },
  cefr_en: { name: 'English (CEFR)', lang: 'en', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  topik: { name: 'TOPIK', lang: 'ko', min: 1, max: 6, step: 1, strong: 1, years: 2 },
  cefr_de: { name: 'Deutsch (CEFR)', lang: 'de', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  testdaf: { name: 'TestDaF', lang: 'de', min: 3, max: 5, step: 1, strong: 1, years: 0 },
  cefr_it: { name: 'Italiano (CEFR)', lang: 'it', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_fr: { name: 'Français (CEFR)', lang: 'fr', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_es: { name: 'Español (CEFR)', lang: 'es', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_pl: { name: 'Polski (CEFR)', lang: 'pl', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_cs: { name: 'Čeština (CEFR)', lang: 'cs', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_lv: { name: 'Latviešu (CEFR)', lang: 'lv', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  cefr_lt: { name: 'Lietuvių (CEFR)', lang: 'lt', min: 1, max: 6, step: 1, strong: 1, years: 0 },
  sat: { name: 'SAT', lang: '', min: 400, max: 1600, step: 10, strong: 80, years: 5 },
} as const;
export type TestKey = keyof typeof TESTS;
const CEFR = ['', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const isCefr = (test: TestKey) => test.startsWith('cefr_');
/** 'nemis tili', 'немецкий', 'German' */
const cefrLang = (test: TestKey, lang: Lang) => `${nameOf(TEACH_LANGS[TESTS[test].lang as TeachLang], lang)}${lang === 'uz' ? ' tili' : ''}`;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
/** 'IELTS', 'CEFR (nemis tili)' */
export const testName = (test: TestKey, lang: Lang) => (isCefr(test) ? `CEFR (${cefrLang(test, lang)})` : TESTS[test].name);
/** '6.5', '4', 'B2' */
export const scoreText = (test: TestKey, score: number) => (isCefr(test) ? (CEFR[score] ?? String(score)) : TESTS[test].step < 1 ? score.toFixed(1) : String(score));
/** 'IELTS 6.5', 'TOPIK 4', 'Nemis tili B2' — how a result is written. */
export const testLabel = (test: TestKey, score: number, lang: Lang) => `${isCefr(test) ? capital(cefrLang(test, lang)) : TESTS[test].name} ${scoreText(test, score)}`;

/**
 * Documents a university may ask for. `by: 'staff'` ones are filled in by our staff.
 * `parts`: whether an apostille and a translation make sense for it.
 */
export const DOC_TYPES = {
  passport: { by: 'student', parts: false, names: ["Xorijga chiqish pasporti", 'Загранпаспорт', 'Passport'] },
  photo: { by: 'student', parts: false, names: ['Foto', 'Фотография', 'Photo'] },
  school_diploma: { by: 'student', parts: true, names: ['Attestat yoki kollej diplomi', 'Аттестат или диплом колледжа', 'School leaving certificate'] },
  school_transcript: { by: 'student', parts: true, names: ['Maktab baholari ilovasi', 'Приложение с оценками (школа)', 'School transcript'] },
  uni_diploma: { by: 'student', parts: true, names: ['Universitet diplomi', 'Диплом университета', 'University diploma'] },
  uni_transcript: { by: 'student', parts: true, names: ['Universitet baholari ilovasi', 'Приложение к диплому', 'University transcript'] },
  enrollment: { by: 'student', parts: true, names: ["O'qish joyidan ma'lumotnoma", 'Справка с места учёбы', 'Enrolment certificate'] },
  language_cert: { by: 'student', parts: false, names: ['Til sertifikati', 'Языковой сертификат', 'Language certificate'] },
  motivation: { by: 'student', parts: false, names: ["Motivatsion xat va o'quv reja", 'Мотивационное письмо и план учёбы', 'Personal statement and study plan'] },
  recommendation: { by: 'student', parts: false, names: ['Tavsiyanoma', 'Рекомендательное письмо', 'Recommendation letter'] },
  cv: { by: 'student', parts: false, names: ['Rezyume (CV)', 'Резюме (CV)', 'CV'] },
  bank_statement: { by: 'student', parts: false, names: ["Bankdagi pul haqida ma'lumotnoma", 'Банковская справка об остатке', 'Bank balance certificate'] },
  sponsor_letter: { by: 'student', parts: true, names: ['Homiylik xati', 'Спонсорское письмо', 'Letter of financial support'] },
  parents_income: { by: 'student', parts: true, names: ["Ota-ona ish joyi yoki daromadi ma'lumotnomasi", 'Справка о работе или доходе родителей', "Parents' employment or income certificate"] },
  birth_certificate: { by: 'student', parts: true, names: ["Tug'ilganlik guvohnomasi", 'Свидетельство о рождении', 'Birth certificate'] },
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
