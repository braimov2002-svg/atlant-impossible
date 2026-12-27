// Which paper is this? A guess from the words read on it, only ever shown to be confirmed: whoever holds the paper has the last word.
import type { Part } from './checklist.ts';
import { DOC_TYPES, type DocType, type TeachLang, type TestKey } from './names.ts';

export interface Kind {
  /** Empty: it could not be told. */
  type: DocType | '';
  part: Part;
  /** Of a translation: the language it is in. */
  lang: TeachLang | '';
  /** Of a language certificate: the exam; 'none': one that is not on our list. */
  about: TestKey | 'none' | '';
}
export const UNKNOWN: Kind = { type: '', part: 'main', lang: '', about: '' };

/** `diploma` and `marks` stand for the school's or the university's, which other words decide. */
type Sign = DocType | 'diploma' | 'marks';
/** What names a paper. The heading counts more than the same word further down: a CV names a diploma as well. */
const SIGNS: [Sign, number, RegExp][] = [
  ['passport', 8, /p[<«k][a-z]{3}[a-z<«]{8,}/],
  ['birth_certificate', 6, /birth certificate|certificate of birth|свидетельство о рождении|tug'ilganlik (haqida|to'g'risida)/],
  ['family_certificate', 6, /family (relation|composition)|composition of (the )?family|oila tarkibi|состав[еа]? семьи|가족관계/],
  ['criminal_record', 6, /criminal (record|conviction)|police clearance|sudlanma|судимост/],
  ['medical', 5, /medical (certificate|examination|report)|health certificate|tibbiy (ma'lumotnoma|ko'rik)|медицинск(ая справка|ое заключение)|건강진단/],
  ['recommendation', 6, /letter of recommendation|recommendation letter|reference letter|tavsiyanoma|tavsiya xati|рекомендательное письмо|추천서/],
  ['motivation', 6, /motivation(al)? letter|letter of motivation|statement of purpose|personal statement|study plan|motivatsion xat|мотивационное письмо|자기소개서|학업계획서/],
  ['cv', 7, /curriculum vitae|\bresume\b|europass|\brezyume\b|(?<!\p{L})резюме(?!\p{L})/u],
  ['sponsor_letter', 6, /sponsor(ship)? (letter|statement)|affidavit of support|letter of financial support|homiylik xati|спонсорск(ое|ий)|гарантийное письмо/],
  ['bank_statement', 5, /bank (statement|balance|reference)|(certificate|statement) of (bank )?(deposit|balance|account)|account balance|выписка (по|из) (сч[её]т|банк)|остат(ок|ке|ка) (средств )?(на|по) сч[её]т|справка из банка|hisob ?varag|잔액증명서|예금잔액/],
  ['parents_income', 5, /(income|salary) (certificate|statement)|certificate of (income|salary)|справка о (доход|заработн)|daromad(i|lar)? (haqida|to'g'risida)|ish haqi/],
  ['experience', 5, /certificate of employment|employment (certificate|record)|mehnat daftarcha|трудовая книжка|경력증명서|재직증명서/],
  ['moi', 6, /medium of instruction/],
  ['enrollment', 6, /certificate of enrol?lment|enrol?lment (certificate|verification)|student status certificate|справка об обучении|является студент|обучается (в|на)|o'qiyotgan(ligi|i)|tahsil ola(yotgan|di)|재학증명서/],
  ['marks', 6, /transcript|academic record|diploma supplement|приложение к (диплому|аттестату)|академическая справка|(diplom|attestat)(iga|ga|ning)? ilova|baholar varag|성적증명서/],
  ['diploma', 4, /\bdiplom(i|a)?\b|диплом(?!у)|\battestat\b|аттестат(?!у)|shahodatnoma|certificate of graduation|degree certificate|school leaving certificate|(bachelor|master) of (science|arts|engineering|business|laws|education|medicine)|졸업증명서|학위기/],
  ['portfolio', 3, /\bportfolio\b|портфолио/],
];
const SCHOOL = /attestat|аттестат|umumiy o'rta|(среднем|среднее) (полном |полное )?(общем|общее)|secondary (school|education)|high school|school leaving|lit[se]+y|лице[йя]|kollej|колледж|kasb-hunar|lyceum|고등학교/;
const UNI = /universit|университет|институт|institut[ie]?\b|bakalavr|magistr|бакалавр|магистр|bachelor|master of|대학교/;
/** The exam by its name in the heading, for a certificate whose numbers could not be read. */
const EXAMS: [TestKey, RegExp][] = [
  ['ielts', /\bielts\b|international english language testing/], ['toefl', /\btoefl\b/], ['topik', /\btopik\b|test of proficiency in korean|한국어능력시험/],
  ['duolingo', /duolingo english test/], ['pte', /\bpte academic\b|pearson test of english/], ['testdaf', /\btestdaf\b/], ['cefr_de', /goethe|\btelc deutsch\b/],
  ['cefr_it', /\b(cils|celi|plida)\b/], ['hsk', /\bhsk\b|hanyu shuiping/], ['jlpt', /\bjlpt\b|japanese-language proficiency/], ['sat', /\bsat (score )?report\b/],
];
/** The word alone on its line: other papers only mention a passport and its number. */
const PASSPORT = /^.{0,24}(?<!\p{L})(passport|pasport|паспорт)\W{0,3}$/imu;
const HEAD = 260;

/**
 * `tests`: the exams whose result was read on it; `upper`: the person has been to a university (null: not known),
 * which decides where a paper does not say whether it is of the school or of the university.
 */
export function kindOf(text: string, { tests = [], upper = null }: { tests?: TestKey[]; upper?: boolean | null } = {}): Kind {
  const flat = text.normalize('NFKC').toLowerCase().replace(/[`´ʻʼ‘’]/g, "'").replace(/\s+/g, ' ').trim();
  if (!flat) return UNKNOWN;
  const head = flat.slice(0, HEAD);
  let best: { sign: Sign; about?: TestKey; score: number; at: number } | undefined;
  const take = (sign: Sign, weight: number, at: number, about?: TestKey) => {
    const score = weight + (at < HEAD ? 3 : 0);
    if (!best || score > best.score || (score === best.score && at < best.at)) best = { sign, score, at, ...(about ? { about } : {}) };
  };
  for (const [sign, weight, words] of SIGNS) {
    const at = flat.search(words);
    if (at >= 0) take(sign, weight, at);
  }
  const named = EXAMS.find(([, words]) => words.test(head));
  if (PASSPORT.test(text)) take('passport', 2, 0);
  // Many papers name a result; one that begins with the exam, or says nothing else, is its certificate.
  if (named) {
    const at = head.search(named[1]);
    take('language_cert', best && best.at <= at ? 1 : 8, at, named[0]);
  }
  else if (tests.length === 1) take('language_cert', 4, HEAD, tests[0]);

  const stamp = /apostille|апостиль|\bapostil\b/.test(flat);
  if (!best || best.score < 4) return stamp ? { ...UNKNOWN, part: 'apostille' } : UNKNOWN;
  const { sign, about } = best;
  if (sign === 'language_cert') return { ...UNKNOWN, type: sign, about: about ?? '' };
  let type: DocType | '';
  if (sign === 'marks' || sign === 'diploma') {
    const [uni, school] = [UNI.test(flat), SCHOOL.test(flat)];
    // A university's paper often names the school somebody came from; the other way round it hardly happens.
    const high = school && !(uni && !SCHOOL.test(head)) ? false : uni || upper;
    if (high === null) return UNKNOWN;
    type = sign === 'marks' ? (high ? 'uni_transcript' : 'school_transcript') : high ? 'uni_diploma' : 'school_diploma';
  } else type = sign;
  const translated = /translated (from|by|into)|translation from|(certified|true|notari[sz]ed) translation|перев[её]л[аи]?(?!\p{L})|перевод с(?!\p{L})|переводчик|tarjimon|tarjima qil|번역/u.test(flat);
  if (!translated || !DOC_TYPES[type].parts) return { ...UNKNOWN, type };
  return { ...UNKNOWN, type, part: 'translation', lang: /[가-힣]{2}/.test(flat) ? 'ko' : (flat.match(/\b(the|of|and|has|was|this)\b/g)?.length ?? 0) >= 4 ? 'en' : '' };
}

/** Everything is said that has to be, so that it can stand among the documents. */
export const isWhole = (k: Kind) => !!k.type && !(k.type === 'language_cert' && !k.about) && !(k.part === 'translation' && !k.lang);
/** As the documents keep it: an exam we do not know would count for the one that is asked for, so its certificate is an «other» paper. */
export function paperOf(k: Kind, name: string): { type: DocType; part: Part; lang: string; about: string; title: string } {
  const type = k.type === 'language_cert' && k.about === 'none' ? 'other' : (k.type as DocType);
  const part = DOC_TYPES[type].parts ? k.part : 'main';
  return { type, part, lang: part === 'translation' ? k.lang : '', about: type === 'language_cert' ? k.about : '', title: type === 'other' ? name.replace(/\.[a-z\d]{2,5}$/i, '').slice(0, 120) : '' };
}
