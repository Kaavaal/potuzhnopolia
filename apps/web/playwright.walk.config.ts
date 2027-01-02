// The walk over every state of every screen: `pnpm --filter @game/web walk`. By hand, after a change of the look: it
// draws docs/design/screens/states/ again. Not in `test:browser` nor in CI.
import { defineConfig } from '@playwright/test';
import usual from './playwright.config.js';

export default defineConfig({ ...usual, testMatch: 'states.walk.ts', fullyParallel: true, workers: 3, retries: 0 });
