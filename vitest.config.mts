import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/desktop/test/**/*.test.ts', 'apps/ombor/test/**/*.test.ts', 'apps/dizel/test/**/*.test.ts', 'apps/apply/test/**/*.test.ts'],
  },
});
