// How the screens write names and numbers (src/client/context.ts).
import { describe, expect, it } from 'vitest';
import { callCountries, makeFmt } from '../src/client/context';

describe('the name of a country', () => {
  it('is the one an administrator has given it, in each language that has one', () => {
    expect(makeFmt('en').country('TR')).toBe('Türkiye');
    callCountries([{ code: 'TR', name: { uz: 'Turkiya Respublikasi', ru: '', en: 'Republic of Türkiye' } }]);
    expect(makeFmt('en').country('TR')).toBe('Republic of Türkiye');
    expect(makeFmt('uz').country('TR')).toBe('Turkiya Respublikasi');
    expect(makeFmt('en').country('KR')).toBe('South Korea');
  });
});
