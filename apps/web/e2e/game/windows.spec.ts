// The windows of the menu over a game of the real room: what they say is what the room holds.
import { BOARD, type SeatId } from '@game/rules';
import { expect } from '@playwright/test';
import { inFull } from '../../src/i18n/money.js';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { asked, myThrow, play, start } from './play.js';
import { startServer } from './server.js';

test('the places, the card of one and the rules over the real room', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url);
    await play(page, async () => (await page.locator('.round').innerText()).startsWith('Коло 4 ') && myThrow(page));
    const state = await asked(page);
    const held = Object.entries(state.deeds);
    expect(held.length).toBeGreaterThan(3);

    const places = page.getByRole('dialog', { name: uk.menu.places });
    await page.keyboard.press('m');
    await page.keyboard.press('Enter');
    await expect(places.locator('.row')).toHaveCount(28);
    for (const [space, { owner }] of held) {
      await expect(places.locator(`[data-space="${space}"]`)).toHaveAttribute('data-seat', String(owner));
    }
    const free = BOARD.find((space) => space.price && !state.deeds[space.i]);
    await expect(places.locator(`[data-space="${free?.i}"]`)).toHaveAttribute(
      'aria-label',
      `${uk.spaces[free?.id ?? '']}, вільне, ціна ${inFull(free?.price ?? 0)}`,
    );
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');

    // The richest in places, from their row to the card of their first place and back.
    const count = (seat: SeatId) => held.filter(([, deed]) => deed.owner === seat).length;
    const rich = state.seats.map((seat) => seat.id).sort((a, b) => count(b) - count(a))[0] as SeatId;
    await page.locator(`li[data-seat="${rich}"] .seat`).click();
    await expect(places.locator('.row')).toHaveCount(count(rich));
    const first = places.locator('.row').first();
    const name = uk.spaces[BOARD[Number(await first.getAttribute('data-space'))]?.id ?? ''];
    await first.click();
    await expect(page.getByRole('region', { name })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(first).toBeFocused();
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');

    await page.keyboard.press('m');
    await page.getByRole('menuitem', { name: uk.rules.title }).click();
    await expect(page.getByRole('dialog', { name: uk.rules.title }).locator('li').first()).toContainText(
      'Після 40 кіл',
    );
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');
    // The game goes on.
    await play(page, async () => (await page.locator('.round').innerText()).startsWith('Коло 5 '));
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
  }
});
