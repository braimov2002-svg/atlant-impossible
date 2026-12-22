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
  it('keeps line breaks only where they mean something', () => {
    expect(text(' bir\n ikki  uch ')).toBe('bir ikki uch');
    expect(longText(' bir \r\n\r\n\r\n\r\n ikki  uch ')).toBe('bir \n\n ikki uch');
    expect(text(5)).toBe('5');
    for (const v of [null, undefined, {}, [], true]) expect(text(v)).toBe('');
  });
});
