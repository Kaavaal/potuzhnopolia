// The page in a real Chromium: `pnpm --filter @game/web test:browser`. Not a part of `pnpm check`.
// The port is PORT of .env (scripts/worktree-env.sh); Vite takes the next free one if it is busy and says which.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const env = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'game/**',
  timeout: 90_000,
  use: {
    baseURL: `http://localhost:${process.env.WEB_TEST_PORT}`,
    viewport: { width: 868, height: 1070 },
    // A browser that has seen the tour, or it would open over every game (e2e/tour.spec.ts has the others).
    storageState: {
      cookies: [],
      origins: [
        { origin: `http://localhost:${process.env.WEB_TEST_PORT}`, localStorage: [{ name: 'toured', value: '1' }] },
      ],
    },
    contextOptions: { reducedMotion: 'reduce' },
    channel: 'chromium',
    launchOptions: { args: ['--ignore-gpu-blocklist', '--mute-audio'] },
  },
  webServer: {
    command: `vite --port ${process.env.PORT ?? 5173}`,
    env: { NO_COLOR: '1', FORCE_COLOR: '0' },
    wait: { stdout: /localhost:(?<web_test_port>\d+)/ },
  },
});
