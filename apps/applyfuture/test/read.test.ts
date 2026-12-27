// Reading certificates on the device (src/client/read). Every name and number here is invented.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { openEngine, type Engine, type OpenCore } from '../src/client/read/engine';
import { READ_MAX, readPaper, type ReadProblem } from '../src/client/read';
import { calm, greyOf, level, turned, type Grey } from '../src/client/read/level';
import { legible, linesOf, lost, seenOf, tidy } from '../src/client/read/lines';
import { textOf } from '../src/client/read/pdf-text';

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));

describe('words with places become lines', () => {
  const at = (text: string, x: number, y: number, width = text.length * 5) => ({ text, x, y, width, height: 10 });
  it('a table written column by column is read row by row, its columns apart', () => {
    expect(linesOf([at('Subject', 0, 0), at('Physics', 0, 20), at('Java', 0, 40), at('Grade', 200, 1), at('85', 200, 20), at('97', 200, 41)])).toBe('Subject\tGrade\nPhysics\t85\nJava\t97');
  });
  it('pieces of one word stay together, words do not stick', () => {
    expect(linesOf([at('6', 47, 0, 5), at('Over', 0, 0, 20), at('all', 20, 0, 15), at('.5', 52, 0, 8), at('  ', 80, 0)])).toBe('Overall 6.5');
  });
  it('signs nobody sees go, ligatures and wide letters become plain', () => {
    expect(tidy('Certi\ufb01cate \u00a0 of\u200b  merit\n\n \n\uff29ELTS\u0000')).toBe('Certificate of merit\nIELTS');
  });
  it('knows a page without letters of its own', () => {
    expect(legible('Scanned by phone')).toBe(false);
    expect(legible('Overall Band Score 6.0 Listening 6.5 Reading 6.0')).toBe(true);
    expect(legible('\ue001\ue002\ue003\ue004'.repeat(20) + 'a'.repeat(40))).toBe(false);
    expect([lost(''), lost('\ufffd\ufffdab')]).toEqual([false, true]);
  });
});

it('of what was recognised, stains go and doubts are named', () => {
  const row = (line: number, x: number, sure: number, text: string) => `5\t1\t1\t1\t${line}\t1\t${x}\t${line * 40}\t${text.length * 10}\t20\t${sure}\t${text}`;
  const seen = seenOf(['1\t1\t0\t0\t0\t0\t0\t0\t900\t900\t-1\t', row(1, 0, 96, 'Overall'), row(1, 80, 50, '6.0'), row(1, 400, 91, 'B2'), row(2, 0, 12, '~#'), row(3, 0, 40, 'xq')].join('\n'));
  expect(seen).toEqual({ text: 'Overall 6.0\tB2', sure: 87, doubtful: ['6.0'], good: 9 });
  expect(seenOf([row(1, 0, 90, 'Writing5.5'), row(2, 0, 90, '26UZ0045A')].join('\n')).text).toBe('Writing 5.5\n26UZ0045A');
  expect(seenOf('')).toEqual({ text: '', sure: 0, doubtful: [], good: 0 });
});

describe('a photo is made ready', () => {
  const small: Grey = { width: 3, height: 2, data: new Uint8Array([1, 2, 3, 4, 5, 6]) };
  it('turns by quarters, to the right', () => {
    expect(turned(small, 1)).toEqual({ width: 2, height: 3, data: new Uint8Array([4, 1, 5, 2, 6, 3]) });
    expect(turned(small, 2).data).toEqual(new Uint8Array([6, 5, 4, 3, 2, 1]));
    expect(turned(turned(small, 1), 3)).toEqual(small);
    expect(turned(small, 0)).toEqual(small);
  });
  it('grey and grain', () => {
    expect(greyOf({ width: 2, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]) }).data).toEqual(new Uint8Array([255, 0]));
    const even = { width: 9, height: 9, data: new Uint8Array(81).fill(200) };
    expect(calm(even)).toEqual(even);
    const speck = { ...even, data: even.data.map((v, i) => (i === 40 ? 0 : v)) };
    expect(calm(speck).data[40]).toBe(150);
  });
  it('sees which way the lines run', () => {
    const page = photo();
    expect(level(page).side).toBe(false);
    expect(level(turned(page, 1)).side).toBe(true);
    expect(level(turned(page, 2)).side).toBe(false);
  });
});

