// A seeded game in the published page against the real room, from the start screen to the result.
import { expect } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { engine, test } from '../engine.js';
import { myThrow, play, result, rows, sameMoney, start } from './play.js';
import { SHELLS, type Shell, startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

for (const shell of Object.keys(SHELLS) as Shell[]) {
  test(`a game to the result over ${shell}`, async ({ page }, { project }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error.stack)));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    const server = await startServer(shell, 'evening');
    try {
      await start(page, server.url);
      await expect(page.locator('.stage canvas')).toHaveCount(project.name === '3d' ? 1 : 0, { timeout: 30_000 });

      const inRound = (round: number) => async () =>
        (await page.locator('.round').innerText()).startsWith(`${uk.head.round(round, 40)}`) && (await myThrow(page));
      await play(page, inRound(4));
      const before = await rows(page);
      await sameMoney(page);
      await page.reload();
      await expect.poll(() => rows(page)).toEqual(before);
      await play(page, inRound(7));
      expect(errors).toEqual([]);

      // The line is lost while the room is dead; the browser says so in its console.
      const later = await rows(page);
      await server.restart(async () => {
        await page.clock.runFor(5000);
        await expect(page.locator('.bar')).toContainText(uk.connection.lost);
      });
      errors.length = 0;
      await expect(async () => {
        await page.clock.runFor(5000);
        expect(await myThrow(page)).toBe(true);
      }).toPass({ timeout: 20_000 });
      expect(await rows(page)).toEqual(later);

      await play(page, () => result(page).isVisible());
      expect((await sameMoney(page)).status).toBe('finished');
      // The podium was seen and stays beside the result. The page was opened in the middle: one fact is certain.
      await expect(page.locator('body.finale')).toHaveCount(1);
      await expect(page.locator('dialog dt')).toHaveText([uk.result.facts.richest]);
      // Firefox says it of the lost line only later.
      expect(errors.filter((text) => engine !== 'firefox' || !text.includes('/socket'))).toEqual([]);
    } finally {
      await server.stop();
    }
  });
}
