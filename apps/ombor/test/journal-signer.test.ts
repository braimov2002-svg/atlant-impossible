import { describe, expect, it } from 'vitest';
import { signerOf } from '../src/shared/journals';

describe('signerOf', () => {
  it('writes the surname and the first letter of the given name', () => {
    expect(signerOf('Каримов Холмирза')).toBe('Каримов Х.');
    expect(signerOf('  иванов   петр ')).toBe('иванов П.');
  });
  it('keeps a one-word name and gives nothing for an empty one', () => {
    expect(signerOf('Админ')).toBe('Админ');
    expect(signerOf('   ')).toBe('');
  });
});
