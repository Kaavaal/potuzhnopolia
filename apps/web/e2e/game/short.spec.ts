// The two lengths in the published page against the real room: the start screen, the gift and a short game to its result.
import { createGame, drawDeal, type GameState, netWorth, standings } from '@game/rules';
import { expect, type Page } from '@playwright/test';
import { money } from '../../src/i18n/money.js';
import { uk } from '../../src/i18n/uk.js';
import { TAB, test } from '../engine.js';
import { asked, myThrow, play, result, rows, sameMoney, start } from './play.js';
import { startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

const gift = (page: Page) => page.getByRole('dialog', { name: /^Ваш подарунок/ });
const round = (page: Page) => page.locator('.round');
const owned = (page: Page) => page.locator('.lab .tag.own');

test('the short button leads to a game that tells its gift once, and only to the person who got it', async ({
  page,
  browser,
}) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url, 'short');
    await expect(page).toHaveURL(/\/g\/[0-9a-f-]{36}$/);
    await expect(gift(page)).toBeVisible();
    const state = await asked(page);
    const deeds = Object.values(state.deeds);
    expect(state.mode).toBe('short');
    expect(deeds.map(({ floors }) => floors)).toEqual(Array(8).fill(0));
    expect([0, 1, 2, 3].map((seat) => deeds.filter(({ owner }) => owner === seat).length)).toEqual([2, 2, 2, 2]);
    await expect(gift(page).locator('.mine li')).toHaveCount(2);
    await expect(gift(page).locator('.others li')).toHaveCount(3);
    // The board shows the owners from the start, and nothing else is asked for meanwhile.
    await expect(owned(page)).toHaveCount(8);
    await expect(page.locator('.roll')).toHaveCount(0);
    await expect(round(page)).toHaveText(uk.head.round(1, 20));

    await page.reload();
    await expect(page.locator('.roll.move')).toBeEnabled();
    await expect(gift(page)).toHaveCount(0);

    const other = await browser.newContext();
    const viewer = await other.newPage();
    await viewer.goto(page.url());
    await expect(viewer.getByText(uk.connection.viewer)).toBeVisible();
    await expect(viewer.locator('.lab .tag.own')).toHaveCount(8);
    await expect(gift(viewer)).toHaveCount(0);
    await other.close();
  } finally {
    await server.stop();
  }
});

test('a short game goes to its last round and offers both lengths', async ({ page }, { project }) => {
  test.skip(project.name === '3d', 'the words and buttons are the same over the still board');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const server = await startServer('the Node spare', 'evening');
  try {
    await start(page, server.url, 'short');
    await page.clock.runFor(700);
    await gift(page).getByRole('button', { name: uk.gift.go }).click();

    await play(page, async () => (await round(page).innerText()) === uk.head.round(8, 20) && (await myThrow(page)));
    const before = await rows(page);
    await sameMoney(page);
    await page.reload();
    await expect.poll(() => rows(page)).toEqual(before);
    await expect(gift(page)).toHaveCount(0);

    await play(page, () => result(page).isVisible());
    const state = await sameMoney(page);
    expect(state.result?.reason).toBe('round_limit');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(uk.result.roundLimit(20));
    const places = standings(state);
    const named = (seat: number) => (state.seats[seat] as GameState['seats'][number]).name;
    await expect(dialog.locator('li')).toHaveCount(4);
    for (const [at, { seat }] of places.entries()) {
      const row = dialog.locator('li').nth(at);
      await expect(row).toContainText(named(seat));
      await expect(row.locator('.worth')).toHaveText(money(netWorth(state, seat)));
      if (state.seats[seat]?.bankrupt) continue;
      for (const part of [uk.result.cash, uk.result.places, uk.result.floors]) await expect(row).toContainText(part);
    }
    await expect(dialog.locator('.again .primary')).toHaveText(uk.result.again.short);
    await expect(dialog.locator('.again .quiet')).toHaveText(uk.result.otherLength.long(40));
    expect(errors).toEqual([]);

    // Closed, the main button repeats the length; back at the result, the other button starts the long one.
    const over = page.url();
    await page.clock.runFor(700);
    await page.keyboard.press('Escape');
    await page.clock.runFor(700);
    await page.getByRole('button', { name: uk.button.again }).click();
    await expect(page).not.toHaveURL(over);
    await expect(gift(page)).toBeVisible();
    await expect(round(page)).toHaveText(uk.head.round(1, 20));
    await page.goBack();
    await expect(result(page)).toBeVisible();
    // A press just after a button has appeared does nothing.
    await page.clock.runFor(700);
    await dialog.getByRole('button', { name: uk.result.otherLength.long(40) }).click();
    await expect(round(page)).toHaveText(uk.head.round(1, 40));
    await expect(gift(page)).toHaveCount(0);
  } finally {
    await server.stop();
  }
});

