import { defineConfig } from 'vitest/config';

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
// The web app is a project of its own: its tests are compiled with the Svelte plugin of its Vite config.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', include: ['{test,packages/*/test,apps/server/test}/**/*.test.ts'] } },
      { extends: 'apps/web/vite.config.ts', test: { name: 'web', root: 'apps/web', include: ['test/**/*.test.ts'] } },
    ],
    // Counted by `pnpm test:coverage`, a CI job of its own, over the aimed tests of the rules, without the whole
    // games of the simulation-*.test.ts files and saved.test.ts: those reach most lines by chance and can hide deleted tests.
    // Below a floor: add a test for the lines the table lists. The floors are not lowered.
    coverage: {
      include: ['packages/rules/src/**'],
      reporter: [['text', { skipFull: true }]],
      thresholds: { lines: 97, branches: 90 },
    },
  },
});
