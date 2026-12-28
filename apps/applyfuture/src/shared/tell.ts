// What somebody writes about themselves, in their own words, becomes answers of the profile: Uzbek in both
// alphabets, Russian and English, mixed, spoken, without a comma and with letters wrong.
// Plain rules: nothing leaves the device and nothing is guessed. Only what is said is an answer, each with the
// piece of the text it comes from; whatever can be read in two ways comes back as a question.
//
// The way through: text -> tokens in one spelling (readTokens) -> marks, the words that mean something
// (readMarks, readVerbs) -> what is said of each of them, by the verb that belongs to it (Reader.of). An Uzbek
// verb closes its sentence, a Russian or English one stands before what it is about: that is all the grammar.
import { addMonths, daysBetween, isDay, tashkentToday } from './dates.ts';
import {
  CITIZENSHIPS, COUNTRIES, CURRENCIES, TEACH_LANGS, TESTS, countryName,
  type Country, type Currency, type Field, type Level, type Section, type TeachLang, type TestKey,
} from './names.ts';
import { certProblems, cleanProfile, SCALE_ORDER, SCALES, type Cert, type Extra, type Profile, type Question, type Scale, type School, type SelfLevel, type Uni } from './profile.ts';

/** Where in the text it stands: `text` is text.slice(start, end), as it was typed. */
export interface Piece { start: number; end: number; text: string }

/** One answer, by its place in the profile. */
export type Fact =
  | { at: 'certs'; value: Cert }
  | { at: 'no_certs'; value: true }
  | { at: 'school.kind'; value: Exclude<School['kind'], ''> }
  | { at: 'school.finished' | 'uni.finished'; value: boolean }
  | { at: 'school.end_year' | 'uni.end_year' | 'school.years'; value: number }
  | { at: 'school.grade' | 'uni.grade'; value: { grade: number; scale: Scale } }
  | { at: 'uni.degree'; value: Exclude<Uni['degree'], ''> }
  | { at: 'uni.major'; value: string }
  | { at: 'person.birth_date'; value: string }
  | { at: 'goals.level'; value: Level; transfer?: true }
  | { at: 'goals.countries'; value: Country }
  | { at: 'goals.fields'; value: Field }
  | { at: 'goals.teach'; value: TeachLang }
  | { at: 'goals.budget' | 'extra.savings' | 'extra.work_years' | 'extra.gap_years'; value: number }
  | { at: 'goals.term'; value: string }
  | { at: 'extra.citizenship'; value: Country }
  | { at: 'extra.levels'; value: { lang: TeachLang; level: SelfLevel } }
  | { at: 'extra.studied_in'; value: TeachLang }
  | { at: 'extra.parents'; value: 'same' }
  | { at: 'extra.grant'; value: Exclude<Extra['grant'], ''> }
  | { at: 'extra.unsure'; value: Question };
/** `implied`: not said in so many words, but it cannot be otherwise (who is at a university has finished school). */
export type Found = Fact & { from: Piece; implied?: true };

export type AskWhy =
  /** They have the certificate, but do not say its score. */
  | 'score'
  /** That exam gives no such score. */
  | 'score_wrong'
  /** Two answers to one question: which one holds? `options` has them. */
  | 'two'
  /** A certificate whose language or exam is not said. */
  | 'which_test'
  /** This one they do not have; whether they have another is not said. */
  | 'other_certs'
  | 'expired'
  /** A practice test gives no certificate. */
  | 'trial'
  /** IELTS General Training: universities ask for the Academic one. */
  | 'general'
  /** Said of somebody else, or it is not clear of whom. */
  | 'whose'
  /** «I know it well»: of a language, without a level. */
  | 'which_level'
  /** Finished, or still studying, or left? */
  | 'finished'
  /** At a university, but for which degree? Or: something is finished, but what? */
  | 'which_degree'
  /** Is that what they have, or what they want? */
  | 'have_or_want'
  | 'scale'
  /** An average, but of school or of the university? */
  | 'which_school'
  /** A sum, but not what for, or for how long. */
  | 'which_money'
  | 'currency'
  /** An age or a year of birth: the rules go by the day. */
  | 'birth_day'
  | 'month'
  | 'year'
  /** Meant so, most likely; `options` has it. */
  | 'sure';
/** Something the text touches and does not settle. A press on one of `options` answers it. */
export interface Ask {
  question: Question;
  why: AskWhy;
  from: Piece;
  options: Fact[];
  test?: TestKey;
  lang?: TeachLang;
  age?: number;
  year?: number;
  grade?: number;
  amount?: number;
  currency?: Currency;
}
/** An exam they say they do not have (`none`), or want to take (`wish`, with the score they aim at). The profile has no place for it. */
export interface Without { test: TestKey; why: 'none' | 'wish'; score?: number; from: Piece }
export interface Told { found: Found[]; asks: Ask[]; without: Without[] }

/** What is longer is cut: nobody writes that much about themselves, and a whole file is no letter. */
export const TELL_MAX = 6000;

// --- one spelling ------------------------------------------------------------

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'k', ғ: 'g', ҳ: 'h', і: 'i', ї: 'i', є: 'e',
};
/** «O‘qiyman», «oqiyman» and «ўқийман» are one word. */
function fold(s: string) {
  return s.toLowerCase().replace(/[Ѐ-ӿ]/g, (c) => CYR[c] ?? '').normalize('NFD').replace(/[^a-z0-9]/g, '')
    .replace(/kh|x/g, 'h').replace(/zh|dj/g, 'j').replace(/w/g, 'v').replace(/q|c(?!h)/g, 'k').replace(/^ye/, 'e').replace(/([a-z])\1+/g, '$1');
}
const isCyr = (s: string) => /[Ѐ-ӿ]/.test(s);

interface Tok {
  f: string; raw: string; start: number; end: number; cyr: boolean;
  num: number | null;
  /** Typed as digits, not as words. */
  digits: boolean;
  day?: string;
  /** Of a day in words: the tokens it is made of. */
  span?: [number, number];
  /** Written together with the one before: 10k, 3-kurs, AQSH-ga. */
  glued: boolean;
  /** Part of a sentence (commas, «and», «but») and sentence. */
  seg: number; sent: number;
  /** Its sentence ends with a question mark. */
  asked?: boolean;
}

