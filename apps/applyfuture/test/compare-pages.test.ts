// scripts/compare-pages.mjs: a program says "it still stands there" only where nothing speaks against it.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a script without types
import { address, copied, judge as judged, listed, pageOf, rowsOf as rowsIn } from '../scripts/compare-pages.mjs';
// @ts-expect-error a script without types
import { hwpText } from '../scripts/hwp.mjs';
// @ts-expect-error a script without types
import { allowed, pdfsIn, Reader, textOf, shownIn } from '../scripts/pages.mjs';
// @ts-expect-error a script without types
import { doubts } from '../scripts/proof.mjs';
import { topicOf, type FactRow, type FactTable } from '../src/shared/facts';
import { demoFiles } from './demo';

type Page = { text?: string; ocr?: boolean; moved?: boolean; error?: string };
type File = { slug: string; rows: { table: FactTable; program: string | null; row: FactRow; page: FactRow }[] };
type Result = { slug: string; checked_at: string; rows: { table: string; program: string | null; key: string; ok: boolean; why: string }[] };
const rowsOf = (raw: unknown): File => rowsIn(raw);
const pageText = (text: string): string => pageOf({ text }).text;
const judge = (f: File, pages: Map<string, Page>, day: string): Result => judged(f, pages, day);

describe('robots.txt', () => {
  const may = (robots: string, path = '/en/fees?y=2027') => allowed(robots, `https://uni.example${path}`).ok;
  it('says no with a rule for everybody and with one for crawlers of our kind', () => {
    expect(may('')).toBe(true);
    expect(may('User-agent: *\nDisallow:')).toBe(true);
    expect(may('User-agent: *\nDisallow: /en/')).toBe(false);
    expect(may('User-agent: *\nDisallow:\n\nUser-agent: ClaudeBot\nDisallow: /')).toBe(false);
    // A group of our own that allows everything does not lift the rule for everybody.
    expect(may('User-agent: *\nDisallow: /en\n\nUser-agent: ClaudeBot\nAllow: /')).toBe(false);
    expect(may('User-agent: OtherBot\nUser-agent: ClaudeBot\nDisallow: /')).toBe(false);
    expect(may('User-agent: OtherBot\nDisallow: /')).toBe(true);
  });
  it('the longer rule wins; signs for any words and for the end count', () => {
    expect(may('User-agent: *\nDisallow: /\nAllow: /en/')).toBe(true);
    expect(may('User-agent: *\nDisallow: /*?y=')).toBe(false);
    expect(may('User-agent: *\nDisallow: /en/fees$')).toBe(true);
    expect(may('User-agent: *\nDisallow: /*.pdf$', '/a.pdf')).toBe(false);
    expect(allowed('User-agent: *\nCrawl-delay: 10', 'https://uni.example/').delay).toBe(10);
  });
});

it.each([[403, false], [401, false], [404, true]])('a host that answers %i to robots.txt: its page is asked for: %s', async (status, asked) => {
  const seen: string[] = [];
  const server = createServer((q, r) => { seen.push(q.url!); r.writeHead(q.url === '/robots.txt' ? status : 200, { 'content-type': 'text/html' }).end('<p>The fee is 700 EUR.</p>'); });
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  try {
    const read = new Reader().visit(`http://127.0.0.1:${(server.address() as AddressInfo).port}/fees`);
    if (asked) await expect(read).resolves.toMatchObject({ kind: 'html' });
    else await expect(read).rejects.toThrow(`: ${status}`);
    expect(seen).toEqual(asked ? ['/robots.txt', '/fees'] : ['/robots.txt']);
  } finally { server.close(); }
}, 20_000);

it('of a page only what it tells its readers is taken', () => {
  const text = textOf('<title>Fees</title><!-- 900 € --><script>if (1 < 2) "800 €"</script><p title="a > b">Geb&uuml;hr:&nbsp;700&#8364; &lt; 1&#x30;00</p><style>p{}</style>');
  expect(pageText(text)).toBe('feesgebühr:700€<1000');
});

