// The tour over the real room, in a browser that has not seen it (AC-57).
import { expect, type Page } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { asked, sameMoney } from './play.js';
import { startServer } from './server.js';

const count = (page: Page) => page.locator('dialog[open] .step header span');

test('a new person is shown around, throws from the last step, and may ask again while the bots play', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  const server = await startServer('the Node spare', 'evening');
  try {
    await page.goto(server.url);
    await page.getByLabel(uk.start.nameLabel).fill('Щ'.repeat(12));
    await page.waitForTimeout(500);
    await page.locator('.go[value="long"]').click();
    const flight = page.getByRole('button', { name: uk.camera.skipFlight });
    // Without a graphics card there is neither the flight nor the step of the camera.
    await expect(flight.or(count(page))).toBeVisible({ timeout: 30_000 });
    const all = (await flight.isVisible()) ? 5 : 4;
    if (all === 5) await page.keyboard.press('Escape');
    for (let step = 1; step < all; step++) {
      await expect(count(page)).toHaveText(uk.tour.count(step, all));
      await page.keyboard.press('ArrowRight');
    }
    await expect(count(page)).toHaveText(uk.tour.count(all, all));
    expect((await asked(page)).round).toBe(1);
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveCount(0);

    // The person's turn goes by, then the bots play on the screen: nothing moves while the tour is open.
    const buttons = page.getByRole('button', { name: /^(Не сьогодні|Пас|Зрозуміло)$/ });
    const skip = page.locator('.roll.skip:enabled');
    await expect(async () => {
      if (await buttons.first().isVisible()) await buttons.first().click({ timeout: 500 });
      expect(await skip.isVisible()).toBe(true);
    }).toPass({ timeout: 40_000 });
    await page.keyboard.press('m');
    await page.getByRole('menuitem', { name: uk.tour.title }).click();
    await expect(count(page)).toBeVisible();
    // What had begun to be shown ends, the next event waits.
    await page.waitForTimeout(3000);
    const seen = () => page.locator('.players').textContent();
    const before = await seen();
    await page.waitForTimeout(1500);
    expect(await seen()).toBe(before);
    await page.keyboard.press('Escape');

    await expect(async () => {
      if (await buttons.first().isVisible()) await buttons.first().click({ timeout: 500 });
      if (await skip.isVisible()) await skip.click({ timeout: 500 });
      await expect(page.locator('.roll.move:enabled')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 40_000 });
    await sameMoney(page);
    await page.reload();
    await expect(page.locator('.roll.move:enabled')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    await expect(count(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});
