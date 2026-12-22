// Sofia Sans shows Cyrillic in the Bulgarian way («т» like «m») unless the page is lang="ru".
// This lets every page have the usual shapes: the default of the script «cyrl» becomes its «RUS».
// node papers-font-fix.mjs <in.woff2> <out.woff2>
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants as z } from 'node:zlib';
const [from, to] = process.argv.slice(2);
const b = readFileSync(from);
if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error('not a woff2');
let p = 48;
const num = () => { let v = 0; for (let i = 0; i < 5; i++) { const x = b[p++]; v = v * 128 + (x & 127); if (!(x & 128)) break; } return v; };
let at = 0; let gsub = -1;
for (let i = 0; i < b.readUInt16BE(12); i++) {
  const f = b[p++]; const k = f & 63; let tag = k;
  if (k === 63) { tag = b.toString('latin1', p, p + 4); p += 4; }
  const glyf = k === 10 || k === 11; const v = f >> 6; const orig = num();
  const len = (glyf ? v === 0 : v !== 0) ? num() : orig;
  if (k === 28 || tag === 'GSUB') gsub = at;
  at += len;
}
const head = b.subarray(0, p);
const data = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20)));
if (data.length !== at || gsub < 0) throw new Error(`lengths differ: ${data.length} ${at}`);
const G = data.subarray(gsub);
const S = G.readUInt16BE(4);
let done = 0;
for (let i = 0; i < G.readUInt16BE(S); i++) {
  if (G.toString('latin1', S + 2 + i * 6, S + 6 + i * 6) !== 'cyrl') continue;
  const o = S + G.readUInt16BE(S + 6 + i * 6);
  for (let k = 0; k < G.readUInt16BE(o + 2); k++) if (G.toString('latin1', o + 4 + k * 6, o + 8 + k * 6) === 'RUS ') { G.writeUInt16BE(G.readUInt16BE(o + 8 + k * 6), o); done++; }
}
if (done !== 1) throw new Error('no RUS');
const packed = brotliCompressSync(data, { params: { [z.BROTLI_PARAM_MODE]: z.BROTLI_MODE_FONT, [z.BROTLI_PARAM_QUALITY]: 11, [z.BROTLI_PARAM_SIZE_HINT]: data.length } });
const out = Buffer.concat([head, packed, Buffer.alloc((4 - ((head.length + packed.length) % 4)) % 4)]);
out.writeUInt32BE(out.length, 8);
out.writeUInt32BE(packed.length, 20);
writeFileSync(to, out);
console.log(to.split('/').pop(), b.length, '→', out.length);
