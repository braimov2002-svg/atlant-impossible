import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkUniversity, type University } from '../src/shared/catalog';

const root = fileURLToPath(new URL('../catalog', import.meta.url));
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json')).sort();
const all = files.map((file) => ({ file, u: JSON.parse(readFileSync(join(root, file), 'utf8')) as University }));

describe('the catalog in the repository', () => {
  it.each(all)('$file', ({ file, u }) => {
    expect(checkUniversity(u)).toEqual([]);
    expect(u.slug).toBe(basename(file, '.json'));
    expect(u.country.toLowerCase()).toBe(dirname(file));
    // Nobody can apply where there is no programme.
    expect(u.programs.length).toBeGreaterThan(0);
    // Whoever reads a number must be able to look it up.
    expect(u.sources.some((s) => s.official)).toBe(true);
  });

  it('every university is there once', () => {
    expect(new Set(all.map((x) => x.u.slug)).size).toBe(all.length);
  });
});
