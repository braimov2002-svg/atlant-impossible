// From words with their places on a page to lines of text.

/** A word or a run of words: where it begins, how wide and high it is, where it stands (down the page). */
export interface Piece {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Joins what stands on one line, from left to right. A gap wider than two letters are high becomes a tab. */
const join = (line: Piece[]) =>
  line
    .sort((a, b) => a.x - b.x)
    .reduce((text, p, i) => {
      if (!i) return p.text;
      const before = line[i - 1];
      const gap = p.x - (before.x + before.width);
      const high = Math.min(p.height, before.height);
      return text + (gap > high * 2 ? '\t' : gap > high * 0.12 || /\s$/.test(text) || /^\s/.test(p.text) ? ' ' : '') + p.text;
    }, '');

/** Spaces as one, apostrophes and letters in one form, no empty lines. */
export const tidy = (text: string) =>
  text
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u00ad\u200b-\u200f\ufeff]/g, '')
    .split('\n')
    .map((l) => l.replace(/ *\t[ \t]*/g, '\t').replace(/ {2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/** The lines of a page whose pieces come in any order, as in a PDF: programs write a table column by column, or the heading last. */
export function linesOf(pieces: Piece[]): string {
  const lines: Piece[][] = [];
  for (const p of pieces.filter((x) => x.text.trim()).sort((a, b) => a.y - b.y)) {
    // Beside the first piece of the last line, small letters and raised numbers included.
    const line = lines.at(-1);
    if (line && p.y - line[0].y < Math.max(p.height, line[0].height) * 0.45) line.push(p);
    else lines.push([p]);
  }
  return tidy(lines.map(join).join('\n'));
}

/** A font without its table gives signs that stand for nothing. */
export const lost = (text: string) => (text.match(/[\ufffd\p{Co}\p{Cn}]/gu)?.length ?? 0) > text.length * 0.1;
/** Whether a page of a PDF has letters of its own to go by; a scan has none, or only a stamp of the scanner. */
export const legible = (text: string) => !lost(text) && size(text) >= 30;
/** Letters and digits. */
const size = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

export interface Seen {
  text: string;
  sure: number;
  doubtful: string[];
  /** Letters and numbers in words the recognition is sure of: the more, the better the page was held. */
  good: number;
}
/** Below this a word is asked about, below LOST it is a stain, a stamp or a signature. */
const DOUBT = 65;
const LOST = 25;

/** The recognition often misses the gap before a number: «Writing5.5». */
const apart = (word: string) => word.replace(/^(\p{L}{3,})(\d{1,3}([.,]\d+)?)$/u, '$1 $2');

/** The words of Tesseract's table (level, page, block, paragraph, line, word, left, top, width, height, sureness, text). */
export function seenOf(tsv: string): Seen {
  const lines = new Map<string, (Piece & { sure: number })[]>();
  for (const row of tsv.split('\n')) {
    const c = row.split('\t');
    if (c[0] !== '5' || !c[11]?.trim() || Number(c[10]) < LOST) continue;
    const key = c.slice(1, 5).join();
    const word = { text: apart(c[11].trim()), x: +c[6], y: +c[7], width: +c[8], height: +c[9], sure: +c[10] };
    lines.set(key, [...(lines.get(key) ?? []), word]);
  }
  const kept = [...lines.values()].filter((l) => l.some((w) => w.sure >= DOUBT && size(w.text)));
  const words = kept.flat();
  const all = words.reduce((n, w) => n + size(w.text), 0);
  return {
    text: tidy(kept.map((l) => {
      // The height of a word depends on its letters («on», «Py»); that of the line does not.
      const height = Math.max(...l.map((w) => w.height));
      return join(l.map((w) => ({ ...w, height })));
    }).join('\n')),
    sure: all ? Math.round(words.reduce((n, w) => n + w.sure * size(w.text), 0) / all) : 0,
    doubtful: [...new Set(words.filter((w) => w.sure < DOUBT && size(w.text)).map((w) => tidy(w.text)))],
    good: words.reduce((n, w) => n + (w.sure >= DOUBT ? size(w.text) : 0), 0),
  };
}
