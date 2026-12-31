import { defineConfig } from 'vitest/config';

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
// The web app is a project of its own: its tests are compiled with the Svelte plugin of its Vite config.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', include: ['{test,packages/*/test,apps/server/test}/**/*.test.ts'] } },
      { extends: 'apps/web/vite.config.ts', test: { name: 'web', root: 'apps/web', include: ['test/**/*.test.ts'] } },
    ],
    // Counted by `pnpm test:coverage`, a CI job of its own, over the tests of the rules without the simulation:
    // under the instrumentation the seeded games are slow and reach no line the other tests miss.
    // Below a floor: add a test for the lines the table lists. The floors are not lowered.
    coverage: {
      include: ['packages/rules/src/**'],
      reporter: [['text', { skipFull: true }]],
      thresholds: { lines: 97, branches: 90 },
    },
  },
});
