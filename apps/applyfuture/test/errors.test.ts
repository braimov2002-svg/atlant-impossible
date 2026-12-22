import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { errors } from '../src/client/i18n/errors';

describe('error texts', () => {
  it('every code the server can answer with is explained', () => {
    const dir = join(__dirname, '../src/server');
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    const codes = new Set<string>();
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      // What comes with a code in { … } is explained at the place it is about (test/data-words.test.ts).
      for (const call of text.matchAll(/\b(?:bad|badWith)\(([^){]*)/g)) for (const m of call[1].matchAll(/['`]([a-z_]+(?::[a-z_]+)?)/g)) codes.add(m[1]);
      for (const m of text.matchAll(/error: '([a-z_]+)'|error=([a-z_]+)/g)) codes.add(m[1] ?? m[2]);
    }
    expect(codes.size).toBeGreaterThan(40);
    const known = (code: string) => Object.hasOwn(errors, code) || (code.includes(':') && Object.hasOwn(errors, code.split(':')[0]));
    expect([...codes].filter((c) => !known(c))).toEqual([]);
  });
});
