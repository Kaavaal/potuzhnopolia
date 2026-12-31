// The scene in a real Chromium: `pnpm --filter @game/web test:browser`. Not a part of `pnpm check`.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 868, height: 1070 },
    contextOptions: { reducedMotion: 'reduce' },
    channel: 'chromium',
    launchOptions: { args: ['--ignore-gpu-blocklist', '--mute-audio'] },
  },
  webServer: {
    command: 'vite --port 5199 --strictPort',
    url: 'http://localhost:5199/dev/scene.html',
    reuseExistingServer: false,
  },
});
