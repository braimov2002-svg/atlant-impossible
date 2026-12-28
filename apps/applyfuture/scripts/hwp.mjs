// The words of an HWP 5 file, the kind many Korean offices put their guides into.
// It is a compound file (small streams with their own table) and its text lies in the streams BodyText/Section0, 1, …
// as records; only the records with the text of a paragraph are read, cells of tables included, in the order of the file.
import { inflateRawSync } from 'node:zlib';

const LARGEST = 60_000_000;
const END = 0xfffffffe;
const PARA_TEXT = 67;

/** The streams of a compound file by their path: { 'BodyText/Section0': Buffer }. */
function streams(b) {
  const size = 1 << b.readUInt16LE(30);
  const small = 1 << b.readUInt16LE(32);
  const cut = b.readUInt32LE(56);
  if (size < 512 || size > 4096 || small !== 64) throw new Error('not a compound file');
  const at = (n) => b.subarray((n + 1) * size, (n + 2) * size);
  const most = Math.ceil(b.length / size);

  // The table of tables: 109 entries in the head, more in their own sectors.
  const lists = [];
  for (let i = 0; i < 109; i++) lists.push(b.readUInt32LE(76 + i * 4));
  for (let next = b.readUInt32LE(68), n = 0; next < most && n < most; n++) {
    const s = at(next);
    for (let i = 0; i < size / 4 - 1; i++) lists.push(s.readUInt32LE(i * 4));
    next = s.readUInt32LE(size - 4);
  }
  const fat = [];
  for (const n of lists) if (n < most) { const s = at(n); for (let i = 0; i + 4 <= s.length; i += 4) fat.push(s.readUInt32LE(i)); }

  const chain = (start, table, part) => {
    const out = [];
    for (let n = start, i = 0; n !== END && n < table.length; n = table[n]) {
      if (i++ > table.length) throw new Error('its table goes round in circles');
      out.push(part(n));
    }
    return Buffer.concat(out);
  };
  const dir = chain(b.readUInt32LE(48), fat, at);
  const entries = [];
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const e = dir.subarray(i, i + 128);
    entries.push({ name: e.subarray(0, Math.max(0, Math.min(64, e.readUInt16LE(64)) - 2)).toString('utf16le'), kind: e[66], left: e.readUInt32LE(68), right: e.readUInt32LE(72), child: e.readUInt32LE(76), start: e.readUInt32LE(116), length: e.readUInt32LE(120) });
  }
  const table = chain(b.readUInt32LE(60), fat, at);
  const mini = [];
  for (let i = 0; i + 4 <= table.length; i += 4) mini.push(table.readUInt32LE(i));
  const packed = entries[0] ? chain(entries[0].start, fat, at) : Buffer.alloc(0);

  const found = {};
  const seen = new Set();
  const walk = (n, path) => {
    const e = entries[n];
    if (!e || seen.has(n)) return;
    seen.add(n);
    walk(e.left, path);
    if (e.kind === 1) walk(e.child, `${path}${e.name}/`);
    if (e.kind === 2) found[path + e.name] = (e.length < cut ? chain(e.start, mini, (x) => packed.subarray(x * 64, (x + 1) * 64)) : chain(e.start, fat, at)).subarray(0, e.length);
    walk(e.right, path);
  };
  if (entries[0]) walk(entries[0].child, '');
  return found;
}

/** Signs below 32 steer: a few stand alone, a tab and the others take eight places. */
const ALONE = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);
function words(body) {
  let out = '';
  for (let i = 0; i + 2 <= body.length; i += 2) {
    const c = body.readUInt16LE(i);
    if (c >= 32) out += String.fromCharCode(c);
    else {
      if (c === 9 || c === 10 || c === 30 || c === 31) out += c === 10 ? '\n' : ' ';
      if (c === 24) out += '-';
      if (!ALONE.has(c)) i += 14;
    }
  }
  return out;
}

/** The text of an HWP 5 file, or null when the file is none, or is locked. */
export function hwpText(body) {
  if (body.length < 512 || body.readUInt32BE(0) !== 0xd0cf11e0) return null;
  let parts;
  try { parts = streams(body); } catch { return null; }
  const head = parts.FileHeader;
  if (!head || head.length < 40 || !head.subarray(0, 17).toString('latin1').startsWith('HWP Document File')) return null;
  const flags = head.readUInt32LE(36);
  if (flags & 0b110) return null; // a password, or a copy for passing on that hides its text
  const lines = [];
  const sections = Object.keys(parts).map((k) => /^BodyText\/Section(\d+)$/.exec(k)).filter(Boolean).sort((a, b) => a[1] - b[1]);
  for (const [name] of sections) {
    let data;
    try { data = flags & 1 ? inflateRawSync(parts[name], { maxOutputLength: LARGEST }) : parts[name]; } catch { return null; }
    for (let i = 0; i + 4 <= data.length;) {
      const h = data.readUInt32LE(i);
      i += 4;
      let length = h >>> 20;
      if (length === 0xfff) { if (i + 4 > data.length) break; length = data.readUInt32LE(i); i += 4; }
      if ((h & 0x3ff) === PARA_TEXT) lines.push(words(data.subarray(i, i + length)).trim());
      i += length;
    }
  }
  return lines.filter(Boolean).join('\n');
}