const TOKEN = /(\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4})(?!\d)|((?<!\d)\d{1,3}(?:[ \u00a0]\d00)+(?!\d)|(?<!\d)\d{1,3}(?:[,.]\d{3})+(?!\d)|\d+[.,]\d{1,2}(?!\d)|\d+)|([\p{L}\p{M}'’‘ʻʼ`´]+)|([$€₩£%/])|([.!?;\n]|[,()•])/gu;
const list = (s: string) => new Set(s.split('|').map((x) => `${isCyr(x) ? 'c' : 'l'}${fold(x)}`));
/** Words a new part of the sentence begins with. */
const AND = list("va|hamda|yoki|lekin|ammo|biroq|keyin|so'ng|hozir|endi|ва|ҳамда|ёки|лекин|аммо|бироқ|кейин|ҳозир|энди|и|а|но|или|сейчас|потом|теперь|однако|and|but|or|now|then|also");

const UNITS: [number, string][] = [
  [1, 'bir|бир|один|одна|одного|первый|первом|one|first'], [2, 'ikki|икки|два|две|двух|второй|втором|two|second'], [3, 'uch|уч|три|трех|трёх|третий|третьем|three|third'],
  [4, "to'rt|tort|тўрт|четыре|четырех|четвертый|четвертом|four|fourth"], [5, 'besh|беш|пять|пяти|пятый|пятом|five|fifth'], [6, 'olti|олти|шесть|шести|шестой|six|sixth'],
  [7, 'yetti|етти|семь|седьмой|seven|seventh'], [8, 'sakkiz|саккиз|восемь|восьмой|eight|eighth'], [9, "to'qqiz|тўққиз|девять|девятый|nine|ninth"],
  [10, "o'n|ўн|десять|ten"], [11, 'одиннадцать|одиннадцатый|eleven'], [12, 'двенадцать|twelve'], [13, 'тринадцать|thirteen'], [14, 'четырнадцать|fourteen'], [15, 'пятнадцать|fifteen'],
  [16, 'шестнадцать|sixteen'], [17, 'семнадцать|seventeen'], [18, 'восемнадцать|eighteen'], [19, 'девятнадцать|nineteen'],
  [20, 'yigirma|йигирма|двадцать|twenty'], [30, "o'ttiz|ўттиз|тридцать|thirty"], [40, 'qirq|қирқ|сорок|forty'], [50, 'ellik|эллик|пятьдесят|fifty'], [60, 'oltmish|олтмиш|шестьдесят|sixty'],
  [70, 'yetmish|етмиш|семьдесят|seventy'], [80, 'sakson|саксон|восемьдесят|eighty'], [90, "to'qson|тўқсон|девяносто|ninety"], [100, 'yuz|юз|сто|hundred'], [200, 'двести'], [300, 'триста'], [500, 'пятьсот'],
];
const TIMES: [number, string][] = [[1000, 'ming|минг|тыс|тысяч|тысяча|тысячи|тыщ|thousand'], [1e6, 'million|миллион|миллиона|миллионов|mln|млн|мln']];
const numbers = new Map<string, number>(UNITS.flatMap(([n, s]) => s.split('|').map((x) => [`${isCyr(x) ? 'c' : 'l'}${fold(x)}`, n] as const)));
const times = new Map(TIMES.flatMap(([n, s]) => s.split('|').map((x) => [fold(x), n] as const)));
/** The value of a word that is a number, with the endings Uzbek hangs on it: «beshga», «uchinchi». */
function wordNumber(t: Tok): number | null {
  const key = t.cyr ? 'c' : 'l';
  // «on» is English as well: ten only with its apostrophe, or before another number (seen to by the caller).
  if (t.f === 'on' && !t.cyr) return /['’‘ʻʼ`´]/.test(t.raw) ? 10 : null;
  const bare = t.f.replace(/i?nchi$/, '').replace(/(ga|da|dan|ni|ta|lik)$/, '');
  return numbers.get(key + t.f) ?? (bare === 'on' ? null : numbers.get(key + bare)) ?? null;
}

const MONTHS = ['yanv*|янв*|jan|january', 'fevral*|феврал*|feb|february', 'mart|martda|martga|март|марта|марте|march', 'aprel*|апрел*|april', 'may|mayda|май|мая|мае', 'iyun*|июн*|june', 'iyul*|июл*|july',
  'avgust*|август*|august*', 'sentabr*|sentyabr*|сентябр*|september|sept', 'oktabr*|oktyabr*|октябр*|october', 'noyabr*|ноябр*|november', 'dekabr*|декабр*|december'];

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function readTokens(text: string): Tok[] {
  // Points inside these words end no sentence. The length stays: places in the text are counted by it.
  const s = text.replace(/г\.\s?р\.?(?![\p{L}])/giu, (x) => 'гр'.padEnd(x.length)).replace(/ph\.\s?d\.?/gi, (x) => 'phd'.padEnd(x.length)).replace(/y\.o\.?/gi, (x) => 'yo'.padEnd(x.length))
    .replace(/(?<=\d\s?)(г|тыс|млн)\.(?=\s*[\p{Ll}$])/gu, (x) => `${x.slice(0, -1)} `);
  const out: Tok[] = [];
  let [seg, sent, last] = [0, 0, 0];
  for (const m of s.matchAll(TOKEN)) {
    const [raw, day, number, word, sign, stop] = m;
    const start = m.index;
    if (stop) { if (raw === '?') for (const t of out) if (t.sent === sent) t.asked = true; seg++; if (!/[,()•]/.test(raw)) sent++; last = -1; continue; }
    const t: Tok = { f: '', raw, start, end: start + raw.length, cyr: isCyr(raw), num: null, digits: false, glued: last >= 0 && out.length > 0 && /^[-–]?$/.test(s.slice(last, start)), seg, sent };
    last = t.end;
    if (day) {
      const [a, b, c] = day.split(/\D/).map(Number);
      const d = day[4] === '-' ? day : iso(c, b, a);
      if (!isDay(d)) continue;
      t.day = d;
    } else if (number) {
      const plain = number.replace(/[ \u00a0]/g, '');
      t.num = Number(/^\d{1,3}([,.]\d{3})+$/.test(plain) ? plain.replace(/[,.]/g, '') : plain.replace(',', '.'));
      t.digits = true;
    } else if (word) {
      t.f = fold(word);
      // «11th», «3-й», «2022-го»: the ending of a number.
      if (!t.f || (t.glued && out.at(-1)?.digits && /^(th|st|nd|rd|y|iy|go|m|om|h)$/.test(t.f) && !/^m$/i.test(raw))) continue;
      t.num = wordNumber(t);
      if (AND.has((t.cyr ? 'c' : 'l') + t.f)) t.seg = ++seg;
    } else t.f = sign;
    out.push(t);
  }
  return joinNumbers(out);
}

/** «yigirma ikki», «ikki ming yigirma uch», «olti yarim», «шесть с половиной», «10 ming», «5k» are one number each. */
function joinNumbers(all: Tok[]): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    const near = (n: number) => (all[n] && all[n].sent === t.sent && all[n].seg === t.seg ? all[n] : undefined);
    if (t.num === null && t.f === 'on' && !t.cyr && near(i + 1) && (wordNumber(all[i + 1]) ?? 10) < 10) t.num = 10;
    if (t.num === null) { out.push(t); continue; }
    let [value, end] = [t.num, i];
    if (!t.digits) {
      // Each following word has to be smaller than the last one: «yigirma ikki», not «ikki uch».
      let step = value % 100 === 0 ? 100 : value >= 20 ? 10 : value === 10 && (t.f === 'on' || t.f === 'un') ? 10 : 1;
      let whole = 0;
      for (let n = near(end + 1); n && !n.digits; n = near(end + 1)) {
        const [k, x] = [n.num, times.get(n.f)];
        if (x === 1000 && value < 1000) { whole = value * 1000; value = 0; step = 1000; }
        else if (k === 100 && value > 0 && value < 10) { value = 100 * value; step = 100; }
        else if (k !== null && k < step) { value += k; step = k % 100 === 0 ? 100 : k >= 10 && k % 10 === 0 ? 10 : 1; }
        else break;
        end++;
      }
      value += whole;
    }
    const [n1, n2, n3] = [near(end + 1), near(end + 2), all[end + 3]];
    if (value < 100 && Number.isInteger(value)) {
      if (n1 && /^yarim/.test(n1.f)) { value += 0.5; end++; }
      else if (n1 && n2 && (/^(s|yu)$/.test(n1.f) && /^polovin/.test(n2.f))) { value += 0.5; end += 2; }
      else if (n1 && n2 && /^(butun|point|tochka|nukta|tselih)$/.test(n1.f) && n2.num !== null && n2.num < 10) { value += n2.num / 10; end += 2; }
      else if (all[end + 1]?.f === 'and' && all[end + 2]?.f === 'a' && n3?.f === 'half') { value += 0.5; end += 3; }
    }
    const x = near(end + 1);
    if (x && (times.has(x.f) || (x.glued && /^(k|m)$/.test(x.f)))) { value *= times.get(x.f) ?? (x.f === 'm' ? 1e6 : 1000); end++; }
    out.push({ ...t, num: Math.round(value * 100) / 100, end: all[end].end });
    i = end;
  }
  return out;
}

// --- the words ---------------------------------------------------------------

type Act = 'finish' | 'study' | 'get' | 'enter' | 'go' | 'work' | 'live' | 'prepare' | 'know' | 'born' | 'have' | 'lack' | 'want' | 'need' | 'drop' | 'pay';
/** past – done; pres – now; want – wished, planned or still to come; no – not done; nowant; noun – no verb of its own yet («olish», «сдать»). */
type Tense = 'past' | 'pres' | 'want' | 'no' | 'nowant' | 'noun';
/** Words that carry nothing but their meaning. */
type Plain =
  | 'uni' | 'higher' | 'diploma' | 'class' | 'course' | 'student' | 'pupil' | 'cert' | 'grant' | 'grade' | 'year' | 'monthly' | 'yearly' | 'term' | 'age' | 'born' | 'from' | 'citizen' | 'bank' | 'budget' | 'only' | 'nice' | 'other' | 'me' | 'any' | 'ago' | 'last_year' | 'this_year' | 'next_year' | 'experience' | 'steps' | 'scale' | 'visa' | 'ended' | 'about' | 'after' | 'wage' | 'well' | 'none' | 'major' | 'not' | 'week' | 'skip' | 'place' | 'fail' | 'trial' | 'debt' | 'cant' | 'transfer';
type Tag =
  | { tag: 'test'; test: TestKey | ''; lang?: TeachLang }
  | { tag: 'country'; country: Country } | { tag: 'level'; level: Level } | { tag: 'field'; field: Field } | { tag: 'lang'; lang: TeachLang }
  | { [K in Plain]: { tag: K } }[Plain]
  | { tag: 'school'; kind: School['kind'] } | { tag: 'money'; currency: Currency } | { tag: 'month'; month: number } | { tag: 'season'; month: number } | { tag: 'part'; part: Section }
  | { tag: 'verb'; act: Act; tense: Tense; post: boolean; /** Not done with yet, or nobody can tell. */ open?: true };
interface Entry { words: string[]; open: boolean; cyr: boolean; latin: boolean; tag: Tag; loose: boolean }
const entries = new Map<string, Entry[]>();
/** A star at the end lets endings follow. Words of three letters count only in the alphabet they are written in here. */
function add(tag: Tag, words: string, loose = true) {
  for (const w of words.split('|')) {
    const open = w.endsWith('*');
    const parts = w.replace('*', '').split(' ').map(fold);
    const short = parts.join('').length <= 3;
    const e: Entry = { words: parts, open, cyr: !short || isCyr(w), latin: !short || !isCyr(w), tag, loose: loose && parts.length === 1 && parts[0].length >= 7 };
    const at = parts[0][0];
    entries.set(at, [...(entries.get(at) ?? []), e]);
  }
}
const verb = (act: Act, tense: Tense, words: string, post = false) => add({ tag: 'verb', act, tense, post }, words, false);

// Countries by the names people use; the rest of the world by its full names only.
const PLACES: Record<Country, string> = {
  KR: 'koryaga|koryega|koriya*|kareya*|карея|карею|корейга|janubiy koreya*|южная корея|южную корею|южной корее|south korea|koreya*|korea*|корея|корею|корее|кореи|seul|seulda|seulga|сеул*|seoul', KP: 'shimoliy koreya*|северная корея|north korea',
  DE: 'germaniya*|germania*|германи*|germany|olmoniya*', IT: 'italiya*|итали*|italy', CN: 'xitoy*|китай|китая|китае|китаю|china', JP: 'yaponiya*|япони*|japan', TR: 'turkiya*|турци*|turkey|turkiye*',
  PL: 'polsha*|польш*|poland', HU: 'vengriya*|венгри*|hungary', US: "aqsh*|сша|usa|ақш*|amerika*|америк*|america|united states", CA: 'kanada*|канад*|canada', GB: 'buyuk britaniya*|великобритани*|britaniya*|britain|angliya*|англия|англию|англии|england|uk',
  AU: 'avstraliya*|австрали*|australia', FR: 'fransiya*|франци*|france', SG: 'singapur*|сингапур*|singapore', MY: 'malayziya*|малайзи*|malaysia', AE: 'dubay*|дубай|дубае|дубаи|dubai|оаэ|uae|baa|baaga|baada|баа|баага|баада|emirates', ES: 'ispaniya*|испани*|spain',
  NL: 'niderlandiya*|gollandiya*|голланди*|нидерланд*|netherlands|holland', AT: 'avstriya*|австри*|austria', CH: 'shveytsariya*|швейцари*|switzerland', SE: 'shvetsiya*|швеци*|sweden', FI: 'finlandiya*|финлянди*|finland', IE: 'irlandiya*|ирланди*|ireland',
  CZ: 'chexiya*|чехия|чехию|чехии|czechia', NZ: 'yangi zelandiya*|новая зеландия|новую зеландию|new zealand', LV: 'latviya*|латви*|latvia', LT: 'litva*|литва|литву|литве|lithuania', EE: 'estoniya*|эстони*|estonia',
  UZ: "o'zbekiston*|uzbekiston*|узбекистан*|ўзбекистон*|uzbekistan*", KZ: "qozog'iston*|qozoqiston*|казахстан*|қозоғистон*|kazakhstan", KG: "qirg'iziston*|кыргызстан*|киргизи*|kyrgyzstan", TJ: 'tojikiston*|таджикистан*|тожикистон*|tajikistan', TM: 'turkmaniston*|туркменистан*|turkmenistan', RU: 'rossiya*|росси*|russia|rassiya*',
};
for (const [country, words] of Object.entries(PLACES)) add({ tag: 'country', country }, words);
for (const country of CITIZENSHIPS) {
  if (COUNTRIES[country]) continue;
  const names = [countryName(country, 'uz'), countryName(country, 'ru').replace(/[аяе]$/, ''), countryName(country, 'en')].filter((x) => /^[\p{L}' -]{6,}$/u.test(x));
  if (names.length) add({ tag: 'country', country }, names.map((x, i) => (i ? x : `${x}*`)).join('|'), false);
}

// Languages: «ingliz tili», «inglizcha», «английский», «English». Alone only those nobody mistakes for a word.
const ALONE: TeachLang[] = ['en', 'ko', 'de', 'ja', 'ru', 'fr', 'es', 'it', 'tr'];
for (const [lang, [uz, ru, en]] of Object.entries(TEACH_LANGS) as [TeachLang, readonly [string, string, string]][]) {
  add({ tag: 'lang', lang }, [`${uz} til*`, `${uz}cha*`, ...(ALONE.includes(lang) ? [uz] : []), ru.endsWith('ий') ? `${ru.slice(0, -2)}*` : ru, ...(lang === 'fi' ? [] : [en])].join('|'), lang === 'en' || lang === 'ko');
}
add({ tag: 'lang', lang: 'en' }, 'инглиз|англ|inglis til*|ingilis*|англисча');
add({ tag: 'lang', lang: 'ko' }, 'корейс|корейсча|кореис|karis til*');

const EXAMS: [TestKey | '', string, TeachLang?][] = [
  ['ielts', 'ielts*|ielst*|ilets*|eilts*|ielt|ayelts*|ayels*|aylt*|айлт*|аелтс*|айелтс*|иелтс*|иэлтс*'], ['toefl', 'toefl*|tofel*|toyfl*|тойфл*|тоефл*|тофел*'], ['duolingo', 'duolingo*|дуолинго*|det'], ['pte', 'pte'], ['toeic', 'toeic*|тоеик*'], ['teps', 'teps*'],
  ['topik', 'topik*|топик*|topic'], ['kiip', 'kiip*|киип*'], ['sejong', 'sejong institut*|king sejong institut*|седжон институт*|институт седжон*|институт короля седжона'],
  ['jlpt', 'jlpt*|жлпт'], ['hsk', 'hsk*|хск'], ['testdaf', 'testdaf*|test daf'], ['dsh', 'dsh'], ['sat', 'sat|сат'], ['act', 'act'], ['gre', 'gre'], ['gmat', 'gmat*|гмат'],
  ['cefr_de', 'goethe*|gyote*|гете|гёте|telc'], ['cefr_fr', 'delf*|dalf*|tcf|делф*'], ['cefr_es', 'dele|siele'], ['cefr_it', 'cils|celi|plida'], ['cefr_tr', "tomer|tömer|yds|томер"], ['cefr_ru', 'torfl*|тркi|трки'],
  ['', "cefr*|сефр*|цефр*|sefr*|multilevel*|multilevl*|мультилевел*|milliy sertifikat*|миллий сертификат*|национальный сертификат*"],
];
for (const [test, words] of EXAMS) add({ tag: 'test', test }, words, test === 'duolingo' || test === 'testdaf');

add({ tag: 'level', level: 'bachelor' }, "bakalavr*|bakalavir*|bakalvr*|бакалавр*|bachelor*|undergraduate|bsc");
add({ tag: 'level', level: 'master' }, "magistr*|magistir*|магистр*|master*|мастер степень|msc|mba|мба");
add({ tag: 'level', level: 'phd' }, 'phd*|пхд|doktorantura*|докторантур*|аспирантур*|aspirantura*|doctorate|doctoral');
add({ tag: 'level', level: 'language' }, 'til kurs*|til maktab*|тил курс*|языковые курсы|языковой курс*|языковую школу|языковая школа|курсы языка|language course*|language school*|language program*|til o\'rganish*|til o\'rganib');
add({ tag: 'level', level: 'foundation' }, "foundation*|tayyorlov yil*|tayyorlov kurs*|подготовительный|подготовительное отделение|pathway");

const FIELD_WORDS: Record<Field, string> = {
  business: 'biznes*|бизнес*|business*|iqtisod*|иқтисод*|iktisod*|эконом*|ekonom*|econom*|menejment*|menejer*|менеджмент*|management|marketing*|маркетинг*|moliya*|финанс*|finans*|financ*|buxgalter*|бухгалтер*|accounting|logistika*|логистик*|logistics|mba|мба|bank ishi',
  it: 'айти|ayti|dasturlash*|dasturchi*|computer science|computer engineering|программир*|программист*|programming|programmer|computer*|kompyuter*|компьютер*|software|informatika*|информатик*|sun\'iy intellekt*|искусственный интеллект|artificial intelligence|data science|kiberxavfsizlik*|кибербезопасн*|cybersecurity|дастурлаш*|дастурчи*',
  engineering: 'muhandis*|муҳандис*|инженер*|injener*|engineer*|mexanika*|механик*|mechanical|elektronika*|электроник*|electrical|энергетик*|energetika*|qurilish*|строительств*|robototexnika*|робототехник*|robotics',
  science: "kimyo*|химия|химию|chemistry|biologiya*|биологи*|biology|fizika*|физика|физику|physics|matematika*|математик*|mathematics|math|tabiiy fan*|естественные науки|natural science*",
  health: 'tibbiyot*|тиббиёт*|meditsina*|медицин*|medicine|medical|shifokor*|врач|врачом|hamshira*|медсестр*|nursing|stomatolog*|стоматолог*|dentist*|farmatsevt*|фармац*|pharmacy',
  humanities: 'gumanitar*|гуманитар*|humanities|falsafa*|философи*|philosophy|history|история|историю|tarix fakultet*|исторический', languages: "filologiya*|филологи*|philology|tarjimon*|tarjima*|переводчик*|linguistics|lingvistika*|лингвистик*|translation",
  social: "psixolog*|психолог*|psychology|sotsiolog*|социолог*|sociology|xalqaro munosabat*|международные отношения|international relations|siyosatshunos*|политолог*|political science", law: "huquq*|ҳуқуқ*|yurist*|юрист*|юриспруденц*|юридическ*|law|yuridik*|yurisprudensiya*",
  education: 'pedagog*|педагог*|pedagogy|teacher training|teaching', design: 'dizayn*|дизайн*|design*|rassom*|san\'at*|искусств*|fine arts', media: 'jurnalist*|журналист*|journalism|media|медиа|kinorejiss*|режисс*',
  hospitality: "turizm*|туризм*|tourism|mehmonxona*|гостиничн*|hospitality|hotel management", architecture: 'arxitekt*|архитект*|architect*', agriculture: "qishloq xo'jalig*|agronom*|агроном*|сельское хозяйство|сельск*|veterinar*|ветеринар*|agriculture", sport: 'sport*|спорт*', aviation: 'aviatsiya*|авиаци*|uchuvchi*|летчик*|лётчик*|aviation|pilot', beauty: 'kosmetolog*|косметолог*|beauty|vizaj*|визаж*',
};
for (const [field, words] of Object.entries(FIELD_WORDS) as [Field, string][]) add({ tag: 'field', field }, words);

add({ tag: 'uni' }, "universitet*|univer*|университет*|унвер*|univerisitet*|unversitet*|univeristet*|university*|universities|institut*|институт*|institute|oliygoh*|олийгоҳ*|otm|akademiya*|академи*|вуз|вуза|вузе|вузы|vuz");
add({ tag: 'higher' }, "ma'lumoti oliy|ma'lumotim oliy|маълумоти олий|маълумотим олий|образование высшее|oliy ma'lumot*|олий маълумот*|высшее образование|высшего образования|высшее|higher education|university degree|oliy malumat*");
add({ tag: 'diploma' }, "diplom*|диплом*|diploma|degree");
add({ tag: 'school', kind: 'school' }, "maktab*|мактаб*|школ*|shkola*|high school|secondary school|school|attestat*|аттестат*|шаходатнома*");
add({ tag: 'school', kind: 'lyceum' }, 'litsey*|лице*|lyceum|akademik litsey*|академический лицей|академик лицей*'); add({ tag: 'school', kind: 'college' }, 'kollej*|коллеж*|колледж*|kolej*|kasb hunar*|college|техникум*|texnikum*');
add({ tag: 'skip' }, 'school of|business school|law school|graduate school|medical school|grad school|school teacher|avtomaktab*|автошкол*|высшая школа|высшей школ*');
add({ tag: 'class' }, 'sinf*|синф*|класс*|grade 11|grade'); add({ tag: 'course' }, 'kurs*|курс*|year student'); add({ tag: 'student' }, "talaba*|талаба*|студент*|student*"); add({ tag: 'pupil' }, "o'quvchi*|ўқувчи*|школьни*|ученик*|ученица*|pupil|bitiruvchi*|битирувчи*|выпускни*|abituriyent*|абитуриент*");
add({ tag: 'cert' }, 'sertifikat*|сертификат*|sertfikat*|certificate*|til sertifikat*|языковой сертификат*|языковых сертификат*|language certificate*'); add({ tag: 'grant' }, 'grant*|грант*|stipendiya*|стипенди*|scholarship*|bepul|бесплатн*|tekin|for free');
add({ tag: 'grade' }, "gpa|гпа|o'rtacha baho*|o'rtacha ball*|ўртача баҳо*|ўртача балл*|средний балл*|средняя оценка|средним баллом|средняя|baho*|баҳо*|оценк*|average|diplom bali*|диплом бали*|o'rtacham*|o'rtacha*"); add({ tag: 'scale' }, "ballik*|баллик*|бальн*|балльн*|shkala*|шкал*|scale|tizim*|dan|дан|из|out of");
add({ tag: 'year' }, "yil*|йил*|года|году|год|годом|лет|year|years|yr|yrs|yillik|йиллик"); add({ tag: 'steps' }, "daraja*|даража*|уровень|уровня|уровне|level|gup|geup|bosqich*|босқич*|степень"); add({ tag: 'monthly' }, "oy*|ой|ойига|месяц*|month*|oyiga|мес"); add({ tag: 'week' }, 'hafta*|недел*|week*|kun*|день|дней|days|soat*|час*|hours');
add({ tag: 'yearly' }, "yiliga|йилига|bir yilga|bir yilda|в год|за год|a year|per year|yearly|annual*|har yili|yillik kontrakt*"); add({ tag: 'term' }, 'semestr*|семестр*|semester*');
add({ tag: 'age' }, "yosh|yoshda*|yoshim*|yoshga|yoshman|yoshli|ёш|ёшда*|ёшим*|years old|year old|yo|мне|возраст|age|aged"); add({ tag: 'born' }, "tug'il*|туғил*|родил*|рожден*|рождён*|born|гр|tugilgan*"); add({ tag: 'from' }, 'из|from'); add({ tag: 'citizen' }, "fuqaro*|фуқаро*|граждан*|citizen*|pasport*|паспорт*|passport|nationality");
add({ tag: 'bank' }, "bank*|банк*|hisob*|ҳисоб*|счет|счете|счету|счёт|счёте|счёту|savings|saved|account|jamg'arma*|накоплени*|депозит*|depozit*|deposit"); add({ tag: 'budget' }, "budjet*|byudjet*|бюджет*|budget*|kontrakt*|контракт*|tuition|обучени*|to'lay*|тўлай*|to'lov*|платить|оплат*|pay|afford");
add({ tag: 'only' }, "faqat|фақат|только|only|to'liq|тўлиқ|полный|full|100"); add({ tag: 'nice' }, "bo'lsa yaxshi|бўлса яхши|желательно|if possible|yaxshi bo'lardi|preferably|imkon bo'lsa|если можно|хорошо бы");
add({ tag: 'other' }, "akam*|акам*|ukam*|укам*|opam*|опам*|singlim*|singil*|синглим*|do'stim*|дўстим*|o'g'lim*|ўғлим*|qizim*|қизим*|farzandim*|фарзандим*|otam*|onam*|отам*|онам*|ota onam*|jiyanim*|erim|turmush o'rtog'im*|xotinim*|amakim*|амаким*|tog'am*|тоғам*|xolam*|холам*|ammam*|аммам*|buvim*|бувим*|bobom*|бобом*|дядя|дяди|дядю|тетя|тётя|тети|тёти|бабушк*|дедушк*|uncle*|aunt*|grandmother*|grandfather*|cousin*|dugonam*|дугонам*|ustozim*|устозим*|tanishim*|танишим*|qarindoshim*|қариндошим*|sinfdoshim*|синфдошим*|kursdoshim*|курсдошим*|qo'shnim*|қўшним*|знакомый|знакомая|знакомого|знакомой|родственни*|брат*|сестра|сестре|сестры|друг|друга|подруг*|сын|сына|сыну|дочь|дочери|дочка|муж|жена|мама|мамы|папа|папы|brother*|sister*|friend*|son|daughter|father|mother|husband|wife", false);
add({ tag: 'me' }, "men|мен|men o'zim|o'zim*|ўзим*|menam|манам|menda|менда|mening|менинг|я|у меня|мой|моя|i|i m|im|my|me|myself|сам|сама", false);
add({ tag: 'any' }, "farqi yo'q|фарқи йўқ|qaysi bo'lsa ham|istalgan|исталган|любая|любую|любой|все равно|всё равно|any|anywhere|не важно|неважно|qaysi davlat bo'lsa*|har qanday|doesnt matter", false);
add({ tag: 'ago' }, "oldin*|олдин*|avval|аввал|назад|ago|burun"); add({ tag: 'last_year' }, "o'tgan yil*|ўтган йил*|bultur*|в прошлом году|last year|прошлый год"); add({ tag: 'this_year' }, 'bu yil*|бу йил*|shu yil*|шу йил*|в этом году|this year|этот год|joriy yil*'); add({ tag: 'next_year' }, "keyingi yil*|кейинги йил*|kelasi yil*|келаси йил*|kelgusi yil*|в следующем году|на следующий год|next year");
add({ tag: 'experience' }, "tajriba*|тажриба*|staj*|стаж*|опыт*|experience"); add({ tag: 'wage' }, "maosh*|маош*|oylik*|ойлик*|зарплат*|salary|wage*"); add({ tag: 'visa' }, 'viza*|виза|визу|visa'); add({ tag: 'ended' }, "muddati o'tgan*|muddati o'tdi|muddati tugagan*|muddati tugadi|муддати тугаган*|eskirgan*|eskirib*|eskirdi*|устарел*|муддати ўтган*|просроч*|истек*|истёк*|expired|срок вышел|vaqti o'tgan*");
add({ tag: 'about' }, "taxminan|тахминан|chamasi|примерно|около|about|around|approximately|maqsad*|мақсад*|цель|goal|target|mo'ljal*|kutyapman|кутяпман|kutilyap*|kutilmoqda|chiqadi|чиқади|umid*|умид*|надеюсь|жду|ожидаю|expect*|natijasi chiqmagan|yetadimi|yetadi|етадими|етади|yetarli*|етарли*|enough|хватит|хватает|достаточно|so'raydi|so'rashadi|сўрайди|talab*|талаб*|требу*|require*|minimum|минимум|минимальн*|bo'ladi|бўлади|agar|агар|если|if|teng|тенг|like|equal*|equivalent|similar|almost|nearly|deyarli|деярли|почти|less than|below|меньше|ниже|dan kam|дан кам|dan past|дан паст|dan yuqori|дан юқори|dan baland|more than|above|больше|выше|yetmaydi|етмайди|darajasida|даражасида|darajasiga|darajada|даражада|на уровне|at the level", false); add({ tag: 'after' }, 'после|after');
// Taken, and not reached.
add({ tag: 'fail' }, "yetmadi*|етмади*|yetmagan*|етмаган*|yetmayap*|етмаяп*|yetolma*|етолма*|yeta olma*|ета олма*|yetisholma*|yetishma*|ололма*|ololma*|ola olma*|ола олма*|ololmi*|topshirolma*|topshira olma*|топширолма*|топшира олма*|yiqil*|йиқил*|o'tolma*|ўтолма*|o'ta olma*|ўта олма*|o'tmadi*|ўтмади*|o'tmagan*|ўтмаган*|chiqmadi*|чиқмади*|chiqmagan*|чиқмаган*|bo'lmadi*|бўлмади*|не дотянул*|не дотягива*|не добрал*|не набрал*|недобрал*|не хватило|не получилось|не вышло|не прошел|не прошёл|не прошла|завалил*|провалил*|не смог*|не сумел*|не вытянул*|failed|fail|failing|flunked|couldnt|could not|wasnt able|unable to|missed|short of|fell short", false);
add({ tag: 'trial' }, "sinov imtihon*|синов имтиҳон*|sinov test*|синов тест*|sinovda*|sinov|синов|probnik*|пробник*|пробный|пробного|пробном|пробное|пробные|probniy|probnoy|probnom|mock*|practice*|practise|trial|sample test|onlayn test*|онлайн тест*|online test*|repetitsiya*|репетици*|тренировоч*|demo test*|simulyat*|симуляц*", false);
add({ tag: 'debt' }, "qarz*|қарз*|долг|долга|долги|долгов|долгу|должен|должна|должны|кредит|кредита|кредите|кредиту|кредитом|kredit|kreditga|kreditim*|kreditdan|owe|owing|debt*|loan*|borrow*|ipoteka*|ипотек*|заем|займ*|занял*|mortgage*", false);
add({ tag: 'cant' }, "to'lay olma*|тўлай олма*|to'lolma*|тўлолма*|to'lashga qurbim yetma*|qurbim yetma*|yetmay*|етмай*|не могу|не можем|не смогу|не сможем|не потяну*|не в состоянии|не хватает|не хватит|cant|can not|cannot|couldnt|unable|not able", false);
add({ tag: 'well' }, "yaxshi|яхши|zo'r|зўр|erkin|эркин|хорошо|свободно|well|fluent*|good|o'rtacha bilaman|ozgina|озгина|немного|a little|ozroq|bemalol|плохо|yomon"); add({ tag: 'none' }, "hech qanday*|hech qanaqa*|ҳеч қандай*|никак*|umuman", false);
add({ tag: 'major' }, "fakultet*|факультет*|faculty|yo'nalish*|йўналиш*|направлени*|mutaxassislik*|мутахассислик*|специальност*|major*|sohasi*|соҳаси*|bo'yicha|бўйича"); add({ tag: 'not' }, "emas*|эмас*|кроме|except|tashqari|ташқари", false);
add({ tag: 'transfer' }, "perevod|perevodga|perevest*|перевод|переводом|перевест*|перевожусь|переведусь|transfer*|трансфер*|ko'chir*|кўчир*", false);
add({ tag: 'place' }, 'toshkent*|ташкент*|тошкент*|tashkent|samarqand*|самарканд*|buxoro*|farg\'ona*|andijon*|namangan*|xorazm*|qashqadaryo*|surxondaryo*|navoiy*|jizzax*|sirdaryo*|nukus*');

const MONEY: Partial<Record<Currency, string>> = { USD: '$|dollar*|доллар*|долар*|dolor*|usd|baks|баксов|bucks', EUR: '€|evro|yevro|евро|euro|euros|eur', KRW: '₩|krw|вон|won|vona', UZS: "so'm*|сўм*|сум|сумов|uzs", RUB: 'rubl*|рубл*|rub', GBP: '£|gbp' };
for (const [currency, words] of Object.entries(MONEY) as [Currency, string][]) for (const w of words.split('|')) {
  if (/^[$€₩£]$/.test(w)) entries.set(w, [{ words: [w], open: false, cyr: true, latin: true, tag: { tag: 'money', currency }, loose: false }]); else add({ tag: 'money', currency }, w, false);
}
MONTHS.forEach((w, i) => add({ tag: 'month', month: i + 1 }, w, false));
add({ tag: 'season', month: 9 }, 'kuz|kuzda|kuzgi|kuzga|куз|кузда|кузги|осень|осенью|осенний|осени|fall|autumn'); add({ tag: 'season', month: 3 }, "bahor*|баҳор*|весна|весной|весну|весенний|spring");
add({ tag: 'part', part: 'listening' }, 'listening*|листенинг|tinglash|аудирование'); add({ tag: 'part', part: 'reading' }, 'reading*|ридинг|чтение'); add({ tag: 'part', part: 'writing' }, 'writing*|райтинг|письмо'); add({ tag: 'part', part: 'speaking' }, 'speaking*|спикинг|говорение');

// Russian and English verbs, before what they are about.
verb('finish', 'past', 'закончил*|окончил*|завершил*|отучил*|finished|graduated|graduate of|completed|done with'); verb('finish', 'pres', 'заканчива*|оканчива*|завершаю|finishing|graduating|completing|закончу|окончу|will finish|will graduate'); verb('finish', 'noun', 'закончить|окончить|finish|graduate|complete');
verb('study', 'pres', 'учусь|обучаюсь|учится|studying|study|currently studying|final year of|last year of|last year student|final year student|на последнем курсе'); verb('study', 'past', 'учился|училась|обучал*|studied|проучил*'); verb('study', 'noun', 'учиться|учится бы|обучаться|учебу|учёбу|learn');
verb('get', 'past', 'сдал|сдала|сдавал*|получил*|набрал*|got|took|passed|scored|received|achieved|obtained|taken|earned'); verb('get', 'past', "chiqdi|чиқди|chiqqan|чиққан|olingan|олинган|topshirilgan|топширилган|berilgan|берилган", true); verb('get', 'want', 'сдам|получу|наберу|буду сдавать|сдаю'); verb('get', 'noun', 'сдать|сдавать|получить|набрать|get|take|pass|achieve|reach|поднять|improve');
verb('enter', 'want', 'поступаю|поступлю|подаю|applying'); verb('enter', 'noun', 'поступить|поступать|поступление|подать|податься|попасть|enter|apply|enroll|enrol|join|pursue|do'); verb('enter', 'past', 'поступил*|enrolled|entered|applied|accepted');
verb('go', 'noun', 'поехать|уехать|ехать|переехать|go|move'); verb('go', 'want', 'поеду|уеду|еду'); verb('work', 'pres', 'работаю|working|work'); verb('work', 'past', 'работал*|проработал*|worked'); verb('live', 'pres', 'живу|нахожусь|live|living'); verb('live', 'past', 'жил|жила|lived|been to|был|была');
verb('prepare', 'pres', 'готовлюсь|готовиться|подготовка к|preparing|studying for'); verb('know', 'pres', 'знаю|владею|говорю|понимаю|speak|know|understand'); verb('want', 'want', "хочу|хотел*|хочется|планиру*|мечта*|собираюсь|желаю|намерен*|думаю|подумываю|интересует|интересуют|интересуюсь|want|plan|planning|hope|wish|aim|dream*|would like|d like|id like|intend*|going to|looking for|looking to|interested|рассматриваю|ищу|выбираю");
verb('need', 'want', 'нужно|нужен|нужна|нужны|надо|требуется|need|have to|must'); verb('have', 'past', 'имею|имеется|have|ive|i ve|has|hold|holding|with|с'); verb('lack', 'no', 'нет|нету|отсутствует|net|no|without|без'); verb('drop', 'past', 'бросил*|отчислил*|отчислен*|dropped|expelled');
verb('want', 'nowant', 'dont want|do not want'); verb('lack', 'no', 'dont have|do not have|doesnt have|havent got|didnt have');
// Uzbek ones close the sentence; those with a stem of their own are read by `uzbekVerb`.
verb('have', 'past', 'bor|бор|bor edi|mavjud*|мавжуд*|egaman|эгаман|есть', true); verb('lack', 'no', "yo'q*|йўқ*|yoq*|ёқ|йук*|yuq|yuqku|йок", true); verb('prepare', 'pres', 'tayyorgarlik*|тайёргарлик*', true); verb('need', 'want', 'bormi|бормi|kerak*|керак*|zarur*|зарур*|lozim*|shart|шарт', true);
verb('want', 'want', "xohlay*|хоҳлай*|хохлай*|xoxlay*|hohlay*|hoxlay*|istay*|истай*|istardim|xohlardim|niyat*|ният*|reja*|режа*|orzu*|орзу*|qiziqaman|қизиқаман|moqchiman|bo'ladimi|бўладими|mumkinmi|мумкинми|yoqadi|ёқади|tanladim|танладим", true); verb('want', 'nowant', 'xohlamay*|хоҳламай*|istamay*|истамай*', true); verb('drop', 'past', 'tashlab|ташлаб|haydal*', true);

const STEMS: [Act, RegExp][] = [
  ['finish', /^(?:tugat|tugal|tuget|tugad|tuga|bitir|bitr|bitkaz|tamomla)/], ['study', /^(?:oki|uki|okı|tahsil)/], ['get', /^(?:olib|ol|topshir|yig|chikar|kotar)/], ['enter', /^(?:kir|boshla)/], ['go', /^(?:bor|ket|chik)/],
  ['work', /^ishla/], ['live', /^yasha/], ['prepare', /^t[ao]yorlan/], ['know', /^(?:bil|gapir|tushun)/], ['pay', /^tola/],
];
const NOUN = /^(?:i?sh|v)(?:i|im|ni|imni|ga|da|dan|im|ing|imga)*$/;
/** «tugatganman», «olmoqchiman», «o'qiyapman», «topshirmadim»: the act and its time out of one word. */
function uzbekVerb(f: string): { act: Act; tense: Tense } | null {
  for (const [act, stem] of STEMS) {
    const hit = stem.exec(f);
    if (!hit) continue;
    let r = f.slice(hit[0].length);
    if (hit[0] === 'olib') r = `ib${r}`;
    if (!r) return null;
    if (/^m(?:a|i)(?:gan|gam|dim|di|dik|y|yman|yap|yab|s|sman|pman)/.test(r)) return { act, tense: 'no' };
    if (/^(?:i|a|y)?(?:mokch|mohch|moch|mokhch|muhch|mukch|mokdam)/.test(r) || /^(?:sam|sak|say|sa|ay|ajak|gim|arman|ardim)(?:mi)?$/.test(r) || /^gi(?:m|si)/.test(r)) return { act, tense: 'want' };
    if (/^(?:i|a|y)?(?:yap|yab|yot|yat|vot|vom|vat|vtm|mokda|yp)/.test(r) || (/^ib$/.test(r) && act === 'study')) return { act, tense: 'pres' };
    if (/^i?(?:gan|gam|gn|kan|kam)/.test(r) || /^(?:i|u)?v?di?(?:m|k|ngiz|lar)$/.test(r) || (act === 'finish' && /^(?:ib|b|di|gach)$/.test(r))) return { act, tense: 'past' };
    if (/^(?:a|y|i|ay|iy)?(?:man|miz|di)(?:mi)?$/.test(r)) return { act, tense: act === 'study' || act === 'know' || act === 'work' || act === 'live' ? 'pres' : 'want' };
    if (NOUN.test(r)) return { act, tense: 'noun' };
  }
  // Of any other verb the wish is plain all the same: «dasturchi bo'lmoqchiman».
  return /[a-z](?:mokchi|mohchi)(?:man|miz|edim)?$/.test(f) ? { act: 'want', tense: 'want' } : null;
}

interface Mark { i: number; j: number; rest: string; t: Tag }
type VerbMark = Mark & { t: Extract<Tag, { tag: 'verb' }> };

/** One letter wrong, missing, too many or swapped with its neighbour. */
function oneOff(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

function readMarks(toks: Tok[]): Mark[] {
  const out: Mark[] = [];
  for (let i = 0; i < toks.length; ) {
    const t = toks[i];
    if (!t.f || t.num !== null) { i++; continue; }
    let best: { e: Entry; n: number; len: number; rest: string } | null = null;
    for (const e of entries.get(t.f[0]) ?? []) {
      if (t.cyr ? !e.cyr : !e.latin) continue;
      const last = e.words.length - 1;
      const fits = e.words.every((w, k) => {
        const x = toks[i + k];
        return !!x && x.sent === t.sent && (k === last && e.open ? x.f.startsWith(w) : x.f === w);
      });
      const len = e.words.join('').length;
      if (fits && (!best || len > best.len)) best = { e, n: last + 1, len, rest: toks[i + last].f.slice(e.words[last].length) };
    }
    // «topshirib ko'rmaganman»: the second word has the time of the first.
    const helper = toks[i + 1]?.sent === t.sent && toks[i + 1].num === null ? toks[i + 1].f : '';
    const pair = /^(topshir|ol|tugat|bitir)ib$/.exec(t.f);
    const time: Tense | null = !pair ? null : /ma(gan|dim|dik|yap|yman)/.test(helper) ? 'no' : /(mokchi|mohchi|aman)/.test(helper) ? 'want' : /(gan|di)(man|m)$/.test(helper) ? 'past' : null;
    if (time) { out.push({ i, j: i + 2, rest: '', t: { tag: 'verb', act: /^(tugat|bitir)/.test(t.f) ? 'finish' : 'get', tense: time, post: true } }); i += 2; continue; }
    const own = uzbekVerb(t.f);
    if (own && (!best || (best.n === 1 && best.e.tag.tag !== 'verb' && best.len < 5))) { out.push({ i, j: i + 1, rest: '', t: { tag: 'verb', ...own, post: true } }); i++; continue; }
    // A wrong letter only in long words, and only when nothing is written that way.
    if (!best && t.f.length >= 6) {
      const e = (entries.get(t.f[0]) ?? []).find((x) => x.loose && (oneOff(t.f, x.words[0]) || (x.open && [0, -1, 1].some((d) => oneOff(t.f.slice(0, x.words[0].length + d), x.words[0])))));
      if (e) best = { e, n: 1, len: 0, rest: t.f.slice(e.words[0].length) };
    }
    if (!best) { i++; continue; }
    const mark: Mark = { i, j: i + best.n, rest: best.rest, t: best.e.tag };
    if (real(mark, toks)) out.push(mark);
    i += best.n;
  }
  for (const [i, t] of toks.entries()) {
    // «IT» in capitals, or before a word for a field of study: otherwise it is the English pronoun.
    if (/^it$/i.test(t.raw) && (t.raw === 'IT' || /^(soha|boyicha|yonalish|fakultet|mutahas|spetsial)/.test(toks[i + 1]?.f ?? ''))) out.push({ i, j: i + 1, rest: '', t: { tag: 'field', field: 'it' } });
  }
  // «BA» and «BBA» are degrees; read apart from «BAA», the Emirates.
  for (const [i, t] of toks.entries()) if (t.raw === 'BA' || t.raw === 'BBA') out.push({ i, j: i + 1, rest: '', t: { tag: 'level', level: 'bachelor' } });
  for (const [i, t] of toks.entries()) if (t.raw === 'US') out.push({ i, j: i + 1, rest: '', t: { tag: 'country', country: 'US' } });
  return out.sort((a, b) => a.i - b.i);
}
/** Short names of exams are words as well: «sat», «act», «topic». */
function real(m: Mark, toks: Tok[]) {
  // «Yoki» begins like «yo'q» and is «or».
  if (m.t.tag === 'verb' && m.t.act === 'lack' && toks[m.i].f === 'yoki') return false;
  const [raw, next] = [toks[m.i].raw, toks[m.j]?.num ?? null];
  // Doubled letters are one to us: «BA», «BBA» and «BAA» look the same.
  if (m.t.tag === 'country' && m.t.country === 'AE' && /^ba/.test(toks[m.i].f)) return /^(baa|баа)/i.test(raw);
  if (m.t.tag === 'test' && /^(sat|act|gre|det|pte|dele|celi|topic)$/i.test(raw)) return next !== null || (raw === raw.toUpperCase() && raw.length > 2);
  if (m.t.tag === 'verb' && m.t.act === 'have' && /^с$/i.test(raw)) return false;
  // «oy» is a month, «oyna» a window; «gr» after a year only.
  if (m.t.tag === 'monthly' && raw.length > 3) return /^(oy(da|ga|iga|lik|dan)?|mesyats.*|month.*)$/.test(toks[m.i].f);
  if (m.t.tag === 'grade' && /^(ortacha|srednyaya)$/.test(toks[m.i].f)) return m.j - m.i > 1 || next !== null;
  return true;
}

/** Verbs that belong together become one: «хочу сдать», «olishni xohlayman», «tugatgan emasman», «не сдавал». */
function joinVerbs(marks: Mark[], toks: Tok[]): VerbMark[] {
  const vs = marks.filter((m): m is VerbMark => m.t.tag === 'verb').map((m) => ({ ...m, t: { ...m.t } }));
  // «IELTS есть» closes, «есть IELTS» opens.
  for (const v of vs) if (toks[v.i].f === 'est' && !marks.some((m) => KIND[m.t.tag] && toks[m.i].seg === toks[v.i].seg && m.i < v.i && v.i - m.j <= 2)) v.t.post = false;
  const near = (a: Mark, b: Mark | undefined, n: number) => !!b && b.i - a.j <= n && toks[a.i].seg === toks[b.i].seg;
  const out: VerbMark[] = [];
  for (let k = 0; k < vs.length; k++) {
    const v = vs[k];
    const next = vs[k + 1];
    const before = toks[v.i - 1];
    if (!v.t.post) {
      const neg = !!before && before.sent === toks[v.i].sent && ((before.cyr && before.f === 'ne') || /^(not|never|dont|didnt|havent|hasnt|kant|ne)$/.test(before.f));
      if (neg) { v.t.tense = v.t.act === 'want' ? 'nowant' : 'no'; v.i--; }
      if (v.t.act === 'have' && near(v, next, 1) && !next.t.post && next.t.tense === 'past') { out.push({ ...next, i: v.i, t: { ...next.t, tense: neg ? 'no' : 'past' } }); k++; continue; }
      if ((v.t.act === 'want' || v.t.act === 'need') && near(v, next, 3) && !next.t.post && (next.t.tense === 'noun' || (next.t.tense === 'pres' && /^(study|work|live|uchitsya)$/.test(toks[next.i].f))) ) {
        out.push({ ...next, i: v.i, t: { ...next.t, tense: v.t.tense } });
        k++;
        // «want to go and study», «хочу поступить учиться»: one wish.
        while (near(vs[k], vs[k + 1], 2) && vs[k + 1].t.tense === 'noun' && !vs[k + 1].t.post) k++;
        continue;
      }
    } else {
      const after = toks[v.j];
      // «Kerakmas»: the same in one word.
      if (v.t.act === 'need' && /^(kerak|kerek|zarur|shart)mas/.test(toks[v.i].f)) { out.push({ ...v, t: { ...v.t, tense: 'no' } }); continue; }
      if (after && /^(emas|bolmagan|bolmadi)/.test(after.f) && after.seg === toks[v.i].seg) { out.push({ ...v, j: v.j + 1, t: { ...v.t, tense: v.t.act === 'want' ? 'nowant' : 'no', act: v.t.act === 'need' ? 'need' : v.t.act } }); continue; }
      if (v.t.tense === 'past' && near(v, next, 0) && next?.t.act === 'lack') { out.push({ ...v, j: next.j, t: { ...v.t, tense: 'no' } }); k++; continue; }
      if (v.t.tense === 'noun') {
        if (near(v, next, 2) && next!.t.post && next!.t.tense !== 'past' && next!.t.act !== 'lack' && (next!.t.act === 'want' || next!.t.act === 'need' || next!.t.act === 'prepare')) { out.push({ ...next!, i: v.i, t: { act: next!.t.act === 'prepare' ? 'prepare' : v.t.act, tense: next!.t.tense === 'pres' ? 'want' : next!.t.tense, post: true, tag: 'verb' } }); k++; if (near(vs[k], vs[k + 1], 0) && vs[k + 1].t.act === 'have') k++; }
        continue;
      }
      if (v.t.act === 'want' && near(v, next, 0) && next!.t.post && (next!.t.act === 'have' || next!.t.act === 'want')) { out.push(v); k++; continue; }
    }
    out.push(v);
  }
  // A bare «сдать IELTS» or «to get IELTS» is a plan, not a result.
  return out.map((v) => (v.t.tense === 'noun' ? { ...v, t: { ...v.t, tense: 'want' } } : v));
}

// --- what is said of it ------------------------------------------------------

const KIND: Partial<Record<Tag['tag'], 'edu' | 'exam' | 'country' | 'field' | 'lang' | 'grant'>> = { uni: 'edu', higher: 'edu', level: 'edu', school: 'edu', class: 'edu', diploma: 'edu', test: 'exam', cert: 'exam', country: 'country', field: 'field', lang: 'lang', grant: 'grant' };
/** The people of the countries around us, as they stand before «citizen» and «passport». */
const PEOPLE: [Country, RegExp][] = [['UZ', /^(ozbek|uzbek)(sk\w*)?$/], ['KZ', /^(kozok|kazah|kazak)(sk\w*)?$/], ['KG', /^(kirgiz)(sk\w*)?$/], ['TJ', /^(tojik|tadjik|tajik)(sk\w*)?$/], ['TM', /^(turkman|turkmen)(sk\w*)?$/]];
/** Behind a friend: only the source of the news. */
const SAYS = /^(ayt|dedi|deydi|deyapti|govorit|govoril|skazal|raskaz|sovet|said|says|told|tells)/;
/** Words for them, where nobody is named again. */
const THEIRS = /^(unda|uning|unga|uni|uniki|u|on|ona|nego|nee|neyo|ee|eyo|ego|he|she|his|her)$/;
/** What a relative does that says nothing of studies. */
const QUIET = /^(jiv(et|yot|ut)|rabotae?t|rabotayut|govor|skazal|umer|live|lives|living|vork|vorks|vorking|said|says|ishlaydi|yashaydi)/;
const STUDIES: Act[] = ['study', 'get', 'finish', 'enter', 'prepare', 'know', 'drop'];
const ORDER_OF: Record<'bachelor' | 'master', number> = { bachelor: 1, master: 2 };

class Reader {
  toks: Tok[];
  marks: Mark[];
  verbs: VerbMark[];
  used = new Set<number>();
  text: string;
  constructor(text: string) {
    this.text = text;
    this.toks = readTokens(text);
    this.marks = readMarks(this.toks);
    this.ends();
    this.verbs = joinVerbs(this.marks, this.toks);
    this.unfinished();
  }
  /** «Muddati 1 oy oldin tugagan», «срок уже закончился»: of the paper, not of a school. */
  ends() {
    for (const [i, t] of this.toks.entries()) {
      if (/^(yarok?siz|nedeystvit|invalid)/.test(t.f)) this.marks.push({ i, j: i + 1, rest: '', t: { tag: 'ended' } });
      if (!/^(mudati|mudat|srok|srog|vakti)/.test(t.f)) continue;
      const near = this.toks.slice(i + 1, i + 8).filter((x) => x.sent === t.sent);
      const k = near.findIndex((x, n) => /^(tugagan|tugadi|tugab|otgan|otdi|otib|bitgan|bitdi|chikgan|zakonchil|konchil|vishel|proshel|istek)/.test(x.f) && this.tagAt(i + 1 + n) !== 'last_year' && !/^(ne|not)$/.test(this.toks[i + n].f));
      if (k < 0) continue;
      const at = i + 1 + k;
      this.marks = this.marks.filter((m) => !(m.t.tag === 'verb' && m.i <= at && at < m.j));
      this.marks.push({ i, j: at + 1, rest: '', t: { tag: 'ended' } });
    }
    this.marks.sort((a, b) => a.i - b.i);
  }
  /** «Almost finished», «tugatganimdan keyin», «tugatgach», «когда закончил»: nobody can tell from it whether it is done. */
  unfinished() {
    for (const v of this.verbs) {
      if (v.t.act !== 'finish' || v.t.tense === 'no') continue;
      const own = this.toks[v.j - 1];
      const ahead = this.toks.slice(Math.max(0, v.i - 3), v.i).filter((t) => t.sent === own.sent).map((t) => t.f);
      const near = [...ahead.slice(-2), ...this.toks.slice(v.j, v.j + 1).filter((t) => t.sent === own.sent).map((t) => t.f)];
      if (near.some((f) => /^(almost|nearly|deyarli|pochti|practically|hali|skoro|son)$/.test(f)) || /(gach|gandan|ganidan|ganimdan|ganimizdan|ganda|ganimda|ganidan)$/.test(own.f) || (/^(tugat|tugal|bitir|bitr|tamomla)ib$/.test(own.f) && v.j - v.i === 1)
        || (v.t.tense !== 'want' && !/^(zakonchu|okonchu)$/.test(own.f) && ahead.some((f) => /^(posle|after|once|onke|vhen|kogda|kak)$/.test(f)))) v.t.open = true;
    }
  }
  all<T extends Tag['tag']>(...tags: T[]) { return this.marks.filter((m): m is Mark & { t: Extract<Tag, { tag: T }> } => (tags as string[]).includes(m.t.tag)); }
  seg(i: number) { return this.toks[i]?.seg ?? -1; }
  piece(...at: (Mark | number | null | undefined)[]): Piece {
    const ids = at.flatMap((x) => (typeof x === 'number' ? [x] : x ? [x.i, x.j - 1] : []));
    const [start, end] = [this.toks[Math.min(...ids)].start, this.toks[Math.max(...ids)].end];
    return { start, end, text: this.text.slice(start, end) };
  }
  /** Marks of these kinds in the same part of the sentence. */
  beside(m: Mark, ...tags: Tag['tag'][]) { return this.marks.filter((x) => x !== m && tags.includes(x.t.tag) && this.seg(x.i) === this.seg(m.i)); }
  /** The same, up to the verb that closes what is said of `m`: without commas the next sentence begins behind it. */
  within(m: Mark, ...tags: Tag['tag'][]) {
    const [a, b] = this.clause(m.i);
    return this.marks.filter((x) => x !== m && tags.includes(x.t.tag) && x.i >= a && x.i < b);
  }
  clause(i: number): [number, number] {
    const seg = this.seg(i);
    let [a, b] = [i, i];
    while (a > 0 && this.seg(a - 1) === seg && !this.verbs.some((v) => v.t.post && v.j === a)) a--;
    while (b < this.toks.length && this.seg(b) === seg) { b++; if (this.verbs.some((v) => v.t.post && v.j === b)) break; }
    return [a, b];
  }
  /** The verb that says something of this mark. */
  of(m: Mark): VerbMark | null {
    const seg = this.seg(m.i);
    const kind = KIND[m.t.tag];
    const same = (from: number, to: number) => !!kind && this.marks.some((x) => x !== m && x.i >= from && x.j <= to && KIND[x.t.tag] === kind);
    const here = this.verbs.filter((v) => this.seg(v.i) === seg);
    const closing = here.find((v) => v.t.post && v.i >= m.j);
    const left = here.filter((v) => v.j <= m.i).at(-1);
    const right = here.find((v) => v.i >= m.j);
    if (left && !left.t.post) {
      // «Закончил университет магистратура хочу»: it has said its word already, and the next one stands closer.
      if (!(same(left.j, m.i) && right && right.i - m.j <= 2) && !(closing && (same(left.j, m.i) || left.t.act === 'have'))) return left;
    }
    if (closing && !here.some((v) => !v.t.post && v.i >= m.j && v.i < closing.i && v.i - m.j > 1)) return closing;
    if (right && !right.t.post && right.i - m.j <= 3 && !this.marks.some((x) => x.i >= m.j && x.j <= right.i && KIND[x.t.tag] && KIND[x.t.tag] !== kind)) return right;
    // «Tugatganman universitetni»: turned round, as people talk.
    if (left?.t.post && left.t.act !== 'have' && left.t.act !== 'lack' && m.i - left.j <= 1 && !right && !['work', 'live', 'know', 'prepare'].includes(left.t.act)) {
      const from = this.clause(left.i)[0];
      // «Kollejni tugatganman 2024-yilda»: the year is added when the sentence was over.
      if (['year', 'ago', 'last_year', 'this_year'].includes(m.t.tag) && m.i === left.j && !(this.seg(m.j) === seg && ['test', 'cert'].includes(this.tagAt(m.j) ?? ''))) return left;
      if (!this.marks.some((x) => x.i >= from && x.j <= left.i && KIND[x.t.tag])) return left;
    }
    return null;
  }
  /** Of a list, «Koreya, Germaniyaga bormoqchiman»: the wish of its neighbours in the same sentence. */
  wish(m: Mark): VerbMark | null {
    const own = this.of(m);
    if (own) return own;
    const goals = this.marks.filter((x) => KIND[x.t.tag] && x.t.tag !== 'test' && this.toks[x.i].sent === this.toks[m.i].sent);
    const at = goals.indexOf(m);
    for (const step of [1, -1]) {
      for (let k = at + step; goals[k] && Math.abs(this.seg(goals[k].i) - this.seg(m.i)) <= (m.t.tag === 'field' ? 2 : 3); k += step) {
        const v = this.of(goals[k]);
        if (!v) continue;
        // «Не хочу в Германию, только Корея»: a refusal goes no further than «only».
        const only = this.all('only').some((x) => x.i > Math.min(m.i, goals[k].i) && x.i < Math.max(m.i, goals[k].i));
        if (v.t.tense === 'want' || (v.t.tense === 'nowant' && !only && KIND[goals[k].t.tag] === KIND[m.t.tag])) return v;
        break;
      }
    }
    return null;
  }
  case(m: Mark): 'to' | 'from' | 'in' | '' {
    const next = this.toks[m.j];
    const rest = m.rest + (next?.glued ? next.f : '');
    const before = this.toks[m.i - 1];
    if (/(dan)(man|miz)?$/.test(rest) || (before && ((before.cyr && before.f === 'iz') || before.f === 'from'))) return 'from';
    if (/(ga|ka|gacha)$/.test(rest)) return 'to';
    if (/da(gi)?$/.test(rest)) return 'in';
    if (before && /^(to|for|na|dlya)$/.test(before.f)) return 'to';
    if (before?.cyr && before.f === 'v') return 'to';
    return next && /^uchun/.test(next.f) ? 'to' : '';
  }
  /** «Magistrga», «magistratura uchun»: what it is for, never what is there already. */
  aim(m: Mark) { return /(ga|ka)$/.test(m.rest) || /^uchun/.test(this.toks[m.j]?.f ?? ''); }
  /** The brother or friend something may be told of. Not «with a friend», «ustoziman» (I am a teacher) or «живу у родственников». */
  people(i: number): Mark[] {
    return this.all('other').filter((x) => {
      const [own, ahead, next] = [this.toks[x.i], this.toks[x.i - 1]?.f ?? '', this.toks[x.j]?.f ?? ''];
      if (x.i >= i || (own.sent !== this.toks[i].sent && !/^(oglim|kizim|farzand|sin|sina|sinu|doch|docheri|dochka|son|daughter)$/.test(own.f))) return false;
      if (/^bilan/.test(next) || /^(with|s)$/.test(ahead) || /iman$/.test(own.f)) return false;
      if (own.cyr && ahead === 'u' && this.verbs.some((v) => (v.t.act === 'live' || v.t.act === 'work') && v.j <= x.i && x.i - v.j <= 2)) return false;
      // «Do'stim aytdi …», «sinfdoshim aytishicha»: they only brought the news, unless it goes on about them.
      return !(SAYS.test(next) && !this.goesOn(x, i));
    });
  }
  /** Does what follows still speak of them: «unda», «у него», or a verb of studies in the third person? */
  goesOn(who: Mark, i: number) {
    const here = this.toks.flatMap((t, k) => (k > who.i && t.sent === this.toks[who.i].sent && t.seg <= this.seg(i) ? [k] : []));
    return here.some((k) => THEIRS.test(this.toks[k].f) && !(this.toks[k].f === 'u' && this.toks[k].cyr) && !(this.toks[k].f.startsWith('on') && !this.toks[k].cyr))
      || this.verbs.some((v) => v.j - 1 > who.i && here.includes(v.j - 1) && STUDIES.includes(v.t.act) && v.t.tense !== 'want' && !this.first(v)
        // A Russian past tells nobody's name: «друг сказал, что сдал» is his, «мама работает врачом, закончил школу» is the writer.
        && (v.t.post || this.seg(v.i) === this.seg(who.i) || (v.t.act === 'get' && this.seg(v.i) === this.seg(who.i) + 1)));
  }
  /** Said of themselves: «oldim», «bormoqchiman», «хочу», «учусь». */
  first(v: VerbMark) { const t = this.toks[v.j - 1]; return v.t.post ? /(man|dim|gam|gim)$/.test(t.f) : t.cyr && /(u|yu|us|yus)$/.test(this.toks[v.i].f === 'ne' ? t.f : this.toks[v.i].f); }
  /** Is it told of a brother or a friend? From that word on, until its verb or «I». */
  others(i: number): Mark | null {
    const who = this.people(i).at(-1);
    if (!who) return null;
    const me = this.all('me').filter((x) => x.i > who.i);
    // Parents write for a child, and then all of it is about the child.
    if (/^(oglim|kizim|farzand|sin|sina|sinu|doch|docheri|dochka|son|daughter)/.test(this.toks[who.i].f)) return me.some((x) => x.i <= i) ? null : who;
    // «Attestatim», «IELTSim»: mine.
    if (/^(atestat|diplom|sertifikat|ielts|topik)i?m(da|ni|ga|ning)?$/.test(this.toks[i].f)) return null;
    const own = (v: VerbMark) => v.t.post && this.first(v);
    const apart = this.seg(i) !== this.seg(who.i);
    // «Akam Koreyada o'qiydi, unda TOPIK 5 bor»: after studies and exams, or with a word for them, it goes on until somebody
    // speaks of themselves. «Otam haydovchi bo'lib ishlaydi, IELTS 6 bor»: what a father works as ends with its verb.
    const ended = this.verbs.filter((v) => v.j > who.j && v.j <= i && v.t.post && v.t.tense !== 'noun');
    const goes = this.goesOn(who, i);
    const end = this.clause(i)[1];
    const closed = ended.length > 0 && (!goes || this.verbs.some((v) => v.j > who.j && v.j <= end && this.toks[v.i].sent === this.toks[i].sent && own(v))
      // «TOPIK 3 bor menda».
      || me.some((x) => x.i > i && x.i <= end && this.seg(x.i) === this.seg(i) && (x.i < end || this.seg(x.j) !== this.seg(i))));
    // Russian and English say it before: «родственники живут в Корее, хочу туда», «мама работает врачом, закончил школу».
    const quiet = apart && !goes && this.toks.some((t, k) => t.seg === this.seg(who.i) && (QUIET.test(t.f) || (k === who.i - 1 && t.f === 'est')));
    const said = this.verbs.some((v) => !v.t.post && v.i > who.i && this.seg(v.i) > this.seg(who.i) && (v.i < i || this.seg(v.i) === this.seg(i)) && this.first(v));
    const cut = closed || quiet || said || me.some((x) => x.i <= i) || (apart && this.verbs.some((v) => v.i > who.i && this.seg(v.i) === this.seg(i) && own(v)));
    return cut ? null : who;
  }
  num(i: number) { return this.used.has(i) ? null : (this.toks[i]?.num ?? null); }
  tagAt(i: number) { return this.marks.find((m) => m.i <= i && i < m.j)?.t.tag; }
}

const CEFR_LETTER: Record<string, number> = { a: 0, b: 2, v: 2, k: 4, s: 4 };
/** «B2», «В2» and «c1» as 4, 4 and 5. */
function cefrAt(r: Reader, i: number): number | null {
  const [t, n] = [r.toks[i], r.toks[i + 1]];
  if (!t || !/^[abckvs]$/.test(t.f) || !n?.glued || (n.num !== 1 && n.num !== 2)) return null;
  // «в 2 вузах» is no level: together, and Latin k and v are no letters of the scale.
  if (!t.cyr && /[kvqwsx]/i.test(t.raw)) return null;
  return CEFR_LETTER[t.f] + n.num;
}

/** The fields a name of studies speaks of: «Computer Science», «iqtisod fakulteti». None: it is not one we know. */
export const fieldsOf = (major: string): Field[] => [...new Set(new Reader(major.slice(0, 200)).all('field').map((m) => m.t.field))];

export function tell(input: string, today = tashkentToday()): Told {
  const text = input.slice(0, TELL_MAX);
  const r = new Reader(text);
  const { toks } = r;
  const year = Number(today.slice(0, 4));
  const found: Found[] = [];
  const asks: Ask[] = [];
  const without: Without[] = [];
  const say = (fact: Fact, from: Piece, implied = false) => {
    if (!found.some((x) => x.at === fact.at && JSON.stringify(x.value) === JSON.stringify(fact.value))) found.push({ ...fact, from, ...(implied ? { implied: true as const } : {}) });
  };
  /** The exam on the button of «is it yours?»: each certificate is asked about by itself. */
  const examOf = (x: Partial<Ask>) => x.options?.map((o) => (o.at === 'certs' ? o.value.test : '')).join() ?? '';
  const ask = (question: Question, why: AskWhy, from: Piece, more: Partial<Ask> = {}) => {
    if (!asks.some((x) => x.question === question && x.why === why && x.test === more.test && x.lang === more.lang && !(why === 'whose' && examOf(x) !== examOf(more)))) asks.push({ question, why, from, options: [], ...more });
  };
  /** Told of somebody else: nothing of it is an answer. */
  const ofOther = (m: Mark, question: Question, options: Fact[] = []) => {
    const who = r.others(m.i);
    if (who) ask(question, 'whose', r.piece(who, m), { options });
    return !!who;
  };
  const cert = (test: TestKey, score: number, date = '', sections?: Cert['sections']): Fact => ({ at: 'certs', value: { test, score, ...(sections ? { sections } : {}), date, number: '' } });

  birth();
  /** Degrees that are there already: they are no wish as well. */
  const degrees = new Set<number>();
  /** Fields that were studied, not wanted. */
  const majors = new Set<number>();
  const levels = selfLevels();
  exams();
  money();
  durations();
  const side = education();
  grades();
  goals();
  return finish();

  // --- born ---

  function birth() {
    // «5 мая 2003», «2003-yil 5-may», «May 5, 2003» become days.
    for (const m of r.all('month')) {
      const at = [m.i - 1, m.i - 2, m.i - 3, m.j, m.j + 1, m.j + 2].filter((i) => toks[i] && toks[i].sent === toks[m.i].sent && Number.isInteger(toks[i].num));
      // «IELTS 6 (may 2026)», «2025 yil mayda, TOPIK 3»: a score, and no day of that month.
      const score = (i: number) => r.all('test').some((x) => x.j === i) && (toks[i].seg !== toks[m.i].seg || !toks.some((t, k) => k !== i && t.sent === toks[i].sent && t.num !== null && !(t.num > 1900)));
      const d = at.find((i) => toks[i].num! >= 1 && toks[i].num! <= 31 && !score(i) && Math.abs(i - m.i) <= 2 && !(i === m.i - 2 && toks[m.i - 1].num! > 1900) && toks[i].digits && !['course', 'class'].includes(r.tagAt(i + 1) ?? ''));
      const y = at.find((i) => toks[i].num! >= 1950 && toks[i].num! <= year + 1);
      if (d === undefined || y === undefined) continue;
      const day = iso(toks[y].num!, m.t.month, toks[d].num!);
      if (!isDay(day)) continue;
      r.used.add(d).add(y);
      toks[m.i].day = day;
      toks[m.i].span = [Math.min(d, y, m.i), Math.max(d, y, m.j - 1)];
    }
    const born = r.all('born');
    const about = (i: number) => born.find((b) => r.seg(b.i) === r.seg(i) && Math.abs(b.i - i) <= 5);
    for (const [i, t] of toks.entries()) {
      if (!t.day) continue;
      const age = year - Number(t.day.slice(0, 4));
      const b = about(i);
      if (b && age >= 14 && age <= 80) {
        if (!ofOther(b, 'birth')) say({ at: 'person.birth_date', value: t.day }, r.piece(b, i, ...(t.span ?? [])));
      } else if (!b && age >= 14 && age <= 60 && !r.all('test', 'cert').some((x) => toks[x.i].sent === t.sent)) ask('birth', 'sure', r.piece(i, ...(t.span ?? [])), { options: [{ at: 'person.birth_date', value: t.day }] });
    }
    for (const [i, t] of toks.entries()) {
      if (t.num === null || r.used.has(i)) continue;
      const next = r.tagAt(i + 1) === 'year' ? i + 1 : null;
      const long = next !== null && /^yil(da)?(gi|li|lik)?man$/.test(toks[next].f);
      const b = about(i);
      if (Number.isInteger(t.num) && year - t.num >= 14 && year - t.num <= 80 && (b || long)) {
        const m = b ?? { i, j: i + 1, rest: '', t: { tag: 'born' as const } };
        r.used.add(i);
        if (!ofOther(m, 'birth')) ask('birth', 'birth_day', r.piece(b, i, next), { year: t.num });
        continue;
      }
      if (!Number.isInteger(t.num) || t.num < 14 || t.num > 70) continue;
      // «yoshim 22», «22 yoshdaman», «мне 22», «I am 22 years old», «22 года»: of years alone only when nothing else is counted in them.
      const age = r.all('age').find((a) => r.seg(a.i) === t.seg && (a.i === i + 1 || (a.j <= i && i - a.j <= 1)));
      const am = !next && ['m', 'im', 'am'].includes(toks[i - 1]?.f ?? '') && r.tagAt(i + 1) === undefined;
      if (!age && !am) continue;
      const m = age ?? { i, j: i + 1, rest: '', t: { tag: 'age' as const } };
      r.used.add(i);
      if (!ofOther(m, 'birth')) ask('birth', 'birth_day', r.piece(age, i, next), { age: t.num });
    }
  }

  // --- languages ---

  /** Levels people give themselves; they return which tokens they stand in, so that no exam takes them. */
  function selfLevels() {
    const taken = new Set<number>();
    for (const m of r.all('lang')) {
      const certs = r.within(m, 'test', 'cert');
      const [a, b] = r.clause(m.i);
      const at = [...Array(b - a).keys()].map((k) => k + a).find((i) => cefrAt(r, i) !== null && !taken.has(i) && Math.abs(i - m.i) <= 5);
      const v = r.of(m);
      if (at !== undefined && !certs.length) {
        const level = cefrAt(r, at) as SelfLevel;
        const fact: Fact = { at: 'extra.levels', value: { lang: m.t.lang, level } };
        taken.add(at);
        r.used.add(at + 1);
        if (ofOther(m, 'levels', [fact])) continue;
        // A wish is no level.
        if (v && (v.t.tense === 'want' || v.t.act === 'prepare')) continue;
        say(fact, r.piece(m, at, at + 1));
      } else if (v?.t.act === 'know' && !certs.length && !r.others(m.i)) {
        if (v.t.tense === 'no') { if (!r.within(m, 'well').length) say({ at: 'extra.levels', value: { lang: m.t.lang, level: 0 } }, r.piece(m, v)); else ask('levels', 'which_level', r.piece(m, v), { lang: m.t.lang }); }
        else if (v.t.tense === 'pres') ask('levels', 'which_level', r.piece(m, v), { lang: m.t.lang });
      } else if (!v && !certs.length && !r.others(m.i) && r.within(m, 'well').length) ask('levels', 'which_level', r.piece(m, r.within(m, 'well')[0]), { lang: m.t.lang });
    }
    return taken;
  }

  // --- certificates ---

  function exams() {
    // The parts of a test first: «listening 7 reading 6.5» are no scores of the whole.
    const parts = r.all('part').flatMap((m) => {
      const i = [m.j, m.i - 1].find((k) => r.num(k) !== null && r.seg(k) === r.seg(m.i));
      if (i === undefined) return [];
      r.used.add(i);
      return [{ m, i, part: m.t.part, score: toks[i].num! }];
    });
    type Exam = { m: Mark; test: TestKey | ''; lang?: TeachLang; score: number | null; at: number[]; two?: number[] };
    const tests = r.all('test');
    const list: Exam[] = [];
    // «N3» needs no name: only the Japanese exam counts so.
    for (const [i, t] of toks.entries()) {
      if (/^n$/i.test(t.raw) && toks[i + 1]?.glued && [1, 2, 3, 4, 5].includes(toks[i + 1].num ?? 0)) {
        const named = tests.find((x) => x.t.test === 'jlpt' && Math.abs(x.i - i) <= 4);
        r.used.add(i + 1);
        list.push({ m: named ?? { i, j: i + 2, rest: '', t: { tag: 'test', test: 'jlpt' } }, test: 'jlpt', score: 6 - toks[i + 1].num!, at: [i, i + 1] });
      }
    }
    const unit = (i: number) => {
      // «IELTS 6 (may 2026)»: what stands in brackets is no unit of it.
      const next = r.tagAt(i + 1) === 'month' && toks[i + 1].seg !== toks[i].seg ? null : r.tagAt(i + 1);
      const before = r.tagAt(i - 1);
      return ['year', 'age', 'course', 'class', 'money', 'monthly', 'month', 'week', 'semester', 'scale'].includes(next ?? '') || before === 'money' || before === 'grade' || /^(%|raz|raza|marta|times|time|chi|ta|kishi)$/.test(toks[i + 1]?.f ?? '') || toks[i].num! > 1900;
    };
    const free = (i: number) => r.num(i) !== null && !unit(i) && !levels.has(i - 1);
    for (const [k, m] of tests.entries()) {
      if (list.some((x) => x.m === m)) continue;
      const next = tests[k + 1];
      const cefr = m.t.test === '' || m.t.test.startsWith('cefr_');
      const from = Math.max(tests[k - 1]?.j ?? 0, m.i - 4);
      const to = Math.min(next?.i ?? toks.length, m.j + 7);
      const inside = (i: number) => toks[i]?.sent === toks[m.i].sent && (r.seg(i) === r.seg(m.i) || i === m.j);
      const range = (a: number, b: number) => [...Array(Math.max(0, b - a)).keys()].map((x) => x + a).filter(inside);
      if (cefr) {
        const at = [...range(m.j, to), ...range(from, m.i).reverse()].find((i) => cefrAt(r, i) !== null && !r.used.has(i + 1));
        const lang = m.t.test ? undefined : r.beside(m, 'lang').map((x) => (x.t as { lang: TeachLang }).lang)[0];
        if (at !== undefined) r.used.add(at + 1);
        list.push({ m, test: m.t.test || (lang && `cefr_${lang}` in TESTS ? (`cefr_${lang}` as TestKey) : ''), lang, score: at === undefined ? null : cefrAt(r, at), at: at === undefined ? [] : [at, at + 1] });
        continue;
      }
      // Another verb, or a subject of its own, ends what is said of this exam.
      const end = Math.min(r.verbs.find((v) => v.i >= m.j && v.i < to && !(v.t.act === 'have' || v.t.act === 'get'))?.i ?? to, r.all('fail').find((x) => x.i >= m.j)?.i ?? to);
      const numbers = range(m.j, Math.min(end, to)).filter(free);
      // «Do'stim IELTS 7 olgan menda 5»: behind «I» another person begins.
      const self = r.all('me').find((x) => numbers.some((i) => i < x.i) && x.i >= m.j);
      const right = numbers.filter((i) => !self || i < self.i);
      const good = (i: number) => m.t.test !== '' && (!certProblems({ test: m.t.test, score: toks[i].num!, date: '' }, today).score || (m.t.test === 'toefl' && toks[i].num! <= 6));
      const left = range(from, m.i).filter((i) => free(i) && good(i) && (m.i - i === 1 || (m.i - i === 2 && /^(ball?|bal|balov|balli?k?|iz|in|na|on|daraja|from|po)$/.test(toks[i + 1].f)))).at(-1);
      let pick: number | undefined = right[0];
      if (left !== undefined) {
        const theirs = next && pick !== undefined && next.i - pick === 1 && !range(next.j, next.j + 3).some((i) => free(i));
        if (pick === undefined || theirs || !good(pick)) pick = left;
      }
      // «SAT 1350 dan 1600»: the scale stands behind the result, and it is no result.
      if (pick !== undefined && /^(dan|iz)$/.test(toks[pick - 1]?.f ?? '') && r.num(pick - 2) !== null && pick - 2 >= m.j && toks[pick - 2].num! < toks[pick].num! && good(pick - 2)) { r.used.add(pick); pick -= 2; }
      let more = pick !== undefined && pick !== left ? right.filter((i) => i !== pick) : [];
      if (m.t.test === 'topik' || m.t.test === 'kiip' || m.t.test === 'hsk') {
        // «TOPIK 2 4-daraja»: the paper, and then the level.
        const named = right.find((i) => r.tagAt(i + 1) === 'steps');
        if (named !== undefined && more.length) [pick, more] = [named, []];
      }
      // «6 5» and «6 yarim»: said for 6.5, or two results. Nobody knows.
      more = more.filter((i) => good(i) || i === pick! + 1);
      let score = pick === undefined ? null : toks[pick].num!;
      let test: TestKey = m.t.test as TestKey;
      // Since 2026 TOEFL is marked from 1 to 6; six points of 120 nobody has.
      if (test === 'toefl' && score !== null && score >= 1 && score <= 6) test = 'toefl6';
      if (test === 'jlpt' && score !== null) score = 6 - score;
      if (pick !== undefined) for (const i of [pick, ...more]) r.used.add(i);
      list.push({ m, test, score, at: pick === undefined ? [] : [pick], ...(more.length ? { two: [toks[pick!].num!, ...more.map((i) => toks[i].num!)] } : {}) });
    }
    list.sort((a, b) => a.m.i - b.m.i);

    /** The practice test of this exam: the word stands closer to it than to any other. */
    const trial = (e: Exam) => r.all('trial').find((x) => toks[x.i].sent === toks[e.m.i].sent && Math.abs(x.i - e.m.i) <= 8 && !list.some((y) => y !== e && Math.abs(y.m.i - x.i) < Math.abs(e.m.i - x.i)));
    /** They tried, and it did not come to this score: in the same words, or in the ones that follow. */
    const failed = (e: Exam, near?: Exam): 'here' | 'next' | null => {
      const own = r.within(e.m, 'fail').filter((x) => !(near && x.i > near.m.i && x.i > e.m.i) || r.of(near.m) === null && near.score === null)[0] ?? r.all('fail').find((x) => x.j === e.m.i || (x.j < e.m.i && e.m.i - x.j <= 4 && r.seg(x.i) === r.seg(e.m.i) && !list.some((y) => y.m.i > x.i && y.m.i < e.m.i)));
      if (own) return 'here';
      const later = r.all('fail').find((x) => x.i > e.m.i && toks[x.i].sent === toks[e.m.i].sent && !(near && near.m.i < x.i));
      return later && !r.marks.some((x) => x.i > e.m.i && x.i < later.i && ['country', 'visa', 'money', 'uni', 'level', 'school', 'grant'].includes(x.t.tag)) ? 'next' : null;
    };
    /** The year a result is from, as far as it is told. Its last day is what counts for it. */
    const ofYear = (e: Exam, near?: Exam) => yearsIn().find((y) => {
      if (toks[y.m.i].sent !== toks[e.m.i].sent || (near && y.m.i > near.m.i) || y.m.i < (list[list.indexOf(e) - 1]?.m.i ?? -1)) return false;
      const v = r.of(y.m);
      if (v && !['get', 'have'].includes(v.t.act)) return false;
      const apart = r.seg(y.m.i) - r.seg(e.m.i);
      if (r.within(y.m, 'born', 'uni', 'higher', 'level', 'school', 'class', 'course', 'diploma', 'country', 'season').length) return false;
      return apart === 0 ? (r.clause(e.m.i)[1] > y.m.i && r.clause(e.m.i)[0] <= y.m.i) || y.m.i - r.clause(e.m.i)[1] <= 2 && y.m.i > e.m.i : apart > 0 && apart <= 2 && (v?.t.act === 'get' || y.m.i - (e.at.at(-1) ?? e.m.i) <= 3);
    });
    /** «Nemis tilim B1, Goethe sertifikatim bor»: the level said beside a certificate of that language is most likely its own. */
    const levelNear = (e: Exam): Fact[] => {
      if (!e.test.startsWith('cefr_')) return [];
      const at = toks.findIndex((t, i) => t.sent === toks[e.m.i].sent && cefrAt(r, i) !== null && r.all('lang').filter((x) => r.seg(x.i) === t.seg).every((x) => x.t.lang === TESTS[e.test as TestKey].lang) && !list.some((x) => x !== e && x.at.includes(i)));
      return at < 0 ? [] : [cert(e.test as TestKey, cefrAt(r, at)!)];
    };
    /** Exams that gave no certificate here: a second result in the same sentence belongs to them. */
    const tried: Exam[] = [];
    const held: { fact: Extract<Fact, { at: 'certs' }>; from: Piece }[] = [];
    for (const [k, e] of list.entries()) {
      const next = list[k + 1];
      const near = next && toks[next.m.i].sent === toks[e.m.i].sent ? next : undefined;
      let v = r.of(e.m);
      let shared = false;
      const prev = list[k - 1];
      // The verb may stand behind another exam: «IELTS va TOPIK yo'q» is of both, «IELTS 6 TOPIK yo'q» is not.
      if (v && v.t.post && near && v.i > near.m.i) { if (e.score !== null && near.score === null) v = null; else shared = e.score !== null; }
      // A result is there: «yo'q» and «нет» behind it are of the exam without one, «IELTS 6 SAT yo'q», «IELTS нет TOPIK 3».
      const lacks = e.score !== null && v?.t.act === 'lack' ? v : null;
      if (lacks && (lacks.i >= e.m.j || (!lacks.t.post && prev?.score === null && lacks.i >= prev.m.j))) v = null;
      // «TOPIK 3 yo'q», with nothing else it could be of: which of the two holds?
      const odd = !v && !!lacks && lacks.i === Math.max(e.m.j - 1, ...e.at) + 1 && !(near?.score === null && near.m.i - lacks.j <= 1 && !lacks.t.post);
      if (!v && near && e.score === null) v = r.of(near.m);
      if (!v && near && e.score !== null && near.score !== null) { const w = r.of(near.m); if (w && (w.t.tense === 'want') && r.seg(near.m.i) - r.seg(e.m.i) === 1 && w.t.post) { v = w; shared = true; } }
      if (!v && e.score === null) v = r.verbs.find((w) => w.t.act === 'prepare' && w.i >= e.m.j && w.i - e.m.j <= 3 && toks[w.i].sent === toks[e.m.i].sent) ?? null;
      if (!v && e.score === null && prev && toks[prev.m.i].sent === toks[e.m.i].sent) { const w = r.of(prev.m); if (w?.t.act === 'lack' && !w.t.post) v = w; }
      // Going, studying and applying somewhere is no word about the exam.
      const between = v && v.i >= e.m.j ? r.marks.some((x) => x.i >= e.m.j && x.j <= v!.i && ['country', 'level', 'uni', 'field', 'grant', 'visa', 'school'].includes(x.t.tag)) : false;
      const about = v && !between && ['have', 'lack', 'get', 'want', 'need', 'prepare'].includes(v.t.act) ? v : null;
      // «IELTS balim 6»: theirs already, whatever is planned with the next one.
      const mine = /^i?m$/.test(e.m.rest) || toks.slice(e.m.j, e.at[0] ?? e.m.j).some((t) => /^(i?m|bali?m|natijam)$/.test(t.f));
      const generic = about && about.t.act === 'want' && !about.t.post && about.i > e.m.i;
      const verb = generic || (shared && mine) ? null : about;
      const from = r.piece(e.m, ...e.at, verb && Math.abs(verb.i - e.m.i) <= 8 ? verb : null);
      const wish = !!verb && (verb.t.tense === 'want' || verb.t.act === 'prepare');
      const no = !!verb && (verb.t.act === 'lack' || verb.t.tense === 'no' || verb.t.tense === 'nowant');
      const fell = wish ? (r.all('fail').some((x) => x.j === verb!.i || (x.i >= verb!.i && x.j <= verb!.j)) ? 'here' : null) : no && verb!.t.act === 'get' && e.score !== null ? 'here' : failed(e, near);
      const none = no && !fell;
      const siz = /^s?iz$/.test(e.m.rest) || (toks[e.m.j]?.f === 'siz' && !toks[e.m.j].cyr);
      const own = e.test ? [e.test].map((t) => (t === 'toefl6' ? 'toefl' : t))[0] as TestKey : null;
      const fits = e.test && e.score !== null && !certProblems({ test: e.test, score: e.score, date: '' }, today).score;
      const fact = fits ? cert(e.test as TestKey, e.score!) : null;
      if (ofOther(e.m, 'certs', fact ? [fact] : [])) { if (e.test) tried.push(e); continue; }
      if (none || siz) {
        if (own) without.push({ test: own, why: 'none', from });
        ask('certs', 'other_certs', from, { options: [{ at: 'no_certs', value: true }] });
        tried.push(e);
        continue;
      }
      if (wish && !fell) {
        tried.push(e);
        if (shared && fact) ask('certs', 'have_or_want', from, { options: [fact], test: e.test as TestKey });
        else if (own) without.push({ test: own, why: 'wish', ...(e.score !== null ? { score: e.score } : {}), from });
        continue;
      }
      const [a, b] = r.clause(e.m.i);
      const day = toks.findIndex((t, i) => i >= a && !!t.day && t.sent === toks[e.m.i].sent && i < (near?.m.i ?? toks.length) && (i < b || i - b < 4) && !found.some((x) => x.at === 'person.birth_date' && x.value === t.day));
      const date = day >= 0 && toks[day].day! <= today && daysBetween(toks[day].day!, today) < 3650 ? toks[day].day! : '';
      const y = date ? undefined : ofYear(e, near);
      if (y) r.used.add(y.m.i);
      const till = y && (/^(gacha|gacha.*)$/.test(toks[y.m.j]?.f ?? '') || /gacha$/.test(toks[y.m.j - 1].f) || /^(do|until|till|thru|through)$/.test(toks[y.m.i - 1]?.f ?? ''));
      const month = y && (r.beside(y.m, 'month')[0] as (Mark & { t: { tag: 'month'; month: number } }) | undefined);
      const last = y && addMonths(iso(y.year, month?.t.month ?? 12, 1), 1);
      // Whatever day of that year it was, the result holds no longer.
      const old = !!last && y.year <= year && (till ? last <= today : !!e.test && TESTS[e.test].years > 0 && addMonths(last, TESTS[e.test].years * 12) <= today);
      if (old || r.all('ended').some((x) => toks[x.i].sent === toks[e.m.i].sent && x.i > e.m.i - 4 && x.i - e.m.j <= 6 && !(near && near.m.i < x.i) && !/^(ne|not)$/.test(toks[x.i - 1]?.f ?? ''))) { ask('certs', 'expired', from, { options: [], ...(e.test ? { test: e.test } : {}) }); continue; }
      if (!e.test) { ask('certs', 'which_test', from, { options: e.score ? [cert('cefr_en', e.score)] : [] }); continue; }
      if (e.score === null && v?.t.act === 'know') continue;
      if (fell === 'here') { ask('certs', 'score', from, { test: e.test }); tried.push(e); continue; }
      if (e.score === null) { ask('certs', 'score', from, { test: e.test, options: levelNear(e) }); continue; }
      if (e.two) {
        const halves = e.two[1] === 5 && Number.isInteger(e.two[0]) ? [e.two[0] + 0.5] : [];
        ask('certs', 'two', from, { test: e.test, options: [...new Set([...halves, ...e.two])].filter((n) => !certProblems({ test: e.test as TestKey, score: n, date: '' }, today).score).map((n) => cert(e.test as TestKey, n)) });
        continue;
      }
      if (!fits) {
        const point = e.test === 'ielts' && e.score > 9 && e.score < 100 ? e.score / 10 : null;
        ask('certs', 'score_wrong', from, { test: e.test, options: point && !certProblems({ test: 'ielts', score: point, date: '' }, today).score ? [cert('ielts', point)] : [] });
        continue;
      }
      // «IELTS 6 olish»: taking it, and no word whether that is done.
      const open = !verb && r.marks.some((x) => x.t.tag === 'verb' && x.t.tense === 'noun' && x.t.act === 'get' && x.i >= e.m.j && x.i - e.m.j <= 4 && r.seg(x.i) === r.seg(e.m.i));
      if (trial(e)) { ask('certs', 'trial', from, { test: e.test, options: [fact!] }); continue; }
      const words = toks.slice(e.m.j, Math.max(e.m.j, ...e.at) + 3).filter((t) => r.toks[e.m.i].sent === t.sent).map((t) => t.f);
      if (e.test === 'ielts' && (/^(general|jeneral|djeneral|generel|gt)$/.test(toks[e.m.i - 1]?.f ?? '') || words.some((f) => /^(general|jeneral|generel|gt)$/.test(f))) && !words.some((f) => /^a[kc]adem/.test(f))) { ask('certs', 'general', from, { test: e.test, options: [fact!] }); continue; }
      // «IELTS 6 bo'lsa …», «С IELTS 6 можно …?», «IELTS 6 darajasida bilaman»: thought of, asked about, or felt.
      const end = Math.max(e.m.j - 1, ...e.at) + 1;
      const iffy = toks.slice(end, end + 2).some((t) => /^b[ou]lsa/.test(t.f) && t.seg === toks[e.m.i].seg && !/^yahshi/.test(toks[toks.indexOf(t) + 1]?.f ?? ''));
      const asked = !!toks[e.m.i].asked && r.seg(e.m.i) === toks.filter((t) => t.sent === toks[e.m.i].sent).at(-1)!.seg && !(verb && ['have', 'get'].includes(verb.t.act)) && !mine;
      // «IELTS 6 lik bilimim bor, sertifikat yo'q».
      const paperless = r.all('cert').some((x) => r.seg(x.i) === r.seg(e.m.i) && x.i > e.m.i && !(near && near.m.i < x.i) && !r.within(x, 'lang').length && r.of(x)?.t.act === 'lack');
      const known = toks.findIndex((t, k) => k >= end && k < end + 3 && /^(bilim|znani)/.test(t.f) && t.seg === toks[end - 1].seg);
      // «TOPIK 3 bor, bilimim kuchli»: they have it, whatever they add.
      const felt = paperless || (known >= 0 && !r.verbs.some((x) => x.i >= end && x.j <= known && (x.t.act === 'have' || x.t.act === 'get'))) || v?.t.act === 'know' && v.i > e.m.i && r.seg(v.i) === r.seg(e.m.i) || /^(uroven|level|daraja)/.test(toks[e.m.i - 1]?.f ?? '') || (/^(is|at)$/.test(toks[e.m.i - 1]?.f ?? '') && /^(level|english)$/.test(toks[e.m.i - 2]?.f ?? ''));
      if (odd || iffy || asked || felt || fell === 'next' || r.within(e.m, 'about').length) { ask('certs', 'sure', from, { test: e.test, options: [fact!] }); continue; }
      const most = TESTS[e.test].section;
      const sections = most ? parts.filter((p) => p.score <= most && p.m.i > (prev?.m.i ?? -1) && toks[p.m.i].sent - toks[e.m.i].sent <= 1 && p.m.i < (next?.m.i ?? toks.length)) : [];
      // «2026-yil mayda topshirganman»: the day is not said, and most pages do not need it (judge.ts).
      // «Maktabni bitirdim 2024-yilda IELTS 6 oldim»: that year may be of the school.
      const when = y && !till && y.year <= year && !(y.m.i < e.m.i && r.verbs.some((x) => x.t.act === 'finish' && x.j <= y.m.i && y.m.i - x.j <= 1 && toks[x.i].sent === toks[y.m.i].sent)) ? `${y.year}${month ? `-${String(month.t.month).padStart(2, '0')}` : ''}` : '';
      const told = (x: Fact) => { if (when && when <= today.slice(0, when.length) && x.at === 'certs') x.value.when = when; return x; };
      held.push({ fact: told(cert(e.test, e.score, date, sections.length ? Object.fromEntries(sections.map((p) => [p.part, p.score])) : undefined)) as Extract<Fact, { at: 'certs' }>, from: sections.length ? r.piece(e.m, ...e.at, ...sections.map((p) => p.i), ...sections.map((p) => p.m)) : date ? r.piece(e.m, ...e.at, day, ...(toks[day].span ?? [])) : when ? r.piece(e.m, ...e.at, y!.m, month) : from });
    }
    // «IELTS 5.5 olgandim keyin 6.5 oldim»: the second result has no name of its own.
    for (const v of r.verbs) {
      if (v.t.act !== 'get' || v.t.tense !== 'past' || r.others(v.i)) continue;
      const [a, b] = r.clause(v.i);
      if (list.some((e) => e.m.i >= a && e.m.i < b)) continue;
      const i = [...Array(b - a).keys()].map((x) => x + a).find((x) => free(x));
      const last = [...held.map((h) => ({ test: h.fact.value.test, end: h.from.end })), ...tried.map((e) => ({ test: e.test as TestKey, end: toks[Math.max(e.m.j - 1, ...e.at)].end }))].filter((h) => h.test && h.end <= toks[a].start && toks[a].start - h.end < 60).sort((x, y) => x.end - y.end).at(-1);
      if (i === undefined || !last || certProblems({ test: last.test, score: toks[i].num!, date: '' }, today).score) continue;
      if (r.within(v, 'fail', 'trial', 'grade').length) continue;
      r.used.add(i);
      held.push({ fact: cert(last.test, toks[i].num!) as Extract<Fact, { at: 'certs' }>, from: r.piece(i, v) });
      // That is the answer to what was asked about the one they did not reach.
      for (let k = asks.length - 1; k >= 0; k--) if (asks[k].why === 'score' && asks[k].test === last.test && tried.some((e) => e.test === last.test)) asks.splice(k, 1);
    }
    // «IELTS 6.5 kerak ekan, menda 5»: a number of their own, beside an exam that is only wished for.
    for (const e of tried) {
      if (!e.test || held.some((h) => h.fact.value.test === e.test)) continue;
      const i = toks.findIndex((t, k) => k > e.m.i && t.sent === toks[e.m.i].sent && (t.seg > toks[e.m.i].seg || r.tagAt(k - 1) === 'me') && free(k) && !certProblems({ test: e.test as TestKey, score: t.num!, date: '' }, today).score);
      if (i < 0) continue;
      // Without a comma it begins with «I».
      const start = toks[i].seg > toks[e.m.i].seg ? 0 : r.all('me').filter((x) => x.i < i).at(-1)!.i;
      const part = [...toks.keys()].filter((k) => k >= start && toks[k].seg === toks[i].seg);
      const mine = r.marks.filter((x) => x.i >= start && r.seg(x.i) === toks[i].seg);
      const theirs = mine.find((x) => x.t.tag === 'me') ?? r.verbs.find((v) => v.i >= start && r.seg(v.i) === toks[i].seg && v.t.act === 'have') ?? null;
      const now = part.find((k) => /^(hozir|hozircha|seychas|poka|nov|kurently|mine|menda|mendagi)$/.test(toks[k].f));
      if ((!theirs && now === undefined) || mine.some((x) => !['me', 'verb', 'about', 'only', 'cert', 'year'].includes(x.t.tag)) || r.verbs.some((v) => v.i >= start && r.seg(v.i) === toks[i].seg && v.t.tense !== 'past')) continue;
      r.used.add(i);
      ask('certs', 'sure', r.piece(theirs, now, i), { test: e.test, options: [cert(e.test, toks[i].num!)] });
      for (let k = asks.length - 1; k >= 0; k--) if (asks[k].why === 'score' && asks[k].test === e.test) asks.splice(k, 1);
    }
    // «IELTS 6 edi hozir 7», «5.5 va 6»: a second one right behind, with nothing else to belong to. «TOPIK 4, 3 nafar
    // farzandim bor», «HSK 4, 5 ga tayyorlanyapman» and «IELTS 6.5, w 6» are none.
    const follows = (k: number) => {
      const [before, next] = [toks[k - 1], toks[k + 1]];
      if (/^[a-z]$/.test(before.f) && before.seg === toks[k].seg && !AND.has((before.cyr ? 'c' : 'l') + before.f)) return false;
      return !next || next.seg !== toks[k].seg || (AND.has((before.cyr ? 'c' : 'l') + before.f) && /^(bal|bali|balim|balov|balla|edi)$/.test(next.f));
    };
    for (const h of [...held]) {
      const e = list.find((x) => x.test === h.fact.value.test && x.score === h.fact.value.score);
      if (!e) continue;
      const last = Math.max(...e.at);
      const i = toks.findIndex((t, k) => k > last && k - last <= 3 && t.sent === toks[last].sent && t.seg > toks[last].seg && free(k) && t.num !== e.score && follows(k) && !certProblems({ test: e.test as TestKey, score: t.num!, date: '' }, today).score && !r.marks.some((x) => x.i > last && x.i <= k + 1 && x.t.tag !== 'me'));
      if (i >= 0) { r.used.add(i); held.push({ fact: cert(e.test as TestKey, toks[i].num!) as Extract<Fact, { at: 'certs' }>, from: r.piece(i) }); }
    }
    // Two results of one exam: the person says which one counts.
    for (const test of new Set(held.map((h) => h.fact.value.test))) {
      const same = held.filter((h) => h.fact.value.test === test);
      if (new Set(same.map((h) => h.fact.value.score)).size > 1) ask('certs', 'two', same[1].from, { test, options: same.map((h) => h.fact) });
      else say(same[0].fact, same[0].from);
    }
    // Certificates in general.
    for (const m of r.all('cert')) {
      const v = r.of(m);
      if (r.within(m, 'test').length || list.some((e) => Math.abs(e.m.i - m.i) <= 5 && r.seg(e.m.i) === r.seg(m.i))) continue;
      const lang = r.within(m, 'lang').map((x) => (x.t as { lang: TeachLang }).lang)[0];
      const [a, b] = r.clause(m.i);
      const at = [...Array(b - a).keys()].map((x) => x + a).find((i) => cefrAt(r, i) !== null);
      const level = at === undefined ? null : cefrAt(r, at);
      const from = r.piece(m, at, v);
      if (r.others(m.i)) { ofOther(m, 'certs'); continue; }
      // «Sertifikat kerak emas»: not asked for, and no word whether they have one.
      if (v?.t.act === 'need' && v.t.tense === 'no') continue;
      if (v && (v.t.act === 'lack' || v.t.tense === 'no')) {
        if (!found.some((x) => x.at === 'certs') && !lang) say({ at: 'no_certs', value: true }, r.piece(r.within(m, 'none')[0], m, v));
        else if (lang) ask('certs', 'other_certs', from, { lang, options: [{ at: 'no_certs', value: true }] });
      } else if (v?.t.tense === 'want') continue;
      else if (level && lang && `cefr_${lang}` in TESTS) say(cert(`cefr_${lang}` as TestKey, level), r.piece(m, at, r.within(m, 'lang')[0]));
      else if (v || level) ask('certs', 'which_test', from, lang ? { lang } : {});
    }
    if (found.some((x) => x.at === 'certs' || x.at === 'no_certs')) for (let i = asks.length - 1; i >= 0; i--) if (asks[i].why === 'other_certs') asks.splice(i, 1);
  }

  // --- money ---

  function money() {
    for (const m of r.all('money')) {
      const i = [m.i - 1, m.j].find((k) => r.num(k) !== null && toks[k].sent === toks[m.i].sent);
      if (i === undefined) continue;
      r.used.add(i);
      const amount = toks[i].num!;
      const currency = m.t.currency;
      const from = r.piece(m, i);
      const has = (...tags: Tag['tag'][]) => r.within(m, ...tags)[0];
      // The price of a pizza is no answer to anything.
      if (amount < ({ UZS: 1e6, KRW: 5e5, RUB: 3e4 } as Partial<Record<Currency, number>>)[currency]! || amount < 300) continue;
      // Wages, and what a brother has, are not asked for.
      const v = r.of(m);
      const parents = r.others(m.i);
      if (parents && !/^(ota|ona|otam|onam|mam|pap|fat|mot)/.test(toks[parents.i].f)) { ask('savings', 'whose', r.piece(parents, m)); continue; }
      const bank = has('bank') ?? r.beside(m, 'bank').find((x) => x.i > m.i && x.i - m.j <= 2);
      if ((v?.t.act === 'work' || has('wage') || (v?.t.act === 'need' && !has('budget', 'yearly'))) && !bank) continue;
      if (has('grant') && !has('budget') && !bank) continue;
      const debt = has('debt') ?? r.beside(m, 'debt')[0];
      if (debt) { ask('savings', 'which_money', r.piece(m, i, debt), { amount, currency }); continue; }
      const [yearly, budget] = [has('yearly'), has('budget')];
      // «Yiliga 5000 dollar to'lay olmayman» is no budget; «not more than 5000» is one.
      const cannot = has('cant') ?? r.beside(m, 'cant')[0] ?? (v && !bank && (v.t.act === 'lack' || v.t.tense === 'no') ? v : null);
      const first = Math.min(i, m.i);
      const limit = /^(bolshe|bolee|over|above|svishe|than)$/.test(toks[first - 1]?.f ?? '') || toks.slice(Math.max(i, m.i) + 1, Math.max(i, m.i) + 4).some((t) => /^(kop|ortik|yukori|baland)/.test(t.f));
      if (cannot && (bank || !limit)) { ask(bank ? 'savings' : 'budget', 'which_money', r.piece(m, i, cannot), { amount, currency }); continue; }
      if (parents && bank) { ask('savings', 'whose', r.piece(parents, m, bank), { amount, currency, options: currency === 'USD' ? [{ at: 'extra.savings', value: amount }] : [] }); continue; }
      const other = has('monthly') || has('term');
      if (bank && !yearly && !budget) {
        if (v && (v.t.tense === 'no' || v.t.tense === 'want' && v.t.act === 'need')) ask('savings', 'which_money', from, { amount, currency });
        // It was there, or it would be: «bor edi», «qo'ysam bo'ladimi».
        else if (v && [toks[v.j - 1].f, toks[v.j]?.f].includes('edi') || toks[m.i].asked || r.verbs.some((x) => x.t.act === 'want' && x.i > m.i && r.seg(x.i) === r.seg(m.i))) ask('savings', 'which_money', from, { amount, currency });
        else if (r.within(m, 'about').length) ask('savings', 'sure', from, { amount, currency, options: currency === 'USD' ? [{ at: 'extra.savings', value: amount }] : [] });
        else if (currency === 'USD') say({ at: 'extra.savings', value: amount }, r.piece(m, i, bank)); else ask('savings', 'currency', r.piece(m, i, bank), { amount, currency });
      } else if (yearly && !other && !bank) {
        if (currency === 'USD') say({ at: 'goals.budget', value: amount }, r.piece(m, i, yearly)); else ask('budget', 'currency', r.piece(m, i, yearly), { amount, currency });
      } else if (budget && !bank) ask('budget', 'which_money', r.piece(m, i, budget), { amount, currency, options: currency === 'USD' && !other ? [{ at: 'goals.budget', value: amount }] : [] });
      else ask('savings', 'which_money', from, { amount, currency, options: currency === 'USD' && !other ? [{ at: 'extra.savings', value: amount }, { at: 'goals.budget', value: amount }] : [] });
    }
  }

  // --- years of work and of nothing ---

  function durations() {
    const nothing = (m: Mark, v: VerbMark) => { if (!r.others(m.i)) say({ at: 'extra.work_years', value: 0 }, r.piece(m, v)); };
    for (const v of r.verbs) if (v.t.act === 'work' && v.t.tense === 'no' && !r.within(v, 'year', 'monthly', 'uni', 'country').length && /^(ishlamagan|rabotal)/.test(toks[v.j - 1].f)) nothing(v, v);
    for (const m of r.all('experience')) { const v = r.of(m); if (v && (v.t.act === 'lack' || v.t.tense === 'no')) nothing(m, v); }
    for (const m of r.all('year', 'monthly')) {
      const i = m.i - 1;
      const n = r.num(i);
      if (n === null || n > 50 || r.seg(i) !== r.seg(m.i)) continue;
      const years = m.t.tag === 'year' ? n : Math.round((n / 12) * 10) / 10;
      const exp = r.within(m, 'experience')[0];
      const v = r.of(m);
      if (r.within(m, 'ago').length) continue;
      const works = v?.t.act === 'work' && (v.t.tense === 'past' || v.t.tense === 'pres') ? v : null;
      if (exp || works) {
        if (exp && v && (v.t.tense === 'no' || v.t.tense === 'want')) continue;
        r.used.add(i);
        const fact: Fact = { at: 'extra.work_years', value: years };
        if (!ofOther(m, 'work', [fact])) say(fact, r.piece(i, m, exp ?? works));
      } else if (v?.t.act === 'study' && v.t.tense === 'no') {
        r.used.add(i);
        const fact: Fact = { at: 'extra.gap_years', value: years };
        if (!ofOther(m, 'gap', [fact])) say(fact, r.piece(i, m, v));
      }
    }
  }

  // --- school and university ---

  function education(): { school: boolean; uni: boolean } {
    interface State { finished?: boolean; from: Piece; m: Mark; v: VerbMark | null }
    const uni: (State & { degree: '' | 'bachelor' | 'master' })[] = [];
    const school: (State & { kind: School['kind']; years?: number })[] = [];
    const unsure = (m: Mark, v: Mark | null, why: AskWhy = 'finished', options: Fact[] = []) => ask('education', why, r.piece(m, v), { options });
    /** What the verb says of a place of study: over, going on, open, or nothing about it at all. */
    const stands = (v: VerbMark | null): 'over' | 'on' | 'open' | 'wish' | 'no' | null => {
      if (!v) return null;
      const { act, tense } = v.t;
      if (act === 'drop') return 'open';
      if (v.t.open) return 'open';
      if (act === 'finish') return tense === 'past' ? 'over' : tense === 'pres' || (tense === 'want' && /[ay]man$/.test(toks[v.j - 1].f)) ? 'on' : 'open';
      if (act === 'study') return tense === 'pres' ? 'on' : tense === 'past' || tense === 'no' ? 'open' : 'wish';
      if (act === 'enter') return tense === 'past' ? 'open' : 'wish';
      if (act === 'have') return 'over';
      if (act === 'lack' || tense === 'no') return 'no';
      return tense === 'want' || tense === 'nowant' ? 'wish' : null;
    };
    const skip = (m: Mark, options: Fact[] = []) => (r.others(m.i) ? ofOther(m, 'education', options) : false);
    const degreeOf = (level: Level): 'bachelor' | 'master' | '' => (level === 'bachelor' ? 'bachelor' : level === 'master' || level === 'phd' ? 'master' : '');

    for (const m of r.all('uni', 'higher', 'level', 'course', 'student', 'diploma')) {
      const v = r.of(m);
      const s = stands(v);
      const from = r.piece(m, v && s && s !== 'wish' ? v : null);
      if (m.t.tag === 'level') {
        const degree = degreeOf(m.t.level);
        if (!degree || r.case(m) === 'from' || r.tagAt(m.i - 1) === 'after') continue;
        // «Magistrman»: is one, or is becoming one.
        if (/^i?man$/.test(m.rest)) { degrees.add(m.i); if (!skip(m)) unsure(m, m, 'finished', [{ at: 'uni.degree', value: degree }]); continue; }
        if (r.aim(m) && s !== 'on' && s !== 'open') continue;
        const pupil = r.within(m, 'student')[0];
        // «Magistr diplomim bor» has one; in «diplomim 4.9 magistratura» the diploma may be of anything.
        const papers = r.within(m, 'diploma');
        const paper = papers.find((x) => x.i === m.j || x.j === m.i);
        if (papers.length && !paper && (!s || v!.t.act === 'have')) continue;
        const put = (finished: boolean) => { degrees.add(m.i); if (!skip(m, [{ at: 'uni.degree', value: degree }])) uni.push({ degree, finished, from: pupil && !finished ? r.piece(m, pupil) : from, m, v }); };
        if (s === 'over' && !(m.t.level === 'phd' && v!.t.act !== 'finish' && !paper)) put(true);
        else if (m.t.level === 'phd' && s === 'on') put(true);
        else if (s === 'on') put(false);
        else if (s === 'open') { if (!skip(m)) unsure(m, v); }
        else if (pupil && s !== 'wish') put(false);
        else if (paper && !s) put(true);
      } else if (m.t.tag === 'course') {
        const i = m.i - 1;
        const n = r.num(i);
        if (n === null || !Number.isInteger(n) || n < 1 || n > 6 || r.within(m, 'level').some((x) => (x.t as { level: Level }).level === 'language')) continue;
        if (r.within(m, 'school').length && !r.within(m, 'uni', 'level').length) continue;
        // «1 kursdan boshlamoqchiman»: that is still to come.
        if (s === 'open' || s === 'no' || (s === 'wish' && r.case(m) === 'from')) continue;
        r.used.add(i);
        // «4 kurs talabasiman, magistrga …»: the one they want is not the one they study for.
        const theirs = r.within(m, 'level').filter((x) => !r.aim(x) && r.of(x)?.t.tense !== 'want');
        for (const x of theirs) degrees.add(x.i);
        const level = theirs.map((x) => degreeOf((x.t as { level: Level }).level)).find(Boolean);
        if (!skip(m, [{ at: 'uni.finished', value: false }])) uni.push({ degree: level ?? (n >= 3 ? 'bachelor' : ''), finished: false, from: r.piece(i, m), m, v });
      } else if (m.t.tag === 'student') {
        if (r.within(m, 'level', 'course').length || r.beside(m, 'school').length || s === 'over' || s === 'open' || s === 'wish' || s === 'no') continue;
        if (/^student/.test(toks[m.i].f) && !toks[m.i].cyr && !r.within(m, 'uni').length) { if (!skip(m)) unsure(m, null, 'which_degree'); continue; }
        if (!skip(m)) uni.push({ degree: '', finished: false, from: r.piece(m), m, v });
      } else if (m.t.tag === 'diploma') {
        // The paper alone does not tell whose it is: a college gives one as well.
        if (r.within(m, 'uni', 'higher', 'level', 'school', 'major').length || r.case(m) === 'from') continue;
        if (s === 'over' && !skip(m)) unsure(m, v, 'which_degree', [{ at: 'school.finished', value: true }, { at: 'uni.finished', value: true }]);
      } else {
        // Nobody finishes «to» a university, and «universitet qoshidagi litsey» is a lyceum.
        if (m.t.tag === 'uni' && ((/(ga|ka)$/.test(m.rest) && s !== 'on') || /^(koshi|huzuri)/.test(toks[m.j]?.f ?? ''))) continue;
        if (m.t.tag === 'uni' && (r.case(m) === 'to' && s !== 'over' && s !== 'on' || r.within(m, 'student').length && !s)) continue;
        const half = /^(tugalanmagan|chala|nezakonchen\w*|neokonchen\w*|nepoln\w*|inkomplete)$/.test(toks[m.i - 1]?.f ?? '');
        if (half) { if (!skip(m)) unsure(m, m); continue; }
        // «У меня универ в Ташкенте»: having one is no diploma of it.
        const paper = r.within(m, 'diploma')[0];
        const has = m.t.tag === 'higher' ? !s || s === 'over' : (s === 'over' && (v!.t.act === 'finish' || !!paper)) || (!s && !!paper);
        if (has) { if (!skip(m, [{ at: 'uni.finished', value: true }])) uni.push({ degree: '', finished: true, from: paper ? r.piece(m, paper, v) : from, m, v }); }
        else if (s === 'on') { if (!skip(m, [{ at: 'uni.finished', value: false }])) uni.push({ degree: '', finished: false, from, m, v }); }
        else if (s === 'open' && !skip(m)) unsure(m, v);
      }
    }

    const classes: Mark[] = [];
    for (const m of r.all('school', 'class')) {
      const v = r.of(m);
      const s = stands(v);
      const pupil = r.within(m, 'pupil')[0];
      let kind: School['kind'] = m.t.tag === 'school' ? m.t.kind : '';
      let years: number | undefined;
      if (m.t.tag === 'class') {
        const n = r.num(m.i - 1);
        if (n === null || n < 5 || n > 12) continue;
        r.used.add(m.i - 1);
        // Nine classes are not the whole of school.
        if (n < 10 && s === 'over') { if (!skip(m)) unsure(m, v); continue; }
        years = s === 'over' ? n : undefined;
        if (s === null && !pupil && !/(man|da|daman)$/.test(m.rest)) { if (!skip(m)) classes.push(m); continue; }
      }
      const at = m.t.tag === 'class' ? m.i - 1 : m.i;
      const student = r.beside(m, 'student')[0];
      const paper = /^(atestat|shahodatnoma)/.test(toks[m.i].f) || r.within(m, 'diploma').length > 0;
      const from = r.piece(at, m, pupil ?? (s && s !== 'wish' ? v : null));
      // An English «college» may be a university.
      if (kind === 'college' && /^kolege$/.test(toks[m.i].f)) { if (s === 'over' || s === 'on') { if (!skip(m)) unsure(m, v, 'which_degree', [{ at: 'school.finished', value: s === 'over' }, { at: 'uni.finished', value: s === 'over' }]); } continue; }
      const leaves = pupil && /^(bitiruvchi|vipuskni)/.test(toks[pupil.i].f);
      const state = leaves ? undefined : s === 'over' && (v!.t.act === 'finish' || paper) ? true : s === 'on' || pupil || (student && !s) || (m.t.tag === 'class' && !s) ? false : undefined;
      if (state !== undefined) { if (!skip(m, [{ at: 'school.finished', value: state }])) school.push({ kind, finished: state, from, m, v, ...(years ? { years } : {}) }); }
      else if ((s === 'open' || leaves) && !skip(m)) unsure(m, v ?? pupil);
    }
    if (!school.length) for (const m of r.all('pupil')) if (/^(okuvchi|shkolni|uchenik|uchenits|pupil)/.test(toks[m.i].f) && !r.of(m) && !r.others(m.i)) school.push({ kind: '', finished: false, from: r.piece(m), m, v: null });

    if (!school.length && classes.length) unsure(classes[0], classes[0]);

    if (school.length) {
      const states = new Set(school.map((x) => x.finished));
      const kinds = [...new Set(school.map((x) => x.kind).filter((x) => x !== ''))];
      // Out of one and at the next: the last one is what counts.
      const last = states.size > 1 && kinds.length > 1 ? school.find((x) => !x.finished)! : null;
      if (states.size > 1 && !last) ask('education', 'finished', school[1].from, { options: [{ at: 'school.finished', value: true }, { at: 'school.finished', value: false }] });
      else {
        const one = last ?? school[0];
        say({ at: 'school.finished', value: one.finished! }, one.from);
        const kind = last ? last.kind : kinds.length === 1 ? kinds[0] : '';
        if (kind) say({ at: 'school.kind', value: kind }, (school.find((x) => x.kind === kind) ?? one).from);
      }
      const years = school.find((x) => x.years);
      if (years) say({ at: 'school.years', value: years.years! }, years.from);
    }

    // The highest degree is the one that counts; a university without a word about the degree goes with it.
    const named = uni.filter((x) => x.degree).sort((a, b) => ORDER_OF[b.degree as 'bachelor'] - ORDER_OF[a.degree as 'bachelor'] || Number(b.finished) - Number(a.finished));
    const plain = uni.filter((x) => !x.degree);
    let top = named[0];
    if (top && named.some((x) => x.degree === top.degree && x.finished !== top.finished)) {
      ask('education', 'finished', top.from, { options: [{ at: 'uni.finished', value: true }, { at: 'uni.finished', value: false }] });
      say({ at: 'uni.degree', value: top.degree as 'bachelor' }, top.from);
    } else if (top) {
      say({ at: 'uni.degree', value: top.degree as 'bachelor' }, top.from);
      say({ at: 'uni.finished', value: top.finished! }, top.from);
    } else if (plain.length) {
      top = plain[0];
      const both = new Set(plain.map((x) => x.finished)).size > 1;
      if (both) {
        // Done with one and at another again: the first degree is there, the second one is not told.
        ask('education', 'which_degree', plain.find((x) => !x.finished)!.from, { options: [{ at: 'uni.degree', value: 'bachelor' }, { at: 'uni.degree', value: 'master' }] });
        top = plain.find((x) => x.finished)!;
      }
      say({ at: 'uni.finished', value: top.finished! }, top.from);
      // Whoever has finished a university has a bachelor's at the least. At one, it may be either.
      if (top.finished) say({ at: 'uni.degree', value: 'bachelor' }, top.from, true);
      else ask('education', 'which_degree', top.from, { options: [{ at: 'uni.degree', value: 'bachelor' }, { at: 'uni.degree', value: 'master' }] });
    }
    if (top && !school.length) say({ at: 'school.finished', value: true }, top.from, true);

    // «Bitirganman»: something is over, but what?
    const done = r.verbs.find((v) => v.t.act === 'finish' && v.t.tense === 'past' && !v.t.open && !r.others(v.i));
    if (done && !uni.length && !school.length && !r.all('uni', 'higher', 'level', 'school', 'class', 'course').length) unsure(done, done, 'which_degree', [{ at: 'school.finished', value: true }, { at: 'uni.finished', value: true }]);

    // The year it ended, or will end.
    const said = [...uni.map((x) => ({ ...x, side: 'uni' as const })), ...school.map((x) => ({ ...x, side: 'school' as const, degree: '' as const }))];
    for (const y of yearsIn()) {
      const v = r.of(y.m);
      if (!v || v.t.act !== 'finish' || v.t.tense === 'no' || r.others(y.m.i)) continue;
      const mine = said.filter((x) => x.v && x.v.i === v.i);
      const sides = new Set((mine.length ? mine : said).map((x) => x.side));
      const from = r.piece(y.m, v);
      // Finished in a year still to come, or still finishing in one that is over.
      const wrong = v.t.tense === 'past' ? y.year > year : y.year < year;
      r.used.add(y.m.i);
      if (sides.size !== 1 || wrong) { ask('end_year', wrong ? 'year' : 'which_school', from, { year: y.year }); continue; }
      const only = [...sides][0];
      // Of two degrees the year belongs to the one its verb speaks of.
      if (only === 'uni' && mine.length && top && !mine.some((x) => x.degree === top.degree || !x.degree)) continue;
      say({ at: `${only}.end_year`, value: y.year }, from);
    }
    // What was studied there.
    for (const m of r.all('field')) {
      const v = r.of(m);
      if (r.others(m.i)) continue;
      const theirs = v && uni.some((x) => x.v?.i === v.i) && ((v.t.act === 'finish' && v.t.tense !== 'no') || (v.t.act === 'study' && v.t.tense === 'pres'));
      const named = (!v || v.t.act === 'have') && uni.some((x) => r.within(m, 'level', 'uni', 'higher').some((y) => y.i === x.m.i));
      // «Universitetni bitirdim iqtisod fakultetini»: added when the sentence was over.
      const added = !v && uni.some((x) => x.v?.t.post && x.v.t.act === 'finish' && m.i - x.v.j <= 1 && m.i >= x.v.j);
      if (!theirs && !named && !added) continue;
      majors.add(m.i);
      const p = r.piece(m);
      say({ at: 'uni.major', value: p.text }, p);
    }
    return { school: school.length > 0, uni: uni.length > 0 };
  }

  /** Years as numbers, and «last year», «2 years ago». */
  function yearsIn(): { year: number; m: Mark }[] {
    const out: { year: number; m: Mark }[] = [];
    for (const [i, t] of toks.entries()) if (t.num !== null && !r.used.has(i) && Number.isInteger(t.num) && t.num >= 1970 && t.num <= year + 8 && !['money', 'month', 'scale'].includes(r.tagAt(i + 1) ?? '')) out.push({ year: t.num, m: { i, j: r.tagAt(i + 1) === 'year' ? i + 2 : i + 1, rest: '', t: { tag: 'year' } } });
    for (const m of r.all('last_year', 'this_year', 'next_year')) out.push({ year: year + { last_year: -1, this_year: 0, next_year: 1 }[m.t.tag], m });
    for (const m of r.all('ago')) {
      const n = r.num(m.i - 2);
      if (r.tagAt(m.i - 1) === 'year' && n !== null && Number.isInteger(n) && n < 50) out.push({ year: year - n, m: { ...m, i: m.i - 2 } });
    }
    return out;
  }

  // --- averages ---

  function grades() {
    // «Attestatim 4.7», «диплом 3.8»: the average without the word for it.
    // «Диплом бакалавра 4.2» too.
    const behind = (x: Mark) => (r.tagAt(x.j) === 'level' ? x.j + 1 : x.j);
    // «Диплом 2 степени», «diplom 2 ta», «аттестат 3 четверки» are none; a whole number only with its scale or by itself.
    const average = (k: number) => {
      const next = toks[k + 1]?.seg === toks[k].seg ? toks[k + 1].f : '';
      return !/^(ta|stepen|daraj|chetver|pyater|troy|troe|yil)/.test(next) && (!next || !Number.isInteger(toks[k].num) || toks[k].num! > 20 || next === '/' || r.tagAt(k + 1) === 'scale');
    };
    const bare = r.all('school', 'diploma').filter((x) => (x.t.tag === 'diploma' || /^atestat/.test(toks[x.i].f)) && r.num(behind(x)) !== null && r.seg(behind(x)) === r.seg(x.i) && toks[behind(x)].num! >= 2 && average(behind(x)) && !r.within(x, 'grade').length);
    for (const m of [...r.all('grade'), ...bare]) {
      if (r.within(m, 'grant', 'test').some((x) => x.j <= m.i && m.i - x.j <= 2)) continue;
      const [a, b] = r.clause(m.i);
      const inside = [...Array(b - a).keys()].map((k) => k + a);
      const i = inside.filter((k) => k >= m.j && k - m.j <= 6).concat(inside.filter((k) => k < m.i && m.i - k <= 3).reverse()).find((k) => r.num(k) !== null && toks[k].num! <= 100 && !['year', 'class', 'course', 'age', 'money', 'steps'].includes(r.tagAt(k + 1) ?? ''));
      if (i === undefined) continue;
      r.used.add(i);
      let grade = toks[i].num!;
      const v = r.of(m);
      if (v && (v.t.tense === 'want' || v.t.act === 'need')) continue;
      // «3.8/4.5», «4.8 из 5», «4.5 dan 3.8», «5 ballik», «85%».
      let scale: Scale | null = null;
      let to = i;
      const known = (n: number | null) => SCALE_ORDER.find((s) => Number(s) === n) ?? null;
      const link = toks[i + 1];
      const far = r.tagAt(i + 1) === 'scale' && toks[i + 2]?.f === 'of' ? i + 3 : r.marks.find((x) => x.i === i + 1 && x.t.tag === 'scale')?.j ?? i + 2;
      if (link && ['%', 'foiz', 'protsentov', 'protsent', 'protsenta', 'persent'].includes(link.f)) [scale, to] = ['100', i + 1];
      else if (link && (link.f === '/' || r.tagAt(i + 1) === 'scale') && toks[far]?.num != null && toks[far].sent === toks[i].sent) {
        const [x, y] = [grade, toks[far].num!];
        // In Uzbek the scale may come first: «4.5 dan 3.8».
        if (link.f === 'dan' && x > y) [grade, scale] = [y, known(x)]; else scale = known(y);
        r.used.add(far);
        to = far;
      } else if (/^(dan|iz)$/.test(toks[i - 1]?.f ?? '') && toks[i - 2]?.num != null && toks[i - 2].num! >= grade) {
        scale = known(toks[i - 2].num);
        to = i - 2;
      } else {
        const named = inside.find((k) => k !== i && toks[k].num !== null && r.tagAt(k + 1) === 'scale' && (k === i + 1 || !/^(dan|iz)$/.test(toks[k + 1].f)));
        if (named !== undefined) { scale = known(toks[named].num); to = named + 1; r.used.add(named); }
      }
      // Above 20 there is one scale only.
      if (!scale && grade > 20) scale = '100';
      const from = r.piece(m, i, to);
      if (ofOther(m, 'grade')) continue;
      if (scale && (grade < SCALES[scale].min || grade > SCALES[scale].max)) { ask('grade', 'scale', from, { grade }); continue; }
      const edu = m.t.tag === 'school' ? m : [...r.within(m, 'uni', 'higher', 'school', 'level', 'diploma'), ...r.beside(m, 'uni', 'higher', 'school', 'level', 'diploma')].filter((x) => r.of(x)?.t.tense !== 'want' && r.case(x) !== 'to')[0];
      const at = edu ? (edu.t.tag === 'school' ? 'school' : 'uni') : side.uni !== side.school ? (side.uni ? 'uni' : 'school') : null;
      const fact = (where: 'school' | 'uni', s: Scale): Fact => ({ at: `${where}.grade`, value: { grade, scale: s } });
      if (!at) ask('grade', 'which_school', from, { grade, options: scale ? [fact('school', scale), fact('uni', scale)] : [] });
      else if (!scale) ask('grade', 'scale', from, { grade, options: SCALE_ORDER.filter((s) => grade >= SCALES[s].min && grade <= SCALES[s].max && Number(s) <= 10).map((s) => fact(at, s)) });
      else say(fact(at, scale), from);
    }
  }

  // --- what they want ---

  function goals() {
    const wants = (v: VerbMark | null) => !!v && ((v.t.tense === 'want' && v.t.act !== 'finish') || (v.t.act === 'prepare' && v.t.tense === 'pres'));
    /** «Koreyaga IELTS kerak emas»: the exam is not needed there, and Korea is still wanted. */
    const elsewhere = (m: Mark, v: VerbMark | null) => m.t.tag === 'country' && v?.t.act === 'need' && v.t.tense === 'no'
      && (r.marks.some((x) => x.i >= m.j && x.j <= v.i && ['test', 'cert', 'lang', 'visa', 'money', 'grant', 'bank', 'budget', 'diploma', 'grade', 'school'].includes(x.t.tag)) || toks.slice(m.j, v.i).some((t) => /^(pul|deneg|dengi|hujat|dokument)/.test(t.f)));
    const refuses = (m: Mark, v: VerbMark | null) => v?.t.tense === 'nowant' || ((v?.t.act === 'want' || v?.t.act === 'need') && v.t.tense === 'no' && !elsewhere(m, v)) || r.tagAt(m.j) === 'not' && !/^(tashkari)/.test(toks[m.j].f) || (r.tagAt(m.i - 1) === 'not' && /^(krome|eksept)/.test(toks[m.i - 1].f) && r.seg(m.i - 1) === r.seg(m.i)) || /^tashkari/.test(toks[m.j]?.f ?? '') || (/^(ne|not)$/.test(toks[m.i - 1]?.f ?? '') || (/^(v|to|in)$/.test(toks[m.i - 1]?.f ?? '') && /^(ne|not)$/.test(toks[m.i - 2]?.f ?? '')));
    /** Is it the wish itself, said without a verb: «Magistr, Koreya, IT»? */
    const bare = (m: Mark, v: VerbMark | null) => !v || ((v.t.act === 'have' || v.t.act === 'lack') && KIND[m.t.tag] !== 'edu' && r.beside(m, 'test', 'cert').length > 0);

    const levelsWanted: { level: Level; from: Piece }[] = [];
    const unclear: { m: Mark; level: Level }[] = [];
    const collegeWanted = r.all('school').filter((m) => m.t.kind === 'college').map((m) => ({ ...m, t: { tag: 'level' as const, level: 'college' as const } }));
    for (const m of [...r.all('level'), ...collegeWanted].sort((a, b) => a.i - b.i)) {
      const real = r.marks.find((x) => x.i === m.i)!;
      const v = r.wish(real);
      if (r.case(real) === 'from' || r.tagAt(m.i - 1) === 'after' || refuses(real, v)) continue;
      if (degrees.has(m.i)) continue;
      const fact: Fact = { at: 'goals.level', value: m.t.level };
      if (wants(v) || (!v && r.case(real) === 'to')) { if (!ofOther(real, 'level', [fact])) levelsWanted.push({ level: m.t.level, from: r.piece(real) }); }
      else if ((!v || (v.t.act === 'have' && r.within(real, 'diploma').length)) && m.t.level !== 'college' && !r.others(m.i)) unclear.push({ m: real, level: m.t.level });
    }
    // «Koreyaga perevod qilmoqchiman», «хочу перевестись»: the bachelor's goes on there. A word for it beside no wish, or with papers to translate, is none.
    /** «Perevod qilmoqchi emasman», «не хочу переводом», «not transfer»: the opposite. */
    const stays = (m: Mark) => {
      const v = r.of(m);
      const part = (k: number) => (toks[k]?.seg === toks[m.i].seg ? toks[k].f : '');
      return v?.t.tense === 'nowant' || v?.t.tense === 'no' || [1, 2].some((n) => /^(ne|not|dont|no|bez|vithout)$/.test(part(m.i - n)) && (n === 1 || /^(to|v|na|po|a)$/.test(part(m.i - 1))))
        || [0, 1, 2, 3].some((n) => /^emas/.test(part(m.j + n)) || /ma(yman|sman|ganman|dim)$/.test(part(m.j + n)));
    };
    const move = r.all('transfer').find((m) => !r.others(m.i) && !stays(m) && !r.within(m, 'diploma', 'cert', 'school', 'bank').length && !/(pul|deneg|dengi|mablag|money|hujat|dokument)/.test(toks.filter((t) => t.seg === toks[m.i].seg).map((t) => t.f).join(' '))
      && (r.beside(m, 'country', 'uni').length > 0 || r.all('student', 'course', 'uni').length > 0)
      && (/(mokchi|perevojus|perevedus)/.test(toks[m.i].f) || toks.some((t) => t.seg === toks[m.i].seg && /(mokchi|^hochu|^hotel|^vant|^like|^hohla|^planir|^plan|^nameren|^(kil|ot).*(sam|sak)$)/.test(t.f))));
    if (move && !found.some((x) => x.at === 'uni.degree' && x.value !== 'bachelor') && !levelsWanted.some((x) => x.level !== 'bachelor')) { say({ at: 'goals.level', value: 'bachelor', transfer: true }, r.piece(move)); levelsWanted.length = unclear.length = 0; }
    const level = new Set(levelsWanted.map((x) => x.level));
    if (level.size === 1) say({ at: 'goals.level', value: levelsWanted[0].level }, levelsWanted[0].from);
    else if (level.size > 1) ask('level', 'two', r.piece(...levelsWanted.map((x) => toks.findIndex((t) => t.start === x.from.start))), { options: [...level].map((value) => ({ at: 'goals.level' as const, value })) });
    else if (new Set(unclear.map((x) => x.level)).size > 1) ask('level', 'two', r.piece(...unclear.map((x) => x.m)), { options: [...new Set(unclear.map((x) => x.level))].map((value) => ({ at: 'goals.level' as const, value })) });
    else for (const { m, level: l } of unclear) {
      const degree = l === 'bachelor' || l === 'master' ? l : null;
      // The degree below is there already, or one cannot have «had» it: then it is the wish.
      const has = found.find((x) => x.at === 'uni.degree')?.value;
      if (l === 'language' || l === 'foundation' || (l === 'master' && has === 'bachelor') || (l === 'phd' && has)) ask('level', 'sure', r.piece(m), { options: [{ at: 'goals.level', value: l }] });
      else ask('level', 'have_or_want', r.piece(m), { options: [{ at: 'goals.level', value: l }, ...(degree ? [{ at: 'uni.degree' as const, value: degree as 'bachelor' }] : [])] });
    }

    const denied = (c: Mark, m: Mark = c) => {
      const [a, b] = [Math.min(c.i, m.i), Math.max(c.j, m.j)];
      return /^(ne|not|nikogda)$/.test(toks[a - 1]?.f ?? '') || (/^(a|an|yavlyayus)$/.test(toks[a - 1]?.f ?? '') && /^(ne|not)$/.test(toks[a - 2]?.f ?? '')) || /^(emas|bolmagan)/.test(toks[b]?.f ?? '') || /^(ne|not)$/.test(toks[c.i - 1]?.f ?? '');
    };
    /** «Uzbek citizen», «узбекский паспорт», «o'zbek pasportim»: a country said by its people. */
    const people = (c: Mark) => [toks[c.i - 1], toks[c.j]].map((t) => (t && t.seg === toks[c.i].seg ? PEOPLE.find(([, word]) => word.test(t.f))?.[0] : undefined)).find(Boolean);
    const isPassport = (c: Mark) => /^pasport/.test(toks[c.i].f);
    /** «Koreya fuqarosiga uylanganman», «замуж за гражданина Кореи», «Koreya fuqarosi bo'lgan ammam»: that is somebody else. */
    const ofSpouse = (c: Mark) => {
      const f = toks[c.j - 1].f;
      if (isPassport(c) || /man$/.test(f) || /(lig|lik|stv|ship)/.test(f)) return false;
      const part = (k: number) => (toks[k]?.seg === toks[c.i].seg ? toks[k].f : '');
      const near = [part(c.i - 1), part(c.i - 2)];
      if (/^bilan/.test(part(c.j)) || /^(za|s|so|vith)$/.test(near[0]) || (near[0] === 'na' && /^jenat/.test(near[1])) || (/^(a|an)$/.test(near[0]) && /^(to|vith|mary|marying)$/.test(near[1])) || /^(mary|marying)$/.test(near[0])) return true;
      if (/^(turmush|uylan|nikoh|oila)/.test(part(c.j)) && /ga$/.test(f)) return true;
      const k = /^(bolgan|bulgan)$/.test(part(c.j)) ? c.j + 1 : c.j;
      return r.tagAt(k) === 'other' && !!part(k);
    };
    /**
     * Whose passport it is: «O'zbekiston pasporti», «паспорт Узбекистана». «Passport tayyor Koreyaga ketmoqchiman» names where
     * they want to go, and «Koreya pasporti kuchli ekan» only talks about one.
     */
    const issues = (m: Mark, c: Mark) => {
      const v = r.of(m);
      if (r.case(m) === 'to' && !(toks[m.i - 1]?.f === 'v' && !isPassport(c))) return false;
      if (!isPassport(c)) return true;
      const between = toks.slice(Math.min(m.j, c.j), Math.max(m.i, c.i));
      if (r.case(m) === 'in' || between.length > 1 || /^(kuchli|zor|yahshi|ekan|kerak|silniy|strong)/.test(toks[Math.max(m.j, c.j)]?.f ?? '')) return false;
      return !(m.i < c.i && !/i|m/.test(c.rest) && toks[c.j - 1].f === 'pasport' && wants(v) && new Set(r.all('country').map((x) => x.t.country)).size === 1);
    };
    for (const c of r.all('citizen')) {
      const country = people(c);
      if (!country || denied(c) || ofSpouse(c) || r.of(c)?.t.act === 'lack') continue;
      const fact: Fact = { at: 'extra.citizenship', value: country };
      if (!ofOther(c, 'citizenship', [fact])) say(fact, r.piece(c));
    }
    /** «Хочу стать гражданином Германии», «Koreya fuqaroligini olmoqchiman»: what they want to be, they are not. */
    const becoming = (c: Mark, m: Mark) => {
      const ahead = [toks[Math.min(c.i, m.i) - 1], toks[Math.min(c.i, m.i) - 2]].filter((t) => t?.sent === toks[c.i].sent).map((t) => t.f);
      const own = /(ligi|lik|stvo|ship)/.test(toks[c.i].f);
      return ahead.some((f) => /^(stat|stanu|stanovit|poluchit|priobresti|bekome|be|get|obtain)$/.test(f) || (own && /^(hochu|vant)$/.test(f)))
        || (!/man$/.test(toks[c.j - 1].f) && /^(bol|bul|ol)(mok|ish|sam|aman|gim)/.test(toks[Math.max(c.j, m.j)]?.f ?? ''));
    };
    /** Countries only named beside other things: one question for all of them. */
    const which = (m: Mark, fact: Fact) => {
      const was = asks.find((x) => x.question === 'countries' && x.why === 'sure');
      if (!was) ask('countries', 'sure', r.piece(m), { options: [fact] });
      else if (!was.options.some((x) => x.value === fact.value)) was.options.push(fact);
    };
    for (const m of r.all('country')) {
      const { country } = m.t;
      const beside = r.within(m, 'citizen').filter((c) => !people(c)).find((c) => { const near = (x: Mark) => Math.min(Math.abs(x.i - c.j), Math.abs(c.i - x.j)) + ((x.i < c.i) === /^fukaro/.test(toks[c.i].f) ? 0 : 0.5); return !r.within(m, 'country').some((x) => near(x) < near(m)); });
      if (beside && Math.abs(beside.i - m.i) <= 3 && ofSpouse(beside)) continue;
      const citizen = beside && issues(m, beside) ? beside : undefined;
      let v = r.wish(m);
      // «Koreyaga pasport chiqardim ketmoqchiman»: the passport is made, and the wish is behind it.
      if (beside && !citizen && v?.t.act === 'get' && v.t.tense === 'past') v = r.verbs.find((x) => x.i > m.i && toks[x.i].sent === toks[m.i].sent && wants(x)) ?? v;
      if (elsewhere(m, v)) v = null;
      // «Не гражданин Казахстана, а Узбекистана»: not the first, and the second only most likely.
      if (citizen && Math.abs(citizen.i - m.i) <= 3 && denied(citizen, m)) continue;
      const other = !citizen && r.all('citizen').find((x) => x.i < m.i && toks[x.i].sent === toks[m.i].sent && r.seg(m.i) - r.seg(x.i) >= 1 && r.seg(m.i) - r.seg(x.i) <= 2 && denied(x));
      if (other && !v) { if (!ofOther(m, 'citizenship', [{ at: 'extra.citizenship', value: country }])) ask('citizenship', 'sure', r.piece(m), { options: [{ at: 'extra.citizenship', value: country }] }); continue; }
      // «В Корее» and «в Корею»: without a verb only talked about.
      const kase = r.case(m) === 'to' && toks[m.i - 1]?.f === 'v' ? 'in' : r.case(m);
      if (citizen && Math.abs(citizen.i - m.i) <= 3) {
        const fact: Fact = { at: 'extra.citizenship', value: country };
        if (ofOther(m, 'citizenship', [fact])) continue;
        if (v?.t.act !== 'lack' && !refuses(m, null) && !becoming(citizen, m)) say(fact, r.piece(m, citizen));
        continue;
      }
      // «O'zbekistonlikman».
      // «Italiyalik do'stim», «koreyalik o'qituvchi» are other people.
      const [next, ahead] = [toks[m.j]?.seg === toks[m.i].seg ? toks[m.j] : undefined, r.tagAt(m.i - 1)];
      if (m.rest === 'lik' && next && ahead !== 'me' && !/man$/.test(next.f)) continue;
      if (/^lik(man)?$/.test(m.rest) && !r.others(m.i)) { ask('citizenship', 'sure', r.piece(m), { options: [{ at: 'extra.citizenship', value: country }] }); continue; }
      // Sent back or come back from there: no word about a passport.
      if (kase === 'from' && toks.some((t) => t.seg === toks[m.i].seg && /^(deport|kayt|haydal|chikaril|vernul|vozvra|return|vidvor|vislal|back|expel)/.test(t.f))) continue;
      if (kase === 'from') { if (!r.others(m.i) && !(v && ['finish', 'get', 'study'].includes(v.t.act) && !/danman$/.test(toks[m.j - 1].f))) ask('citizenship', 'sure', r.piece(m), { options: [{ at: 'extra.citizenship', value: country }] }); continue; }
      if (country === 'UZ' || refuses(m, v)) continue;
      const fact: Fact = { at: 'goals.countries', value: country };
      // A country alone in a longer sentence is only talked about: «Koreyada ob-havo qanday».
      const talk = bare(m, v) && kase !== 'to' && toks.filter((t) => t.sent === toks[m.i].sent).length > 3 && !r.marks.some((x) => x !== m && KIND[x.t.tag] && toks[x.i].sent === toks[m.i].sent);
      if (talk) { if (r.marks.some((x) => x.t.tag !== 'country' && KIND[x.t.tag])) which(m, fact); continue; }
      // «Sinfdoshim aytishicha Italiyada kontrakt arzon»: talked about, and perhaps the wish.
      if (!wants(r.of(m)) && r.beside(m, 'other').some((x) => x.i < m.i && SAYS.test(toks[x.j]?.f ?? ''))) { which(m, fact); continue; }
      if (wants(v) || bare(m, v) || (v?.t.act === 'need' && v.t.tense !== 'no')) { if (!ofOther(m, 'countries', [fact])) say(fact, r.piece(m)); }
      else if (v && ((v.t.act === 'study' && v.t.tense === 'pres' && /iyman$/.test(toks[v.j - 1].f)) || (v.t.act === 'finish' && r.case(m) === 'to') || (v.t.act === 'have' && kase === 'to'))) { if (!r.others(m.i)) which(m, fact); }
      else if (v && !kase && ['finish', 'have', 'lack', 'get'].includes(v.t.act) && !r.others(m.i)) which(m, fact);
    }
    this_parents: {
      const own = found.find((x) => x.at === 'extra.citizenship')?.value;
      if (!own) break this_parents;
      // «Ota-onam ham», «родители тоже граждане Узбекистана»: both of them, and of the same country.
      const words: Mark[] = toks.flatMap((t, i): Mark[] => (/^(roditel|parent)/.test(t.f) || /^otaona/.test(t.f) ? [{ i, j: i + 1, rest: '', t: { tag: 'other' } }] : t.f === 'ota' && /^ona/.test(toks[i + 1]?.f ?? '') ? [{ i, j: i + 2, rest: '', t: { tag: 'other' } }] : []));
      for (const m of words) {
        const [a, b] = [toks[m.i].seg, m.i];
        const same = r.all('citizen').find((c) => toks[c.i].seg === a && c.i > b && !denied(c) && (people(c) === own || r.all('country').some((x) => x.t.country === own && toks[x.i].seg === a && x.i > b && !denied(c, x))));
        const too = toks.slice(m.j, m.j + 3).some((t) => t.seg === a && /^(ham|tozhe|toje|takzhe|takje|also|too?|shunday)$/.test(t.f))
          && toks.filter((t, i) => t.seg === a && i >= m.j).length <= 2
          && r.all('citizen').some((c) => c.i < b && toks[c.i].sent === toks[b].sent && a - toks[c.i].seg <= 1);
        if (same || too) { say({ at: 'extra.parents', value: 'same' }, r.piece(m, same));
          // Whose citizenship that was is no question then.
          for (let k = asks.length - 1; k >= 0; k--) if (asks[k].question === 'citizenship' && asks[k].why === 'whose' && asks[k].options.every((x) => x.value === own)) asks.splice(k, 1);
          break;
        }
      }
    }
    for (const m of r.all('any')) {
      const near = [...toks.slice(Math.max(0, m.i - 4), m.i), ...toks.slice(m.j, m.j + 4)].filter((t) => t.sent === toks[m.i].sent).map((t) => t.f).join(' ') + toks.slice(m.i, m.j).map((t) => t.f).join(' ');
      if (/davlat|mamlakat|stran|kountr|anyvher/.test(near) && !found.some((x) => x.at === 'goals.countries')) say({ at: 'extra.unsure', value: 'countries' }, r.piece(m));
    }

    for (const m of r.all('field')) {
      const v = r.wish(m);
      if (refuses(m, v) || r.others(m.i)) continue;
      // «Dasturchi bo'lib ishlayman» is a job.
      if (majors.has(m.i) || r.within(m, 'experience').length || r.tagAt(m.i - 1) === 'diploma' || /man$/.test(m.rest) || /^(bolib|bulib)$/.test(toks[m.j]?.f ?? '') || v?.t.act === 'work') continue;
      const fact: Fact = { at: 'goals.fields', value: m.t.field };
      if (wants(v)) say(fact, r.piece(m));
      else if (!v) { if (r.beside(m, 'country', 'level').length || r.toks.length <= 6 || r.all('level', 'country').some((x) => toks[x.i].sent === toks[m.i].sent)) ask('fields', 'have_or_want', r.piece(m), { options: [fact] }); }
    }

    for (const m of r.all('lang')) {
      const v = r.of(m);
      if (!v || r.others(m.i) || r.within(m, 'cert', 'test').length) continue;
      const by = /(da|cha)$/.test(toks[m.j - 1].f) || /^(na|in)$/.test(toks[m.i - 1]?.f ?? '');
      if (!by) continue;
      // «Til kursida» is about the language, not in it.
      if (v.t.act === 'study' || v.t.act === 'enter' || v.t.act === 'finish') {
        if (v.t.tense === 'want') say({ at: 'goals.teach', value: m.t.lang }, r.piece(m));
        else if (v.t.tense === 'past' || v.t.tense === 'pres') {
          const atSchool = r.within(m, 'school', 'class').length > 0;
          // It asks for the last studies: school does not count any more for somebody with a university.
          if (!(atSchool && found.some((x) => x.at === 'uni.finished'))) say({ at: 'extra.studied_in', value: m.t.lang }, r.piece(m, v));
        }
      }
    }

    for (const m of r.all('grant')) {
      if (r.others(m.i)) continue;
      const v = r.of(m);
      const only = r.within(m, 'only')[0] ?? (toks[m.i - 1]?.f === '%' && toks[m.i - 2]?.num === 100 ? { i: m.i - 2, j: m.i, rest: '', t: { tag: 'only' as const } } : undefined);
      const nice = r.within(m, 'nice')[0];
      const no = v && (v.t.tense === 'nowant' || (v.t.act === 'need' && v.t.tense === 'no'));
      const never = v?.t.act === 'lack' && r.verbs.find((x) => x.i > m.i && x.i - m.j <= 3 && x.t.tense === 'no' && r.seg(x.i) === r.seg(m.i));
      if (nice) say({ at: 'extra.grant', value: 'nice' }, r.piece(m, nice));
      else if (no) say({ at: 'extra.grant', value: 'no' }, r.piece(m, v));
      else if (never && !v!.t.post) say({ at: 'extra.grant', value: 'must' }, r.piece(v, m, never));
      else if (/^siz/.test(m.rest) && v?.t.tense === 'no') say({ at: 'extra.grant', value: 'must' }, r.piece(m, v));
      else if (/^siz/.test(m.rest) || v?.t.act === 'lack') continue;
      else if (only && Math.abs(only.i - m.i) <= 3) say({ at: 'extra.grant', value: 'must' }, r.piece(only, m));
      else if (!v || v.t.tense === 'want') ask('grant', 'sure', r.piece(m, v && Math.abs(v.i - m.i) <= 4 ? v : null), { options: [{ at: 'extra.grant', value: 'must' }, { at: 'extra.grant', value: 'nice' }] });
    }

    // When: a month with its year is a start; a season or a year alone is asked again.
    for (const y of yearsIn()) {
      const v = r.of(y.m);
      if (v && v.t.act === 'finish') continue;
      if (v && v.t.tense !== 'want') continue;
      if (r.within(y.m, 'born', 'test', 'cert').length || r.others(y.m.i)) continue;
      const month = r.within(y.m, 'month', 'season')[0] as (Mark & { t: { tag: 'month' | 'season'; month: number } }) | undefined;
      if (!v && !month) continue;
      if (y.year < year) continue;
      const value = month ? `${y.year}-${String(month.t.month).padStart(2, '0')}` : '';
      if (value && value < today.slice(0, 7)) continue;
      const from = r.piece(y.m, month);
      if (month?.t.tag === 'month') say({ at: 'goals.term', value }, from);
      else ask('term', 'month', from, { year: y.year, options: value ? [{ at: 'goals.term', value }] : [] });
    }
  }

  // --- the end: one answer to each question ---

  function finish(): Told {
    const many = new Set<Fact['at']>(['certs', 'goals.countries', 'goals.fields', 'goals.teach', 'extra.levels', 'extra.unsure']);
    const question: Partial<Record<Fact['at'], Question>> = {
      'school.grade': 'grade', 'uni.grade': 'grade', 'school.end_year': 'end_year', 'uni.end_year': 'end_year', 'goals.budget': 'budget', 'extra.savings': 'savings', 'extra.work_years': 'work', 'extra.gap_years': 'gap', 'goals.term': 'term',
      'extra.citizenship': 'citizenship', 'extra.grant': 'grant', 'extra.studied_in': 'studied_in', 'extra.parents': 'parents', 'person.birth_date': 'birth', 'goals.level': 'level',
    };
    // Two different answers where there is room for one: neither is taken.
    for (const at of new Set(found.map((x) => x.at))) {
      const same = found.filter((x) => x.at === at);
      if (same.length < 2 || many.has(at)) continue;
      const q = question[at];
      for (const x of same) found.splice(found.indexOf(x), 1);
      if (q) ask(q, 'two', same[1].from, { options: same.map(({ from: _, implied: __, ...fact }) => fact as Fact) });
      else if (at === 'uni.major') found.push(same[0]);
    }
    const levelsSaid = found.filter((x) => x.at === 'extra.levels');
    for (const x of levelsSaid) {
      const same = levelsSaid.filter((y) => y.value.lang === x.value.lang);
      if (same.length > 1 && found.includes(x)) { for (const y of same) found.splice(found.indexOf(y), 1); ask('levels', 'two', x.from, { lang: x.value.lang, options: same.map((y) => ({ at: y.at, value: y.value })) }); }
    }
    if (found.some((x) => x.at === 'no_certs') && found.some((x) => x.at === 'certs')) found.splice(found.findIndex((x) => x.at === 'no_certs'), 1);
    const known = new Set(found.map((x) => question[x.at]).filter(Boolean));
    const has = (at: Fact['at']) => found.some((x) => x.at === at);
    const open = asks.filter((a) => {
      // «IELTS ustoziman, IELTS 8 bor»: the score is told.
      if (a.why === 'score' && found.some((x) => x.at === 'certs' && x.value.test === a.test)) return false;
      if (a.why === 'two' || a.why === 'whose') return true;
      if (a.question === 'level' || a.question === 'citizenship' || a.question === 'grant' || a.question === 'term' || a.question === 'birth') return !known.has(a.question);
      if (a.question === 'savings' && a.options.length === 2) return !(known.has('savings') && known.has('budget'));
      if (a.question === 'countries') a.options = a.options.filter((o) => !found.some((x) => x.at === o.at && x.value === o.value));
      if (a.question === 'countries') return a.options.length > 0;
      if (a.question === 'fields') return !found.some((x) => x.at === 'goals.fields' && a.options.some((o) => o.value === x.value));
      if (a.question === 'education' && a.why === 'which_degree') return !(has('uni.degree') && !found.find((x) => x.at === 'uni.degree')!.implied);
      if (a.question === 'levels') return !found.some((x) => x.at === 'extra.levels' && x.value.lang === a.lang) && !found.some((x) => x.at === 'certs' && TESTS[x.value.test].lang === a.lang);
      return true;
    });
    return { found: found.sort((a, b) => a.from.start - b.from.start), asks: open, without };
  }
}

/** The part of a profile these answers fill, for `cleanProfile`. Without an answer it stays as `base` has it; later answers win. */
export function withFacts(facts: readonly Fact[], base: Profile): Profile {
  const patch: Record<string, Record<string, unknown>> = {};
  const put = (part: string, key: string, value: unknown) => void ((patch[part] ??= {})[key] = value);
  const certs = [...base.certs];
  let none: boolean | null = null;
  const lists = { countries: [...base.goals.countries], fields: [...base.goals.fields], teach: [...base.goals.teach] } as Record<string, string[]>;
  const levels = { ...base.extra.levels };
  let unsure = [...base.extra.unsure];
  for (const x of facts) {
    const [part, key] = x.at.split('.');
    if (x.at === 'certs') {
      const at = certs.findIndex((c) => c.test === x.value.test);
      // The same result told again keeps the day and the number that were typed before.
      const was = at >= 0 && certs[at].score === x.value.score ? certs[at] : null;
      const cert = was ? { ...was, ...(x.value.sections ? { sections: x.value.sections } : {}), date: x.value.date || was.date, ...(x.value.when ? { when: x.value.when } : {}) } : x.value;
      if (at >= 0) certs[at] = cert; else certs.push(cert);
    } else if (x.at === 'no_certs') none = true;
    else if (x.at === 'school.grade' || x.at === 'uni.grade') { put(part, 'grade', x.value.grade); put(part, 'scale', x.value.scale); }
    else if (x.at === 'goals.countries' || x.at === 'goals.fields' || x.at === 'goals.teach') { lists[key].push(x.value); put(part, key, lists[key]); }
    else if (x.at === 'extra.levels') { levels[x.value.lang] = x.value.level; put(part, key, levels); }
    else if (x.at === 'extra.unsure') { if (!unsure.includes(x.value)) unsure.push(x.value); put(part, key, unsure); }
    else {
      put(part, key, x.value);
      if (x.at === 'goals.level') put(part, 'transfer', x.transfer === true);
    }
  }
  // The same as `tell` concludes, for an answer given by a press: a finished university is a bachelor's at the least,
  // and school lies behind whoever has been at one.
  if (patch.uni?.finished === true && !(patch.uni.degree ?? base.uni?.degree)) put('uni', 'degree', 'bachelor');
  if (patch.uni && patch.school?.finished === undefined && base.school.finished === null) put('school', 'finished', true);
  // An answer takes back the «I don't know» that stood there.
  const answered: Partial<Record<Question, boolean>> = {
    level: !!patch.goals?.level, countries: !!patch.goals?.countries, fields: !!patch.goals?.fields, term: !!patch.goals?.term, budget: patch.goals?.budget !== undefined, savings: patch.extra?.savings !== undefined, grant: !!patch.extra?.grant,
    work: patch.extra?.work_years !== undefined, gap: patch.extra?.gap_years !== undefined, citizenship: !!patch.extra?.citizenship, studied_in: !!patch.extra?.studied_in, parents: !!patch.extra?.parents, levels: !!patch.extra?.levels, birth: !!patch.person?.birth_date,
    certs: certs.length > 0 || none === true, grade: patch.school?.grade !== undefined || patch.uni?.grade !== undefined, end_year: patch.school?.end_year !== undefined || patch.uni?.end_year !== undefined, education: patch.school?.finished !== undefined || patch.uni?.finished !== undefined,
  };
  unsure = unsure.filter((q) => !answered[q]);
  put('extra', 'unsure', unsure);
  return cleanProfile({ ...patch, certs, ...(none && !certs.length ? { no_certs: true } : {}) }, base);
}
