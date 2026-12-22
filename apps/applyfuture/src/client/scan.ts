// Turning photos of papers into one small PDF, on the phone itself.

export interface Picture {
  jpeg: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** Opens a picture upright (phones store "which side is up" apart from the picture). */
export async function openPicture(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Apple's browsers show an iPhone's HEIC in a page, yet refuse to open it directly.
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(img.src);
    }
  }
}

/** The picture turned by quarter turns to the right and at most `long` pixels on its long side. */
export function draw(img: CanvasImageSource & { width: number; height: number }, turns = 0, long = 2000): HTMLCanvasElement {
  const k = Math.min(1, long / Math.max(img.width, img.height));
  const [w, h] = [Math.round(img.width * k), Math.round(img.height * k)];
  const side = turns % 2 !== 0;
  const c = document.createElement('canvas');
  c.width = side ? h : w;
  c.height = side ? w : h;
  const x = c.getContext('2d')!;
  // Transparent parts of a PNG would turn black in a JPEG.
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  x.translate(c.width / 2, c.height / 2);
  x.rotate((turns * Math.PI) / 2);
  x.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}

export async function toJpeg(c: HTMLCanvasElement, quality = 0.82): Promise<Picture> {
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', quality));
  if (!blob) throw new Error('picture');
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height };
}

/** One PDF, a picture on each A4 page (lying when the picture is wide). */
export function pdfOf(pictures: Picture[]): Blob {
  const text = new TextEncoder();
  const out: Uint8Array<ArrayBuffer>[] = [];
  const starts: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array<ArrayBuffer>) => {
    const b = typeof x === 'string' ? (text.encode(x) as Uint8Array<ArrayBuffer>) : x;
    out.push(b);
    size += b.length;
  };
  const object = (n: number, ...parts: (string | Uint8Array<ArrayBuffer>)[]) => {
    starts[n] = size;
    put(`${n} 0 obj\n`);
    parts.forEach(put);
    put('\nendobj\n');
  };
  // Four bytes above 127 after the version tell every program that this is not plain text.
  put('%PDF-1.4\n%');
  put(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pictures.forEach((p, i) => {
    const n = 3 + i * 3;
    const [w, h] = p.width > p.height ? [841.89, 595.28] : [595.28, 841.89];
    const k = Math.min(w / p.width, h / p.height);
    const [iw, ih] = [p.width * k, p.height * k];
    const place = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${((w - iw) / 2).toFixed(2)} ${((h - ih) / 2).toFixed(2)} cm /P Do Q`;
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    object(n + 1, `<< /Length ${place.length} >>\nstream\n${place}\nendstream`);
    object(
      n + 2,
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
      p.jpeg, '\nendstream',
    );
  });
  const count = 3 + pictures.length * 3;
  const table = size;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${starts.slice(1).map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
}

/** The pages of a PDF that pdfOf() made, for screens without room for a PDF reader; null for any other PDF. */
export function picturesOf(pdf: Uint8Array<ArrayBuffer>): Blob[] | null {
  const text = new TextDecoder('latin1').decode(pdf);
  const count = Number(/\/Type \/Pages \/Count (\d+)/.exec(text)?.[1]);
  const pages = [...text.matchAll(/\/BitsPerComponent 8 \/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)].map((m) => {
    const from = m.index + m[0].length;
    return new Blob([pdf.subarray(from, from + Number(m[1]))], { type: 'image/jpeg' });
  });
  return pages.length && pages.length === count ? pages : null;
}
