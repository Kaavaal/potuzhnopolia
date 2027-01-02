// Two tabs of one person and a server that falls silent, in the published page against the real room (AC-32).
// Every phase of it is in ../holds.spec.ts.
import { expect, type Page } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { asked, myThrow, PAUSE, play, rows, sameMoney, start } from './play.js';
import { startServer } from './server.js';

const toast = (page: Page) => page.locator('.over-toast', { hasText: uk.toast.conflict });

test('a press in two tabs at once counts once, and one on a silent line is not lost', async ({ page }, { project }) => {
  test.skip(project.name === 'still', 'the board has no part in it, and CI takes no longer');
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url);
    const other = await page.context().newPage();
    await other.clock.install();
    await other.addInitScript(() => sessionStorage.setItem('flown', '1'));
    await other.goto(page.url());
    await play(page, () => myThrow(page));
    await play(other, () => myThrow(other));
    const tabs = [page, other];
    for (const tab of tabs) await tab.clock.runFor(PAUSE);
    // The room reads both presses only after both were made.
    server.freeze();
    await Promise.all(tabs.map((tab) => tab.locator('.roll').click()));
    server.thaw();
    await expect.poll(async () => (await toast(page).count()) + (await toast(other).count())).toBe(1);
    for (const tab of tabs) await play(tab, () => myThrow(tab));
    expect(await rows(other)).toEqual(await rows(page));
    const { round } = await sameMoney(page);

    server.freeze();
    await page.clock.runFor(PAUSE);
    await page.locator('.roll').click();
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(await page.locator('.controls .bar').count()).toBe(1);
    }).toPass({ intervals: [0], timeout: 60_000 });
    await expect(page.locator('.controls .bar')).toContainText(uk.connection.lost);
    await expect(page.locator('.roll')).toHaveCount(0);
    // Taken by the room or not, the page learns of it with the next hello and the game goes on.
    server.thaw();
    await play(page, async () => (await myThrow(page)) && (await asked(page)).round > round);
    await sameMoney(page);
  } finally {
    await server.stop();
  }
});
