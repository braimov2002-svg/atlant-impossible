// Pictures of a walk (test/phone.mjs, the Windows program, the browser walks), small and written out as text: node test/pictures.mjs <folder> [how many at most]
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
  const all = readdirSync(first).filter((x) => /^\S+\.png$/.test(x)).sort();
  if (all.length > Number(second ?? 1e9)) console.log(`${all.length} pictures, the first ${second} of them:`);
  for (const name of all.slice(0, Number(second ?? 1e9))) {
    const { width, height } = await sharp(join(first, name)).metadata().catch(() => ({}));
    // A phone stands upright, a computer does not.
    const small = await sharp(join(first, name)).resize({ width: width > height ? 1100 : 480 }).jpeg({ quality: 78 }).toBuffer().catch((e) => console.log(`${name}: ${e.message}`));
    if (!small) continue;
    const text = small.toString('base64');
    for (let at = 0; at < text.length; at += 4000) console.log(`PICTURE ${name.replace('.png', '.jpg')} ${text.slice(at, at + 4000)}`);
  }
}
