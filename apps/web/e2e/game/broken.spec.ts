// The game goes on without what a browser may not have or may lose.
import { expect } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { myThrow, play, sameMoney, start } from './play.js';
import { startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

const inRound = (page: Parameters<typeof myThrow>[0], round: number) => async () =>
  (await page.locator('.round').innerText()).startsWith(uk.head.round(round, 40)) && (await myThrow(page));

test('a graphics card that is lost in the middle leaves the still board and the game', async ({ page }, {
  project,
}) => {
  test.skip(project.name === 'still', 'there is none to lose');
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url);
    await play(page, inRound(page, 2));
    await page.locator('.stage canvas').evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    await expect(page.locator('.stage canvas')).toHaveCount(0);
    await expect(page.locator('.still-piece')).toHaveCount(4);
    await play(page, inRound(page, 4));
    await sameMoney(page);
  } finally {
    await server.stop();
  }
});

test('a browser without sound plays the same game', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  await page.addInitScript(() => {
    window.AudioContext = class {
      constructor() {
        throw new Error('no sound here');
      }
    } as unknown as typeof AudioContext;
  });
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url);
    await play(page, inRound(page, 3));
    await sameMoney(page);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});
