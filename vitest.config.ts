import { defineConfig } from 'vitest/config';

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
// The web app is a project of its own: its tests are compiled with the Svelte plugin of its Vite config.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', include: ['{test,packages/*/test,apps/server/test}/**/*.test.ts'] } },
      { extends: 'apps/web/vite.config.ts', test: { name: 'web', root: 'apps/web', include: ['test/**/*.test.ts'] } },
    ],
    // Counted by `pnpm check`, not by `pnpm test`, so that one test file can be run alone.
    // Below a floor: add a test for the lines the table lists. The floors are not lowered.
    coverage: {
      include: ['packages/rules/src/**'],
      reporter: [['text', { skipFull: true }]],
      thresholds: { lines: 97, branches: 90 },
    },
  },
});
