import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Exists only on Cloudflare: the tests of ApplyFuture have a stand-in.
  resolve: { alias: { 'cloudflare:sockets': fileURLToPath(new URL('./apps/applyfuture/test/sockets.ts', import.meta.url)) } },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/desktop/test/**/*.test.ts', 'apps/ombor/test/**/*.test.ts', 'apps/dizel/test/**/*.test.ts', 'apps/applyfuture/test/**/*.test.ts'],
  },
});
