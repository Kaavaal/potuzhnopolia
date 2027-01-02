// Whole games with the keyboard alone against the real room (AC-34, design-spec.md section 14): the focus goes into
// every window, stays there, is always seen and comes back; a screen reader finds the sums in full and hears the news
// once.
import { expect, type Page } from '@playwright/test';
import { uk } from '../../src/i18n/uk.js';
import { test } from '../engine.js';
import { type Keyboard, keyboard, playByKeys } from './keys.js';
import { sameMoney } from './play.js';
import { startServer } from './server.js';

test.describe.configure({ mode: 'parallel' });

// In this game the bots offer trades, a district can be built, and the person has to sell.
const SEED = 'b';
const BY_THEMSELVES = ['turn', 'purchase', 'auction', 'offer', 'build', uk.sale.title];

async function begin(page: Page, keys: Keyboard, mode: 'long' | 'short', flies = false) {
  await page.clock.install();
  await keys.see('the start');
  await keys.read('the start');
  await keys.press(new RegExp(uk.start[mode]));
  // The flight hides the screen for about as long as an assertion waits: a key ends it.
  if (flies) {
    await expect(page.getByRole('button', { name: uk.camera.skipFlight })).toBeFocused({ timeout: 30_000 });
    await keys.see('the flight');
    await keys.key('Enter');
  }
  await expect(page.locator('.players')).toBeVisible();
}

// By M and the arrows; then once round it.
async function open(page: Page, keys: Keyboard, item: string) {
  await keys.key('m');
  for (let down = 0; down < 8 && !keys.now().focus.includes(item); down++) await keys.key('ArrowDown');
  await keys.key('Enter');
  await expect(page.locator('dialog[open]')).toBeVisible();
  await keys.wait();
  await keys.read(item);
  await keys.round(item);
}
async function close(page: Page, keys: Keyboard) {
  await keys.key('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect((await keys.see('Escape')).focus).toBe(`button ${uk.menu.open}`);
}

// The bots at their fastest from here on.
async function faster(page: Page, keys: Keyboard) {
  await open(page, keys, uk.settings.title);
  await keys.to(new RegExp(`^input ${uk.settings.speed}`));
  for (let step = 0; step < 2; step++) await keys.key('ArrowRight');
  const speed = page.getByRole('slider', { name: uk.settings.speed });
  await expect(speed).toHaveAttribute('aria-valuetext', uk.settings.speeds[3] as string);
  await close(page, keys);
}

// A region that changes twice at one moment is read twice or not at all, unless a key has cut the first one short.
async function heardOnce(keys: Keyboard) {
  const news = await keys.news();
  expect(news.length).toBeGreaterThan(30);
  const together = news.flatMap(({ at, text, keys }, i) => {
    const before = news[i - 1];
    return before && before.keys === keys && at - before.at < 50 ? [`${before.text} | ${text}`] : [];
  });
  expect(together).toEqual([]);
}

test('a long game to the result, with every window of the menu and a trade on the way', async ({ page }, info) => {
  const server = await startServer('the Node spare', SEED);
  const keys = await keyboard(page);
  try {
    await page.goto(server.url);
    const in3d = info.project.name === '3d';
    await begin(page, keys, 'long', in3d);
    await expect(page.locator('.stage canvas')).toHaveCount(in3d ? 1 : 0);
    const fourth = uk.head.round(4, 40);
    const asked = await playByKeys(
      keys,
      ({ round, asks, focus }) => round === fourth && asks === 'turn' && focus.includes(uk.button.roll),
    );

    await open(page, keys, uk.menu.places);
    await keys.to(new RegExp(uk.spaces.kulynychi as string));
    const place = keys.now().focus;
    await keys.key('Enter');
    await expect(page.getByRole('region', { name: uk.spaces.kulynychi })).toBeVisible();
    expect(keys.now().focus).toBe(`button ${uk.card.close}`);
    await keys.read('a card');
    await keys.key('Enter');
    expect((await keys.wait()).focus).toBe(place);
    await close(page, keys);
    for (const item of [uk.menu.journal, uk.rules.title]) {
      await open(page, keys, item);
      await close(page, keys);
    }
    await open(page, keys, uk.trade.title);
    await keys.press(new RegExp(`, ${uk.trade.spoken.price('')}`));
    await keys.press(new RegExp(`^button (${uk.trade.sendAnyway}|${uk.trade.send})`));
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    await faster(page, keys);
    for (const what of await playByKeys(keys, ({ asks }) => asks === 'result')) asked.add(what);
    expect([...asked]).toEqual(expect.arrayContaining(BY_THEMSELVES));
    await keys.round('the result');
    const { seats, status } = await sameMoney(page);
    expect(status).toBe('finished');
    await expect(page.getByRole('dialog')).toContainText(seats[0]?.name ?? '');
    // A window that has just come is not closed yet.
    await keys.wait();
    await keys.key('Escape');
    await keys.to(new RegExp(uk.button.again));
    expect(keys.wrong).toEqual([]);
    await heardOnce(keys);
  } finally {
    await server.stop();
  }
});

test('a short game to the result with reduced motion, where nothing moves', async ({ page }) => {
  const server = await startServer('the Node spare', SEED);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const keys = await keyboard(page);
  try {
    await page.goto(server.url);
    await begin(page, keys, 'short');
    const sixth = uk.head.round(6, 20);
    const asked = await playByKeys(keys, ({ round, asks }) => round === sixth && asks === 'turn');
    await faster(page, keys);
    for (const what of await playByKeys(keys, ({ asks }) => asks === 'result')) asked.add(what);
    expect([...asked]).toEqual(
      expect.arrayContaining([...BY_THEMSELVES, uk.spaces['notice-1'], uk.tour.steps.board(false).title]),
    );
    expect((await sameMoney(page)).status).toBe('finished');
    expect(keys.wrong).toEqual([]);
    expect(keys.moving()).toBe(0);
    await heardOnce(keys);
  } finally {
    await server.stop();
  }
});
