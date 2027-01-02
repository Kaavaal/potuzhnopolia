// Auctions against the real room: a reload in the middle of one, then bids of the person until one is won (AC-22, AC-24).
import { type GameState, nextBid } from '@game/rules';
import { expect } from '@playwright/test';
import { inFull, money } from '../../src/i18n/money.js';
import { test } from '../engine.js';
import { asked, myThrow, play, sameMoney, start } from './play.js';
import { startServer } from './server.js';

test('a place is won at an auction after a reload in the middle', async ({ page }, { project }) => {
  test.setTimeout(60_000);
  test.skip(project.name === '3d', 'the board has no part in it');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  const server = await startServer('the Node spare', 'evening');
  const window = page.getByRole('dialog', { name: /^Аукціон, / });
  const raise = window.locator('.act .primary');
  const mine = () => raise.isEnabled({ timeout: 100 }).catch(() => false);
  const seen = () => page.locator('.card').evaluate((card) => card.textContent);
  try {
    await start(page, server.url);
    // Somebody has bid already and the person is asked.
    await play(page, async () => (await mine()) && (await window.locator('.leader').isVisible()));
    const before = await seen();
    await page.reload();
    await expect(raise).toBeEnabled();
    expect(await seen()).toBe(before);

    // The person raises whatever the bots say, so the place is theirs in the end.
    const { space } = (await asked(page)).auction as NonNullable<GameState['auction']>;
    const won = page.locator('.result[data-seat="0"]');
    for (let bids = 0; bids < 20 && !(await won.isVisible()); bids++) {
      const state = await asked(page);
      if (state.auction?.price) await expect(window.locator('.bid strong')).toHaveText(inFull(state.auction.price));
      await expect(raise).toContainText(money(nextBid(state)));
      await page.clock.runFor(400);
      await raise.click();
      await expect(async () => {
        await page.clock.runFor(200);
        expect((await mine()) || (await won.isVisible())).toBe(true);
      }).toPass({ timeout: 20_000 });
    }
    await expect(won).toContainText('ваше за');
    await play(page, () => myThrow(page));
    const state = await sameMoney(page);
    expect(state.deeds[space]?.owner).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});
