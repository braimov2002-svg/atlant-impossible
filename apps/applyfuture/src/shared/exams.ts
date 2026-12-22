// Where one registers for an exam or reads about it: the site of the body that runs it.
import type { TestKey } from './names.ts';

export const EXAM_SITES: Partial<Record<TestKey, string>> = {
  ielts: 'https://ielts.org/take-a-test/booking-your-test',
  toefl: 'https://www.ets.org/toefl/ibt/register',
  duolingo: 'https://englishtest.duolingo.com/applicants',
  pte: 'https://www.pearsonpte.com/test-takers/book-a-test',
  toeic: 'https://www.ets.org/toeic/test-takers/listening-reading/register.html',
  teps: 'https://www.teps.or.kr/',
  topik: 'https://www.topik.go.kr/TWMAIN/TWMAIN0010.do',
  kiip: 'https://www.immigration.go.kr/immigration/1571/subview.do',
  jlpt: 'https://www.jlpt.jp/sp/e',
  hsk: 'https://www.chinesetest.cn/hsk',
  testdaf: 'https://www.testdaf.de/de/',
  cefr_de: 'https://www.goethe.de/ins/uz/de/spr/prf.html',
  cefr_fr: 'https://www.france-education-international.fr/en/diplome/delf-tout-public',
  cefr_es: 'https://examenes.cervantes.es/es/dele/que-es',
  cefr_en: 'https://www.cambridgeenglish.org/exams-and-tests/register-for-an-exam/',
  cefr_tr: 'https://sinav.yee.org.tr/',
  cefr_pl: 'https://certyfikatpolski.pl/en/registration-for-the-examination/',
  cefr_cs: 'https://ujop.cuni.cz/en/exam/czech-language-certificate-exam',
  cefr_hu: 'https://eclexam.eu/european-exam-centers/',
  sat: 'https://satsuite.collegeboard.org/sat/registration',
  act: 'https://www.act.org/the-act',
  gre: 'https://www.ets.org/gre/test-takers/general-test/register.html',
  gmat: 'https://www.gmac.com/gmat',
};