describe('letters of a PDF', () => {
  /** A PDF with these texts, each at its place. */
  function pdf(texts: [string, number, number][], more = '') {
    const page = `${texts.map(([t, x, y]) => `BT /F 12 Tf ${x} ${y} Td (${t}) Tj ET`).join('\n')}\n${more}`;
    const parts = [
      '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>',
      `<< /Length ${page.length} >>\nstream\n${page}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ];
    const starts: number[] = [];
    let out = '%PDF-1.4\n';
    parts.forEach((p, i) => { starts.push(out.length); out += `${i + 1} 0 obj\n${p}\nendobj\n`; });
    return new TextEncoder().encode(`${out}xref\n0 6\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF`);
  }
  it('stand in lines as on the page; what is written across it does not count', async () => {
    const loading = getDocument({ data: pdf([['85', 300, 700], ['Physics', 50, 700], ['GPA 4.12 out of 5.00', 50, 660], ['ACADEMIC TRANSCRIPT', 50, 780]], 'BT /F 60 Tf 0.7 0.7 -0.7 0.7 100 300 Tm (COPY) Tj ET'), verbosity: 0 });
    const page = await (await loading.promise).getPage(1);
    expect(textOf(await page.getTextContent(), page.getViewport({ scale: 1 }).transform, Util.transform)).toBe('ACADEMIC TRANSCRIPT\nPhysics\t85\nGPA 4.12 out of 5.00');
    await loading.destroy();
  });
});

describe('letters of a photo', () => {
  let engine: Engine;
  const asked: string[] = [];
  beforeAll(async () => {
    const need = createRequire(import.meta.url);
    const wasm = readFileSync(need.resolve('tesseract.js-core/tesseract-core-lstm.wasm'));
    engine = await openEngine(need('tesseract.js-core/tesseract-core-lstm.js') as OpenCore, new Uint8Array(wasm).buffer, async (language) => {
      asked.push(language);
      return new Uint8Array(file(`src/client/read/data/${language}.traineddata`));
    });
  }, 30_000);

  it('a certificate held askew: every score is right', async () => {
    const seen = await engine.see(photo());
    const lines = seen.text.replaceAll('\t', ' ').split('\n');
    for (const line of ['Test Report Form', 'Date 14/MAR/2026 Candidate Number 004512', 'Date of Birth 07/05/2003', 'Listening 6.5 Reading 6.0 Writing 5.5 Speaking 6.0', 'Overall Band Score 6.0 CEFR Level B2']) expect(lines).toContain(line);
    expect(seen.sure).toBeGreaterThan(75);
    expect(asked).toEqual(['eng']); // Russian letters are fetched only when these do not do
  }, 60_000);
  it('the same photo lying on its side', async () => {
    expect((await engine.see(turned(photo(), 1))).text).toContain('Overall Band Score 6.0');
  }, 60_000);
  it('an empty sheet has no words', async () => {
    expect((await engine.see({ width: 600, height: 800, data: new Uint8Array(480_000).fill(230) })).good).toBe(0);
  }, 60_000);
});

describe('what cannot be read says why', () => {
  const problem = (work: Promise<unknown>): Promise<ReadProblem> => work.then(() => { throw new Error('it was read'); }, (e) => e.code);
  it('before anything is fetched', async () => {
    const steps: string[] = [];
    const onStep = (s: { step: string }) => steps.push(s.step);
    expect(await problem(readPaper(new Blob([]), { onStep }))).toBe('broken');
    expect(await problem(readPaper({ size: READ_MAX + 1 } as Blob, { onStep }))).toBe('big');
    expect(await problem(readPaper(new Blob(['%PDF-1.4']), { onStep, signal: AbortSignal.abort() }))).toBe('stopped');
    expect(steps).toEqual([]);
  });
});

describe('the site', () => {
  it('a page carries only the door to the reader', () => {
    for (const name of ['index', 'error']) {
      const from = [...file(`src/client/read/${name}.ts`).toString().matchAll(/^(?:import|export)(?! type)[^\n]* from '([^']+)'/gm)].map((m) => m[1]);
      expect(from.filter((f) => f !== './error')).toEqual([]);
    }
  });
  it('only the workers that read may run compiled code, wherever the site is published', () => {
    for (const path of ['vite.config.ts', 'scripts/embed.mjs']) {
      const text = file(path).toString();
      expect(text).toContain('assets/read');
      expect(text.match(/; script-src 'self' 'wasm-unsafe-eval'/g)).toHaveLength(1);
    }
    expect(file('public/_headers').toString()).not.toContain('wasm');
  });
});

/** test/read-photo.png: an invented certificate, tilted by five degrees, with a shadow. In shades of grey, eight bits a point. */
function photo(): Grey {
  const png = file('test/read-photo.png');
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const packed: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') packed.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(packed));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const way = raw[y * (width + 1)];
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [a, b, c] = [x ? data[i - 1] : 0, y ? data[i - width] : 0, x && y ? data[i - width - 1] : 0];
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      data[i] = raw[i + y + 1] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][way];
    }
  }
  return { width, height, data };
}
