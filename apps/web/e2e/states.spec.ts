import { BOARD, type GameState, type SeatId } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import type { Scene } from '../src/scene/index.js';
import { GAME, ENDS as LOTS, table as lot, open, still } from './auctions.js';
import { faults } from './faults.js';
import { game, TABLES } from './friends.states.js';
import { misfits } from './misfits.js';
import { moment, showing } from './windows.helpers.js';

declare const opened: { scene: Scene; view: { shown: GameState } };

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 5000 });
const ready = (page: Page) => expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });

// The person holds `count` places, the others the rest, all with the longest names and five floors where they may be.
function holding(count: number): GameState {
  const places = BOARD.filter((space) => space.price);
  const deeds = places.map(({ i, type }, n) => {
    const owner = (n < count ? 0 : 1 + (n % 3)) as SeatId;
    return [i, { owner, floors: type === 'street' && owner === 0 ? 5 : 0 }];
  });
  const state = moment({ deeds: Object.fromEntries(deeds) }, true);
  return { ...state, seats: state.seats.map((seat) => ({ ...seat, name: 'Щ'.repeat(12) })) };
}

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`5, 12 and 20 places are whole in the standings and the places at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await still(page);
    for (const count of [5, 12, 20]) {
      await showing(page, holding(count));
      const closed = page.locator('.line');
      if (await closed.isVisible()) await closed.click();
      const row = page.locator('li[data-seat="0"] .seat');
      await expect(row.locator('.cash')).toContainText('112,34\u00a0млн');
      if (width > 760) {
        // What a hover tells has the names of all the places.
        await row.hover();
        await expect(page.locator('.tip')).toBeInViewport({ ratio: 1 });
      }
      expect(await faults(page, '.head, .line, .tip'), `the standings, ${count}`).toEqual([]);
      expect(await cutSums(page, '.seat', '.worth, .cash b'), `the sums, ${count}`).toEqual([]);
      await row.click();
      const places = page.locator('dialog[open]');
      await expect(places.locator('.row')).toHaveCount(count);
      expect(await misfits(page, width < 760), `the places, ${count}`).toEqual([]);
      expect(await cutSums(page, '.row', 'b, .sum, .up'), `the tiles, ${count}`).toEqual([]);
      // The square of a district is never alone over its name.
      const alone = await places.locator('h3').evaluateAll((heads) =>
        heads.flatMap((head) => {
          const words = document.createRange();
          words.selectNodeContents(head);
          const past = words.getClientRects()[0]?.left ?? 0;
          return past < head.getBoundingClientRect().left + 13 ? [head.textContent] : [];
        }),
      );
      expect(alone, `the squares, ${count}`).toEqual([]);
    }
  });
}

// The words that do not lie whole in the row that holds them.
const cutSums = (page: Page, row: string, words: string) =>
  page.evaluate(
    async ([row, words]) => {
      await document.fonts.ready;
      await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
      return [...document.querySelectorAll(row)].flatMap((holder) => {
        const out = holder.getBoundingClientRect();
        return [...holder.querySelectorAll(words)]
          .filter((word) => {
            const box = word.getBoundingClientRect();
            return box.width > 0 && (box.left < out.left || box.right > out.right || box.bottom > out.bottom + 0.5);
          })
          .map((word) => word.textContent?.trim());
      });
    },
    [row, words] as const,
  );

// A lot of the person's own refusal has the piece on it, another's may be anywhere. On a phone the board beside the
// window may not reach to it; then it is out of sight, but never under the window.
for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
] as const) {
  test(`the auction lies neither on the piece of the person nor on the lot at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/?recorded=1');
    await ready(page);
    const found: string[] = [];
    for (const [space, stands] of [
      ...[1, 6, 9, 11, 19, 21, 24, 27, 29, 31, 39].map((space) => [space, space] as const),
      ...[4, 14, 22, 34].map((stands) => [39, stands] as const),
    ]) {
      // The person who has too little is told so in two lines: the highest window.
      const own = stands === space;
      const state = lot({ seat: 0, space }, own ? { space, cash: 1_450_000 } : { space, turn: 2 });
      state.seats = state.seats.map((seat) => (seat.id === 0 ? { ...seat, position: stands } : seat));
      const under = await page.evaluate(async (state) => {
        opened.view.shown = state;
        opened.scene.reset(state);
        for (let frame = 0; frame < 3; frame++) await new Promise((next) => requestAnimationFrame(next));
        const card = (document.querySelector('.card') as Element).getBoundingClientRect();
        const { x, y, foot } = opened.scene.head(0);
        const word = (
          document.querySelector(`.lab[data-space="${state.auction?.space}"]`) as Element
        ).getBoundingClientRect();
        const over = (left: number, right: number, top: number, bottom: number) =>
          right > card.left && left < card.right && bottom > card.top && top < card.bottom;
        const seen = word.left >= 0 && word.right <= innerWidth && word.top >= 0 && word.bottom <= innerHeight;
        return [
          over(x - 4, x + 4, y, foot) && 'the piece is under it',
          over(word.left, word.right, word.top, word.bottom) && 'the lot is under it',
          !seen && 'the lot is out of sight',
        ].filter(Boolean);
      }, state);
      found.push(...under.map((what) => `lot ${space}, piece ${stands}: ${what}`));
    }
    expect(found).toEqual([]);
  });
}

// With friends the time has a line of its own on the button, and the whole row grew onto the prices of the near side.
test('the choice in the pound with the time on it lies on no price', async ({ page }) => {
  const state = game({}, { inJail: true, position: 10 });
  await open(page, { state, deadline: { seat: 0, leftMs: 590_000 } });
  await ready(page);
  await expect(page.locator('.roll')).toContainText(/9:\d\d/);
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
    [868, 1070],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => misfits(page, false), `${width}x${height}`).toEqual([]);
  }
});

test('a lost connection is said once at the gathering table', async ({ page }) => {
  let up = true;
  let drop = async () => {};
  await page.routeWebSocket(/\/socket$/, (ws) => {
    if (!up) return void ws.close();
    drop = () => ws.close();
    ws.onMessage((text) => String(text).includes('"hello"') && ws.send(JSON.stringify(TABLES['host-alone'])));
  });
  await page.clock.install();
  await page.goto(`/g/${GAME}`);
  await expect(page.locator('.gathering')).toBeVisible();
  up = false;
  await drop();
  await page.clock.runFor(3000);
  await expect(page.getByText('З’єднання втрачено')).toHaveCount(1);
});

test('two long names of an auction do not run together', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await still(page);
  await open(page, { state: LOTS['won-by-me']?.from as GameState });
  const names = page.locator('.card .order .who');
  await expect(names).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  const boxes = await names.evaluateAll((all) =>
    all.map((name) => {
      const { paddingLeft, paddingRight } = getComputedStyle(name);
      const { left, right } = name.getBoundingClientRect();
      return [left + Number.parseFloat(paddingLeft), right - Number.parseFloat(paddingRight)] as const;
    }),
  );
  for (const [i, [left]] of boxes.entries()) {
    if (i) expect(left - (boxes[i - 1]?.[1] ?? 0)).toBeGreaterThanOrEqual(4);
  }
});
