// Building in a real browser (design-spec.md sections 9 and 10; AC-06, AC-07, AC-10, AC-56). The room answers every
// action with what the engine's `apply` says, so no rule is written here.
import { type Action, apply, BOARD, evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import { bare, money } from '../src/i18n/money.js';
import { uk } from '../src/i18n/uk.js';
import { district } from '../test/helpers/district.js';
import { GAME, ME, still } from './auctions.js';
import { TAB, WHOLE } from './engine.js';

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 5000 });

const NAMES = ['Щ'.repeat(12), 'WWWWWWWWWWWW', 'Жанна-Софія', 'Пампушка'];
const RICH = 112_340_000;
const COST = BOARD[6]?.floorCost as number;
const STREETS = BOARD.flatMap((space) => (space.type === 'street' ? [space.i] : []));

// The build phase of the person with the second district, under the longest names the protocol takes.
function game(floors?: number[], cash = RICH): GameState {
  const state = district(floors, { cash, owner: ME });
  return { ...state, seats: state.seats.map((seat, i) => ({ ...seat, name: NAMES[i] as string })) };
}
const owning = (spaces: number[], floors: number, owner: SeatId = ME) =>
  Object.fromEntries(spaces.map((space) => [space, { owner, floors }]));

async function room(page: Page, start: GameState, { flat = true } = {}) {
  let state = start;
  let version = 1;
  const acts: Action[] = [];
  let send = (_: object) => {};
  const tell = (events: GameEvent[]) => {
    const from = version;
    version += events.length;
    state = events.reduce(evolve, state);
    send({ type: 'events', from, version, events });
  };
  const act = (action: Action) => tell(apply(state, ME, action, { dice: [1, 2], card: 'grandma', nerve: 100 }).events);
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    send = (message) => ws.send(JSON.stringify(message));
    ws.onMessage((text) => {
      const message = JSON.parse(String(text) === 'ping' ? '{}' : String(text));
      if (message.type === 'act') {
        acts.push(message.action);
        act(message.action);
      }
      if (message.type !== 'hello') return;
      send({ type: 'snapshot', yourSeat: ME, host: ME, version, state, recent: [] });
      send({ type: 'table', seats: state.seats.map(() => ({ online: true, away: false })), deadline: null });
    });
  });
  if (flat) await still(page);
  await page.goto(`/g/${GAME}`);
  await page.locator('.players').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return {
    acts,
    tell,
    act,
    get state() {
      return state;
    },
  };
}

const bar = (page: Page) => page.locator('.build button');
const names = (page: Page) => page.locator('.build button > span').allTextContents();
// Long enough for the floor to be told and for the button that follows to take a press.
const told = (page: Page) => page.clock.runFor(2500);

// The button is on again, so the floor before has been shown, and it has settled.
async function ready(page: Page) {
  await expect(bar(page).first()).toBeEnabled();
  await page.clock.runFor(500);
}

