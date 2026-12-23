import { describe, expect, it } from 'vitest';
import { cut, longText, text } from '../src/server/db';

describe('typed text', () => {
  it('is cut at its longest without breaking a sign in two', () => {
    expect(cut('salom', 3)).toBe('sal');
    expect(cut('ab\u{1f600}', 4)).toBe('ab\u{1f600}');
    expect(cut('ab\u{1f600}', 3)).toBe('ab');
    expect(text('  ab \n \u{1f600}\u{1f600} ', 4)).toBe('ab ');
    expect(longText('ab\u{1f600}', 3)).toBe('ab');
  });
  it('has nothing in it that nobody sees, or that turns the words after it round', () => {
    for (const sign of ['\0', '\x1b', '\x7f', '\u00ad', '\u200b', '\u200e', '\u200f', '\u202a', '\u202e', '\u2060', '\u2063', '\u2066', '\u2069', '\ufeff']) {
      expect(text(`Ali${sign}`), JSON.stringify(sign)).toBe('Ali');
      expect(longText(`Ali${sign}\nVali`)).toBe('Ali\nVali');
      // Somebody without a name would stand in our lists as an empty line.
      expect(text(sign)).toBe('');
    }
    // What holds a family together, and Persian letters apart, stays.
    expect(text('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} می\u200cخواهم')).toBe('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} می\u200cخواهم');
  });
  it('is none at all when nothing of it can be seen', () => {
    for (const s of ['\u3164', '\u115f\u1160', '\uffa0', '\u2800 \u2800', '\u200d', '\u200c', '\ufe0f', '\u034f\u061c', '\u{e0020}']) {
      expect(text(s), JSON.stringify(s)).toBe('');
      expect(longText(`${s}\n${s}`)).toBe('');
    }
    expect([text('\u3164!'), text('\u2764\ufe0f')]).toEqual(['\u3164!', '\u2764\ufe0f']);
  });
  it('keeps line breaks only where they mean something', () => {
    expect(text(' bir\n ikki  uch ')).toBe('bir ikki uch');
    expect(longText(' bir \r\n\r\n\r\n\r\n ikki  uch ')).toBe('bir \n\n ikki uch');
    expect(text(5)).toBe('5');
    for (const v of [null, undefined, {}, [], true]) expect(text(v)).toBe('');
  });
});
