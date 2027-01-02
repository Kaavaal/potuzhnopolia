// The tour over the real controls (design-spec.md section 19, AC-57). The other browser tests run in a browser that has
// seen it (playwright.config.ts).
import type { GameEvent, GameState } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import { TAB, waitUntil } from './engine.js';
import { faults } from './faults.js';
import { ENDS } from './finales.js';
import { moment } from './windows.helpers.js';

test.describe.configure({ mode: 'parallel' });
test.use({ storageState: { cookies: [], origins: [] } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tour = (page: Page) => page.locator('dialog[open] .step');
const count = (page: Page) => tour(page).locator('header span');
const next = (page: Page) => button(page, 'Далі');
const roll = (page: Page) => page.locator('.roll');
// Firefox and WebKit stop on the window of the card itself too.
const inCard = (page: Page) =>
  page.evaluate(() => !!document.activeElement?.closest('dialog[open]')?.querySelector('.step'));

// One person and three bots; `long` has names of 12 letters and the largest sums.
function alone(change: Partial<GameState> = {}, long = false): GameState {
  const state = moment(change, long);
  const seats = state.seats.map((seat, i) => ({
    ...seat,
    kind: i ? ('bot' as const) : ('human' as const),
    bot: i ? ('steady' as const) : null,
  }));
  return { ...state, seats };
}
// The person stands on a free place and is asked.
function offered(long = false): GameState {
  const state = alone({ phase: 'buy', deeds: {} }, long);
  return { ...state, seats: state.seats.map((seat, i) => (i ? seat : { ...seat, position: 6 })) };
}

// A room that holds `state`, and keeps what the page sends.
async function open(page: Page, state: GameState, { still = true, ready = true, yourSeat = 0 as 0 | null } = {}) {
  const acts: string[] = [];
  let room: { send(text: string): void; close(): void } | undefined;
  let version = 1;
  const snapshot = (state: GameState) =>
    room?.send(JSON.stringify({ type: 'snapshot', yourSeat, host: 0, version: ++version, state, recent: [] }));
  // No graphics card: the still board, which is there at once.
  if (still) {
    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: [string]) {
        return args[0].startsWith('webgl') ? null : getContext.apply(this, args);
      } as typeof getContext;
    });
  }
  let deaf = false;
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    room = ws;
    ws.onMessage((message) => {
      const said = JSON.parse(String(message));
      if (said.type === 'hello' && !deaf) snapshot(state);
      else if (said.type === 'act') acts.push(said.action.type);
    });
  });
  await page.goto('/g/00000000-0000-4000-8000-000000000000', { waitUntil });
  await expect(page.locator(ready ? '.stage.ready' : '.burger')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return {
    acts,
    snapshot,
    say(events: GameEvent[]) {
      const from = version;
      version += events.length;
      room?.send(JSON.stringify({ type: 'events', from, version, events }));
    },
    // Whose clock runs, and whether the stand-in plays for the person.
    table(seat: number | null, away = false) {
      const seats = state.seats.map((_, i) => ({ online: true, away: i === 0 && away }));
      const deadline = seat === null ? null : { seat, leftMs: 45_000 };
      room?.send(JSON.stringify({ type: 'table', seats, deadline }));
    },
    // The line breaks and does not come back.
    lose() {
      deaf = true;
      room?.close();
    },
  };
}
async function again(page: Page) {
  await page.locator('.burger').click();
  await page.getByRole('menuitem', { name: /Як грати/ }).click();
  await expect(tour(page)).toBeVisible();
  // «Далі» has settled.
  await page.waitForTimeout(500);
}

// What is wrong with the step on the screen, in words: the card leaves the window or lies on what is lit, or the light
// is not on its control.
const wrong = (page: Page, lit: string | null) =>
  page.evaluate((lit) => {
    const found: string[] = [];
    const box = (node: Element) => node.getBoundingClientRect();
    const card = box(document.querySelector('.step') as Element);
    if (card.left < 7 || card.top < 7 || card.right > innerWidth - 7 || card.bottom > innerHeight - 7) {
      found.push('the card leaves the window');
    }
    const holes = [...document.querySelectorAll('.hole:not([hidden])')].map(box);
    if (holes.length === 0) found.push('nothing is lit');
    for (const hole of holes) {
      const x = Math.min(card.right, hole.right) - Math.max(card.left, hole.left);
      const y = Math.min(card.bottom, hole.bottom) - Math.max(card.top, hole.top);
      if (x > 0 && y > 0) found.push(`the card covers ${Math.round(x)}x${Math.round(y)} of what is lit`);
      if (hole.width < 40 || hole.height < 40) found.push('the light is too small');
    }
    for (const node of lit ? document.querySelectorAll(lit) : []) {
      const thing = box(node);
      if (!thing.width) continue;
      const inside = holes.some(
        (hole) =>
          hole.left <= thing.left + 1 &&
          hole.top <= thing.top + 1 &&
          hole.right >= thing.right - 1 &&
          hole.bottom >= thing.bottom - 1,
      );
      if (!inside) found.push(`${node.className} is not lit`);
    }
    return found;
  }, lit);

