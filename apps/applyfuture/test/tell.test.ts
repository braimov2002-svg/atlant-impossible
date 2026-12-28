// Sentences as people type and say them, each with all that is taken from it: answers, questions («?») and exams they
// do not have («-»). What only follows from an answer is looked at apart.
import { describe, expect, it } from 'vitest';
import { cleanProfile, emptyProfile } from '../src/shared/profile';
import { fieldsOf, tell, TELL_MAX, withFacts, type Fact, type Told } from '../src/shared/tell';

const TODAY = '2026-12-27';
const value = (f: Fact) =>
  f.at === 'certs' ? [f.value.test, f.value.score, f.value.date, f.value.when ?? '', ...Object.values(f.value.sections ?? {})].filter((x) => x !== '').join(' ')
  : f.at === 'no_certs' ? 'no_certs' : typeof f.value === 'object' ? `${f.at} ${Object.values(f.value).join(' ')}` : `${f.at} ${f.value}`;
const said = (list: unknown[]) => list.filter((x) => x !== undefined).join(' ');
const short = (t: Told) => [
  ...t.found.filter((x) => !x.implied).map(value),
  ...t.asks.map((a) => said(['?', a.question, a.why, a.test, a.lang, a.age, a.year, a.grade, a.amount, a.currency])),
  ...t.without.map((w) => said(['-', w.test, w.why, w.score])),
].join('; ').replaceAll('goals.', '').replaceAll('extra.', '');