// A press on the name of the space on the board, as a person reads a card.
async function read(page: Page, space: number) {
  const box = await page.locator(`.over-labels .lab[data-space="${space}"] b`).boundingBox();
  if (!box) throw new Error(`no name on space ${space}`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.card')).toBeVisible();
}

const floorsOf = (state: GameState) => [6, 8, 9].map((space) => state.deeds[space]?.floors);

for (const [how, size] of [
  ['mouse', { width: 1440, height: 900 }],
  ['touch', { width: 390, height: 844 }],
  ['keyboard', { width: 868, height: 1070 }],
] as const) {
  test.describe(how, () => {
    test.use({ viewport: size, hasTouch: how === 'touch' });

    test(`one district from 0 to 5 floors by ${how}`, async ({ page }) => {
      await page.clock.install();
      const table = await room(page, game());
      await told(page);
      await expect(page.locator('.build h2')).toHaveText('Можна добудувати: 3 місця');
      await expect(page.locator('.roll')).toHaveText(uk.button.endTurn);
      if (how === 'keyboard') {
        for (let presses = 0; presses < 20; presses++) {
          await page.keyboard.press(TAB);
          if (
            await bar(page)
              .first()
              .evaluate((button) => button === document.activeElement)
          )
            break;
        }
      }
      for (let floor = 1; floor <= 15; floor++) {
        const first = bar(page).first();
        await ready(page);
        if (how === 'mouse') await first.click();
        else if (how === 'touch') await first.tap();
        else {
          // The focus has stayed in the bar, so Space builds and does not end the turn.
          await expect(page.locator('.build button:focus')).toHaveCount(1);
          await page.keyboard.press(floor % 2 ? 'Space' : 'Enter');
        }
        await told(page);
        const built = floorsOf(table.state) as number[];
        expect(built.reduce((all, one) => all + one)).toBe(floor);
        // Even: no place of the district is two floors ahead.
        expect(Math.max(...built) - Math.min(...built)).toBeLessThan(2);
        if (floor === 1) expect(await names(page)).toEqual(['Львівські круасани,', 'Пузата Хата,']);
      }
      expect(floorsOf(table.state)).toEqual([5, 5, 5]);
      expect(table.acts.map((action) => action.type)).toEqual(Array(15).fill('build'));
      await expect(page.locator('.build')).toHaveCount(0);
    });
  });
}

test('a floor is told with the new rent, and stands on the board, the card and the journal', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1440, height: 900 });
  await room(page, game([2, 1, 1]));
  await told(page);
  await bar(page).filter({ hasText: 'Львівські' }).click();
  await page.clock.runFor(100);
  const rent = BOARD[8]?.rent?.[2] as number;
  await expect(page.locator('.over-toast')).toContainText(
    uk.toast.built('Львівські круасани', '2 поверхи', money(rent)),
  );
  await expect(page.locator('.over-heard')).toContainText(money(rent, true));
  await told(page);
  await expect(page.locator('.lab[data-space="8"] .tag')).toContainText(bare(rent).split('\u00a0')[0] as string);
  await read(page, 8);
  await expect(page.locator('.steps .on dd')).toHaveText(bare(rent));
  await expect(page.locator('.steps dd')).toHaveText((BOARD[8]?.rent?.slice(1) ?? []).map(bare));
  // The card of a place in the build phase has its button, and it builds from there.
  await expect(page.locator('.build')).toHaveCount(0);
  await expect(page.locator('.card .floor')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.card .floors p')).toHaveText(uk.build.uneven('Пузата Хата'));
  await page.getByRole('button', { name: uk.card.close }).click();
  await read(page, 9);
  await page.clock.runFor(700);
  await page.locator('.card .floor').click();
  await told(page);
  // The district is even again: the next floor can be built, and there is nothing to explain.
  await expect(page.locator('.card .floor')).toContainText('поверх 3');
  await expect(page.locator('.card .floor')).toBeEnabled();
  await expect(page.locator('.card .floors p')).toHaveCount(0);
});

test('after the fifth floor from the card a second Space does not end the turn', async ({ page }) => {
  await page.clock.install();
  const table = await room(page, game([4, 4, 4]));
  await told(page);
  await read(page, 6);
  await page.clock.runFor(700);
  await page.locator('.card .floor').focus();
  await page.keyboard.press('Space');
  await told(page);
  expect(floorsOf(table.state)).toEqual([5, 4, 4]);
  await expect(page.locator('.card .floor')).toHaveCount(0);
  await page.keyboard.press('Space');
  await told(page);
  expect(table.acts).toEqual([{ type: 'build', space: 6 }]);
  await expect(bar(page)).toHaveCount(2);
});

