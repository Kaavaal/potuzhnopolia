import { defineConfig } from 'vitest/config';

// Only this repo's tests. Without it vitest also crawls a local .pnpm-store, where pnpm links other projects.
export default defineConfig({
  test: { include: ['{test,packages/*/test,apps/*/test}/**/*.test.ts'] },
});
