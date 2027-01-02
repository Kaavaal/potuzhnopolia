// A floor in the published page against the real room: a short game of a known seed, where the person buys and bids
// until the gift's district is whole.
import { expect } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { asked, sameMoney, start } from './play.js';
import { startServer } from './server.js';

const SEED = 'floors-14';

test('the room takes a floor the page offers, tells its rent and keeps the bar over a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const server = await startServer('the Node spare', SEED);
  try {
    await start(page, server.url, 'short');
    const floors = page.locator('.build button:enabled');
    // What the game asks meanwhile, the one to press first.
    const answers = [
      page.getByRole('button', { name: /^Купити/ }),
      page.getByRole('button', { name: /^(Поставити|Підняти)/ }),
      page.getByRole('button', { name: /^(Пас|Ні, дякую)$/ }),
      page.getByRole('button', { name: /^(До гри|Зрозуміло)$/ }),
      page.locator('.roll:enabled'),
    ];
    for (let step = 0; step < 600 && (await floors.count()) === 0; step++) {
      await page.clock.runFor(700);
      if ((await floors.count()) > 0) break;
      for (const target of answers) {
        if (!(await target.isVisible()) || !(await target.isEnabled())) continue;
        // The clock of the page runs on meanwhile: a button may go just before the press.
        await target.click({ timeout: 2000 }).catch(() => {});
        break;
      }
    }
    await page.clock.runFor(700);
    const before = await asked(page);
    expect(before.phase).toBe('build');
    await floors.first().click();
    await page.clock.runFor(100);
    await expect(page.locator('.over-toast')).toContainText('оренда тепер');
    await expect(page.locator('.over-toast')).toContainText(uk.card.floors(1));
    const built = async () => Object.values((await asked(page)).deeds).reduce((all, deed) => all + deed.floors, 0);
    expect(await built()).toBe(1);

    await page.clock.runFor(3000);
    const bar = await page.locator('.build').innerText();
    await page.reload();
    await expect(page.locator('.build')).toHaveText(bar, { useInnerText: true });
    await sameMoney(page);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});
