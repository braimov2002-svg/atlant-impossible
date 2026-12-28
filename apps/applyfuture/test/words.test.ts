// What stands on the screens, drawn as it is there: a possible interview, money after admission, days nobody has compared,
// an average on another scale, the money one can pay, and the way through the Studienkolleg. Each has words of its own.
import { readFileSync } from 'node:fs';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Uni } from '../src/client/choose/unis';
import { Ctx, type AppCtx } from '../src/client/context';
import { Dates } from '../src/client/program/dates';
import { Needs } from '../src/client/program/needs';
import { makeSay } from '../src/client/say';
import { Result } from '../src/client/way/result';
import type { Intake, Program } from '../src/shared/catalog';
import type { Chosen } from '../src/shared/choose';
import { roundsFor } from '../src/shared/choose';
import { readDraft } from '../src/shared/facts';
import { findAll } from '../src/shared/find';
import { LANGS, uzText, type Lang, type Level } from '../src/shared/names';
import { compile } from '../src/shared/publish';
import { DEFAULT_RULES } from '../src/shared/rounds';
import type { Catalog, CatalogUniversity } from '../src/shared/types';
import { readingOf, waysFor } from '../src/shared/ways';
import { demoCatalog, recordOf } from './demo';
import { NOW } from './people';
import { cert, intake, program, student, sure, TODAY, university } from './sample';

// Drawn once and in no browser: a store is read as it stands.
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  return { ...react, useSyncExternalStore: (_: unknown, now: () => unknown) => now() };
});

// As on a wide screen: every part of a page lies open.
vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });

const plain = (html: string) => html.replace(/<\/(p|li|h\d|small|div|b|legend)>/g, '\n').replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replace(/[ \u00a0]+/g, ' ').replaceAll('\u2011', '-').replace(/ ?\n[\n ]*/g, '\n');
const draw = (lang: Lang, page: ReactElement) => plain(renderToStaticMarkup(createElement(Ctx.Provider, { value: { lang, user: null } as unknown as AppCtx }, page)));
const times = (text: string, word: string) => text.split(word).length - 1;

const open = intake({ open: '2026-12-01', close: '2027-03-01' });
const at = (...programs: Program[]): Catalog => ({ ...demoCatalog(), universities: [{ ...university({ programs }), id: 1 } as CatalogUniversity] });
const one = (over: Partial<Program>) => at(program({ intakes: [open], routes: [cert('ielts', 6)], ...over }));
const READY = ['passport', 'photo', 'school_diploma', 'school_transcript', 'uni_diploma', 'uni_transcript', 'language_cert', 'application_form'];
const who = (over: Record<string, unknown> = {}) => student({ goals: { level: 'bachelor' }, ...over, extra: { citizenship: 'UZ', parents: 'same', ready: READY, ...(over.extra as object) } });
const result = (lang: Lang, c: Catalog, profile = who(), level: Level = 'bachelor') => {
  const levels = waysFor(c, profile, NOW);
  const me = { profile, catalog: c, chips: [], busy: false, reload: () => {}, tell: () => {} } as never;
  return draw(lang, createElement(Result, { me, levels, level: levels.find((l) => l.level === level)!, head: { current: null } }));
};
const card = (lang: Lang, c: Catalog, profile = who()) => {
  const [x] = findAll(c, profile, NOW);
  return { x, needs: draw(lang, createElement(Needs, { x, profile, blank: false, staff: false })), dates: draw(lang, createElement(Dates, { x, today: TODAY })), acts: makeSay(lang).acts(x, x.university) };
};
const choice = (lang: Lang, c: Catalog, profile = who()) => {
  const reading = readingOf(findAll(c, profile, NOW)[0]);
  const rounds = roundsFor(reading.found.program, profile, TODAY, DEFAULT_RULES, false);
  return draw(lang, createElement(Uni, { c: { university: reading.found.university, reading, options: [reading], rounds, round: rounds[0], why: 'nearest' } as unknown as Chosen }));
};
/** The same in every language: `words` in the order of LANGS. */
const each = (words: [string, string, string], page: (lang: Lang) => string, n = 1) => LANGS.forEach((lang, i) => expect([lang, times(page(lang), i ? words[i] : uzText(words[0]))]).toEqual([lang, n]));

