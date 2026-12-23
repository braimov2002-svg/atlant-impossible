// scripts/check-catalog.mjs: what is wrong with a draft file comes out before anybody imports it.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { PROGRAM_TABLES } from '../src/shared/facts';
import { demoFiles } from './demo';

type Fact = { source?: string; quote?: string } & Record<string, unknown>;
type Programme = Fact & Record<(typeof PROGRAM_TABLES)[number], Fact[]>;
type File = { slug: string; country: string; accreditations: Fact[]; programs: Programme[] } & Record<string, unknown>;

// Every test starts the script a few times.
vi.setConfig({ testTimeout: 30_000 });
const SCRIPT = fileURLToPath(new URL('../scripts/check-catalog.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
afterAll(() => rmSync(dir, { recursive: true }));

const run = (args: string[], cwd = dir) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
let n = 0;
/** What it says of these files; `texts`: of the pages they quote. */
function check(files: Record<string, unknown>, texts?: Record<string, string>) {
  const root = join(dir, String(++n));
  const write = (folder: string, list: Record<string, unknown>) => {
    for (const [name, x] of Object.entries(list)) {
      mkdirSync(dirname(join(root, folder, name)), { recursive: true });
      writeFileSync(join(root, folder, name), typeof x === 'string' ? x : JSON.stringify(x));
    }
  };
  write('drafts', files);
  write('texts', texts ?? {});
  const { status, stdout } = run([...(texts ? ['--texts', 'texts'] : []), 'drafts'], root);
  const lines = stdout.replaceAll('drafts/', '').trim().split('\n').map((l) => l.trim());
  return { status, lines: lines.slice(0, -1), sum: lines.at(-1) };
}
/** A demo file, with a change. */
function draft(slug = 'demo-haedong', change: (f: File) => void = () => {}): File {
  const f = structuredClone(demoFiles().find((x) => x.slug === slug)) as File;
  change(f);
  return f;
}
const HERE = 'kr/demo-haedong.json';

describe('a file', () => {
  it('that is good passes; it is said what a student would still not find out', () => {
    const all = Object.fromEntries(demoFiles().map((f) => [`${String(f.country).toLowerCase()}/${f.slug}.json`, f]));
    expect(check(all)).toEqual({
      status: 0, lines: ['· de/demo-lindental.json', 'bachelor-business: not determined: language'], sum: '4 institutions, 11 programmes, 141 facts (1 the pages do not say), 0 files with problems',
    });
  });

  it('names the page of every fact, and knows every field', () => {
    const { status, lines, sum } = check({
      [HERE]: draft('demo-haedong', (f) => {
        f.motto = 'Per aspera';
        delete f.accreditations[0].source;
        f.programs[0].intakes[0].source = 'brochure';
        f.programs[1].tuition_fees[0].price = 5;
        delete f.programs[1].language_routes[0].quote;
      }),
    });
    expect([status, lines[0]]).toEqual([1, `✗ ${HERE}`]);
    expect(lines.slice(1).sort()).toEqual([
      '✗ accreditations.0.source:required', '✗ motto:unknown', '✗ programs.0.intakes.0.source:unknown', '✗ programs.1.language_routes.0.quote:required', '✗ programs.1.tuition_fees.0.price:unknown',
    ]);
    expect(sum).toMatch(/^1 institutions, .* 1 files with problems$/);
  });

  it('has the words of the page, also when a file of the catalog may do without', () => {
    const { status, lines } = check({ [HERE]: draft('demo-haedong', (f) => { f.accreditations[0].quote = null!; }) });
    expect([status, lines]).toEqual([1, [`✗ ${HERE}`, '✗ quote null: a draft gives the words of its page, only the catalog itself may leave them out']]);
  });

  it('a rule for the citizens of a country that is not there would hold for nobody', () => {
    const { status, lines } = check({
      [HERE]: draft('demo-haedong', (f) => {
        const [first, second] = f.programs[0].intakes;
        first.citizenship = 'UK';
        second.citizenship = 'GB';
      }),
    });
    expect([status, ...lines]).toEqual([1, `✗ ${HERE}`, '✗ programs.0.intakes.0.citizenship:invalid']);
  });

  it('a sum, score or day that its own quote does not show is told for a second look', () => {
    /** What is said of the first price when the row has these values. */
    const fee = (row: object) => check({ [HERE]: draft('demo-haedong', (f) => void Object.assign(f.programs[0].tuition_fees[0], row)) });
    const at = 'bachelor-hospitality.tuition_fees.0:';
    expect(fee({ amount_min: 3_100_000, amount_max: null, quote: 'Tuition 3,700,000 KRW' })).toMatchObject({ status: 0, lines: [`· ${HERE}`, `${at} 3100000 is not in its quote`] });
    for (const quote of ['Tuition 3,100,000 KRW', '3 100 000 won', '3.100.000 KRW', '등록금 310만원', 'KRW 3.1 million', 'Tuition３,１００,０００']) expect(fee({ amount_min: 3_100_000, amount_max: null, quote }).lines, quote).toEqual([]);
    expect(fee({ amount_min: 0, amount_max: null, quote: 'No tuition is charged' }).lines).toEqual([]);

    const round = (closes: string, quote: string) => check({ [HERE]: draft('demo-haedong', (f) => {
      f.programs[0].intakes = [{ term: '2027-09', closes, source: f.programs[0].intakes[0].source, quote }];
    }) }).lines.filter((l) => /is not in its quote/.test(l));
    for (const quote of ['until 5 April 2027', 'Apr. 5, 2027', '2027.04.05.(Mon) 17:00', '~ 4/5', '4월 5일까지']) expect(round('2027-04-05', quote), quote).toEqual([]);
    expect(round('2027-04-05', 'until 4 May 2027, results in April')).toEqual(['bachelor-hospitality.intakes.0: 2027-04-05 is not in its quote']);
  });

  it('the first day a certificate counts from has to stand in its quote as well, and papers nobody could list are told', () => {
    const { status, lines } = check({ [HERE]: draft('demo-haedong', (f) => {
      const p = f.programs[0];
      Object.assign(p.language_routes.find((r) => r.kind === 'certificate')!, { issued_from: '2025-02-04' });
      p.required_documents.push({ type: 'uni_diploma', said: false, source: p.required_documents[0].source });
    }) });
    expect(status).toBe(0);
    expect(lines.join('\n')).toMatch(/2025-02-04 is not in its quote/);
    expect(lines.join('\n')).toMatch(/bachelor-hospitality: not determined: papers/);
  });

  it('one without a proof of recognition may come in, and the list of what is missing begins with it', () => {
    const { status, lines } = check({ [HERE]: draft('demo-haedong', (f) => {
      f.accreditations = [];
      f.programs[0].tuition_fees = [];
    }) });
    expect([status, ...lines]).toEqual([
      0, `· ${HERE}`, 'no proof of recognition: students see nothing of it until somebody has added one from the official register',
      'bachelor-hospitality: not determined: price, application fee',
    ]);
  });

  it('lies where it belongs, under its own name, and only once', () => {
    const { status, lines, sum } = check({ 'de/demo-haedong.json': draft(), 'kr/haedong.json': draft(), 'kr/demo-hangang.json': draft('demo-hangang'), 'kr/half.json': '{"slug":' });
    expect(status).toBe(1);
    expect(lines.slice(0, 5)).toEqual([
      '✗ de/demo-haedong.json', "✗ country KR is not the folder's name",
      '✗ kr/haedong.json', `✗ slug "demo-haedong" is not the file's name`, '✗ the same slug is in de/demo-haedong.json',
    ]);
    // One that cannot be read does not keep the others from being looked at.
    expect(lines.slice(5)).toEqual(['✗ kr/half.json', expect.stringMatching(/^✗ .*JSON/)]);
    expect(sum).toContain('3 institutions');
    expect(sum).toContain('3 files with problems');
  });

  it('can be checked from its own folder too', () => {
    check({ [HERE]: draft() });
    expect(run(['demo-haedong.json'], join(dir, String(n), 'drafts/kr')).status).toBe(0);
  });
});

describe('--texts: a quote stands on its page, word for word', () => {
  /** The pages a file quotes, with nothing but the quotes on them. */
  function pagesOf(f: File) {
    const pages: Record<string, string> = {};
    const facts = [...f.accreditations, ...f.programs.flatMap((p) => [p, ...PROGRAM_TABLES.flatMap((t) => p[t] ?? [])])];
    for (const { source, quote } of facts) if (quote) pages[`${f.slug}/${source}.txt`] = `${pages[`${f.slug}/${source}.txt`] ?? 'Home | Contact'}\n${quote}\n`;
    return pages;
  }
  const PAGE = 'demo-haedong/guide.txt';
  /** What is said when the price is quoted like this from a page with this text. */
  function price(quote: string, page: string) {
    const f = draft();
    const texts = pagesOf(f);
    f.programs[0].tuition_fees[0].quote = quote;
    const { status, lines } = check({ [HERE]: f }, { ...texts, [PAGE]: `${texts[PAGE].replace('Tuition 3100000 KRW per semester', '')}${page}` });
    return status ? lines.slice(1).filter((l) => l.startsWith('✗')) : 'good';
  }
  const at = '✗ bachelor-hospitality.tuition_fees.0: the quote is not on the page "guide":';

  it('the demo files do not claim more than their pages say', () => {
    const f = draft();
    expect(check({ [HERE]: f }, pagesOf(f))).toMatchObject({ status: 0, lines: [] });
  });

  it('a wrong figure comes out, with its place', () => {
    expect(price('Tuition 3,100,000 KRW', 'Tuition 3,100,000 KRW')).toBe('good');
    expect(price('Tuition 3,100,000 KRW', 'Tuition 3,700,000 KRW')).toEqual([`${at} Tuition 3,100,000 KRW`]);
    const long = `Tuition ${'and more '.repeat(20)}`;
    expect(price(long, 'Tuition')).toEqual([`${at} ${long.slice(0, 90)}`.trim()]);
  });

  it('how a page is set does not matter: lines, columns, quotation marks, dashes, capitals', () => {
    expect(price('Tuition fee: "3,100,000" - per semester', 'TUITION FEE:\n   “3,100,\u00ad000”\t–\u00a0per\nsemester')).toBe('good');
    expect(price('등록금 3,100,000원', '등록금\n３,１００,０００원')).toBe('good');
    expect(price('Tuition 3,100,000 KRW', 'Tuition\u0007 3,100,000\u0000 KRW')).toBe('good');
  });

  it('two places are joined with « … », and our translation is not looked for', () => {
    const page = 'Tuition per semester\nFaculty of Arts 2,900,000\nHospitality 3,100,000';
    expect(price('Tuition per semester … Hospitality 3,100,000 [English: 3.1 million won]', page)).toBe('good');
    expect(price('Tuition per semester [...] Hospitality 2,900,000', page)).toHaveLength(1);
    // A translation alone proves nothing.
    expect(price('[English: 3.1 million won]', page)).toHaveLength(1);
  });

  it('a page nobody has kept is told, and so is a missing folder', () => {
    const f = draft();
    const texts = pagesOf(f);
    delete texts['demo-haedong/register.txt'];
    expect(check({ [HERE]: f }, texts).lines).toEqual([`✗ ${HERE}`, '✗ accreditations.0: no text of the page "register" to compare with']);
    // Else it would look as if every quote had been found.
    expect(run([join(dir, String(n), 'drafts'), '--texts']).status).toBe(1);
  });
});

describe('the file of a country', () => {
  const korea = (over: object = {}) => ({
    country: 'KR', list: { name: 'DEMO register', url: 'https://register-kr.example/list', count: 200 },
    sources: { visa: { url: 'https://visa.example/kr', title: 'DEMO visa rules', kind: 'official', language: 'en', seen_at: '2026-12-20' } },
    country_visa_rules: [{ kind: 'funds', amount: 20000, currency: 'USD', note: { en: 'In an account of the student or a parent', uz: 'Talaba yoki ota-onasining hisobida' }, source: 'visa', quote: 'Bank balance of at least USD 20,000' }],
    ...over,
  });

  it('is called country.json, lies in the folder of its country, and quotes its pages', () => {
    const texts = (text: string) => ({ 'KR/visa.txt': text });
    expect(check({ 'kr/country.json': korea() }, texts('Bank balance of at least USD 20,000.'))).toEqual({ status: 0, lines: [], sum: '0 institutions, 0 programmes, 1 facts (0 the pages do not say), 0 files with problems' });
    expect(check({ 'kr/country.json': korea() }, texts('Bank balance of at least USD 10,000.')).lines.slice(1)).toEqual(['✗ country_visa_rules.0: the quote is not on the page "visa": Bank balance of at least USD 20,000']);
    expect(check({ 'de/visa.json': korea({ capital: 'Seoul' }) }).lines).toEqual(['✗ de/visa.json', '✗ capital:unknown', '✗ the file of a country is called country.json', "✗ country KR is not the folder's name"]);
  });
});