describe('a packed file', () => {
  it('gives the PDFs that lie in it, and nothing else', () => {
    const packed = Buffer.from(zipSync({ 'guide (Korean).pdf': strToU8('%PDF-1.7 one'), 'guide (English).PDF': strToU8('%PDF-1.7 two'), 'form.docx': strToU8('PK'), 'no.pdf': strToU8('<html>') }));
    expect(pdfsIn(packed).map(String).sort()).toEqual(['%PDF-1.7 one', '%PDF-1.7 two']);
    expect(pdfsIn(packed.subarray(0, 40))).toEqual([]);
    expect(pdfsIn(Buffer.from('%PDF-1.7'))).toEqual([]);
  });
});

it('the guide that a page shows inside itself is read with it, one from elsewhere is not', () => {
  const page = (at: string) => `<input type="hidden" id="pdfFilePath" value="${at}"/><div id="pdf"></div>`;
  expect(shownIn(page('/sites/a/47/guide.tmp'), 'https://x.ac.kr/a/5442/subview.do')).toBe('https://x.ac.kr/sites/a/47/guide.tmp');
  expect(shownIn(page('https://other.kr/guide.pdf'), 'https://x.ac.kr/a')).toBeNull();
  expect(shownIn('<p>no guide</p>', 'https://x.ac.kr/a')).toBeFalsy();
});

it('a place on a page is that page; a page that a site puts together in the browser is one of its own', () => {
  expect(address('https://x.ac.kr/fees#2027')).toBe('https://x.ac.kr/fees');
  expect(address('https://x.ac.kr/#/fees/bachelor')).toBe('https://x.ac.kr/#/fees/bachelor');
});

