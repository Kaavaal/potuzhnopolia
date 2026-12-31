import { defineConfig } from 'vitest/config';

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
export default defineConfig({
  test: {
    include: ['{test,packages/*/test,apps/*/test}/**/*.test.ts'],
    // Counted by `pnpm check`, not by `pnpm test`, so that one test file can be run alone.
    // Below a floor: add a test for the lines the table lists. The floors are not lowered.
    coverage: {
      include: ['packages/rules/src/**'],
      reporter: [['text', { skipFull: true }]],
      thresholds: { lines: 97, branches: 90 },
    },
  },
});