// The card of a place in each state of the table of section 9.
for (const [what, state, line, button] of [
  ['too little cash', game([0, 0, 0], COST - 200_000), uk.build.cash(money(200_000)), 'true'],
  ['five floors', game([5, 5, 5]), uk.build.full('5 поверхів'), null],
  ['not the build phase', { ...game(), phase: 'roll' as const }, uk.build.later, null],
  [
    'a district with a place missing',
    { ...game(), phase: 'roll' as const, deeds: owning([6, 8], 0) },
    uk.build.missing(['Пузата Хата']),
    null,
  ],
] as const) {
  test(`the card says why: ${what}`, async ({ page }) => {
    await page.clock.install();
    const table = await room(page, state);
    await read(page, 6);
    await expect(page.locator('.card .floors p')).toHaveText(line);
    const floor = page.locator('.card .floor');
    await expect(floor).toHaveCount(button ? 1 : 0);
    if (button) {
      await expect(floor).toHaveAttribute('aria-disabled', button);
      await page.clock.runFor(700);
      await floor.click({ force: true });
      expect(table.acts).toEqual([]);
    }
  });
}

test('a reload in the middle of building shows the same bar', async ({ page }) => {
  await page.clock.install();
  const table = await room(page, game());
  await told(page);
  await bar(page).first().click();
  await told(page);
  const before = await page.locator('.build').innerText();
  await page.reload();
  await page.locator('.build').waitFor();
  expect(await page.locator('.build').innerText()).toBe(before);
  expect(table.acts).toHaveLength(1);
});

test('the floors of a bot are told with its name, and the recap has one row a place', async ({ page }) => {
  await page.clock.install();
  const start = { ...game(), turn: 1 as SeatId, deeds: owning([6, 8, 9], 0, 1) };
  const table = await room(page, start);
  const built = (space: number): GameEvent => ({ type: 'floorBuilt', seat: 1, space, cost: COST });
  table.tell([built(6), built(8), built(9), built(6), { type: 'turnStarted', seat: ME, round: 8 }]);
  await page.clock.runFor(100);
  await expect(page.locator('.over-toast')).toContainText('Aroma Kava: 1 поверх, оренда тепер');
  await expect(page.locator('.over-toast')).toContainText(NAMES[1] as string);
  await expect(page.locator('.build')).toHaveCount(0);
  await page.clock.runFor(30_000);
  await expect(page.locator('.recap li')).toHaveCount(3);
  await expect(page.locator('.recap li').first()).toContainText('Aroma Kava: 2 поверхи');
});

test('the window of a forced sale lists the floors before the places', async ({ page }) => {
  await page.clock.install();
  // Three steps from the most built street of a bot, with less than its rent and with floors and places to sell.
  const base = game([2, 2, 2], 10_000_000);
  const state: GameState = {
    ...base,
    phase: 'roll',
    deeds: { ...base.deeds, ...owning([37, 39], 5, 1), ...owning([5], 0) },
    seats: base.seats.map((seat) => (seat.id === ME ? { ...seat, position: 36 } : seat)),
  };
  const table = await room(page, state);
  table.act({ type: 'roll' });
  await page.clock.runFor(30_000);
  const rows = await page.locator('dialog li > span').allInnerTexts();
  expect(rows.slice(0, 7)).toEqual([
    'Пузата Хата, поверх 2',
    'Львівські круасани, поверх 2',
    'Aroma Kava, поверх 2',
    'Пузата Хата, поверх 1',
    'Львівські круасани, поверх 1',
    'Aroma Kava, поверх 1',
    uk.spaces.aroma,
  ]);
  expect(rows.slice(6).filter((row) => row.includes('поверх'))).toEqual([]);
});