describe('an interview or a test that is only possible', () => {
  const note = { uz: 'Faqat ayrimlar chaqiriladi.', ru: 'Приглашают только некоторых.', en: 'Only some are invited.' };
  const may = (form: 'interview' | 'exam') => one({ interview: 'maybe', needs: [...program().needs, { kind: 'interview', value: { form }, soft: true, note, proof: sure() }] });
  it('stands once among the requirements, with what the page says, and nothing says that it will come', () => {
    each(["Suhbat bo'lishi mumkin", 'Возможно собеседование', 'There may be an interview'], (l) => card(l, may('interview')).needs);
    each(["Universitetning kirish imtihoni bo'lishi mumkin", 'Возможен вступительный экзамен университета', 'There may be an entrance exam of the university'], (l) => card(l, may('exam')).needs);
    const { x, needs, acts } = card('en', may('interview'));
    expect(x.group).toBe('b');
    expect(times(needs, 'Only some are invited.')).toBe(1);
    expect(needs).not.toMatch(/Still ahead|recommended/);
    expect(makeSay('en').fits(x).join()).not.toMatch(/interview/);
    expect(acts.at(-1)!.text).toMatch(/may invite you/);
  });
  it('is no way «through» it, in the results and in the choice', () => {
    each(["Topshirish mumkin, suhbat bo'lishi mumkin", 'Можно подавать, возможно собеседование', 'You can apply, there may be an interview'], (l) => result(l, may('interview')));
    each(["Topshirish mumkin, kirish imtihoni bo'lishi mumkin", 'Можно подавать, возможен вступительный экзамен', 'You can apply, there may be an entrance exam'], (l) => choice(l, may('exam')));
    expect(result('en', may('interview'))).not.toMatch(/Through an interview|You meet all/);
  });
  it('beside an exam that is sure to come, that one is named', () => {
    const both = one({ needs: [{ kind: 'interview', value: {}, soft: true, proof: sure() }, { kind: 'interview', value: { form: 'exam' }, proof: sure() }] });
    expect(result('en', both)).not.toContain('You can apply, there may be');
  });
});

describe('money', () => {
  const bank = (later?: true) => one({ needs: [...program().needs, { kind: 'funds', value: { amount: 20_000_000, currency: 'KRW' }, proof: sure() }], docs: [{ type: 'bank_statement', required: true, ...(later && { later }), proof: sure() }] });
  const poor = who({ extra: { savings: 5000 } });
  it('shown only after admission is no thing that is missing today', () => {
    each(["Bankdagi pul faqat qabul qilingandan keyin ko'rsatiladi: 20 000 000 KRW", 'Деньги в банке показывают только после зачисления: 20 000 000 KRW', 'Money in the bank is shown only after admission: 20,000,000 KRW'], (l) => result(l, bank(true), poor));
    each(['topshirishga xalaqit bermaydi', 'подать заявку это не мешает', 'does not keep anybody from applying'], (l) => card(l, bank(true), poor).needs);
    expect(choice('en', bank(true), poor)).toContain('only after admission');
    // Whoever has to wait for the opening reads it there too.
    const later = { ...bank(true), universities: bank(true).universities.map((u) => ({ ...u, programs: u.programs.map((p) => ({ ...p, intakes: [intake()] })) })) };
    expect(choice('en', later, poor)).toMatch(/Opens on[^]*only after admission/);
    expect(result('en', bank(true), poor)).not.toContain('Not settled on the official page');
    expect(card('en', bank(true), poor).acts[0].text).toBe('Find out by which day after admission the money has to be shown.');
    // With the application it is one.
    expect(result('en', bank(), poor)).toContain('One step away');
  });
  it('so close that the rate decides is a question about the rate', () => {
    const { needs, acts } = card('en', bank(), who({ extra: { savings: 14_000 } }));
    expect(needs).toContain('depends on the exchange rate');
    expect(acts[0].text).toMatch(/exchange rate/);
  });
});

describe('an average on another scale', () => {
  const asks = (on: object) => one({ level: 'master', needs: [{ kind: 'grade', value: { on }, proof: sure() }] });
  const with_ = (grade: number) => who({ goals: { level: 'master' }, uni: { degree: 'bachelor', finished: true, end_year: 2025, grade, scale: '5' } });
  it('looks low by a simple conversion: a question to the university, and never a refusal', () => {
    each(["O'rtacha bahoyingiz oddiy hisobda past ko'rinadi, universitetdan so'rang", 'При простом пересчёте ваш средний балл кажется низким, спросите университет', 'By a simple conversion your average looks low, ask the university'], (l) => result(l, asks({ 100: 85 }), with_(3.2), 'master'));
    each(['Bu rad javobi emas', 'Это не отказ', 'This is no refusal'], (l) => card(l, asks({ 100: 85 }), with_(3.2)).needs);
    const { x, acts } = card('en', asks({ 100: 85 }), with_(3.2));
    expect([x.group, acts.map((a) => a.kind)]).toEqual(['c', ['ask_them']]);
    expect(acts[0].text).toMatch(/converts your average, and whether that is enough/);
  });
  it('that is only close is not called low', () => {
    const near = card('en', asks({ 100: 78 }), with_(4)).needs;
    expect(near).toContain('this is borderline');
    expect(near).not.toContain('looks low');
  });
});

