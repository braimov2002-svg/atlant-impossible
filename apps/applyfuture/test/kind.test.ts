// Which paper is this? What is read on it, spelled as such papers are, and what must stay open.
import { describe, expect, it } from 'vitest';
import { isWhole, kindOf, paperOf, UNKNOWN } from '../src/shared/kind';

const type = (text: string, o?: Parameters<typeof kindOf>[1]) => kindOf(text, o).type;

describe('the kind of a paper from its words', () => {
  it('knows the usual ones in every language they come in', () => {
    const papers: [string, string][] = [
      ['International English Language Testing System\nTest Report Form\nOverall Band Score 5.0', 'language_cert'],
      ['TOPIK\n한국어능력시험 성적증명서\n3급', 'language_cert'],
      ['O‘ZBEKISTON RESPUBLIKASI\nPASPORT\nPASSPORT\nP<UZBNAMUNA<<ISM<<<<<<<<<<<<<<<<<', 'passport'],
      ['P<UZBNAMUNA<<ISM<<<<<<<<<<<<<<<<<\nFA0000000', 'passport'],
      ['O‘ZBEKISTON RESPUBLIKASI\nBAKALAVR DIPLOMI\nToshkent davlat universiteti', 'uni_diploma'],
      ['ДИПЛОМ БАКАЛАВРА\nТашкентский государственный университет', 'uni_diploma'],
      ['Diplomga ilova\nToshkent davlat universiteti\nFanlar, baholar', 'uni_transcript'],
      ['ПРИЛОЖЕНИЕ К ДИПЛОМУ\nТашкентский университет', 'uni_transcript'],
      ['Academic Transcript\nState University\nGPA 3.4', 'uni_transcript'],
      ['ATTESTAT\nUmumiy o‘rta ta’lim to‘g‘risida', 'school_diploma'],
      ['АТТЕСТАТ о среднем общем образовании', 'school_diploma'],
      ['Приложение к аттестату о среднем общем образовании', 'school_transcript'],
      ['KASB-HUNAR KOLLEJI DIPLOMI', 'school_diploma'],
      ['Tug‘ilganlik haqida guvohnoma', 'birth_certificate'],
      ['Справка о составе семьи', 'family_certificate'],
      ['Sudlanmaganlik to‘g‘risida ma’lumotnoma', 'criminal_record'],
      ['BANK BALANCE CERTIFICATE\nPassport No: FA0000000', 'bank_statement'],
      ['Letter of Recommendation\nTo whom it may concern', 'recommendation'],
      ['Curriculum Vitae\nEducation: Bachelor of Science, State University\nIELTS 6.5\nWork experience', 'cv'],
      ['Certificate of Enrollment\nState University', 'enrollment'],
      ['This is to certify that the medium of instruction was English. State University', 'moi'],
      ['Motivation letter\nI finished school in 2024 and want to study at your university', 'motivation'],
    ];
    expect(papers.map(([text]) => type(text))).toEqual(papers.map(([, want]) => want));
  });
  it('names the exam, from its result or its heading', () => {
    expect(kindOf('Overall Band Score 5.0', { tests: ['ielts'] })).toEqual({ ...UNKNOWN, type: 'language_cert', about: 'ielts' });
    expect(kindOf('TOEFL iBT Score Report').about).toBe('toefl');
  });
  it('does not take a diploma that names a result for a certificate', () => {
    expect(type('MASTER OF SCIENCE\nState University\nadmitted with IELTS', { tests: ['ielts'] })).toBe('uni_diploma');
  });
  it('leaves open what the words do not say', () => {
    expect(kindOf('')).toEqual(UNKNOWN);
    expect(kindOf('Good morning, the weather is fine today. Please bring your passport tomorrow, we meet at the usual place beside the old station, and do not forget the tickets.')).toEqual({ ...UNKNOWN });
    // School or university? Only the person knows, or their answers.
    expect(type('Transcript of records\nMathematics 5')).toBe('');
    expect(type('Transcript of records\nMathematics 5', { upper: true })).toBe('uni_transcript');
    expect(type('Transcript of records\nMathematics 5', { upper: false })).toBe('school_transcript');
  });
  it('tells a translation and an apostille from the paper itself', () => {
    expect(kindOf('Translated from Uzbek into English\nDiploma of Bachelor\nThis is to certify that the holder of the diploma has finished the State University and was awarded')).toMatchObject({ type: 'uni_diploma', part: 'translation', lang: 'en' });
    expect(kindOf('APOSTILLE (Convention de La Haye du 5 octobre 1961)')).toMatchObject({ type: '', part: 'apostille' });
  });
});

describe('what goes among the documents', () => {
  it('waits until everything needed is said', () => {
    expect([UNKNOWN, { ...UNKNOWN, type: 'language_cert' as const }, { ...UNKNOWN, type: 'uni_diploma' as const, part: 'translation' as const }].map(isWhole)).toEqual([false, false, false]);
    expect(isWhole({ ...UNKNOWN, type: 'passport' })).toBe(true);
  });
  it('keeps an exam that is not on our list as another paper, by its name', () => {
    expect(paperOf({ ...UNKNOWN, type: 'language_cert', about: 'none' }, 'multilevel B2.pdf')).toEqual({ type: 'other', part: 'main', lang: '', about: '', title: 'multilevel B2' });
    expect(paperOf({ ...UNKNOWN, type: 'language_cert', about: 'ielts' }, 'a.pdf')).toEqual({ type: 'language_cert', part: 'main', lang: '', about: 'ielts', title: '' });
  });
  it('has parts only where the server takes them', () => {
    expect(paperOf({ ...UNKNOWN, type: 'passport', part: 'apostille' }, 'p.pdf').part).toBe('main');
  });
});