const SENTENCES: Record<string, [text: string, taken: string][]> = {
  'long, spoken, without punctuation': [
    ["assalomu alaykum men toshkentda yashayman yoshim yigirma uchda o'tgan yili universitetni bitirdim iqtisod fakultetini hozir ishlayapman ielts dan olti yarim olganman koreyada magistraturaga topshirmoqchiman lekin pulim kam grant bo'lsa yaxshi bo'lardi", "uni.end_year 2025; uni.finished true; uni.major iqtisod; ielts 6.5; countries KR; level master; grant nice; ? birth birth_day 23"],
    ["salom mani ismim yo'q 11 sinfni bitirdim bu yil ielts topshirmaganman hali koreys tilini o'rganyapman topik 2 daraja bor koreyaga bakalavrga ketmoqchiman otam yiliga 6 ming dollar to'lay oladi", "school.finished true; school.years 11; topik 2; countries KR; level bachelor; budget 6000; - ielts none"],
    ["men universitetda 3 kursda o'qiyman ingliz tilim yaxshi lekin sertifikatim yo'q germaniyaga o'qishga ketmoqchiman bilmayman qaysi universitet", "uni.degree bachelor; uni.finished false; no_certs; countries DE; ? levels which_level en"],
    ["men bakalavrni iqtisod yo'nalishida tugatganman gpa 3.6 4.5 dan ielts 6 toefl yo'q germaniyaga yoki italiyaga magistraturaga ketmoqchiman grant shart", "uni.degree bachelor; uni.finished true; uni.major iqtisod; uni.grade 3.6 4.5; ielts 6; countries DE; countries IT; level master; ? grant sure; - toefl none"],
    ["Men hamshira bo'lib 5 yil ishlaganman kollejni 2018 yilda bitirganman Germaniyada ausbildung qilmoqchiman nemis tilim A2", "work_years 5; school.finished true; school.kind college; school.end_year 2018; countries DE; levels de 2"],
    ["men hozir Koreyadaman til kursida o'qiyapman bakalavrga o'tmoqchiman topik 4 bor bankda 10 ming dollar bor", "level bachelor; topik 4; savings 10000"],
    ["opam Koreyada magistraturada o'qiydi men ham Koreyaga bormoqchiman IELTS 6", "countries KR; ielts 6; ? education whose"],
    ["hozir magistraturada o'qiyapman 1 kurs phd ga topshirmoqchiman keyinchalik", "uni.degree master; uni.finished false; level phd"],
    ["Universitet talabasiman 4 kurs IELTS balim 6 koreys tilidan topik 3 olishni rejalashtiryapman", "uni.degree bachelor; uni.finished false; ielts 6; - topik wish 3"],
    ["men 1 yil Koreyada til kursida o'qiganman topik 3 oldim endi bakalavrga kirmoqchiman", "topik 3; level bachelor"],
    ["менда айелтс бор олти ярим балл университетни икки минг йигирма учинчи йилда тугатганман ҳозир Кореяга магистратурага кетмоқчиман топик йўқ", "ielts 6.5; uni.finished true; uni.end_year 2023; countries KR; level master; - topik none"],
    ["Мен ҳозир Россияда ишлаяпман мактабни битирганман рус тилини яхши биламан Россияда бакалавр ўқимоқчиман", "school.finished true; school.kind school; countries RU; level bachelor; ? levels which_level ru"],
  ],
  // The example under the field (src/client/i18n/way.ts), in its three languages.
  'the example': [
    ["O'zbekiston fuqarosiman, ota-onam ham. IELTS 5.5, 2026-yil mayda olganman. Universitetni 2023 yilda tugatganman, magistraturada o'qimoqchiman", "citizenship UZ; parents same; ielts 5.5 2026-05; uni.finished true; uni.end_year 2023; level master"],
    ["Гражданин Узбекистана, родители тоже. IELTS 5.5, сдал в мае 2026 года. Окончил университет в 2023 году, хочу в магистратуру", "citizenship UZ; parents same; ielts 5.5 2026-05; uni.finished true; uni.end_year 2023; level master"],
    ["I am a citizen of Uzbekistan, my parents too. IELTS 5.5, taken in May 2026. Finished university in 2023, want to do a master's", "citizenship UZ; parents same; ielts 5.5 2026-05; uni.finished true; uni.end_year 2023; level master"],
  ],
  'the month of an exam, and the parents': [
    ["O'zbekiston fuqarosiman, ota-onam ham. IELTS 6.5 2026-yil mayda topshirganman", "citizenship UZ; parents same; ielts 6.5 2026-05"],
    ["IELTS 6.5 oldim 2026 yil may oyida", "ielts 6.5 2026-05"],
    ["IELTS 6.5, 2025 yilda oldim", "ielts 6.5 2025"],
    ["IELTS 6 (may 2026)", "ielts 6 2026-05"],
    ["Сдал IELTS 6.5 в мае 2026 года, гражданин Узбекистана, родители тоже", "ielts 6.5 2026-05; citizenship UZ; parents same"],
    ["I am a citizen of Uzbekistan, my parents are citizens of Uzbekistan too. IELTS 7 taken in May 2026", "citizenship UZ; parents same; ielts 7 2026-05"],
    ["O'zbekiston fuqarosiman, ota-onam O'zbekiston fuqarolari", "citizenship UZ; parents same"],
    ["IELTS 5.5 2025 yil mayda, TOPIK 3 2026 yil aprelda oldim", "ielts 5.5 2025-05; topik 3 2026-04"],
    ["IELTS 6.5, 2023 yilda universitetni bitirganman", "ielts 6.5; uni.end_year 2023; uni.finished true"],
    ["IELTS 6.5 bor 2027 yil sentabrda o'qimoqchiman", "ielts 6.5; term 2027-09"],
    ["IELTS 6.5 2027-yil maygacha amal qiladi", "ielts 6.5"],
    ["Men O'zbekiston fuqarosiman, ota-onam Rossiya fuqarosi", "citizenship UZ; ? citizenship whose"],
    ["O'zbekiston fuqarosiman, ota-onam O'zbekiston fuqarosi emas", "citizenship UZ"],
    ["O'zbekiston fuqarosiman, ota-onam ham pul to'laydi", "citizenship UZ"],
    ["O'zbekiston fuqarosiman, otam ham", "citizenship UZ"],
  ],
  'whose passport, whose certificate, which number': [
    ["passport tayyor Koreyaga ketmoqchiman", "countries KR"],
    ["Koreyaga pasport bilan ketmoqchiman", "countries KR"],
    ["Кореяга паспорт билан кетмоқчиман", "countries KR"],
    ["I want to go to Korea passport ready", "countries KR"],
    ["maktabni bitirdim Koreyaga pasport chiqardim ketmoqchiman", "school.finished true; school.kind school; countries KR"],
    ["Хочу в Италию паспорт готов", "countries IT"],
    ["Koreya pasporti kuchli ekan, Koreyada o'qimoqchiman", "countries KR"],
    ["Koreyaga pasportim tayyor, ketmoqchiman", "countries KR"],
    ["O'zbekiston pasporti bor", "citizenship UZ"],
    ["паспорт Узбекистана", "citizenship UZ"],
    ["I have a passport of Kazakhstan", "citizenship KZ"],
    ["pasportim O'zbekiston", "citizenship UZ"],
    ["O'zbekistondan pasportim bor", "citizenship UZ"],
    ["Qozog'iston pasportim bor", "citizenship KZ"],
    ["паспорт Казахстана, хочу в Корею", "citizenship KZ; countries KR"],
    ["Passport tayyor Koreyaga bakalavrga ketmoqchiman", "countries KR; level bachelor"],
    ["загранпаспорт есть, хочу в Корею", "countries KR"],
    ["I am from Uzbekistan, I have my passport and want to study in Italy", "countries IT"],
    ["pasportim bor Italiyada o'qimoqchiman", "countries IT"],
    ["У меня паспорт Узбекистана", "citizenship UZ"],
    ["Kazakhstan passport, want Korea", "citizenship KZ; countries KR"],
    ["гражданин Узбекистана, хочу в Корею", "citizenship UZ; countries KR"],
    ["Men O'zbekiston fuqarosiman", "citizenship UZ"],
    ["Koreya fuqarosiman", "citizenship KR"],
    ["Xitoy pasportim yo'q", ""],
    ["Tojikiston fuqarosiman Koreyaga bormoqchiman", "citizenship TJ; countries KR"],
    ["Koreya fuqarosiga turmushga chiqmoqchiman", ""],
    ["хочу выйти замуж за гражданина Кореи", ""],
    ["Koreya fuqarosi bilan turmush qurmoqchiman", ""],
    ["Koreya fuqarosiga uylanganman", ""],
    ["men o'zbekman, Koreya fuqarosi bo'lgan ammam bor", ""],
    ["замужем за гражданином Кореи", ""],
    ["I am married to a citizen of Korea", ""],
    ["I want to marry a Korean citizen", ""],
    ["живу с гражданином Италии", ""],
    ["Koreya fuqarosi bo'lgan erim bor", ""],
    ["Men Koreya fuqarosiman, turmush qurganman", "citizenship KR"],
    ["universitetda 3 kursdaman lekin perevod qilmoqchi emasman, boshidan boshlamoqchiman Italiyada", "uni.degree bachelor; uni.finished false; countries IT"],
    ["perevod qilmoqchi emasman Koreyaga 1 kursdan boshlayman, hozir universitetda 2 kursdaman", "countries KR; uni.finished false; ? education which_degree"],
    ["Не хочу переводом, хочу заново на бакалавриат в Корею, сейчас студент 1 курса", "level bachelor; countries KR; uni.finished false; ? education which_degree"],
    ["I don't want to transfer, I want to start again in Germany, I am a second year student at university", "countries DE; uni.finished false; ? education which_degree"],
    ["2 kursdaman, Koreyaga perevod qilmoqchiman", "uni.finished false; countries KR; level bachelor; ? education which_degree"],
    ["Я студент 2 курса, хочу перевестись в Корею", "uni.finished false; level bachelor; countries KR; ? education which_degree"],
    ["I am a second year student and want to transfer to Korea", "uni.finished false; level bachelor; countries KR; ? education which_degree"],
    ["хочу в Корею, но не переводом, студент 2 курса", "countries KR; uni.finished false; ? education which_degree"],
    ["perevodga xohlamayman, Koreyaga boshidan kiraman, universitetda 2 kursdaman", "countries KR; uni.finished false; ? education which_degree"],
    ["Men 2 kurs talabasiman, Koreyaga o'qishimni ko'chirmoqchiman", "uni.finished false; countries KR; level bachelor; ? education which_degree"],
    ["Men 2 kurs talabasiman, Koreyaga o'qishimni ko'chirmoqchi emasman", "uni.finished false; countries KR; ? education which_degree"],
    ["Koreyaga IELTS kerakmas ekan, topik 3 bor", "countries KR; topik 3; - ielts none"],
    ["Koreyaga IELTS kerak emas ekan, TOPIK 3 bor, bakalavrga topshirmoqchiman", "countries KR; topik 3; level bachelor; - ielts none"],
    ["Koreyada TOPIK kerak emas deyishdi, IELTS 6 bor", "countries KR; ielts 6; - topik none"],
    ["Italiyaga SAT kerak emas, IELTS 6.5 bor", "countries IT; ielts 6.5; - sat none"],
    ["Germaniya uchun nemis tili kerak emasmi", "countries DE"],
    ["Koreyaga viza kerak emas", "countries KR"],
    ["Мне Корея не нужна, хочу в Италию", "countries IT"],
    ["В Корею IELTS не нужен, TOPIK 3 есть", "countries KR; topik 3; - ielts none"],
    ["Italiya uchun sertifikat kerak emas", "countries IT"],
    ["Koreyaga grant kerak emas", "countries KR; grant no"],
    ["men ingliz tili ustoziman IELTS 8 bor magistraturaga Italiyaga bormoqchiman", "ielts 8; level master; countries IT"],
    ["Men maktabda matematika ustoziman, IELTS 7 bor, bakalavr tugatganman", "ielts 7; uni.degree bachelor; uni.finished true; ? fields have_or_want"],
    ["IELTS ustoziman, IELTS 8 bor, magistraturaga ketmoqchiman Italiyaga", "ielts 8; level master; countries IT"],
    ["Ustozim IELTS 8 olgan", "? certs whose"],
    ["Ustozimning IELTS 8 bor", "? certs whose"],
    ["men ustozman IELTS 8 bor", "ielts 8"],
    ["otam haydovchi bo'lib ishlaydi, IELTS 6 bor, SAT 1200 bor, Koreya", "ielts 6; sat 1200; countries KR"],
    ["onam o'qituvchi bo'lib ishlaydi, IELTS 6.5, Koreya bakalavr", "ielts 6.5; countries KR; ? level have_or_want"],
    ["otam vafot etgan onam ishlaydi ielts 6 bor grant kerak koreya", "ielts 6; countries KR; ? grant sure"],
    ["akam Koreyada o'qiydi, TOPIK 3 bor menda", "topik 3"],
    ["opam koreyada oqiydi ielts 6 bor maktabni bitirganman koreyaga bormoqchiman", "school.finished true; school.kind school; countries KR; ? certs whose"],
    ["Akam Koreyada o'qiydi, unda TOPIK 5 bor", "? certs whose"],
    ["Akam Koreyada o'qiydi, TOPIK 5 bor", "? certs whose"],
    ["akam Koreyada yashaydi, IELTS 6 bor", "ielts 6"],
    ["Akam Koreyada ishlaydi, uning TOPIK 5 bor", "? certs whose"],
    ["opam IELTS 7 olgan, menda 5.5", "? certs whose; ? certs sure ielts"],
    ["otam ishlaydi, SAT 1200 bor", "sat 1200"],
    ["Akam Koreyada o'qiydi IELTS 6, SAT 1200 bor", "? certs whose; ? certs whose"],
    ["живу у родственников, учусь на 3 курсе, IELTS 6", "uni.degree bachelor; uni.finished false; ielts 6"],
    ["родственники живут в Корее, хочу туда на бакалавриат, топик 4 есть", "level bachelor; topik 4; ? countries whose"],
    ["у меня есть знакомый в Германии, IELTS 6.5, закончил школу в 2025", "ielts 6.5; school.finished true; school.kind school; school.end_year 2025"],
    ["sinfdoshim aytishicha italiyada kontrakt arzon, attestatim 4.5, IELTS 6", "ielts 6; ? grade scale 4.5; ? countries sure"],
    ["брат учится в Корее, у него TOPIK 5", "? certs whose"],
    ["брат закончил школу в 2025, IELTS 7", "? certs whose; ? education whose"],
    ["У друга IELTS 7, хочу в Корею", "countries KR; ? certs whose"],
    ["сестра сдала IELTS 7", "? certs whose"],
    ["Знакомый сдал IELTS 7, я ещё нет", "? certs whose"],
    ["друг говорит в Корее дорого, IELTS 6 есть, хочу в Италию", "ielts 6; countries IT; ? countries sure"],
    ["do'stim aytdi Koreyada kontrakt arzon, IELTS 6 bor", "ielts 6; ? countries sure"],
    ["Мой брат, он закончил университет в 2024, IELTS 7", "? certs whose; ? education whose"],
    ["мама работает врачом, закончил школу в 2025, IELTS 6", "school.finished true; school.kind school; school.end_year 2025; ielts 6"],
    ["my brother lives in Korea, I have IELTS 6", "ielts 6; ? countries whose"],
    ["I have a BA in economics and want to study in Korea", "uni.degree bachelor; uni.finished true; uni.major economics; countries KR"],
    ["I hold a BBA and want a master in Germany", "uni.degree bachelor; uni.finished true; level master; countries DE"],
    ["Hi I'm Aziz, 22, graduated from Westminster University in Tashkent with BBA 2025, want a master in Italy", "uni.degree bachelor; uni.finished true; level master; countries IT"],
    ["хочу в БАА", "countries AE"],
    ["BAAda o'qimoqchiman", "countries AE"],
    ["I want a BA in Korea", "level bachelor; countries KR"],
    ["Italiyalik do'stim bor, u yerda o'qimoqchiman", ""],
    ["koreyalik o'qituvchidan til o'rganganman, topik 4", "topik 4"],
    ["Turkiyalik ustozim bor IELTS 6.5 menda", "ielts 6.5"],
    ["O'zbekistonlikman", "? citizenship sure"],
    ["men qozog'istonlikman", "? citizenship sure"],
    ["Men O'zbekistonlik, Koreyaga bormoqchiman", "countries KR; ? citizenship sure"],
    ["o'zim tojikistonlik", "? citizenship sure"],
    ["O'zbekistonlik talabaman", "uni.finished false; ? education which_degree; ? citizenship sure"],
    ["O'zbekistonlik abituriyentman", "? citizenship sure"],
    ["TOPIK 4, 3 nafar farzandim bor", "topik 4"],
    ["TOPIK 3, 5 kishilik oila", "topik 3"],
    ["TOPIK 2, 3 aka uka", "topik 2"],
    ["HSK 4, 5 ga tayyorlanyapman", "hsk 4"],
    ["TOPIK 3, 4 ga tayyorlanyapman", "topik 3"],
    ["IELTS 6.5, w 6, s 6", "ielts 6.5"],
    ["IELTS 6, keyin 6.5", "? certs two ielts"],
    ["IELTS 6, потом 7", "? certs two ielts"],
    ["IELTS 6 oldim, 2 yil oldin", "ielts 6 2024"],
    ["TOPIK 3, endi 4 oldim", "? certs two topik"],
    ["TOPIK 3, endi 4 ga tayyorlanyapman", "topik 3"],
    ["диплом 2 степени олимпиада, IELTS 6", "ielts 6"],
    ["аттестат 3 четверки остальные пятерки", ""],
    ["аттестат 4.7", "? grade scale 4.7"],
    ["attestatim 4.8", "? grade scale 4.8"],
    ["attestatim 5", "? grade scale 5"],
    ["аттестат 5 из 5", "school.grade 5 5"],
    ["аттестат 5 троек", ""],
    ["аттестат 85%", "school.grade 85 100"],
    ["TOPIK 3 bor, bilimim kuchli", "topik 3"],
    ["IELTS 6 bilimim yaxshi, Koreya", "countries KR; ? certs sure ielts"],
    ["IELTS 6 darajasida bilimim bor", "? certs sure ielts"],
    ["знания на IELTS 6", "ielts 6"],
    ["IELTS 6 знания есть, сертификата нет", "no_certs; ? certs sure ielts"],
    ["TOPIK 3 bor bilimim yaxshi", "topik 3"],
  ],
  'read wrong before': [
    ["universitetga kirolmadim maktab bitirganman koreya", "school.finished true; school.kind school; countries KR"],
    ["milliy universitet qoshidagi akademik litseyni bitirganman koreya ielts 6.5", "school.finished true; school.kind lyceum; countries KR; ielts 6.5"],
    ["universitetga yaqin litseyni bitirganman", "school.finished true; school.kind lyceum"],
    ["Akam Koreyada o'qiydi, unda TOPIK 5 bor. Men maktabni bitirganman, IELTS 6", "school.finished true; school.kind school; ielts 6; ? certs whose"],
    ["dugonam koreyada topik 5 olgan", "? certs whose"],
    ["diplomim 4.9 magistrga koreya topik 5", "level master; countries KR; topik 5; ? grade which_school 4.9"],
    ["диплом бакалавра 4.2 магистратура корея", "uni.degree bachelor; uni.finished true; countries KR; ? grade scale 4.2; ? level sure"],
    ["диплом 3.8 магистратура", "? grade scale 3.8; ? level have_or_want"],
    ["magistratura italiya diplomim bor", "? level have_or_want; ? countries sure"],
    ["magistr diplomim bor", "uni.degree master; uni.finished true"],
    ["hozir 4 kurs talabasiman magistrga tayyorlanyapman koreya", "uni.degree bachelor; uni.finished false; level master; countries KR"],
    ["hozir 4 kurs talabasiman magistratura uchun tayyorlanyapman", "uni.degree bachelor; uni.finished false; level master"],
    ["ielts 6 topik 3 sat yoq koreya", "ielts 6; topik 3; countries KR"],
    ["IELTS 6 TOPIK 3 SAT yo'q", "ielts 6; topik 3; - sat none"],
    ["ielts 6 topik 3 yoq", "ielts 6; ? certs sure topik"],
    ["айлтс 6 топика нет", "ielts 6; - topik none"],
    ["ielts нет топик 3", "topik 3; - ielts none"],
    ["O'zbekiston fuqarosiman koreyaga o'qishga ketmoqchiman", "citizenship UZ; countries KR"],
    ["IELTS'im 5, universitetni bitirganman, Koreyada o'qimoqchiman, O'zbekiston fuqarosiman", "ielts 5; uni.finished true; countries KR; citizenship UZ"],
    ["Мне 30 лет, гражданин Узбекистана, хочу учиться в Италии", "citizenship UZ; countries IT; ? birth birth_day 30"],
    ["Я гражданин Узбекистана, мне 30 лет, хочу в Италию", "citizenship UZ; countries IT; ? birth birth_day 30"],
    ["Citizen of Uzbekistan, 20 years old, want Italy", "citizenship UZ; countries IT; ? birth birth_day 20"],
    ["хочу стать гражданином Германии", ""],
    ["Germaniya fuqarosi bo'lmoqchiman", ""],
    ["Koreya fuqaroligini olmoqchiman", ""],
    ["гражданин узбекистана хочу в корею магистратура", "citizenship UZ; countries KR; level master"],
    ["koreyada o'qimoqchiman pasportim o'zbekiston", "countries KR; citizenship UZ"],
    ["Мен Ўзбекистон фуқаросиман Кореяга кетмоқчиман", "citizenship UZ; countries KR"],
    ["SAT 1350 dan 1600 ielts 6 maktab bitirganman koreya", "ielts 6; school.finished true; school.kind school; countries KR; ? certs two sat"],
    ["topik 3 olganman lekin eskirib qolgan koreya maktab bitirganman", "school.finished true; school.kind school; ? certs expired topik; ? countries sure"],
    ["ielts 6 srogi tugagan", "? certs expired ielts"],
    ["IELTS 7 chiqadi deb umid qilaman", "? certs sure ielts"],
    ["IELTS 7 2027 yanvarda chiqadi", "? certs sure ielts"],
    ["ielts 6 lik bilimim bor sertifikat yoq", "? certs sure ielts"],
    ["Корея не нужна, Италия", "countries IT"],
    ["koreya kerakmas germaniya bolsin", "countries DE"],
    ["Koreya kerak emas, Italiya", "countries IT"],
    ["Germaniya emas koreya yoki italiya bakalavr", "countries KR; countries IT; ? level have_or_want"],
    ["koreya emas italiya", "countries IT"],
    ["не хочу в Германию, только Корея или Италия", "countries KR; countries IT"],
    ["hisobimda 10000 dollar bor edi hozir yoq", "? savings which_money 10000 USD"],
    ["hisobimga 10000 dollar qoysam boladimi", "? savings which_money 10000 USD"],
    ["Do'stim TOPIK 6 olgan, men 3 olganman", "topik 3; ? certs whose"],
    ["у друга IELTS 7, у меня 5.5", "? certs whose; ? certs sure ielts"],
    ["Do'stim IELTS 7 olgan menda 5", "? certs whose; ? certs sure ielts"],
    ["Do'stim IELTS 7 olgan men 5.5 oldim", "ielts 5.5; ? certs whose"],
    ["ielts 6 edi hozir 7", "? certs two ielts"],
    ["ielts 5.5 va 6", "? certs two ielts"],
    ["ielts 6 yoki 6.5", "? certs two ielts"],
    ["ielts 6 topik 3 koreya maktab bitirganman", "ielts 6; topik 3; school.finished true; school.kind school; ? countries sure"],
    ["ielts 6 topik 3 koreya italiya maktab bitirganman", "ielts 6; topik 3; school.finished true; school.kind school; ? countries sure"],
    ["italiya yoki germaniya farqi yoq", "countries IT; countries DE"],
    ["attestatim 4.7 maktabni bitirganman koreya", "school.finished true; school.kind school; countries KR; ? grade scale 4.7"],
    ["maktab attestati 4.8 5 dan", "school.grade 4.8 5"],
    ["диплом 3.8", "? grade which_school 3.8"],
    ["diplom 78.5 foiz", "? grade which_school 78.5"],
    ["Men universitetda 3-kursda o'qiyapman, Koreyaga perevod qilmoqchiman. IELTS 6.5.", "uni.degree bachelor; uni.finished false; countries KR; level bachelor; ielts 6.5"],
    ["хочу перевестись в университет Кореи", "level bachelor; countries KR"],
    ["Kollejni tugatganman 2024-yilda. IELTS 5.5 bor. Italiyada o'qimoqchiman.", "school.finished true; school.kind college; school.end_year 2024; ielts 5.5; countries IT"],
    ["Мактабни тугатдим 2024 йилда", "school.finished true; school.kind school; school.end_year 2024"],
    ["Bakalavrni tugatdim 2020-yilda", "uni.degree bachelor; uni.finished true; uni.end_year 2020"],
    ["Maktabni bitirdim 2024-yilda IELTS 6 oldim", "school.finished true; school.kind school; ielts 6"],
    ["Nemis tilim B1, Goethe sertifikatim bor, maktabni 2025 da bitirganman", "levels de 3; school.finished true; school.kind school; school.end_year 2025; ? certs score cefr_de"],
    ["Goethe sertifikatim bor, B1", "? certs score cefr_de"],
    ["fuqaroligim O'zbekiston, IELTS 6, Koreya", "citizenship UZ; ielts 6; countries KR"],
    ["O'zbekiston fuqaroligiga egaman Italiyaga bormoqchiman", "citizenship UZ; countries IT"],
    ["гражданство Узбекистан хочу в Италию", "citizenship UZ; countries IT"],
    ["гражданство: Узбекистан, IELTS 6", "citizenship UZ; ielts 6"],
    ["у меня узбекский паспорт хочу в Корею", "citizenship UZ; countries KR"],
    ["o'zbek pasportim bor Koreyaga bormoqchiman", "citizenship UZ; countries KR"],
    ["I am an Uzbek citizen and want to study in Korea", "citizenship UZ; countries KR"],
    ["I'm a citizen of Uzbekistan and want to study in Korea", "citizenship UZ; countries KR"],
    ["O'zbekistonlikman Koreyada o'qimoqchiman", "countries KR; ? citizenship sure"],
    ["maktabni bitirganman O'zbekiston fuqarosiman IELTS 6 Koreyaga ketmoqchiman", "school.finished true; school.kind school; citizenship UZ; ielts 6; countries KR"],
    ["men ozbekiston fuqarosi koreyaga ketmoqchiman", "citizenship UZ; countries KR"],
    ["IELTS 6 bor O'zbekiston fuqarosiman bakalavr", "ielts 6; citizenship UZ; ? level have_or_want"],
    ["Koreyaga ketmoqchi bo'lgan O'zbekiston fuqarosiman", "countries KR; citizenship UZ"],
    ["Koreyada o'qimoqchiman men O'zbekiston fuqarosiman", "countries KR; citizenship UZ"],
    ["O'zbekiston fuqarosi, 20 yosh, Koreyada o'qishni xohlayman", "citizenship UZ; countries KR; ? birth birth_day 20"],
    ["гражданка Узбекистана хочу поступить в Корею", "citizenship UZ; countries KR"],
    ["Qozog'iston fuqarosi emasman O'zbekiston fuqarosiman Koreyaga ketmoqchiman", "citizenship UZ; countries KR"],
    ["otam Qozog'iston fuqarosi men O'zbekiston fuqarosiman Koreyaga ketmoqchiman", "citizenship UZ; countries KR; ? citizenship whose"],
    ["хочу получить гражданство Германии", ""],
    ["i want to become a citizen of Germany", ""],
    ["Koreya fuqarosi bo'lishni xohlayman", ""],
    ["Koreyaga transfer qilmoqchiman", "countries KR; level bachelor"],
    ["I want to transfer to Korea", "level bachelor; countries KR"],
    ["o'qishimni Koreyaga ko'chirmoqchiman", "countries KR; level bachelor"],
    ["hujjatlarimni perevod qilmoqchiman koreya", "countries KR"],
    ["Men Germaniyada 2-kursda o'qiyman, Koreyaga perevod qilsam bo'ladimi", "uni.finished false; countries KR; level bachelor; ? education which_degree; ? countries sure"],
    ["pul perevod qilmoqchiman Koreyaga", "countries KR"],
    ["O'zbekiston fuqarosi bo'lganman Koreyaga ketmoqchiman", "citizenship UZ; countries KR"],
    ["hochu grajdanstvo Germanii", ""],
    ["хочу гражданство Германии", ""],
    ["magistraturada o'qiyapman 1-kurs, Koreyaga perevod qilmoqchiman", "uni.degree master; uni.finished false; countries KR"],
  ],
  'short uzbek': [
    ["IELTS 5, universitetni tugatganman", "ielts 5; uni.finished true"],
    ["men 11 sinfda oqiyman koreyada bakalavr oqimoqchiman", "school.finished false; countries KR; level bachelor"],
    ["Rossiyada universitet tugatganman endi Koreyada magistr o'qimoqchiman IT sohasida", "uni.finished true; countries KR; level master; fields it"],
    ["maktabni 2024 yilda bitirganman o'rtacha bahom 4.8", "school.finished true; school.kind school; school.end_year 2024; ? grade scale 4.8"],
    ["bakalavrdan keyin magistratura o'qimoqchiman", "level master"],
    ["tugatganman universitetni", "uni.finished true"],
    ["Universitetni tugatyapman 2027 yilda bitiraman", "uni.finished false; uni.end_year 2027; ? education which_degree"],
    ["kollejni tugatganman hujjatlarim tayyor til kursiga ketmoqchiman", "school.finished true; school.kind college; level language"],
    ["Koreyaga borishni xohlamayman Germaniyaga bormoqchiman", "countries DE"],
    ["Koreya, Germaniya yoki Italiyaga bormoqchiman", "countries KR; countries DE; countries IT"],
    ["Farqi yo'q qaysi davlat bo'lsa ham bakalavrga", "unsure countries; level bachelor"],
    ["2027-yil sentabrda Koreyaga bormoqchiman", "term 2027-09; countries KR"],
    ["Oliy ma'lumotliman", "uni.finished true"],
    ["Ism: Test, yosh: 22, ma'lumoti: oliy, IELTS: 6.0", "uni.finished true; ielts 6; ? birth birth_day 22"],
    ["O'zbekiston fuqarosiman", "citizenship UZ"],
    ["Qozog'iston fuqarosiman Toshkentda yashayman", "citizenship KZ"],
    ["ingliz tilida o'qimoqchiman", "teach en"],
    ["rus tilida o'qiganman", "studied_in ru"],
    ["3 yil ishlaganman dasturchi bo'lib", "work_years 3"],
    ["ish tajribam yo'q", "work_years 0"],
    ["2 yildan beri o'qimayman", "gap_years 2"],
    ["Мен 22 ёшдаман бакалаврни тугатганман айелтс 6 Кореяга магистратурага топширмоқчиман", "uni.degree bachelor; uni.finished true; ielts 6; countries KR; level master; ? birth birth_day 22"],
    ["Мен мактабни 2023 йилда битирганман, ҳозир ишлаяпман, 2 йил ишлаганман, IELTS 5.5", "school.finished true; school.kind school; school.end_year 2023; work_years 2; ielts 5.5"],
  ],
  'typing mistakes': [
    ["unversitetni tugatkanman ielst 5", "uni.finished true; ielts 5"],
    ["universtetni bitirgam man ayelts besh", "uni.finished true; ielts 5"],
    ["man bacalavr bitirganman, ayltis 6 bor", "uni.degree bachelor; uni.finished true; ielts 6"],
    ["Man bakalavrni tugatdim endi magistr oqimoqchiman ayelts 5 yarim", "uni.degree bachelor; uni.finished true; level master; ielts 5.5"],
    ["men oʻqishni xohlayman Koreyada bakalavr, maktabni bitirganman", "countries KR; level bachelor; school.finished true; school.kind school"],
    ["Men o`zbekiston fuqarosiman", "citizenship UZ"],
  ],
  'mixed': [
    ["универни битирдим қизил диплом билан IELTS йўқ TOPIK 3 бор Кореяга магистратура", "uni.finished true; topik 3; countries KR; ? level sure; - ielts none"],
    ["университетни тугатганман IELTS есть 6.5 хочу в Германию na magistraturu", "uni.finished true; ielts 6.5; countries DE; level master"],
    ["у меня IELTS 6 bor magistraturaga хочу в Корею", "ielts 6; level master; countries KR"],
    ["закончил universitet magistraturaga kirmoqchiman", "uni.finished true; level master"],
    ["я студент 4 курс bakalavr, topik 3 bor, хочу поступить в Koreya", "uni.degree bachelor; uni.finished false; topik 3; countries KR"],
  ],
  'russian': [
    ["Я закончил университет в 2022 году, IELTS 6.5, хочу в магистратуру в Германии", "uni.finished true; uni.end_year 2022; ielts 6.5; level master; countries DE"],
    ["я закончил колледж, сейчас учусь в университете на 2 курсе, IELTS еще не сдавал, планирую сдать на 6.5", "school.finished true; school.kind college; uni.finished false; ? certs other_certs; ? education which_degree; - ielts none"],
    ["Мне 19 лет, закончил школу в прошлом году, средний балл 4.7 из 5, хочу поступить на бакалавриат в Корею или Турцию, специальность программирование", "school.finished true; school.kind school; school.end_year 2025; school.grade 4.7 5; level bachelor; countries KR; countries TR; fields it; ? birth birth_day 19"],
    ["У меня есть IELTS 6.0 и TOPIK 4 уровень, я окончил бакалавриат, хочу магистратуру по бизнесу", "ielts 6; topik 4; uni.degree bachelor; uni.finished true; level master; fields business"],
    ["закончила магистратуру, хочу на докторантуру (PhD) в Японию", "uni.degree master; uni.finished true; level phd; countries JP"],
    ["меня интересует магистратура, есть диплом бакалавра", "level master; uni.degree bachelor; uni.finished true"],
    ["у меня корейский TOPIK 5, английского сертификата нет, бакалавр закончил в Корее, хочу там же магистратуру", "topik 5; uni.degree bachelor; uni.finished true; level master; ? countries sure"],
    ["Учусь на 3-м курсе бакалавриата", "uni.degree bachelor; uni.finished false"],
    ["мне 25, есть высшее, айлтс 5.5, хочу в Европу", "uni.finished true; ielts 5.5; ? birth birth_day 25"],
    ["в Корею не хочу, хочу в Германию", "countries DE"],
    ["Я не закончил университет, бросил на 3 курсе", "? education finished"],
    ["хочу поступить в сентябре 2027", "term 2027-09"],
    ["стаж работы 3 года", "work_years 3"],
  ],
  'english': [
    ["IELTS 5, I have finished university", "ielts 5; uni.finished true"],
    ["I have a bachelor's degree in economics and want to do a master's in Korea, TOEFL 95", "uni.degree bachelor; uni.finished true; uni.major economics; level master; countries KR; toefl 95"],
    ["Hi, I'm 24 years old, I graduated from university last year with GPA 3.4 out of 4, IELTS 7.0, looking for a scholarship master program in Germany or Italy", "uni.finished true; uni.end_year 2025; uni.grade 3.4 4; ielts 7; level master; countries DE; countries IT; ? birth birth_day 24; ? grant sure"],
    ["I am in my final year of bachelor, no IELTS yet, planning to take it, want to study computer science in Korea", "uni.degree bachelor; uni.finished false; fields it; countries KR; ? certs other_certs; - ielts none"],
    ["Master's degree holder, IELTS 7.5, GRE 320, want PhD in USA", "uni.degree master; uni.finished true; ielts 7.5; gre 320; level phd; countries US"],
    ["finished 11th grade, SAT 1400, want bachelor in US", "school.finished true; school.years 11; sat 1400; level bachelor; countries US"],
    ["I have 2 years of work experience and a master's degree in law", "work_years 2; uni.degree master; uni.finished true; uni.major law"],
    ["I didn't finish university", "? education finished"],
  ],
  'exams that are there': [
    ["IELTS 6.5 bor TOPIK yo'q", "ielts 6.5; - topik none"],
    ["IELTS 6 va TOPIK 3 bor", "ielts 6; topik 3"],
    ["6.5 ielts 4 topik", "ielts 6.5; topik 4"],
    ["TOPIK 2 4-daraja bor", "topik 4"],
    ["topik uchinchi daraja", "topik 3"],
    ["айлтс шесть с половиной", "ielts 6.5"],
    ["IELTS 6,5", "ielts 6.5"],
    ["IELTS: 6.5; TOPIK: 3; GPA: 3.9/4.5", "ielts 6.5; topik 3; ? grade which_school 3.9"],
    ["IELTS 6.5 2026-yil 12-mayda olganman", "ielts 6.5 2026-05-12"],
    ["SAT 1350, IELTS 7.5 (listening 8 reading 7.5 writing 6.5 speaking 7)", "sat 1350; ielts 7.5 8 7.5 6.5 7"],
    ["IELTS 6.0 (Academic), TOEFL iBT 88, Duolingo 110", "ielts 6; toefl 88; duolingo 110"],
    ["JLPT N3 bor Yaponiyaga ketmoqchiman", "jlpt 3; countries JP"],
    ["hsk 4 bor xitoyga magistraturaga grantga topshirmoqchiman", "hsk 4; countries CN; level master; ? grant sure"],
    ["nemis tili B1 Goethe sertifikati bor", "cefr_de 3"],
    ["ingliz tilidan B2 sertifikatim bor", "cefr_en 4"],
    ["TestDaF 4, DSH-2", "testdaf 4; dsh 2"],
    ["КИИП 3 босқич", "kiip 3"],
    ["TOEFL 5", "toefl6 5"],
    ["IELTS 6.5 bilan qaysi universitetlarga kira olaman", "ielts 6.5"],
  ],
  'exams that are not there': [
    ["IELTS yo'q", "? certs other_certs; - ielts none"],
    ["IELTS va TOPIK yo'q", "? certs other_certs; - ielts none; - topik none"],
    ["hali IELTS olganim yo'q", "? certs other_certs; - ielts none"],
    ["IELTS olgan emasman", "? certs other_certs; - ielts none"],
    ["IELTS topshirib ko'rmaganman", "? certs other_certs; - ielts none"],
    ["I haven't taken IELTS", "? certs other_certs; - ielts none"],
    ["у меня нет IELTS, хочу сдать на 6.5", "? certs other_certs; - ielts none"],
    ["hech qanday sertifikatim yo'q maktabni bitirganman", "no_certs; school.finished true; school.kind school"],
  ],
  'wishes': [
    ["IELTS 6 olmoqchiman", "- ielts wish 6"],
    ["IELTS 6 olsam Koreyaga ketaman", "countries KR; - ielts wish 6"],
    ["men IELTS dan 6 olishim kerak", "- ielts wish 6"],
    ["IELTS 7.5 ga tayyorlanyapman", "- ielts wish 7.5"],
    ["ielts im 5.5 lekin 7 olmoqchiman", "ielts 5.5"],
    ["aprelda ielts topshiraman 7 olaman", "- ielts wish 7"],
    ["скоро получу IELTS 7", "- ielts wish 7"],
    ["Bakalavrga IELTS kerakmi", "level bachelor; - ielts wish"],
    ["IELTSsiz Koreyaga borsa bo'ladimi", "countries KR; ? certs other_certs; - ielts none"],
  ],
  'unsure': [
    ["IELTS bor", "? certs score ielts"],
    ["IELTS 65", "? certs score_wrong ielts"],
    ["IELTS 6 5 bor", "? certs two ielts"],
    ["ielts 5.5 olgandim keyin 6.5 oldim", "? certs two ielts"],
    ["IELTS 6.5, TOPIK 4 olmoqchiman", "? certs have_or_want ielts; - topik wish 4"],
    ["IELTS taxminan 6", "? certs sure ielts"],
    ["maqsadim IELTS 7", "? certs sure ielts"],
    ["IELTS 5.5 yetadimi", "? certs sure ielts"],
    ["universitet требует IELTS 6.5", "? certs sure ielts"],
    ["IELTS muddati o'tgan 6.5 edi", "? certs expired ielts"],
    ["CEFR B2", "? certs which_test"],
    ["TOPIK II", "? certs score topik"],
    ["TOEFL 550", "? certs score_wrong toefl"],
    ["akamning IELTS 7 bor menda yo'q", "? certs whose"],
    ["мой брат учится в Корее, у него TOPIK 5", "? certs whose"],
    ["my friend has IELTS 8 and studies in Germany", "? certs whose; ? countries whose"],
    ["o'g'lim 17 yoshda 11 sinfda o'qiydi Koreyaga bakalavrga yubormoqchiman", "? birth whose; ? education whose; ? level whose; ? countries whose"],
    ["magistratura", "? level have_or_want"],
    ["bakalavr yoki til kursi", "? level two"],
    ["talabaman", "uni.finished false; ? education which_degree"],
    ["diplomim bor", "? education which_degree"],
    ["bitirganman", "? education which_degree"],
    ["magistraturani tugatmaganman", "? education finished"],
    ["GPA 3.5", "? grade which_school 3.5"],
    ["Men O'zbekistondanman", "? citizenship sure"],
    ["2003 yilda tugilganman", "? birth birth_day 2003"],
    ["2027 kuzda boshlamoqchiman", "? term month 2027"],
    ["ingliz tilini yaxshi bilaman", "? levels which_level en"],
  ],
  'levels, money, grants, grades': [
    ["ingliz tilim B2 koreys tilini bilmayman", "levels en 4; levels ko 0"],
    ["немецкий B2, английский C1", "levels de 4; levels en 5"],
    ["bankda 20000 dollar bor yiliga 5000$ to'lay olaman", "savings 20000; budget 5000"],
    ["Hisobimda 15 000 $ bor", "savings 15000"],
    ["на счету 20 тысяч долларов", "savings 20000"],
    ["50 mln so'm bor bankda", "? savings currency 50000000 UZS"],
    ["Kontraktga pulim yetadi yiliga 7000 yevro", "? budget currency 7000 EUR"],
    ["Mening byudjetim 5000$", "? budget which_money 5000 USD"],
    ["10 ming dollarim bor", "? savings which_money 10000 USD"],
    ["faqat grant bo'lsa boraman", "grant must"],
    ["100% grant", "grant must"],
    ["grantsiz o'qiy olmayman", "grant must"],
    ["без гранта не поеду", "grant must"],
    ["грант не нужен, могу платить", "grant no"],
    ["grant kerak", "? grant sure"],
    ["litseyni 2025-yilda tugatdim o'rtacha ball 92%", "school.finished true; school.kind lyceum; school.end_year 2025; school.grade 92 100"],
    ["attestat bahosi 4.9 5 ballik", "school.grade 4.9 5"],
    ["4.5 dan 3.8 GPA universitetni tugatganman", "uni.grade 3.8 4.5; uni.finished true"],
    ["2003-yil 5-mayda tug'ilganman", "person.birth_date 2003-05-05"],
    ["Men texnika universitetini kompyuter injiniringi yo'nalishida bitirganman diplom bali 78 IELTS ga endi tayyorgarlik ko'ryapman", "uni.finished true; uni.major kompyuter; uni.grade 78 100; - ielts wish"],
    ["Menda IELTS bor edi lekin muddati tugadi 2022 yilda olgan edim 6.0", "? certs expired ielts"],
    ["Tibbiyot kollejini tugatganman hamshiraman Yaponiyaga bormoqchi edim N4 bor", "school.finished true; school.kind college; countries JP; jlpt 2"],
    ["maktabda o'qiyman 11 sinf 2027 yilda bitiraman ielts 5.5 bor italiyaga bakalavrga bormoqchiman pulimiz yiliga 3000 dollar", "school.finished false; school.kind school; school.end_year 2027; ielts 5.5; countries IT; level bachelor; budget 3000"],
    ["men 2002 yilman bakalavrim bor magistrga hujjat topshirsam deyman koreysham bilaman topik 5", "uni.degree bachelor; uni.finished true; level master; topik 5; ? birth birth_day 2002"],
    ["Хочу учиться в Корее, но корейский не знаю, английский на уровне B1, бюджет 4000 долларов в год", "countries KR; levels ko 0; levels en 3; budget 4000"],
    ["Graduated BSc in Computer Science, GPA 3.2/4.0, TOEFL iBT 100", "uni.degree bachelor; uni.finished true; uni.major Computer Science; uni.grade 3.2 4; toefl 100"],
    ["У меня нет ни IELTS ни TOPIK", "? certs other_certs; - ielts none; - topik none"],
    ["Akam bilan Koreyaga ketmoqchiman, IELTS 5.5", "countries KR; ielts 5.5"],
  ],
  'tried, practised and not reached': [
    ["IELTS 6.5 ga yetolmadim, 5.5 chiqdi", "ielts 5.5"],
    ["IELTS 6 ololmadim", "? certs score ielts"],
    ["Institutni sirtqi bitirganman, IELTS 6 ga yetmadi", "uni.finished true; ? certs score ielts"],
    ["Не дотянул до IELTS 6", "? certs score ielts"],
    ["Завалил TOPIK 3", "? certs score topik"],
    ["TOPIK 2 imtihonidan 3-darajaga yiqildim", "? certs score topik"],
    ["I didn't get IELTS 6", "? certs score ielts"],
    ["не смог сдать IELTS на 6.5", "? certs score ielts"],
    ["IELTS 6.5 topshirdim lekin yiqildim", "? certs sure ielts"],
    ["IELTS 6.5 bor lekin viza ololmadim", "ielts 6.5"],
    ["IELTS practice test 6.5", "? certs trial ielts"],
    ["IELTS sinov imtihonida 7 oldim", "? certs trial ielts"],
    ["Onlayn testda IELTS 6 chiqdi", "? certs trial ielts"],
    ["IELTS 6.5 (mock)", "? certs trial ielts"],
    ["IELTS 6 bor, SAT mock test 1300", "ielts 6; ? certs trial sat"],
    ["Maktabni 2025 yilda bitirdim. IELTS sinov imtihonida 6 oldim 10.10.2026", "school.finished true; school.kind school; school.end_year 2025; ? certs trial ielts"],
    ["Окончил школу в 2025. Не дотянул до IELTS 6, сдавал 10.10.2026", "school.finished true; school.kind school; school.end_year 2025; ? certs score ielts"],
    ["IELTS General 6.5", "? certs general ielts"],
    ["IELTS General Training 7, хочу магистратуру", "level master; ? certs general ielts"],
  ],
  'asked about, felt, and a number of their own': [
    ["IELTS 6 bo'lsa qaysi universitetga kirsa bo'ladi?", "? certs sure ielts"],
    ["TOPIK 3 bo'lsa Koreyaga magistraturaga borsa bo'ladimi", "countries KR; level master; ? certs sure topik"],
    ["С IELTS 6 можно поступить в Германию?", "countries DE; ? certs sure ielts"],
    ["my English is like IELTS 6", "? certs sure ielts"],
    ["IELTS 6 darajasida bilaman", "? certs sure ielts"],
    ["Bilimim IELTS 6 ga teng", "? certs sure ielts"],
    ["Menda IELTS 6 bor, Koreyaga kira olamanmi?", "ielts 6; countries KR"],
    ["у меня IELTS 6.5, куда можно поступить?", "ielts 6.5"],
    ["IELTS 6.5 kerak ekan, menda 5", "? certs sure ielts; - ielts wish 6.5"],
    ["Для магистратуры нужно IELTS 6, а у меня 5.5", "level master; ? certs sure ielts; - ielts wish 6"],
    ["IELTS 6 olmoqchiman, menda 2 yil tajriba bor", "work_years 2; - ielts wish 6"],
  ],
  'the year of an exam': [
    ["IELTS 5.0 (2021 yil aprel)", "? certs expired ielts"],
    ["IELTS 7 taken in 2020", "? certs expired ielts"],
    ["IELTS 6.5 (2022)", "? certs expired ielts"],
    ["сдал IELTS 6.5 три года назад", "? certs expired ielts"],
    ["IELTS'im bor 6.5 lekin 2022 yilda olganman", "? certs expired ielts"],
    ["IELTS 6 muddati 1 oy oldin tugagan", "? certs expired ielts"],
    ["IELTS 5.5 sertifikatim 2020 yilda olingan, bakalavr tugatganman", "uni.degree bachelor; uni.finished true; ? certs expired ielts"],
    ["IELTS 6.5 2025 yilda olganman", "ielts 6.5 2025"],
    ["JLPT N2 2015 yilda olganman", "jlpt 4 2015"],
    ["IELTS 6, universitetni 2020 yilda bitirganman", "ielts 6; uni.finished true; uni.end_year 2020"],
  ],
  'money that is not theirs': [
    ["I owe the bank 10000 dollars", "? savings which_money 10000 USD"],
    ["Долг в банке 10000 долларов", "? savings which_money 10000 USD"],
    ["Bankdan 5000 dollar qarzim bor", "? savings which_money 5000 USD"],
    ["Yiliga 5000 dollar to'lay olmayman", "? budget which_money 5000 USD"],
    ["Не могу платить 5000 долларов в год", "? budget which_money 5000 USD"],
    ["I can't afford 5000 USD a year", "? budget which_money 5000 USD"],
    ["Не могу платить больше 5000 долларов в год", "budget 5000"],
    ["Yiliga 5000 dollardan ko'p to'lay olmayman", "budget 5000"],
    ["Otamning bankda 10000 dollari bor", "? savings whose 10000 USD"],
  ],
  'studies that are not over': [
    ["almost finished my bachelor degree", "? education finished"],
    ["Bakalavrni tugatganimdan keyin Koreyaga boraman", "countries KR; ? education finished"],
    ["Universitetni tugatgach ishlayman", "? education finished"],
    ["почти закончил университет", "? education finished"],
    ["after finishing school I want to study in Korea", "countries KR; ? education finished"],
    ["universitetni tugatib bo'ldim", "uni.finished true"],
  ],
  'no citizen of it': [
    ["Я не гражданин Казахстана, а Узбекистана", "? citizenship sure"],
    ["Men Qozog'iston fuqarosi emasman, O'zbekiston fuqarosiman", "citizenship UZ"],
    ["Koreyadan deport bo'lganman", ""],
  ],
  'nothing': [
    ["Salom yordam bering", ""],
    ["Universitetga kirmoqchiman", ""],
    ["Oliy ma'lumot olmoqchiman", ""],
    ["bugun havo yaxshi 25 daraja issiq", ""],
    ["Koreyada ob-havo qanday", ""],
    ["menga 3 ta pitsa kerak 50000 so'm", ""],
    ["kecha 2 soat futbol o'ynadik 3:2 yutdik", ""],
    ["Telefonim 90 123 45 67", ""],
    ["passport AB1234567", ""],
    ["Bo'yim 175 vaznim 70", ""],
    ["oyiga 500 dollar maosh olaman", ""],
    ["Hujjatlarni qanday topshiraman?", ""],
    ["Viza kerakmi?", ""],
    ["The weather is nice today, I like it", ""],
    ["How much does it cost?", ""],
    ["We sat and talked about the topic of the day", ""],
    ["Сегодня хорошая погода, пойдём гулять", ""],
    ["Рахмат катта", ""],
    ["2+2=4", ""],
  ],
  'a second set, written after the rules': [
    ["Qoraqalpoq davlat universitetini bitirganman fizika yo'nalishi, IELTS 6, Yaponiyada magistraturada o'qish niyatim bor", "uni.finished true; uni.major fizika; ielts 6; countries JP; level master"],
    ["men hali maktabda o'qiyman 10-sinfdaman ielts yo'q lekin tayyorlanyapman turkiyaga ketsam deyman", "school.finished false; school.kind school; countries TR; ? certs other_certs; - ielts none"],
    ["yoshim 27 da ikkita diplomim bor ingliz tilidan 7 ball ielts", "ielts 7; ? birth birth_day 27; ? education which_degree"],
    ["Bakalavr diplomim bor 2021 yilgi GPA 4.1 koreyada ishlab ham o'qimoqchiman", "uni.degree bachelor; uni.finished true; countries KR"],
    ["topik beshinchi daraja oldim seulda yashayman magistraturani shu yerda qilmoqchiman", "topik 5; level master"],
    ["kontrakt puli 4000 dollardan oshmasin bakalavr germaniya", "countries DE; ? budget which_money 4000 USD; ? level have_or_want"],
    ["otam ruxsat bermayapti lekin Koreyaga ketgim kelyapti ielts 5.5", "countries KR; ielts 5.5"],
    ["Мен 1999 йилда туғилганман, магистрман, PhD қилмоқчиман Америкада", "level phd; countries US; ? birth birth_day 1999; ? education finished"],
    ["menga til sertifikatisiz universitet kerak", ""],
    ["IELTS ballim 6.5, lekin speaking 5.5", "ielts 6.5 5.5"],
    ["Ассалому алайкум, мактабни 2025 йил битирдим, сертификатим йўқ, Корея коллежига кирмоқчиман", "school.finished true; school.kind school; school.end_year 2025; no_certs; countries KR; level college"],
    ["Закончила бакалавр ТГЭУ, экономика, GPA 86%, IELTS 6, хочу мастерс в Англии или Германии, нужен грант", "uni.degree bachelor; uni.finished true; uni.grade 86 100; ielts 6; level master; countries GB; countries DE; ? fields have_or_want; ? grant sure"],
    ["Я учусь на последнем курсе института, диплом получу в 2027, топик 4 гып", "uni.finished false; topik 4; ? education which_degree; ? term month 2027"],
    ["Нет ни сертификата, ни денег, только школа", "no_certs"],
    ["мне 30 лет, 5 лет опыта в IT, высшее образование, хочу магистратуру на английском языке в Европе", "work_years 5; uni.finished true; level master; ? birth birth_day 30"],
    ["IELTS сдавал 2 раза, последний 6.0", "? certs score ielts"],
    ["Сколько стоит обучение в Корее?", ""],
    ["Sertifikatim TOPIK 3, muddati 2027 gacha", "topik 3"],
    ["I'm 20, currently studying at university in Tashkent, 2nd year, want to transfer to Korea, TOPIK 3", "uni.finished false; level bachelor; countries KR; topik 3; ? education which_degree"],
    ["I finished school in 2023 with average grade 4.6 out of 5 and don't have any certificates", "school.finished true; school.kind school; school.end_year 2023; school.grade 4.6 5; no_certs"],
    ["My English is B2 but I have no certificate. I want a language course in Germany", "levels en 4; no_certs; level language; countries DE"],
    ["PhD in chemistry, have master's degree, IELTS 7", "uni.degree master; uni.finished true; ielts 7; ? level sure; ? fields have_or_want"],
    ["My budget is $8,000 per year and I need a full scholarship if possible", "budget 8000; grant nice"],
    ["Can I study without IELTS?", "? certs other_certs; - ielts none"],
    ["ишламайман ҳозир ўқимайман ҳам", ""],
    ["Men 25 yoshdaman, ayolman, 2 ta bolam bor", "? birth birth_day 25"],
    ["IELTS'im 6", "ielts 6"],
    ["ielts6.5 topik3", "ielts 6.5; topik 3"],
    ["akademik litseyda 2-kurs o'qiyman", "school.finished false; school.kind lyceum"],
    ["Magistratura 1 kursdaman lekin Koreyada qaytadan boshlamoqchiman", "uni.degree master; uni.finished false; countries KR"],
    ["IELTS olti", "ielts 6"],
    ["men 6 oyda ielts 7 olaman", "- ielts wish 7"],
  ],
};

