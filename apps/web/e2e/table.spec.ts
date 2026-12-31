// The table in a real Chromium, from the start screen: the HTTP call and the socket are answered by the fake room of
// the unit tests with the recorded game, so the page runs as built, with no server.
import type { GameState } from '@game/rules';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { FakeRoom, recording } from '../test/helpers/room.js';

test.describe.configure({ mode: 'parallel' });

const GAME = '00000000-0000-4000-8000-000000000000';

// The room of `?recorded`: any action of the person brings the next batch.
async function serve(page: Page, room = new FakeRoom()) {
  const acts: string[] = [];
  await page.route('**/api/games', (route) =>
    route.fulfill({ status: 201, json: { gameId: GAME, seat: recording.yourSeat, playerToken: 'token' } }),
  );
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    const socket = room.open(ws.url());
    const next = () => {
      if (room.head < recording.batches.length) room.publish();
    };
    ws.onMessage((message) => {
      const text = String(message);
      socket.send(text);
      if (text.includes('"type":"hello"')) {
        socket.onmessage = ({ data }) => ws.send(String(data));
        room.accept();
        if (room.head === 0) next();
      } else if (text.includes('"type":"act"')) {
        acts.push(text);
        next();
      }
    });
    socket.onmessage = ({ data }) => ws.send(String(data));
  });
  return { room, acts };
}

// Every button a game can be waiting on, the one to press first.
const answers = (page: Page) =>
  [
    page.getByRole('button', { name: /^Купити/ }),
    page.getByRole('button', { name: /^(Пас|Ні, дякую)$/ }),
    page.getByRole('button', { name: /^(Зрозуміло|Показати підсумок)$/ }),
    page.locator('.roll:enabled'),
  ] satisfies Locator[];

async function byKeyboard(page: Page, target: Locator) {
  const focused = () => target.evaluate((element) => element === document.activeElement);
  // The main button answers Space while nothing has the focus.
  const onBody = await page.evaluate(() => document.activeElement === document.body);
  if (onBody && (await target.evaluate((element) => element.classList.contains('roll')))) {
    return page.keyboard.press('Space');
  }
  for (let presses = 0; presses < 20 && !(await focused()); presses++) await page.keyboard.press('Tab');
  expect(await focused()).toBe(true);
  await page.keyboard.press('Enter');
}

async function playToResult(page: Page, press: (target: Locator) => Promise<unknown>) {
  const result = page.locator('#result-title');
  const seen = new Set<string>();
  let held = 0;
  for (let step = 0; step < 600; step++) {
    // Long enough for a button that has just appeared to take a press.
    await page.clock.runFor(700);
    if (await result.isVisible()) return { seen, held };
    const main = page.locator('.roll');
    if (await main.isVisible()) seen.add((await main.innerText()).trim());
    // The window of a forced sale holds the game for as long as the person takes.
    const sale = page.locator('#sale-title');
    if (held === 0 && (await sale.isVisible())) {
      // The event being shown is finished, then nothing moves. The rows are compared by what they say, which does not
      // hold the passing sum of the flash.
      const rows = () => page.locator('.seat').evaluateAll((seats) => seats.map((s) => s.getAttribute('aria-label')));
      await page.clock.runFor(3000);
      const before = await rows();
      await page.clock.runFor(30_000);
      expect(await rows()).toEqual(before);
      held++;
    }
    for (const target of answers(page)) {
      if (!(await target.isVisible()) || !(await target.isEnabled())) continue;
      await press(target);
      break;
    }
  }
  throw new Error('the game did not end');
}

test('a game from the start screen to the result by mouse', async ({ page }) => {
  test.setTimeout(240_000);
  // The files of the fonts asked for by each page that was loaded: the start screen, then the game.
  const fonts: string[][] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest()) fonts.push([]);
    else if (request.url().includes('/fonts/')) fonts.at(-1)?.push(new URL(request.url()).pathname);
  });
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const { acts } = await serve(page);
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('Ваше ім’я').fill('Оля');
  await page.getByRole('button', { name: /Звичайна гра/ }).click();
  await expect(page).toHaveURL(`/g/${GAME}`);

  let bought = false;
  const { seen, held } = await playToResult(page, async (target) => {
    if (!bought && /^Купити/.test(await target.innerText())) {
      bought = true;
      const before = acts.length;
      await target.dblclick();
      await page.clock.runFor(700);
      // A double click buys once and does not throw the dice of the next turn.
      expect(acts.length).toBe(before + 1);
      return;
    }
    await target.click();
  });
  expect(bought).toBe(true);
  expect(held).toBe(1);
  expect([...seen]).toEqual(expect.arrayContaining(['Кинути кубики', 'До мого ходу', 'Завершити хід']));
  await expect(page.getByRole('button', { name: 'Ще одна звичайна гра' })).toBeFocused();

  // Esc closes the result, the main button then plays again.
  await page.keyboard.press('Escape');
  await page.clock.runFor(700);
  await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');
  expect(errors).toEqual([]);
  // One copy of each font: no page asks for a file twice.
  expect(fonts).toHaveLength(2);
  for (const files of fonts) {
    expect(files.length).toBeGreaterThan(0);
    expect(files).toEqual([...new Set(files)]);
  }
});

