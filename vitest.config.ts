import { defineConfig } from 'vitest/config';

// One run for the whole repo. Unit tests are plain Node: no DOM, no GPU, no clock.
// Anything that needs a browser goes in a package's `smoke` script instead (see tools/smoke-lib.cjs).
export default defineConfig({
  test: {
    include: ['kit/test/**/*.test.ts', 'water/test/**/*.test.ts', 'shell/test/**/*.test.ts', 'games/*/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});