for (const [name, list] of Object.entries(SENTENCES)) {
  describe(name, () => {
    it.each(list)('%s', (text, taken) => {
      const told = tell(text, TODAY);
      expect(short(told)).toBe(taken);
      // Every piece is really there, as it was typed.
      for (const { from } of [...told.found, ...told.asks, ...told.without]) {
        expect(from.text).not.toBe('');
        expect(text.slice(from.start, from.end)).toBe(from.text);
      }
    });
  });
}

const profile = (text: string) => withFacts(tell(text, TODAY).found, emptyProfile());

describe('the answers in the profile', () => {
  it("has all of the owner's example", () => {
    const p = profile('IELTS 5, I have finished university');
    expect(p.certs).toEqual([{ test: 'ielts', score: 5, date: '', number: '' }]);
    expect(p.uni).toMatchObject({ degree: 'bachelor', finished: true });
    expect(p.school.finished).toBe(true);
    // Not said, so not answered.
    expect([p.goals.level, p.extra.citizenship, p.extra.savings, p.goals.countries]).toEqual(['', '', null, []]);
  });

  it('marks what only follows from the words', () => {
    const { found } = tell('universitetni tugatganman', TODAY);
    expect(found.filter((x) => x.implied).map(value)).toEqual(['uni.degree bachelor', 'school.finished true']);
  });

  it('never makes a score of a level somebody gives themselves', () => {
    const p = profile('ingliz tilim B2');
    expect(p.certs).toEqual([]);
    expect(p.no_certs).toBe(false);
    expect(p.extra.levels).toEqual({ en: 4 });
  });

  it('leaves a missing IELTS open: there may be another certificate', () => {
    expect(profile("IELTS yo'q")).toEqual(emptyProfile());
    const [ask] = tell("IELTS yo'q", TODAY).asks;
    expect(withFacts(ask.options, emptyProfile()).no_certs).toBe(true);
  });

  it("keeps a base, adds to its lists and takes back «I don't know»", () => {
    const base = cleanProfile({
      person: { given: 'TEST' }, certs: [{ test: 'ielts', score: 6, date: '2026-01-10', number: 'A1' }, { test: 'topik', score: 2, date: '' }],
      goals: { countries: ['DE'] }, extra: { unsure: ['level', 'budget'] },
    });
    const p = withFacts(tell('IELTS 6, TOPIK 4, Koreyaga magistraturaga bormoqchiman', TODAY).found, base);
    expect(p.person.given).toBe('TEST');
    expect(p.certs).toEqual([{ test: 'ielts', score: 6, date: '2026-01-10', number: 'A1' }, { test: 'topik', score: 4, date: '', number: '' }]);
    expect(p.goals).toMatchObject({ countries: ['DE', 'KR'], level: 'master' });
    expect(p.extra.unsure).toEqual(['budget']);
    // The base itself stays as it was.
    expect(base.goals.countries).toEqual(['DE']);
    expect(base.certs[1].score).toBe(2);
  });

  it('takes a pressed answer to a question', () => {
    const { asks } = tell('diplomim bor', TODAY);
    const uni = asks[0].options.find((x) => x.at === 'uni.finished')!;
    expect(withFacts([uni], emptyProfile())).toMatchObject({ uni: { degree: 'bachelor', finished: true }, school: { finished: true } });
    const { asks: two } = tell('IELTS 6 5 bor', TODAY);
    expect(two[0].options.map(value)).toEqual(['ielts 6.5', 'ielts 6', 'ielts 5']);
  });

  it('puts on the buttons what stands nearest', () => {
    const options = (text: string, question: string) => tell(text, TODAY).asks.find((x) => x.question === question)!.options.map(value);
    expect(options('Goethe sertifikatim bor, B1', 'certs')).toEqual(['cefr_de 3']);
    expect(options('ielts 6 topik 3 yoq', 'certs')).toEqual(['topik 3']);
    // Several countries that are only named are one question.
    expect(options('ielts 6 topik 3 koreya italiya maktab bitirganman', 'countries')).toEqual(['goals.countries KR', 'goals.countries IT']);
    expect(options('SAT 1350 dan 1600', 'certs')).toEqual(['sat 1350', 'sat 1600']);
  });

  it('marks no transfer for somebody who begins anew', () => {
    for (const text of ["perevod qilmoqchi emasman, Koreyaga 1 kursdan boshlayman, universitetda 2 kursdaman", 'Не хочу переводом, хочу заново на бакалавриат в Корею, сейчас студент 1 курса', "I don't want to transfer, I want to start again in Germany, I am a second year student at university"])
      expect(profile(text).goals.transfer, text).toBeUndefined();
  });

  it('asks of each certificate that may be somebody else\'s by itself', () => {
    const { asks } = tell("Akam Koreyada o'qiydi IELTS 6, SAT 1200 bor", TODAY);
    expect(asks.map((x) => [x.why, x.options.map(value)])).toEqual([['whose', ['ielts 6']], ['whose', ['sat 1200']]]);
  });

  it('keeps the wish to go on elsewhere with the studies begun, as long as it is a bachelor\'s', () => {
    const p = profile("3-kursda o'qiyapman, Koreyaga perevod qilmoqchiman");
    expect(p.goals).toMatchObject({ level: 'bachelor', countries: ['KR'], transfer: true });
    expect(cleanProfile({ goals: { level: 'master' } }, p).goals.transfer).toBeUndefined();
    expect(profile("Koreyada bakalavr o'qimoqchiman").goals.transfer).toBeUndefined();
  });

  it('never puts what is told of somebody else in the profile', () => {
    expect(profile('мой брат учится в Корее, у него TOPIK 5')).toEqual(emptyProfile());
    expect(profile("o'g'lim 17 yoshda 11 sinfda o'qiydi Koreyaga bakalavrga yubormoqchiman")).toEqual(emptyProfile());
  });

  it('reads all apostrophes and both alphabets the same', () => {
    const all = ["o'qimoqchiman", 'o‘qimoqchiman', 'oʻqimoqchiman', 'o`qimoqchiman', 'o’qimoqchiman', 'oqimoqchiman', 'ўқимоқчиман', 'okimokchiman'].map((x) => short(tell(`Koreyada magistraturada ${x}`, TODAY)));
    expect(new Set(all)).toEqual(new Set(['countries KR; level master']));
  });

  it('stays quiet on empty and strange input, and reads no endless one', () => {
    for (const text of ['', '   ', '\n\n', '...', '😀😀', '%%%', '\0', "'''"]) expect(tell(text, TODAY)).toEqual({ found: [], asks: [], without: [] });
    const long = `${'men va siz '.repeat(2000)} IELTS 6.5`;
    expect(long.length).toBeGreaterThan(TELL_MAX);
    expect(tell(long, TODAY).found).toEqual([]);
  });

  it('gives a proper profile for any mixture of these words', () => {
    const words = Object.values(SENTENCES).flat().flatMap(([text]) => text.split(' '));
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 1500; i++) {
      const text = Array.from({ length: 1 + next(14) }, () => words[next(words.length)]).join(' ');
      const told = tell(text, TODAY);
      const p = withFacts(told.found, emptyProfile());
      expect(cleanProfile(p), text).toEqual(p);
      for (const { from } of [...told.found, ...told.asks, ...told.without]) expect(text.slice(from.start, from.end), text).toBe(from.text);
    }
  });
});

it('knows the field from the name of the studies, in three languages, and says nothing about one it does not know', () => {
  for (const major of ['Computer Science', 'informatika', 'Информатика']) expect([major, fieldsOf(major)]).toEqual([major, ['it']]);
  expect(fieldsOf('iqtisod fakulteti')).toEqual(['business']);
  expect(fieldsOf('Qwxz')).toEqual([]);
});
