// The pictures of test/phone.mjs and of the Windows program, small and written out as text: node test/pictures.mjs <folder>
// For whoever can read the log of a run but not fetch its files. Back into pictures:
//   node test/pictures.mjs --from <log> <folder>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const [first, second, third] = process.argv.slice(2);
if (first === '--from') {
  mkdirSync(third, { recursive: true });
  const pieces = new Map();
  for (const [, name, piece] of readFileSync(second, 'utf8').matchAll(/PICTURE (\S+) (\S+)/g)) pieces.set(name, (pieces.get(name) ?? '') + piece);
  for (const [name, text] of pieces) writeFileSync(join(third, name), Buffer.from(text, 'base64'));
  console.log([...pieces.keys()].join('\n'));
} else if (existsSync(first)) {
  for (const name of readdirSync(first).filter((x) => /^(android|ios|windows)-.*\.png$/.test(x)).sort()) {
    const small = await sharp(join(first, name)).resize({ width: name.startsWith('windows') ? 1100 : 480 }).jpeg({ quality: 78 }).toBuffer().catch((e) => console.log(`${name}: ${e.message}`));
    if (!small) continue;
    const text = small.toString('base64');
    for (let at = 0; at < text.length; at += 4000) console.log(`PICTURE ${name.replace('.png', '.jpg')} ${text.slice(at, at + 4000)}`);
  }
}
