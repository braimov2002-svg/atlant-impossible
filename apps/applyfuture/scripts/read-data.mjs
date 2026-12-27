// The shapes of letters for reading photos (src/client/read/data): node scripts/read-data.mjs
// They are Google's «fast» ones for Tesseract, of a fixed version, without their list of words: with it a file is
// ten times as large, and on certificates, which are names and numbers, it reads no better.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FROM = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0'; // Apache-2.0
const FILES = {
  eng: '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
  rus: 'e16e5e036cce1d9ec2b00063cf8b54472625b9e14d893a169e2b0dedeb4df225',
};
/** The place of the list of words in the file (TESSDATA_LSTM_SYSTEM_DAWG). */
const WORDS = 19;

for (const [name, sum] of Object.entries(FILES)) {
  const res = await fetch(`${FROM}/${name}.traineddata`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const all = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(all).digest('hex');
  if (got !== sum) throw new Error(`${name} is another file: ${got}`);
  writeFileSync(fileURLToPath(new URL(`../src/client/read/data/${name}.traineddata`, import.meta.url)), without(all, WORDS));
}

/** How many parts there are, where each begins (-1: there is none), then the parts themselves. */
function without(all, left) {
  const count = all.readInt32LE(0);
  const starts = Array.from({ length: count }, (_, i) => Number(all.readBigInt64LE(4 + i * 8)));
  const head = Buffer.alloc(4 + count * 8);
  head.writeInt32LE(count, 0);
  const parts = [head];
  let at = head.length;
  starts.forEach((from, i) => {
    const there = from >= 0 && i !== left;
    head.writeBigInt64LE(BigInt(there ? at : -1), 4 + i * 8);
    if (!there) return;
    const part = all.subarray(from, starts.slice(i + 1).find((s) => s >= 0) ?? all.length);
    parts.push(part);
    at += part.length;
  });
  return Buffer.concat(parts);
}