test('a game from the start screen to the result by keyboard alone', async ({ page }) => {
  test.setTimeout(240_000);
  await serve(page);
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Звичайна гра/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/g/${GAME}`);
  await expect(page.locator('.players')).toBeVisible();
  await page.clock.runFor(10_000);

  // The menu by M and arrows, the journal, and the focus back.
  await page.keyboard.press('m');
  await expect(page.getByRole('menuitem', { name: /Журнал/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Нова гра' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Журнал' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Меню' })).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());

  await playToResult(page, (target) => byKeyboard(page, target));
});

// The moment of the mock-up, round 7, with the longest names the protocol takes and large sums.
function crowded(): GameState {
  const names = ['Щ'.repeat(12), '🍉'.repeat(12), 'Жанна-Софія', 'WWWWWWWWWWWW'];
  const seats = recording.start.seats.map((seat, i) => ({
    ...seat,
    kind: i === 0 ? ('human' as const) : ('bot' as const),
    bot: i === 0 ? null : ('steady' as const),
    name: names[i] as string,
    piece: MOCKUP.seats[i]?.piece ?? seat.piece,
    position: i === 0 ? 26 : (MOCKUP.seats[i]?.position ?? 0),
    cash: 112_340_000,
  }));
  return { ...recording.start, round: 7, turn: 0, phase: 'buy', deeds: { ...MOCKUP.deeds }, seats };
}

async function showing(page: Page, state: GameState) {
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    ws.onMessage((message) => {
      if (!String(message).includes('"type":"hello"')) return;
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: 1, state, recent: [] }));
    });
  });
  await page.goto(`/g/${GAME}`);
  await page.evaluate(() => document.fonts.ready);
}

// What of the page lies over something else, out of the window or cut, in words.
const faults = (page: Page, parts: string[]) =>
  page.evaluate((selectors) => {
    const found: string[] = [];
    const boxes = selectors.flatMap((selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      if (!box || box.width === 0) {
        found.push(`${selector} is not there`);
        return [];
      }
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) {
        found.push(`${selector} leaves the window`);
      }
      return [{ selector, box }];
    });
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (x > 1 && y > 1) found.push(`${a.selector} and ${b.selector}: ${Math.round(x)}x${Math.round(y)}`);
      }
    }
    for (const row of document.querySelectorAll('.seat')) {
      const box = row.getBoundingClientRect();
      if (box.width === 0) continue;
      for (const inner of row.querySelectorAll('.worth, .cash')) {
        const at = inner.getBoundingClientRect();
        if (at.right > box.right + 0.5 || at.left < box.left) found.push(`a sum is cut: ${inner.textContent}`);
      }
      const who = row.querySelector('.who')?.getBoundingClientRect();
      const worth = row.querySelector('.worth')?.getBoundingClientRect();
      if (who && worth && who.right > worth.left + 0.5) found.push('a name runs into a sum');
    }
    if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
    return found;
  }, parts);

// Every control of the game is a comfortable target for a finger.
const small = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .map((button) => ({ button, box: button.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.width < 43.5 || box.height < 43.5))
      .map(({ button, box }) => `${button.textContent?.trim()}: ${Math.round(box.width)}x${Math.round(box.height)}`),
  );

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [360, 640],
] as const) {
  test(`nothing lies over anything with long names at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = crowded();
    await showing(page, state);
    await expect(page.getByRole('button', { name: /^Купити/ })).toBeFocused();
    // The card lies over the board and, on a low window, over the standings: it is checked against what answers.
    expect(await faults(page, ['.card', '.menu'])).toEqual([]);
    expect(await small(page)).toEqual([]);

    await showing(page, { ...state, phase: 'roll' });
    await expect(page.locator('.roll')).toBeVisible();
    expect(await faults(page, ['.head', '.players', '.menu', '.roll'])).toEqual([]);
    expect(await small(page)).toEqual([]);

    if (width < 761) {
      await page.locator('.line').click();
      await expect(page.locator('.seat').first()).toBeVisible();
      expect(await faults(page, ['.head', '.line', '.drop'])).toEqual([]);
    }
  });
}

// What the layer over the board asks the page for: a seat stands somewhere to fly to, on a phone too.
for (const width of [1440, 390]) {
  test(`every seat has an element to fly to at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?recorded');
    await expect(page.locator('.players')).toBeVisible();
    const widths = await page.evaluate(() => {
      const { table } = window as unknown as { table: { row(seat: number): Element | null } };
      return [0, 1, 2, 3].map((seat) => table.row(seat)?.getBoundingClientRect().width ?? 0);
    });
    expect(Math.min(...widths)).toBeGreaterThan(0);
  });
}
