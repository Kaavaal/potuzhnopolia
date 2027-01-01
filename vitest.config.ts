import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

// The whole games are the longest tests in small files. With no cached times, as in CI, vitest orders by size and would
// start them last, so they go first.
class WholeGamesFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const whole = (file: TestSpecification) => Number(file.moduleId.includes('/test/simulation-'));
    return (await super.sort(files)).sort((a, b) => whole(b) - whole(a));
  }
}

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
// The web app is a project of its own: its tests are compiled with the Svelte plugin of its Vite config.
export default defineConfig({
  test: {
    sequence: { sequencer: WholeGamesFirst },
    projects: [
      { test: { name: 'node', include: ['{test,packages/*/test,apps/server/test}/**/*.test.ts'] } },
      { extends: 'apps/web/vite.config.ts', test: { name: 'web', root: 'apps/web', include: ['test/**/*.test.ts'] } },
    ],
    // Counted by `pnpm test:coverage`, a CI job of its own, over the aimed tests of the rules, without the whole
    // games of the simulation-*.test.ts files and saved.test.ts: those reach most lines by chance and can hide
    // deleted tests. Below a floor: add a test for the lines the table lists. The floors are not lowered.
    coverage: {
      include: ['packages/rules/src/**'],
      reporter: [['text', { skipFull: true }]],
      thresholds: { lines: 97, branches: 90 },
    },
  },
});
