// Whole games in the built page against the real room: `pnpm test:game`. `still` needs no graphics card and runs in CI.
import { defineConfig } from '@playwright/test';

// No host but this computer has an address: a page that needs the internet fails here (AC-39).
const ALONE = ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];

export default defineConfig({
  testDir: 'e2e/game',
  timeout: 240_000,
  use: { channel: 'chromium', viewport: { width: 1440, height: 900 } },
  projects: [
    { name: 'still', use: { launchOptions: { args: ['--disable-3d-apis', ...ALONE] } } },
    // One graphics card draws them all: with more at once a page misses the 5 s of an assertion.
    { name: '3d', workers: 2, use: { launchOptions: { args: ['--ignore-gpu-blocklist', ...ALONE] } } },
  ],
});