// What of the parts of building is cut, covered, over a price or too small for a finger, in words.
const faults = (page: Page, part: string, phone: boolean) =>
  page.evaluate(
    ({ part, phone }) => {
      const found: string[] = [];
      const root = document.querySelector(part) as HTMLElement;
      const whole = root.getBoundingClientRect();
      const screen = new DOMRect(0, 0, innerWidth, innerHeight);
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 0.5 && a.top >= b.top - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5;
      const over = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5;
      const said = (node: Element) => node.textContent?.trim().replace(/\s+/g, ' ').slice(0, 30);
      if (!inside(whole, screen)) found.push('it leaves the screen');
      if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
      // What scrolls hides its rows by design: only what is in sight of its box is looked at.
      const seen = (node: Element, box: DOMRect) => {
        for (let up = node.parentElement; up && root.contains(up); up = up.parentElement) {
          if (up.scrollHeight <= up.clientHeight + 1 || getComputedStyle(up).overflowY === 'visible') continue;
          if (!inside(box, up.getBoundingClientRect())) return false;
        }
        return true;
      };
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement as HTMLElement;
        if (!node.textContent?.trim() || parent.closest('.sr')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (!box.width || !seen(parent, box)) continue;
        if (!inside(box, whole)) found.push(`out of it: ${said(parent)}`);
        const { display, textOverflow } = getComputedStyle(parent);
        if (display !== 'inline' && textOverflow !== 'ellipsis' && parent.scrollWidth > parent.clientWidth + 1) {
          found.push(`cut: ${said(parent)}`);
        }
      }
      for (const button of document.querySelectorAll<HTMLElement>(
        '.build button, .card .floor, .roll, dialog button',
      )) {
        const box = button.getBoundingClientRect();
        if (!box.width || !seen(button, box)) continue;
        // A dialog lies over all the rest by design.
        if (!document.querySelector('dialog[open]') || button.closest('dialog')) {
          const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (!button.contains(at)) found.push(`covered: ${said(button)}`);
        }
        if (phone && (box.width < 43.5 || box.height < 43.5)) found.push(`small: ${said(button)} ${box.height}`);
      }
      // The bar lies over the board: no name and no price under it.
      if (part === '.build') {
        for (const word of document.querySelectorAll('.over-labels .lab > b, .over-labels .tag:not(.none)')) {
          const space = word.parentElement as HTMLElement;
          if (over(word.getBoundingClientRect(), whole)) {
            found.push(`the bar lies on space ${space.dataset.space}`);
          }
        }
      }
      return found;
    },
    { part, phone },
  );

const SIZES = [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const;

// The dearest district and the one with the longest name, then every street: the bar scrolls.
const dearest = { ...game(), deeds: owning([37, 39], 4) };
const everything = { ...game(), deeds: owning(STREETS, 0) };

for (const [width, height] of SIZES) {
  const phone = width < 600 || height < 500;

  test(`nothing of the bar, the card and the sale is cut or covered at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const table = await room(page, everything);
    await told(page);
    expect(await faults(page, '.build', phone), 'every street').toEqual([]);
    for (const [what, state] of Object.entries({ three: game([4, 4, 4]), dearest })) {
      await page.unrouteAll();
      await room(page, state);
      await told(page);
      expect(await faults(page, '.build', phone), what).toEqual([]);
      // A whole district needs no scrolling.
      for (const button of await bar(page).all()) await expect(button, what).toBeInViewport({ ratio: WHOLE });
    }
    expect(table.acts).toEqual([]);
  });

  test(`the card of a floor is whole at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    await room(page, { ...dearest, seats: game([], 100_000).seats });
    await told(page);
    // A phone follows the piece, so the space may be out of sight: the places window of the menu is not there yet.
    await page.evaluate(() => document.fonts.ready);
    await read(page, 39);
    await page.clock.runFor(700);
    await page.locator('.card').evaluate((card) => {
      card.scrollTop = card.scrollHeight;
    });
    expect(await faults(page, '.card', phone)).toEqual([]);
    await expect(page.locator('.card .floors')).toBeInViewport({ ratio: WHOLE });
  });
}

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' }, viewport: { width: 1440, height: 900 } });

  test('on the 3D board the bar has its own room and a floor is built', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    const table = await room(page, game(), { flat: false });
    await expect(page.locator('.stage canvas')).toBeVisible({ timeout: 30_000 });
    // The camera moves over softly.
    await expect.poll(() => faults(page, '.build', false)).toEqual([]);
    await bar(page).first().click();
    await expect(page.locator('.build button[aria-disabled="false"]')).toHaveCount(2);
    expect(table.state.deeds[6]?.floors).toBe(1);
    expect(errors).toEqual([]);
  });
});
