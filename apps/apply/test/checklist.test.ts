import { describe, expect, it } from 'vitest';
import { askFor, blockers, matchNeeds, needsOf, progress, type DocLike } from '../src/shared/checklist';
import { program, student, TODAY } from './sample';

const doc = (type: string, over: Partial<DocLike> = {}): DocLike =>
  ({ id: 1, type, part: 'main', lang: '', status: 'uploaded', expires_on: null, reason: '', ...over }) as DocLike;
const keys = (l: { key: string }[]) => l.map((n) => n.key);

describe('documents of one application', () => {
  it('apostille and translation become separate parts', () => {
    expect(keys(needsOf(program(), student()))).toEqual([
      'passport:main', 'photo:main', 'school_diploma:main', 'school_diploma:apostille', 'school_diploma:translation',
      'school_transcript:main', 'language_cert:main', 'bank_statement:main', 'recommendation:main', 'application_form:main',
    ]);
  });

  it('only what is needed now, from the student, blocks', () => {
    const items = matchNeeds(needsOf(program(), student()), [], TODAY);
    expect(keys(blockers(items))).toEqual([
      'passport:main', 'photo:main', 'school_diploma:main', 'school_diploma:apostille', 'school_diploma:translation', 'school_transcript:main', 'language_cert:main',
    ]);
    expect(items.find((i) => i.type === 'recommendation')!.state).toBe('optional');
    expect(items.find((i) => i.type === 'application_form')!.state).toBe('staff');
    expect(progress(items)).toEqual({ done: 0, total: 7 });
  });

  it('a translation in any accepted language is enough', () => {
    const needs = needsOf(program(), student());
    const find = (lang: string) => matchNeeds(needs, [doc('school_diploma', { part: 'translation', lang: lang as never })], TODAY).find((i) => i.key === 'school_diploma:translation')!.state;
    expect(find('ko')).toBe('uploaded');
    expect(find('en')).toBe('uploaded');
    expect(find('ru')).toBe('missing');
  });

  it('a rejected or expired document blocks', () => {
    const items = matchNeeds(needsOf(program(), student()), [
      doc('passport', { expires_on: '2026-12-01', status: 'verified' }), doc('photo', { status: 'rejected', reason: 'dark' }), doc('language_cert', { status: 'verified' }),
    ], TODAY);
    expect(items.find((i) => i.type === 'passport')!.state).toBe('expired');
    expect(items.find((i) => i.type === 'photo')).toMatchObject({ state: 'rejected', reason: 'dark' });
    expect(keys(blockers(items))).toContain('passport:main');
    expect(keys(blockers(items))).toContain('photo:main');
    expect(keys(blockers(items))).not.toContain('language_cert:main');
  });

  it('a pupil who has not finished school brings a certificate from the school instead', () => {
    const pupil = student({ school: { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' } });
    const items = matchNeeds(needsOf(program(), pupil), [], TODAY);
    const now = keys(blockers(items));
    expect(now).toContain('enrollment:main');
    expect(now).not.toContain('school_diploma:main');
    expect(items.find((i) => i.key === 'school_diploma:main')!.later).toBe(true);
  });

  it('the certificate is asked for only when the program needs one', () => {
    const free = needsOf(program({ tests: [], tests_required: false }), student());
    expect(free.find((n) => n.type === 'language_cert')!.required).toBe(false);
    const silent = needsOf(program({ docs: [{ type: 'passport', required: true }] }), student());
    expect(silent.find((n) => n.type === 'language_cert')!.required).toBe(true);
  });

  it('staff can ask for more', () => {
    const needs = askFor(needsOf(program(), student()), [{ type: 'medical', note: 'Forma 086' }, { type: 'recommendation' }, { type: 'other', note: 'A' }, { type: 'other', note: 'B' }]);
    expect(needs.find((n) => n.type === 'medical')).toMatchObject({ key: 'medical:main', required: true, note: { uz: 'Forma 086' } });
    expect(needs.filter((n) => n.type === 'recommendation')).toMatchObject([{ required: true }]);
    expect(keys(needs).filter((k) => k.startsWith('other'))).toEqual(['other:main', 'other2:main']);
  });

  it('nobody gets by without the basics, whatever the published list says', () => {
    const empty = needsOf(program({ docs: [] }), student());
    expect(keys(empty)).toEqual(['passport:main', 'school_diploma:main', 'school_transcript:main', 'photo:main', 'language_cert:main']);
    expect(empty.filter((n) => n.usual).map((n) => n.type)).toEqual(['passport', 'school_diploma', 'school_transcript', 'photo']);
    expect(keys(needsOf(program({ docs: [], level: 'master' }), student()))).toContain('uni_diploma:main');

    const short = needsOf(program({ docs: [{ type: 'school_diploma', required: true, apostille: true }, { type: 'bank_statement', required: true }], tests: [], tests_required: null }), student());
    expect(keys(short)).toEqual(['passport:main', 'school_transcript:main', 'school_diploma:main', 'school_diploma:apostille', 'bank_statement:main']);
    expect(short.filter((n) => n.usual).map((n) => n.type)).toEqual(['passport', 'school_transcript']);
    // A complete list stays exactly as the university has it.
    expect(needsOf(program(), student()).some((n) => n.usual)).toBe(false);
  });
});
