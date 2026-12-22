import { describe, expect, it } from 'vitest';
import { pdfOf, picturesOf } from '../src/client/scan';

describe('a PDF made of photos', () => {
  const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, ...Array.from({ length: n }, (_, i) => i % 256), 0xff, 0xd9]);
  it('has a page for each photo, lying for wide ones, and a table that points at every object', async () => {
    const bytes = new Uint8Array(await pdfOf([{ jpeg: jpeg(500), width: 1500, height: 2000 }, { jpeg: jpeg(300), width: 2000, height: 1400 }]).arrayBuffer());
    const s = new TextDecoder('latin1').decode(bytes);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s.match(/\/MediaBox \[[^\]]+\]/g)).toEqual(['/MediaBox [0 0 595.28 841.89]', '/MediaBox [0 0 841.89 595.28]']);
    const at = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(at, at + 4)).toBe('xref');
    const rows = s.slice(at).match(/\d{10} 00000 n /g)!;
    expect(rows).toHaveLength(8);
    rows.forEach((r, i) => expect(s.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true));
    // The photo itself is inside, untouched.
    const from = s.indexOf('stream\n', s.indexOf('/Length 505')) + 7;
    expect([...bytes.slice(from, from + 505)]).toEqual([...jpeg(500)]);
  });
  it('gives its photos back, and takes no other PDF for one of its own', async () => {
    const photos = [jpeg(500), jpeg(300)];
    const pdf = pdfOf(photos.map((x) => ({ jpeg: x, width: 1500, height: 2000 })));
    const back = picturesOf(new Uint8Array(await pdf.arrayBuffer()))!;
    expect(await Promise.all(back.map(async (x) => [...new Uint8Array(await x.arrayBuffer())]))).toEqual(photos.map((x) => [...x]));
    expect(picturesOf(new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Pages /Count 1 >>\nendobj'))).toBeNull();
  });
});