describe('days that nobody has compared yet', () => {
  const days = { open: null, close: null, result: null, start: null, sure: false };
  const unseen: Intake = intake({ ...days, proof: { state: 'unknown', src: -1, at: '' } });
  const silent: Intake = intake({ ...days, proof: { state: 'unknown', src: 0, at: TODAY } });
  it('are not checked, and nobody is told that they are not published', () => {
    const c = one({ intakes: [unseen] });
    each(["qabul kunlari tekshirilmagan, rasmiy sahifaga qarang", 'даты приёма не проверены, посмотрите на официальной странице', 'dates not checked, look at the official page'], (l) => result(l, c).toLowerCase());
    each(['Kunlari tekshirilmagan, rasmiy sahifaga qarang', 'Даты не проверены, посмотрите на официальной странице', 'The dates are not checked, look at the official page'], (l) => card(l, c).dates);
    each(['Kunlari tekshirilmagan, rasmiy sahifaga qarang', 'Даты не проверены, посмотрите на официальной странице', 'The dates are not checked, look at the official page'], (l) => choice(l, c));
    const { dates, acts } = card('en', c);
    expect(dates + choice('en', c)).not.toMatch(/not published|has not announced/i);
    expect(times(choice('en', c), 'not checked')).toBe(1);
    expect([acts[0].title, acts[0].href]).toEqual(['Look up the dates on the official page', 'https://example.edu']);
  });
  it('and where the page itself is silent, that is still said', () => {
    const c = one({ intakes: [silent] });
    expect(card('en', c).dates).toContain('The dates are not published yet.');
    expect(choice('en', c)).toContain('has not announced the days yet');
  });
});

describe('the money one can pay in a year', () => {
  const fee = (usd: number) => ({ kind: 'tuition' as const, min: usd, max: usd, currency: 'USD' as const, per: 'year' as const, year: 2027, proof: sure() });
  const c = at(...[[fee(1000)], [fee(1500)], [fee(9000)], []].map((fees, i) => program({ code: `p${i}`, intakes: [open], fees })));
  it('is told in one line, with what is dearer and what is not known', () => {
    each([
      "Yiliga 2 000 USD gacha to'lab o'qish mumkin: 2 ta dastur. Qimmatroq: 1 ta. Narxi noma'lum: 1 ta. Ro'yxatda hammasi bor.",
      'Обучение до 2 000 USD в год возможно в 2 программах. Дороже: 1. Цена неизвестна: 1. В списке остались все.',
      'Tuition of up to $2,000 a year is possible in 2 programmes. 1 costs more. Of 1 the price is not known. All of them stay in the list.',
    ], (l) => result(l, c, who({ goals: { level: 'bachelor', budget: 2000 } })));
    expect(result('en', c, who({ goals: { level: 'bachelor', budget: 10 } }))).toContain('No programme with tuition of up to $10 a year is known so far. 3 cost more.');
  });
  it('is not mentioned to whoever has not told it', () => {
    expect(result('en', c)).not.toMatch(/Tuition of up to|cost more/);
  });
});

describe('the way through the Studienkolleg', () => {
  const file = new URL('../catalog/drafts/de/uni-leipzig.json', import.meta.url);
  const leipzig = { ...compile(recordOf(readDraft(JSON.parse(readFileSync(file, 'utf8'))).draft)), id: 1, accreditations: [{ body: '', proof: sure(-1) }] } as CatalogUniversity;
  const c = { ...demoCatalog(), universities: [leipzig] };
  const leaver = (countries: string[]) => who({ certs: [], no_certs: true, goals: { level: 'bachelor', countries } });
  it('says for whom it is, by its own name, and leaves open which one is theirs', () => {
    each(["Bu yo'l attestati Germaniya universitetiga to'g'ridan-to'g'ri qabul bermaydiganlar uchun", 'Этот путь для тех, чей аттестат не даёт прямого доступа в вузы Германии', 'This way is for school certificates that give no direct entry to a university in Germany'], (l) => result(l, c, leaver(['DE'])));
    each(["Studienkollegda o'qing", 'Окончите Studienkolleg', 'Go through the Studienkolleg'], (l) => result(l, c, leaver(['DE'])));
  });
  it('is in sight for whoever wants Germany, and never cut off for the others', () => {
    const order = (countries: string[]) => { const page = result('en', c, leaver(countries)); return page.indexOf('This way is for school') < page.indexOf('Other ways ('); };
    expect([order(['DE']), order([])]).toEqual([true, false]);
    expect(result('en', c, leaver([]))).toContain('This way is for school');
  });
});

it('years at another university that a transfer asks for are no answer the person gave', () => {
  const c = one({ needs: [...program().needs, { kind: 'other', group: 'transfer', value: null, note: { uz: 'Ikki yil o‘qigan bo‘lish.', ru: 'Два года учёбы.', en: 'Two years of study.' }, proof: sure() }] });
  const { needs, acts } = card('en', c);
  expect(needs).toContain('Not open to people straight from school');
  expect(needs).not.toMatch(/according to the answer/);
  expect(acts[0].title).toBe('Study at another university first');
});