test('the start screen waits for a name and for the room, and says why a game was not made', async ({ page }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    let answer = (_status: number) => {};
    await page.route('**/api/games', async (route) => {
      const status = await new Promise<number>((resolve) => {
        answer = resolve;
      });
      await route.fulfill({ status, json: { error: { code: 'internal' } } });
    });
    await page.goto(server.url);
    const [long, short] = [page.locator('.go[value="long"]'), page.locator('.go[value="short"]')];
    await expect(long).toBeFocused();
    await page.getByLabel(uk.start.nameLabel).fill('   ');
    await expect(page.getByText(uk.start.nameless)).toBeVisible();
    await expect(long).toBeDisabled();
    await expect(short).toBeDisabled();
    await page.getByLabel(uk.start.nameLabel).fill('Оля');

    for (const [status, said] of [
      [500, uk.start.failed],
      [429, uk.start.tooMany],
    ] as const) {
      await short.click();
      await expect(short).toHaveText(new RegExp(`^${uk.start.creating}`));
      await expect(long).toBeDisabled();
      await expect(short).toBeDisabled();
      answer(status);
      await expect(page.getByRole('alert')).toHaveText(said);
      await expect(long).toBeEnabled();
      await expect(short).toBeFocused();
    }
  } finally {
    await server.stop();
  }
});

test('the gift is closed with the keyboard alone, and nothing moves with reduced motion', async ({ page }) => {
  const server = await startServer('the Node spare', 'evening');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(server.url);
    await expect(page.locator('.go[value="long"]')).toBeFocused();
    await page.keyboard.press(TAB);
    await page.keyboard.press('Enter');
    const go = gift(page).getByRole('button', { name: uk.gift.go });
    await expect(go).toBeFocused();
    expect(await gift(page).evaluate((dialog) => dialog.getAnimations({ subtree: true }).length)).toBe(0);
    // Nothing behind the window takes the focus.
    await page.keyboard.press(TAB);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.table > :not(dialog)'))).toBe(false);
    await go.focus();
    // A press just after a button has appeared does nothing.
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await expect(gift(page)).toHaveCount(0);
    await expect(page.locator('.roll.move')).toBeEnabled();
  } finally {
    await server.stop();
  }
});

// The sums of the longest game and names of 12 letters.
function over(): GameState {
  const fresh = createGame({
    mode: 'short',
    deal: drawDeal(() => 0),
    seats: [
      { kind: 'human', name: 'Жовтокрилець', piece: 'varenyk' },
      { kind: 'human', name: 'Щедрівниченя', piece: 'melon' },
      { kind: 'human', name: 'Мандрівниця1', piece: 'mug' },
      { kind: 'human', name: 'ШШШШШШШШШШШШ', piece: 'corn' },
    ],
  });
  const state: GameState = {
    ...fresh,
    status: 'finished',
    round: 20,
    seats: fresh.seats.map((seat, i) => ({ ...seat, cash: 298_750_000 - i * 60_000_000, position: 5 })),
  };
  return { ...state, result: { reason: 'round_limit', winner: 0, standings: standings(state) } };
}

for (const [width, height] of [
  [390, 844],
  [844, 390],
] as const) {
  test(`both new games of the result are in sight on a phone, ${width}x${height}`, async ({ page }) => {
    const server = await startServer('the Node spare', 'evening');
    try {
      await page.setViewportSize({ width, height });
      await page.routeWebSocket(/\/socket$/, (ws) => {
        ws.onMessage((message) => {
          if (String(message) === 'ping') return ws.send('pong');
          ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: 1, state: over(), recent: [] }));
        });
      });
      await page.goto(`${server.url}/g/00000000-0000-4000-8000-000000000000`);
      const dialog = page.getByRole('dialog');
      await expect(dialog.locator('.again button')).toHaveCount(2);
      for (const button of await dialog.locator('.again button').all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      expect(await dialog.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    } finally {
      await server.stop();
    }
  });
}