const LIT = {
  Поле: null,
  Гравці: '.players, .players .drop',
  // On a phone they are not shown, and the board is lit.
  'Ближче й далі': '.camera button',
  Меню: '.list, .burger',
  'Ваш хід': '.roll',
  Кубики: '.roll',
};
async function check(page: Page, title: keyof typeof LIT) {
  await expect(tour(page).getByRole('heading')).toHaveText(title);
  await expect.poll(() => wrong(page, LIT[title]), { message: title }).toEqual([]);
  expect(await faults(page, '.step'), title).toEqual([]);
}

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
  [2560, 1400],
] as const) {
  test(`five steps over the 3D board, the card beside what is lit, and the real throw at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const room = await open(page, alone({}, true), { still: false });
    await expect(count(page)).toHaveText('1 з 5');
    await check(page, 'Поле');
    // «Далі» has settled.
    await page.waitForTimeout(500);
    await next(page).click();
    await check(page, 'Гравці');
    await next(page).click();
    await check(page, 'Ближче й далі');
    const phone = width < 600 || height < 500;
    await expect(tour(page)).toContainText(phone ? 'Розведіть два пальці' : 'кнопками + і −');
    await expect(page.locator('.pinch')).toHaveCount(phone ? 1 : 0);
    await next(page).click();
    await check(page, 'Меню');
    await next(page).click();
    await check(page, 'Ваш хід');
    await expect(next(page)).toHaveCount(0);
    await expect(roll(page)).toBeFocused();
    await page.waitForTimeout(500);
    await roll(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expect.poll(() => room.acts).toEqual(['roll']);
  });
}

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const) {
  test(`over the still board, in a bot's turn and under a purchase at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const room = await open(page, alone({ turn: 1 }, true));
    // Not by itself: it is not the person's turn.
    await expect(tour(page)).toHaveCount(0);
    await again(page);
    await expect(count(page)).toHaveText('1 з 4');
    for (const title of ['Поле', 'Гравці', 'Меню'] as const) {
      await check(page, title);
      await next(page).click();
    }
    await check(page, 'Кубики');
    await expect(roll(page)).toHaveText('До мого ходу');
    await page.waitForTimeout(500);
    await button(page, 'Готово').click();
    await expect(tour(page)).toHaveCount(0);
    expect(room.acts).toEqual([]);

    // The purchase waits under it, and the main button is not there.
    room.snapshot(offered(true));
    await expect(button(page, 'Не сьогодні')).toBeVisible();
    await again(page);
    await expect(button(page, 'Не сьогодні')).toBeHidden();
    await expect(count(page)).toHaveText('1 з 3');
    await check(page, 'Поле');
    await page.keyboard.press('Escape');
    await expect(button(page, 'Не сьогодні')).toBeVisible();
  });
}