describe('an HWP file', () => {
  /** The smallest compound file that holds a head and one section, both short enough for the small streams. */
  const hwp = (text: string, flags = 1) => {
    const units = [...text].flatMap((c) => (c === '\t' ? [9, 0, 0, 0, 0, 0, 0, 9] : [c.charCodeAt(0)]));
    const body = Buffer.from(new Uint16Array([...units, 13]).buffer);
    const record = (tag: number, data: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32LE((tag | (data.length << 20)) >>> 0); return Buffer.concat([h, data]); };
    const section = deflateRawSync(Buffer.concat([record(66, Buffer.alloc(22, 65)), record(67, body)]));
    const head = Buffer.alloc(256);
    head.write('HWP Document File', 'latin1');
    head.writeUInt32LE(flags, 36);
    const small = Buffer.concat([head, section, Buffer.alloc(64)]).subarray(0, 512);
    const u32 = (list: number[]) => { const b = Buffer.alloc(512, 0xff); list.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
    const END = 0xfffffffe;
    const entry = (name: string, kind: number, child: number, right: number, start: number, length: number) => {
      const e = Buffer.alloc(128);
      e.write(name, 'utf16le');
      e.writeUInt16LE(name.length * 2 + 2, 64);
      e[66] = kind;
      [[68, 0xffffffff], [72, right], [76, child], [116, start], [120, length]].forEach(([at, x]) => e.writeUInt32LE(x >>> 0, at));
      return e;
    };
    const first = Buffer.alloc(512, 0xff);
    Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(first);
    first.writeUInt16LE(9, 30); first.writeUInt16LE(6, 32);
    [[48, 1], [56, 4096], [60, 2], [68, END], [76, 0]].forEach(([at, x]) => first.writeUInt32LE(x, at));
    const dir = Buffer.concat([entry('Root Entry', 5, 1, -1, 3, 512), entry('FileHeader', 2, -1, 2, 0, 256), entry('BodyText', 1, 3, -1, 0, 0), entry('Section0', 2, -1, -1, 4, section.length)]);
    return Buffer.concat([first, u32([0xfffffffd, END, END, END]), dir, u32([1, 2, 3, END, 5, 6, 7, END]), small]);
  };
  it('gives its words, and a tab is no word', () => expect(hwpText(hwp('원서접수\t2027. 1. 6.'))).toBe('원서접수 2027. 1. 6.'));
  it('stays unread when it is locked, cut off or something else', () => {
    expect(hwpText(hwp('원서접수', 3))).toBeNull();
    expect(hwpText(hwp('원서접수').subarray(0, 1000))).toBeNull();
    expect(hwpText(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(hwpText(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(2000)]))).toBeNull();
  });
});

describe('a row and its own quote', () => {
  const say = (table: FactTable, row: object, quote: string, country = 'KR', page = '') =>
    doubts(table, { said: true, ...row, quote } as FactRow, { country, names: ['Example University', '예시대학교'], page });
  const fee = (n: number, quote: string, more: object = {}) => say('tuition_fees', { kind: 'tuition', amount_min: n, currency: 'KRW', per: 'semester', ...more }, quote);

  it('a sum stands there as itself, however thousands are written', () => {
    for (const q of ['Tuition 3,100,000 KRW', '3 100 000 won', '등록금 310만원', 'KRW 3.1 million', '₩3,100,000 per semester']) expect(fee(3_100_000, q), q).toEqual([]);
    for (const q of ['Tuition 3,700,000 KRW', '13,100,000 KRW', '3,100,000,000 KRW', '3,100 KRW', '[English: 3,100,000 KRW]']) expect(fee(3_100_000, q), q).not.toEqual([]);
    expect(fee(300, '4,300,000 KRW')).not.toEqual([]);
    expect(fee(3943.04, 'up to € 3,943.04', { currency: 'EUR', per: 'year' })).toEqual([]);
    expect(fee(342.3, '€342,30', { currency: 'EUR' })).toEqual([]);
    expect(fee(342, '€342,30', { currency: 'EUR' })).not.toEqual([]);
  });
  it('that nothing is to be paid has to be said', () => {
    expect(fee(0, 'There is no application fee.')).toEqual([]);
    expect(fee(0, '입학금 면제')).toEqual([]);
    expect(fee(0, 'Tuition fees are charged in certain cases')).not.toEqual([]);
  });
  it('another currency or another period speaks against it', () => {
    expect(fee(5000, 'USD 5,000 per semester')).not.toEqual([]);
    expect(fee(5000, '5,000,000 KRW or $5,000')).not.toEqual([]);
    expect(fee(5_000_000, '5,000,000 KRW or $5,000')).toEqual([]);
    expect(fee(5_000_000, '5,000,000 KRW per year')).not.toEqual([]);
    expect(fee(5_000_000, '5,000,000 KRW for 6 months. It cannot be paid later.')).toEqual([]);
  });
  it('a score is not a piece of another one; levels have their names', () => {
    const cert = (test: string, min_total: number, quote: string) => say('language_routes', { kind: 'certificate', test, min_total }, quote);
    expect(cert('ielts', 6.5, 'IELTS 6.5')).toEqual([]);
    expect(cert('ielts', 6, 'IELTS 6.0 or above')).toEqual([]);
    expect(cert('ielts', 6, 'IELTS 6.5')).not.toEqual([]);
    expect(cert('cefr_en', 4, 'English at level B2')).toEqual([]);
    expect(cert('cefr_en', 4, 'English at level B1, 4 terms')).not.toEqual([]);
    expect(cert('cefr_en', 4, 'IELTS5.5, CEFRB2, NEWTEP202')).toEqual([]);
    expect(cert('cefr_en', 4, 'IELTS5.5, CEFRB1, NEWTEP202')).not.toEqual([]);
    expect(cert('topik', 3, 'TOPIK 3급 이상')).toEqual([]);
    const since = (from: string) => doubts('language_routes', { kind: 'certificate', test: 'topik', min_total: 3, issued_from: from, said: true, quote: 'TOPIK 3급 이상 입학 예정일(2027.3.1.) 기준 2년 이내' } as unknown as FactRow, { country: 'KR', names: [], page: '' });
    expect(since('2025-03-01')).toEqual([]);
    expect(since('2024-03-01')).not.toEqual([]);
    expect(cert('topik', 4, 'TOPIK Level 3')).not.toEqual([]);
    expect(cert('sejong', 4, 'King Sejong Institute Korean Intermediate Level 2')).toEqual([]);
    expect(cert('sejong', 4, 'King Sejong Institute, 4B or higher')).not.toEqual([]);
    expect(cert('sejong', 3, '세종학당 한국어 중급 1과정 이상 이수')).toEqual([]);
    expect(cert('sejong', 2, '세종학당 한국어 중급 2과정 이상 이수')).not.toEqual([]);
  });

  const day = (closes: string, quote: string, country = 'KR', page = '', more: object = {}) => say('intakes', { term: '2027-09', closes, ...more }, quote, country, page);
  it('a day stands there in the way of its country', () => {
    for (const q of ['until 5 April 2027', 'Apr. 5, 2027', '2027.04.05.(Mon) 17:00', '2027년 4월 5일까지', '~ 4/5', '27.04.05', 'April 1 - 5, 2027', '2027. 4. 1. ~ 5.']) expect(day('2027-04-05', q), q).toEqual([]);
    for (const q of ['05.04.2027', '1. - 5. April 2027', '5 aprile 2027', '5/4/2027']) expect(day('2027-04-05', q, 'DE'), q).toEqual([]);
    for (const q of ['until 4 May 2027', '2027.05.04', '2027.04.15', '15 April 2027', 'April 2027']) expect(day('2027-04-05', q), q).not.toEqual([]);
    expect(day('2027-04-05', '04.05.2027', 'DE')).not.toEqual([]);
  });
  it('the year must not be another one', () => {
    expect(day('2027-04-05', '5 April 2026')).not.toEqual([]);
    expect(day('2027-04-05', 'Spring 2026: until 5 April')).not.toEqual([]);
    expect(day('2027-02-01', 'October 1, 2026 – February 1, 2027')).toEqual([]);
    // Two figures for the second year, behind four for the first.
    expect(day('2027-03-02', '2026. 11. 16.(월) ∼ 12. 31.(목) … 27. 3. 2. ~ 5. 7.')).toEqual([]);
    expect(day('2027-03-02', '2026. 11. 16.(월) ∼ 12. 31.(목) … 26. 3. 2. ~ 5. 7.')).not.toEqual([]);
    // The day of the week tells it too.
    expect(day('2027-04-05', '4.5.(Mon)')).toEqual([]);
    expect(day('2027-04-05', '4.5.(Sun)')).not.toEqual([]);
    // A round over New Year writes the year once.
    expect(day('2027-01-04', 'Dec 28 ~ Jan 4, 2027', 'KR', '', { opens: '2026-12-28' })).toEqual([]);
    // Without any year: a page that has stopped in an earlier one.
    expect(day('2027-07-15', '15 July', 'DE', 'wintersemester2025/26')).not.toEqual([]);
    expect(day('2027-07-15', '15 July', 'DE', 'wintersemester2026/27')).toEqual([]);
  });
  it('a proof of recognition names the institution', () => {
    expect(say('accreditations', { body: 'Ministry' }, '12 | 예시대학교 | 서울')).toEqual([]);
    expect(say('accreditations', { body: 'Ministry' }, '12 | 다른대학교 | 서울')).not.toEqual([]);
    // The register writes the words in another order; one of them missing is another place.
    const italian = (quote: string) => doubts('accreditations', { body: 'Ministry', quote } as unknown as FactRow, { country: 'IT', names: ['Università degli Studi di Napoli Federico II'], page: '' });
    expect(italian('Università degli Studi “Federico II” – Napoli')).toEqual([]);
    expect(italian('Università degli Studi “Parthenope” – Napoli')).not.toEqual([]);
  });
});

describe('a file held against its pages', () => {
  const TODAY = '2026-12-24';
  const file = () => structuredClone(demoFiles().find((x) => x.slug === 'demo-haedong'));
  /** Its pages, with nothing but the quotes on them. */
  function pages(f: File) {
    const texts = new Map<string, string>();
    for (const { row, page } of f.rows) texts.set(page.url as string, `${texts.get(page.url as string) ?? 'Home '}${row.quote ?? ''} . `);
    return new Map<string, Page>([...texts].map(([url, text]) => [url, { text: pageText(text), moved: false }]));
  }
  it('every row gets its answer, under the name the app knows it by', () => {
    const f = rowsOf(file());
    const r = judge(f, pages(f), TODAY);
    expect([r.slug, r.checked_at, r.rows.length]).toEqual(['demo-haedong', TODAY, f.rows.length]);
    r.rows.forEach((x, n) => {
      expect([x.table, x.program, x.key]).toEqual([f.rows[n].table, f.rows[n].program, topicOf(f.rows[n].table, f.rows[n].row)]);
      expect(x.ok).toBe(!x.why);
    });
    expect(r.rows.some((x) => x.ok)).toBe(true);
  });
  it('a page that was not read proves nothing, not even that it is silent', () => {
    const f = rowsOf(file());
    f.rows.push({ ...f.rows[1], table: 'intakes', row: { term: '2027-09', said: false, quote: '' } });
    const none = judge(f, new Map(), TODAY).rows;
    expect(none.every((x) => !x.ok && x.why.startsWith('page not read'))).toBe(true);
    const refused = new Map([...pages(f).keys()].map((url) => [url, { error: 'robots.txt asks not to read this page' }]));
    expect(judge(f, refused, TODAY).rows.at(-1)).toMatchObject({ ok: false, why: 'page not read: robots.txt asks not to read this page' });
    expect(judge(f, pages(f), TODAY).rows.at(-1)).toMatchObject({ ok: true });
    // Another page under the old address.
    const other = new Map([...pages(f).keys()].map((url) => [url, { text: 'x'.repeat(500), moved: false }]));
    expect(judge(f, other, TODAY).rows.filter((x) => x.ok)).toEqual([]);
  });
  it('the borders of a table are no words', () => {
    const f = rowsOf(file());
    const n = f.rows.findIndex((x) => x.table === 'tuition_fees');
    f.rows = [{ ...f.rows[n], row: { ...f.rows[n].row, kind: 'tuition', amount_min: 3_100_000, amount_max: null, currency: 'KRW', per: 'semester', quote: 'Tuition | 3,100,000 KRW' } }];
    const on = (text: string) => judge(f, new Map([[f.rows[0].page.url as string, { text: pageText(text), moved: false }]]), TODAY).rows[0].ok;
    expect(on(textOf('<td>Tuition</td><td>3,100,000 KRW</td>'))).toBe(true);
    expect(on(textOf('<td>Tuition</td><td>3,200,000 KRW</td>'))).toBe(false);
    // The end of a longer figure is not the figure, and the number of the row before it is no part of it.
    f.rows[0].row.quote = '3,100,000 KRW per semester';
    const now = (text: string) => judge(f, new Map([[f.rows[0].page.url as string, pageOf({ text })]]), TODAY).rows[0].ok;
    expect([now('Tuition 13,100,000 KRW per semester'), now('1 3,100,000 KRW per semester'), now('13,100,000 KRW per semester or 3,100,000 KRW per semester')]).toEqual([false, true, true]);
    // Letters recognised in a picture: ornaments may be missing, figures may not.
    f.rows[0].row.quote = '★ Tuition: 3,100,000 KRW';
    const seen = (text: string) => judge(f, new Map([[f.rows[0].page.url as string, pageOf({ text, ocr: true })]]), TODAY).rows[0].ok;
    expect([seen('* Tuition 3,100,000 KRW'), seen('Tuition 3,700,000 KRW'), seen('Tuition 3.100,000 KRW')]).toEqual([true, false, false]);
    f.rows[0].row.quote = '★';
    expect(seen('Tuition 3,100,000 KRW')).toBe(false);
  });
  it('a copy of a guide made of pictures counts only for the very file it was made from', () => {
    const dir = mkdtempSync(join(tmpdir(), 'copied-'));
    try {
      const [at, raw] = [join(dir, 'read'), join(dir, 'guide.raw')];
      mkdirSync(at);
      writeFileSync(raw, 'the guide of 2027');
      writeFileSync(join(at, 'p-02.txt'), 'Fee | 80,000 KRW');
      writeFileSync(join(at, 'p-01.txt'), 'Guide 2027');
      expect(copied(at, raw)).toBe('');
      writeFileSync(join(at, 'of'), createHash('sha256').update('the guide of 2027').digest('hex'));
      expect(copied(at, raw)).toBe('\n\nGuide 2027\n\nFee | 80,000 KRW');
      writeFileSync(raw, 'the guide of 2028');
      expect([copied(at, raw), copied(join(dir, 'none'), raw)]).toEqual(['', '']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
  it('a name in another list of the register, or of a branch, is no recognition', () => {
    const page = pageOf({ text: '□ Certified – degrees (2)\n예시대학교, 가람대학교(분교),\n나래대학교\n□ Visa checks – degrees (1)\n다솜대학교' });
    const found = (name: string) => listed(`Certified – degrees (2) … ${name}`, page);
    expect(['예시대학교', '나래대학교', '가람대학교', '다솜대학교', '시대학교'].map(found)).toEqual([true, true, false, false, false]);
    expect(listed('나래대학교', page)).toBe(true);
    expect(listed('나래대학교', pageOf({ text: '나래대학교', ocr: true }))).toBe(false);
  });
});
