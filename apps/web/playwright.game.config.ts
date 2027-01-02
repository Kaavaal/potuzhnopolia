// Whole games in the built page against the real room: `pnpm test:game`. `still` needs no graphics card and runs in CI.
import { defineConfig } from '@playwright/test';
import { launched } from './e2e/engine.js';

// No host but this computer has an address: a page that needs the internet fails here (AC-39).
const args = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'];

export default defineConfig({
  testDir: 'e2e/game',
  timeout: 240_000,
  use: { viewport: { width: 1440, height: 900 } },
  projects: [
    { name: 'still', use: launched({ webgl: false, args }) },
    // One graphics card draws them all: with more at once a page misses the 5 s of an assertion.
    { name: '3d', workers: 2, use: launched({ args }) },
  ],
});