test('by the keyboard alone: the focus stays in the card, goes back after, and each step is read', async ({ page }) => {
  const room = await open(page, alone());
  await expect(next(page)).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Поле' })).toHaveAccessibleDescription(/^Ходіть, купуйте місця/);
  const said = tour(page).getByRole('status');
  for (let n = 0; n < 5; n++) {
    await page.keyboard.press(TAB);
    // Past the last one is the browser's own bar, where the page has no focus.
    expect((await page.evaluate(() => document.activeElement === document.body)) || (await inCard(page))).toBe(true);
  }
  await page.keyboard.press('ArrowRight');
  await expect(said).toHaveText(/^Гравці\s*Тут видно/);
  await page.keyboard.press('ArrowLeft');
  await expect(said).toHaveText(/^Поле/);
  await next(page).focus();
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('2 з 4');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText(/^Меню\s*Тут місця/);
  // The keys of the menu are not its own now.
  await page.keyboard.press('m');
  await expect(page.locator('.list')).toBeVisible();
  expect(await inCard(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(said).toHaveText(/^Ваш хід/);
  await expect(roll(page)).toBeFocused();
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await expect(tour(page)).toHaveCount(0);
  await expect.poll(() => room.acts).toEqual(['roll']);

  room.snapshot(alone());
  await expect(roll(page)).toBeEnabled();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('m');
  const item = page.getByRole('menuitem', { name: /Як грати/ });
  for (let n = 0; n < 8 && !(await item.evaluate((node) => node === document.activeElement)); n++) {
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect(next(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator('.burger')).toBeFocused();
});

test('once per browser: not after a reload in the middle of it, nor in a second game, until it is asked for', async ({
  page,
}) => {
  await open(page, alone());
  await page.keyboard.press('ArrowRight');
  await expect(count(page)).toHaveText('2 з 4');
  for (const go of [() => page.reload(), () => page.goto('/g/00000000-0000-4000-8000-000000000001')]) {
    await go();
    await expect(page.locator('.stage.ready')).toBeVisible();
    await expect(roll(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await expect(tour(page)).toHaveCount(0);
  }
  await again(page);
  await expect(count(page)).toHaveText('1 з 4');
});

test('by itself it waits for the gift and for the flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const deeds = Object.fromEntries([6, 8, 11, 13, 16, 18, 21, 23].map((i, n) => [i, { owner: n >> 1, floors: 0 }]));
  const state = alone({ mode: 'short', round: 1, deeds: deeds as GameState['deeds'] });
  const seats = state.seats.map((seat) => ({ ...seat, position: 0 }));
  await open(page, { ...state, seats }, { still: false });
  await expect(button(page, 'До гри')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(tour(page)).toHaveCount(0);
  await button(page, 'До гри').click();
  await expect(button(page, 'Пропустити політ над країною')).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(count(page)).toHaveText('1 з 5');
});

for (const [who, state, yourSeat, steps] of [
  ['a table of friends', moment(), 0, 4],
  ['a viewer', alone(), null, 3],
] as const) {
  test(`for ${who} it comes only when it is asked for`, async ({ page }) => {
    await open(page, state, { yourSeat });
    await page.waitForTimeout(300);
    await expect(tour(page)).toHaveCount(0);
    await again(page);
    await expect(count(page)).toHaveText(`1 з ${steps}`);
  });
}

test('with friends neither the clock of the person nor the stand-in brings it, and it closes when they are away', async ({
  page,
}) => {
  const friends = alone();
  const seats = friends.seats.map((seat, i) => (i === 1 ? { ...seat, kind: 'human' as const, bot: null } : seat));
  const room = await open(page, { ...friends, seats });
  room.table(0);
  await expect(roll(page)).toHaveText(/0:\d\d/);
  await page.waitForTimeout(300);
  await expect(tour(page)).toHaveCount(0);
  await again(page);
  await expect(roll(page)).toHaveText(/0:\d\d/);
  room.table(1, true);
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
  room.table(0);
  await page.waitForTimeout(300);
  await expect(tour(page)).toHaveCount(0);
});

test('alone it waits until the stand-in has given the seat back', async ({ page }) => {
  const room = await open(page, alone({ turn: 1 }));
  room.table(null, true);
  await expect(page.locator('.bar')).toBeVisible();
  room.snapshot(alone());
  await page.waitForTimeout(300);
  await expect(tour(page)).toHaveCount(0);
  room.table(null);
  await expect(tour(page)).toBeVisible();
});

test('the finale does not bring it, nor the closed result after it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { state, last } = ENDS.wins;
  const room = await open(page, state);
  room.say([last]);
  await expect(page.locator('body.finale')).toHaveCount(1);
  await page.waitForTimeout(1000);
  await expect(tour(page)).toHaveCount(0);
  await page.keyboard.press('x');
  await expect(page.locator('dialog .primary')).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.locator('body.finale')).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(tour(page)).toHaveCount(0);
});

test('the bots stand still meanwhile and go on after', async ({ page }) => {
  const room = await open(page, alone({ turn: 1 }));
  await again(page);
  const players = page.locator('.players');
  const before = await players.textContent();
  room.say([
    { type: 'rolled', seat: 1, dice: [1, 2] },
    { type: 'salaryPaid', seat: 1, amount: 2_000_000 },
  ] as GameEvent[]);
  await page.waitForTimeout(1500);
  expect(await players.textContent()).toBe(before);
  await expect(page.locator('.over-heard')).toHaveText('');
  await page.keyboard.press('Escape');
  await expect.poll(() => players.textContent()).not.toBe(before);
});

test('left at any step the game plays on', async ({ page }) => {
  const room = await open(page, alone());
  for (let step = 0; step < 4; step++) {
    for (let n = 0; n < step; n++) await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText(`${step + 1} з 4`);
    if (step % 2) await page.keyboard.press('Escape');
    else await button(page, 'Пропустити').click();
    await expect(tour(page)).toHaveCount(0);
    await expect(page.locator('[inert]')).toHaveCount(0);
    await expect(page.locator('.list')).toHaveCount(0);
    // The button has settled.
    await page.waitForTimeout(500);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press('Space');
    await expect.poll(() => room.acts.length).toBe(step + 1);
    room.snapshot(alone());
    await expect(roll(page)).toBeEnabled();
    if (step < 3) await again(page);
  }
});

test('a double click on «Далі» does not throw, a press on the dark part does nothing', async ({ page }) => {
  const room = await open(page, alone());
  for (let n = 0; n < 2; n++) await page.keyboard.press('ArrowRight');
  await expect(count(page)).toHaveText('3 з 4');
  await page.mouse.click(60, 300);
  const { x, y } = (await roll(page).boundingBox()) as { x: number; y: number };
  await page.mouse.click(x + 20, y + 20);
  await expect(count(page)).toHaveText('3 з 4');
  await expect(page.locator('.list')).toBeVisible();
  expect(await inCard(page)).toBe(true);
  await page.evaluate(async () => {
    dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await new Promise((drawn) => setTimeout(drawn, 50));
    (document.querySelector('.roll') as HTMLElement).click();
  });
  await expect(count(page)).toHaveText('4 з 4');
  expect(room.acts).toEqual([]);
});

test('the light follows its control, and the step goes when the control does', async ({ page }) => {
  const room = await open(page, alone({}, true));
  for (const title of ['Поле', 'Гравці', 'Меню', 'Ваш хід'] as const) {
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [868, 1070],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await check(page, title);
    }
    if (title !== 'Ваш хід') await page.keyboard.press('ArrowRight');
  }
  // The bar of the lost line takes the place of the button.
  room.lose();
  await expect(page.getByText('З’єднання втрачено')).toBeVisible({ timeout: 5000 });
  await expect(count(page)).toHaveText('3 з 3');
  await check(page, 'Меню');
  await expect(button(page, 'Готово')).toBeFocused();
});

// The 3D board comes only when the returned function is called.
async function slowBoard(page: Page) {
  let arrive = () => {};
  const slow = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(/\/table-scene\.js/, async (route) => {
    await slow;
    await route.continue();
  });
  return async () => {
    arrive();
    await expect(page.locator('.stage.ready canvas')).toBeAttached({ timeout: 30_000 });
  };
}
const loseBoard = (page: Page) =>
  page.evaluate(() =>
    document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
  );

for (const [title, before, after] of [
  ['Гравці', '2 з 4', '2 з 5'],
  ['Меню', '3 з 4', '4 з 5'],
  ['Ваш хід', '4 з 4', '5 з 5'],
] as const) {
  test(`the 3D board that comes and goes leaves the person on «${title}»`, async ({ page }) => {
    const arrive = await slowBoard(page);
    const room = await open(page, alone(), { still: false, ready: false });
    await again(page);
    for (let n = 1; n < Number(before[0]); n++) await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText(before);
    await arrive();
    await expect(count(page)).toHaveText(after);
    await check(page, title);
    if (title === 'Ваш хід') await expect(roll(page)).toBeFocused();
    await loseBoard(page);
    await expect(count(page)).toHaveText(before);
    await check(page, title);
    if (title !== 'Ваш хід') return;
    await expect(roll(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => room.acts).toEqual(['roll']);
  });
}

test('the step of the camera gives way to the menu when the 3D board is lost', async ({ page }) => {
  await open(page, alone(), { still: false });
  for (let n = 0; n < 2; n++) await page.keyboard.press('ArrowRight');
  await check(page, 'Ближче й далі');
  await loseBoard(page);
  await expect(count(page)).toHaveText('3 з 4');
  await check(page, 'Меню');
  await page.keyboard.press('ArrowLeft');
  await check(page, 'Гравці');
});

test('the throw that ends a tour opened before the 3D board came starts no flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const arrive = await slowBoard(page);
  const state = alone({ round: 1, deeds: {} });
  const seats = state.seats.map((seat) => ({ ...seat, position: 0 }));
  const room = await open(page, { ...state, seats }, { still: false, ready: false });
  await again(page);
  await arrive();
  await expect(count(page)).toHaveText('1 з 5');
  for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowRight');
  await check(page, 'Ваш хід');
  await page.waitForTimeout(500);
  await roll(page).click();
  await expect(tour(page)).toHaveCount(0);
  await expect.poll(() => room.acts).toEqual(['roll']);
  // The room has not answered yet.
  await page.waitForTimeout(500);
  await expect(button(page, 'Пропустити політ над країною')).toHaveCount(0);
  await expect(roll(page)).toBeVisible();
});

test('a window that opens by itself takes its place', async ({ page }) => {
  const room = await open(page, alone());
  await expect(tour(page)).toBeVisible();
  room.snapshot(offered());
  await expect(button(page, 'Не сьогодні')).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

test('with reduced motion nothing moves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, alone(), { still: false });
  for (let step = 1; step <= 5; step++) {
    await expect(count(page)).toHaveText(`${step} з 5`);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await page.keyboard.press('ArrowRight');
  }
});
