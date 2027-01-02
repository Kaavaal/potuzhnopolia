// The table in a real Chromium, from the start screen: the HTTP call and the socket are answered by the fake room of
// the unit tests with the recorded game, so the page runs as built, with no server.
import { evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { FakeRoom, recording } from '../test/helpers/room.js';
import { asksChromium, engine, TAB, WHOLE } from './engine.js';

test.describe.configure({ mode: 'parallel' });

const GAME = '00000000-0000-4000-8000-000000000000';
// The start screen's button of the long game.
const LONG = '.go[value="long"]';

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
  // The person's move answers Space while nothing has the focus; «До мого ходу» does not.
  const away = () => page.evaluate(() => document.activeElement === document.body);
  const onBody = await away();
  if (onBody && (await target.evaluate((element) => element.matches('.roll.move')))) {
    return page.keyboard.press('Space');
  }
  for (let presses = 0; presses < 20 && !(await focused()); presses++) {
    await page.keyboard.press(TAB);
    // WebKit without a window: the last control has gone with the focus, and after it there is no address bar to go on to.
    if (engine === 'webkit' && (await away())) await page.keyboard.press('Alt+Shift+Tab');
  }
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
      // «Back» of a phone asks the browser to close it: it stays, only its button lets the game go on.
      await page.locator('dialog').evaluate((dialog: HTMLDialogElement) => dialog.requestClose());
      await expect(sale).toBeVisible();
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
  const fonts: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/fonts/')) fonts.push(new URL(request.url()).pathname);
  });
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  let created = 0;
  page.on('request', (request) => request.method() === 'POST' && created++);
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
      // The card may have come a moment ago.
      await page.clock.runFor(700);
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
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  await page.clock.runFor(700);
  await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');
  // Only by a press on it: a stray Space or Enter does not leave the finished game.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await page.clock.runFor(700);
  expect(created).toBe(1);
  expect(errors).toEqual([]);
  // One copy of each font: from the start screen to the result no file is asked for twice.
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts).toEqual([...new Set(fonts)]);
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
  await expect(page.getByRole('menuitem', { name: /Місця/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Нова гра' })).toBeFocused();
  for (let item = 0; item < 3; item++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: /Журнал/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Журнал' })).toBeVisible();
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Меню' })).toBeFocused();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());

  await playToResult(page, (target) => byKeyboard(page, target));
});

test('Space hurries one turn of a bot, the main button all of them', async ({ page }) => {
  await serve(page);
  await page.clock.install();
  await page.goto(`/g/${GAME}`);
  const main = page.locator('.roll');
  await expect(main).toHaveText('До мого ходу');
  await expect(main).toBeEnabled();
  await page.clock.runFor(700);
  await expect(page.locator('li[data-seat="0"]')).toContainText('хід');
  await page.keyboard.press('Space');
  await page.clock.runFor(700);
  await expect(page.locator('li[data-seat="1"]')).toContainText('хід');
  await expect(main).toHaveText('До мого ходу');
  await main.click();
  await page.clock.runFor(700);
  await expect(main).toHaveText('Кинути кубики');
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

// `answer` is what the room says to the first action of the person; without it the action stays unanswered.
async function showing(
  page: Page,
  state: GameState,
  recent: GameEvent[] = [],
  answer?: GameEvent[],
  yourSeat: SeatId | null = 0,
  until: 'load' | 'commit' = 'load',
) {
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    ws.onMessage((message) => {
      if (answer && String(message).includes('"type":"act"')) {
        ws.send(JSON.stringify({ type: 'events', from: 1, version: 2, events: answer }));
      }
      if (!String(message).includes('"type":"hello"')) return;
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat, host: 0, version: 1, state, recent }));
    });
  });
  await page.goto(`/g/${GAME}`, { waitUntil: until });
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
      for (const inner of row.querySelectorAll('.worth, .cash b')) {
        const at = inner.getBoundingClientRect();
        if (at.right > box.right + 0.5 || at.left < box.left) found.push(`a sum is cut: ${inner.textContent}`);
      }
      const mark = row.querySelector('.low > :first-child');
      const end = (mark?.lastElementChild ?? mark)?.getBoundingClientRect().right ?? 0;
      const cash = row.querySelector('.cash');
      for (const part of cash?.children ?? []) {
        const at = part.getBoundingClientRect();
        const seen = at.bottom > (cash?.getBoundingClientRect().top ?? 0) + 1;
        if (seen && at.left < end) found.push(`a mark runs into: ${row.querySelector('.low')?.textContent}`);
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

// For 6 s the person's row shows what they have just paid beside their cash, the pound marks a row for longer, and a
// whole district adds a star: the cash stays whole in all of them.
for (const [width, height] of [
  [1440, 900],
  [1000, 1000],
  [868, 1070],
  [851, 1070],
  [800, 1000],
  [667, 375],
  [390, 844],
  [360, 640],
] as const) {
  test(`cash is whole beside what has just been paid at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = crowded();
    const seats = state.seats.map((seat, i) => ({ ...seat, inJail: i < 2 }));
    await showing(
      page,
      { ...state, phase: 'roll', seats },
      [],
      [
        { type: 'finePaid', seat: 0, amount: 600_000 },
        { type: 'rentPaid', seat: 0, to: 2, space: 39, amount: 10_640_000 },
      ],
    );
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Сплатити/ }).click();
    if (width < 600) {
      // The closed line of a phone holds the sum, what was paid, all four pieces and the arrow, and grows no higher.
      const line = page.locator('.line');
      await expect(line.locator('.flash')).toHaveText('−11,24\u00a0млн');
      await expect(line.locator('strong')).toHaveText('101,1\u00a0млн\u00a0₴');
      const past = await line.evaluate((e) => {
        // Firefox counts the empty edge behind the last thing in, the others do not.
        const last = Number.parseFloat(getComputedStyle(e).paddingRight);
        const wide = Math.max(0, e.scrollWidth - e.clientWidth - (navigator.userAgent.includes('Firefox') ? last : 0));
        return [wide, e.scrollHeight - e.clientHeight];
      });
      expect(past).toEqual([0, 0]);
      expect((await line.boundingBox())?.height).toBeCloseTo(44, 0);
      for (const piece of await line.locator('.order [data-seat]').all()) {
        await expect(piece).toBeInViewport({ ratio: 1 });
      }
      await line.click();
    }
    const mine = page.locator('li[data-seat="0"] .low');
    await expect(mine.locator('.flash')).toHaveText('−11,24\u00a0млн');
    await expect(mine.locator('b')).toHaveText('101,1\u00a0млн');
    await expect(mine.locator('b')).toBeInViewport({ ratio: WHOLE });
    await expect(page.locator('li[data-seat="1"] .held')).toHaveText('штраф');
    expect(await faults(page, ['.players'])).toEqual([]);
  });
}

// What the layer over the board asks the page for: a seat stands somewhere to fly to, on a phone too.
for (const width of [1440, 390]) {
  test(`every seat has an element to fly to at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?recorded');
    await expect(page.locator('.players')).toBeVisible();
    const widths = await page.evaluate(() => {
      const { opened } = window as unknown as { opened: { table: { row(seat: number): Element | null } } };
      return [0, 1, 2, 3].map((seat) => opened.table.row(seat)?.getBoundingClientRect().width ?? 0);
    });
    expect(Math.min(...widths)).toBeGreaterThan(0);
  });
}

// Windows larger than 1600x900: everything is as many times larger, and still in the window.
for (const [width, height, zoom] of [
  [1920, 1080, 1.2],
  [2560, 1440, 1.35],
] as const) {
  test(`the page grows evenly at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    expect((await page.locator('.start').boundingBox())?.width).toBeCloseTo(680 * zoom, 0);

    const events = recording.batches.flatMap((batch) => batch.events).slice(0, 60);
    await showing(page, { ...crowded(), phase: 'roll' }, events);
    for (const row of await page.locator('.seat').all()) {
      await row.hover();
      const at = await row.boundingBox();
      const tip = await page.locator('.tip').boundingBox();
      if (!at || !tip) throw new Error('no tip');
      expect(tip.x).toBeCloseTo(at.x + at.width + 10 * zoom, 0);
      expect(tip.y).toBeCloseTo(at.y, 0);
    }

    await page.keyboard.press('m');
    await page.getByRole('menuitem', { name: /Журнал/ }).click();
    const journal = page.getByRole('dialog', { name: 'Журнал' });
    expect((await journal.boundingBox())?.width).toBeCloseTo(500 * zoom, 0);
    expect(await faults(page, ['dialog'])).toEqual([]);
    const oldest = journal.locator('li').last();
    await expect(oldest).not.toBeInViewport();
    await journal.hover();
    await page.mouse.wheel(0, 20_000);
    await expect(oldest).toBeInViewport({ ratio: 1 });
  });
}

test('both answers of the pound are off until the room replies', async ({ page }) => {
  const state = crowded();
  const seats = state.seats.map((seat, i) => ({ ...seat, inJail: i === 0 }));
  await showing(page, { ...state, phase: 'roll', seats });
  const wait = page.getByRole('button', { name: 'Перечекати хід' });
  const pay = page.getByRole('button', { name: /^Сплатити/ });
  await expect(wait).toBeEnabled();
  await expect(pay).toBeEnabled();
  await page.waitForTimeout(500);
  await wait.click();
  await expect(pay).toBeDisabled();
  await expect(wait).toBeDisabled();
});

test('the main button has the dice on it only when it throws them', async ({ page }) => {
  const state = { ...crowded(), phase: 'roll' as const };
  await showing(page, state);
  const main = page.locator('.roll');
  await expect(main).toHaveText('Кинути кубики');
  await expect(main.locator('.dice')).toBeVisible();
  const seats = state.seats.map((seat, i) => (i === 0 ? { ...seat, inJail: true, cash: 500_000 } : seat));
  await showing(page, { ...state, seats });
  await expect(main).toHaveText('Перечекати хід');
  await expect(main.locator('.dice')).toHaveCount(0);
});

// Plates in a row above the board, in two rows, the open table of a phone, then the rail of a phone on its side.
for (const [width, height] of [
  [868, 1070],
  [800, 1000],
  [390, 844],
  [667, 375],
] as const) {
  test(`what is told of a row covers no row at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await showing(page, { ...crowded(), phase: 'roll' });
    if (width < 600) await page.locator('.line').click();
    for (const row of await page.locator('.seat').all()) {
      await row.hover();
      await expect(page.locator('.tip')).toBeVisible();
      expect(await faults(page, ['.tip'])).toEqual([]);
      const covered = await page.evaluate(() => {
        const tip = (document.querySelector('.tip') as Element).getBoundingClientRect();
        return [...document.querySelectorAll('.seat')].filter((seat) => {
          const at = seat.getBoundingClientRect();
          return tip.left < at.right && tip.right > at.left && tip.top < at.bottom && tip.bottom > at.top;
        }).length;
      });
      expect(covered).toBe(0);
    }
  });
}

// The last seat holds nine groups, so its tip is tall; on the wide windows the card of a purchase is open too.
for (const [width, height] of [
  [1024, 768],
  [800, 1000],
  [667, 375],
  [360, 640],
] as const) {
  test(`what is told of a row is seen whole at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = crowded();
    const seats = state.seats.map((seat, i) => ({ ...seat, cash: i === 3 ? 1_000_000 : 900_000_000 }));
    const deeds = Object.fromEntries(
      [1, 5, 6, 11, 12, 16, 21, 31, 37].map((i) => [i, { owner: 3 as const, floors: 0 }]),
    );
    const phone = width < 600;
    await showing(page, { ...state, seats, deeds, phase: phone ? 'roll' : 'buy' });
    await expect(page.locator(phone ? '.roll' : '.card')).toBeVisible();
    if (phone) await page.locator('.line').click();
    await page.locator('li[data-seat="3"] .seat').hover();
    await expect(page.locator('.tip li')).toHaveCount(9);
    expect(await faults(page, ['.tip'])).toEqual([]);
    const hidden = await page.locator('.tip').evaluate((tip: HTMLElement) => {
      tip.style.pointerEvents = 'auto';
      const box = tip.getBoundingClientRect();
      const inside = [box.left + 12, box.right - 12].flatMap((x) => [box.top + 12, box.bottom - 12].map((y) => [x, y]));
      return inside.filter(([x, y]) => !tip.contains(document.elementFromPoint(x as number, y as number)));
    });
    expect(hidden).toEqual([]);
  });
}

// Safari on iOS gives no focus to a pressed button, so nothing is blurred: the clicks here come without it.
test('closing the table of a phone takes away what was told of a row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await showing(page, { ...crowded(), phase: 'roll' });
  const line = page.locator('.line');
  await line.dispatchEvent('click');
  await page.locator('.seat').first().hover();
  await expect(page.locator('.tip')).toBeVisible();
  await line.dispatchEvent('click');
  await expect(page.locator('.drop')).toBeHidden();
  await expect(page.locator('.tip')).toHaveCount(0);
});

// Chrome on Android closes a window by the system «Back», with no key pressed.
test('a window the browser closes is closed for the page too', async ({ page }) => {
  await showing(page, recording.end);
  const back = () => page.locator('dialog').evaluate((dialog: HTMLDialogElement) => dialog.requestClose());
  await expect(page.locator('#result-title')).toBeVisible();
  await back();
  await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');

  for (let time = 0; time < 2; time++) {
    await page.getByRole('button', { name: 'Меню' }).click();
    await page.getByRole('menuitem', { name: /Журнал/ }).click();
    await expect(page.getByRole('dialog', { name: 'Журнал' })).toBeVisible();
    await back();
    await expect(page.locator('dialog')).toHaveCount(0);
  }
});

// A room that says `messages` to a hello until the line is cut, then does not answer any more.
async function cuttable(page: Page, ...messages: object[]) {
  let line: { close(): Promise<void> } | undefined;
  let up = true;
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    if (!up) return void ws.close();
    line = ws;
    ws.onMessage((message) => {
      if (!String(message).includes('"type":"hello"')) return;
      for (const answer of messages) ws.send(JSON.stringify(answer));
    });
  });
  return async () => {
    up = false;
    await line?.close();
  };
}
const snapshot = (state: GameState, yourSeat: SeatId, version: number) => ({
  type: 'snapshot',
  yourSeat,
  host: yourSeat,
  version,
  state,
  recent: [],
});

// The bar of a viewer and of a lost connection, with a card open and without.
for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [868, 1070],
  [844, 390],
  [667, 375],
  [390, 844],
  [360, 640],
] as const) {
  // On a low phone the card may lie over the standings, as it does for a player.
  const beside =
    height > width && height < 700 ? ['.bar', '.card', '.burger'] : ['.bar', '.card', '.players', '.burger'];

  test(`the bar of a viewer covers nothing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = { ...crowded(), phase: 'roll' as const };
    await showing(page, state);
    const button = await page.locator('.roll').boundingBox();
    await showing(page, state, [], undefined, null);
    await expect(page.locator('.bar')).toContainText('Ви тут глядач.');
    await page.evaluate(() => document.fonts.ready);
    // Upright a card ends right over the main button, so the bar is no higher.
    if (width < 600) expect((await page.locator('.bar').boundingBox())?.y).toBeGreaterThanOrEqual(button?.y ?? height);
    expect(await faults(page, ['.bar', '.head', '.players', '.menu'])).toEqual([]);
    expect(await small(page)).toEqual([]);
  });

  test(`the bar of a lost connection covers nothing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const cut = await cuttable(page, snapshot(crowded(), 0, 1));
    await page.goto(`/g/${GAME}`);
    await expect(page.locator('.card')).toBeVisible();
    await cut();
    await page.clock.runFor(3000);
    await expect(page.locator('.bar')).toContainText('З’єднання втрачено');
    await page.evaluate(() => document.fonts.ready);
    expect(await faults(page, beside)).toEqual([]);
    await page.clock.runFor(60_000);
    await expect(page.getByRole('button', { name: 'Оновити' })).toBeVisible();
    expect(await faults(page, beside)).toEqual([]);
    expect(await small(page)).toEqual([]);
  });
}

// Both answers of the pound stand under what is told: the longest recap, then a card that is read.
for (const [width, height] of [
  [1440, 900],
  [1024, 600],
  [868, 1070],
  [844, 390],
  [700, 900],
  [390, 844],
  [360, 640],
] as const) {
  test(`the recap leaves both answers of the pound in sight at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const seats = crowded().seats.map((seat, i) => ({ ...seat, inJail: i === 0 }));
    const state: GameState = { ...crowded(), phase: 'roll', turn: 1, deeds: {}, seats };
    const events: GameEvent[] = [
      ...[1, 3, 6, 8, 9, 11].map((space) => ({ type: 'deedBought' as const, seat: 1 as const, space, price: 600_000 })),
      { type: 'turnStarted', seat: 0, round: 7 },
    ];
    await cuttable(page, snapshot(state, 0, 1), { type: 'events', from: 1, version: 2, events });
    await page.goto(`/g/${GAME}`);
    await expect(page.locator('.roll')).toHaveText('До мого ходу');
    await page.clock.runFor(700);
    await page.locator('.roll').click();
    await page.clock.runFor(700);
    await expect(page.getByRole('button', { name: 'Перечекати хід' })).toBeVisible();
    await expect(page.locator('.recap li')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    expect(await faults(page, ['.recap', '.controls > div', '.menu'])).toEqual([]);
  });
}
for (const [width, height] of [
  [390, 844],
  [360, 640],
] as const) {
  test(`a card that is read leaves both answers of the pound in sight at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/?recorded');
    await expect(page.locator('.roll')).toHaveText('До мого ходу');
    const seats = crowded().seats.map((seat, i) => ({ ...seat, inJail: i === recording.yourSeat }));
    const state = { ...crowded(), phase: 'roll', turn: recording.yourSeat, seats };
    await page.waitForTimeout(500);
    await page.locator('.roll').click();
    await expect(page.locator('.roll')).toHaveText('Кинути кубики');
    await page.evaluate((shown) => {
      const { opened } = window as unknown as {
        opened: { view: { shown: unknown }; table: { select(space: number): void } };
      };
      opened.view.shown = shown;
      opened.table.select(1);
    }, state);
    await expect(page.getByRole('button', { name: 'Перечекати хід' })).toBeVisible();
    await expect(page.locator('.card')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await faults(page, ['.card', '.controls > div', '.menu'])).toEqual([]);
  });
}

// An iPhone 12 and a 13 mini on their side, the notch on either end and the home indicator below; then upright.
for (const [width, height, insets] of [
  [844, 390, { top: 0, left: 47, right: 47, bottom: 21 }],
  [812, 375, { top: 0, left: 50, right: 50, bottom: 21 }],
  [390, 844, { top: 47, left: 0, right: 0, bottom: 34 }],
] as const) {
  test(`nothing stands under the notch at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    test.skip(...asksChromium);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    const under = async (...parts: string[]) => {
      const found = await faults(page, parts);
      for (const part of parts) {
        const box = await page.locator(part).first().boundingBox();
        if (!box) continue;
        const { x, y } = box;
        const room = [x - insets.left, y - insets.top, width - insets.right - x - box.width];
        room.push(height - insets.bottom - y - box.height);
        if (Math.min(...room) < 0) found.push(`${part}: ${room.map(Math.round)}`);
      }
      return found;
    };
    await page.goto('/');
    await expect(page.locator('.start')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // It scrolls when it is taller than the window, so only its sides count.
    const start = await page.locator('.start').boundingBox();
    expect(start?.x).toBeGreaterThanOrEqual(insets.left);
    expect((start?.x ?? 0) + (start?.width ?? width)).toBeLessThanOrEqual(width - insets.right);

    const state = crowded();
    const jailed = state.seats.map((seat, i) => ({ ...seat, inJail: i === 0 }));
    await showing(page, state);
    await expect(page.locator('.card')).toBeVisible();
    expect(await under('.card', '.players', '.menu')).toEqual([]);
    await showing(page, { ...state, phase: 'roll', seats: jailed });
    await expect(page.locator('.roll')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await under('.head', '.players', '.menu', '.controls > div')).toEqual([]);
    expect(await small(page)).toEqual([]);
    await page.keyboard.press('m');
    expect(await under('.list')).toEqual([]);
    await page.getByRole('menuitem', { name: /Журнал/ }).click();
    // On a phone it is the whole screen, and what is in it keeps off the notch.
    expect(await under('dialog header', 'dialog .pane')).toEqual([]);
    await showing(page, recording.end);
    await expect(page.locator('dialog')).toBeVisible();
    expect(await under('dialog')).toEqual([]);
  });
}

test('a lost connection leaves the button that hurries the bots, then takes its place', async ({ page }) => {
  await page.clock.install();
  const start = snapshot(recording.start, recording.yourSeat, 0);
  const cut = await cuttable(page, start, new FakeRoom().batch(0));
  await page.goto(`/g/${GAME}`);
  const main = page.locator('.roll');
  await expect(main).toHaveText('До мого ходу');
  await cut();
  await page.clock.runFor(3000);
  await expect(main).toHaveText('До мого ходу');
  await expect(main).toBeEnabled();
  await expect(page.locator('.bar')).toHaveCount(0);
  await main.click();
  await page.clock.runFor(700);
  await expect(page.locator('.bar')).toContainText('З’єднання втрачено');
  await expect(main).toHaveCount(0);
});

test('a lost connection leaves the button of a new game after the end', async ({ page }) => {
  await page.clock.install();
  const cut = await cuttable(page, snapshot(recording.end, recording.yourSeat, 1));
  await page.goto(`/g/${GAME}`);
  await expect(page.locator('#result-title')).toBeVisible();
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  await cut();
  await page.clock.runFor(3000);
  await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');
  await expect(page.locator('.roll')).toBeEnabled();
  await expect(page.locator('.bar')).toHaveCount(0);
});

test('a low window opens at its beginning, with the focus on its button', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await showing(page, recording.end);
  await expect(page.locator('#result-title')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('dialog .primary')).toBeFocused();
});

test('a long name is not cut when its font comes late or the window changes', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/fonts/unbounded*', async (route) => {
    await held;
    await route.continue();
  });
  const state = crowded();
  const { 25: _railway, ...deeds } = state.deeds;
  const seats = state.seats.map((seat, i) => (i === 0 ? { ...seat, position: 25 } : seat));
  await page.setViewportSize({ width: 390, height: 844 });
  const shown = showing(page, { ...state, deeds, seats });
  const title = page.getByRole('heading', { name: 'Укрзалізниця' });
  await expect(title).toBeVisible();
  release();
  await shown;
  const cut = () => title.evaluate((element) => element.scrollWidth - element.clientWidth);
  await expect.poll(cut).toBe(0);
  for (const [width, height] of [
    [844, 390],
    [1440, 900],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(cut).toBe(0);
  }
});

// AC-59: whatever the board does, the rules and the table go on without it.
async function brokenBoard(page: Page, act: () => unknown) {
  await page.clock.install();
  await page.goto('/?recorded');
  await expect(page.locator('.stage.ready')).toBeVisible();
  await page.evaluate((source) => {
    const { scene } = (window as unknown as { opened: { scene: Record<string, unknown> } }).opened;
    const broken = new Function(`return ${source}`)();
    const calls = ['roll', 'move', 'jump', 'tow', 'pay', 'raiseFlag', 'sync', 'reset', 'turn', 'day', 'worldEvent'];
    for (const call of [...calls, 'setFast', 'highlight', 'reveal', 'leave', 'setPad', 'show']) scene[call] = broken;
  }, act.toString());
}
const shownBy = (page: Page) =>
  page.evaluate(() => (window as unknown as { opened: { view: { shown: unknown } } }).opened.view.shown);

test('a board that throws in every call does not stop the game', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  await brokenBoard(page, () => {
    throw new Error('broken on purpose');
  });
  await playToResult(page, (target) => target.click());
  expect(await shownBy(page)).toEqual(recording.end);
  expect(errors).toEqual([]);
});

test('a board that never ends a movement is not waited for', async ({ page }) => {
  await brokenBoard(page, () => new Promise(() => {}));
  await expect(async () => {
    await page.clock.runFor(10_000);
    await expect(page.locator('.roll')).toHaveText('Кинути кубики', { timeout: 1 });
  }).toPass();
  expect(await shownBy(page)).toEqual(recording.batches[0]?.events.reduce(evolve, recording.start));
});

test('«Back» leaves the game for the start screen, where the next one can be created', async ({ page }) => {
  await serve(page);
  await page.goto('/');
  await page.waitForTimeout(500);
  await page.locator(LONG).click();
  await expect(page.locator('.players')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.table')).toHaveCount(0);
  await page.goForward();
  await expect(page.locator('.players')).toBeVisible();
  await page.goBack();
  await page.waitForTimeout(500);
  await page.locator(LONG).click();
  await expect(page).toHaveURL(`/g/${GAME}`);
  await expect(page.locator('.players')).toBeVisible();
});

// The next game is asked for and its answer held back; `answer` lets it come and waits until the page has taken it.
async function slowly(page: Page) {
  const next = '11111111-1111-4111-8111-111111111111';
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/games', async (route) => {
    await held;
    await route.fulfill({ status: 201, json: { gameId: next, seat: 0, playerToken: 'token' } });
  });
  return async () => {
    release();
    await expect.poll(() => page.evaluate((id) => localStorage.getItem(`token:${id}`), next)).toBe('token');
  };
}

test('a game asked for by a start screen that was left does not open over the next one', async ({ page }) => {
  await serve(page);
  await page.goto('/');
  await page.waitForTimeout(500);
  await page.locator(LONG).click();
  await expect(page.locator('.players')).toBeVisible();
  await page.goBack();
  const answer = await slowly(page);
  await page.waitForTimeout(500);
  await page.locator(LONG).click();
  await expect(page.locator(LONG)).toBeDisabled();
  await page.goForward();
  await expect(page.locator('.players')).toBeVisible();
  await page.goBack();
  await expect(page.locator(LONG)).toBeEnabled();
  await answer();
  await expect(page).toHaveURL('/');
  await expect(page.locator(LONG)).toBeEnabled();
});

test('a game asked for by a result that was left does not open over the start screen', async ({ page }) => {
  await showing(page, recording.end);
  const answer = await slowly(page);
  await page.waitForTimeout(500);
  const asked = page.waitForRequest('**/api/games');
  await page.getByRole('button', { name: 'Ще одна звичайна гра' }).click();
  await asked;
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Меню' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('menuitem', { name: 'Нова гра' }).click();
  await page.waitForTimeout(500);
  await page.locator('.list .sure').click();
  await expect(page.locator(LONG)).toBeEnabled();
  await answer();
  await expect(page).toHaveURL('/');
  await expect(page.locator(LONG)).toBeEnabled();
});

for (const [who, seat, whole] of [
  ['a viewer begins with the whole board', null, true],
  ['a person begins beside their piece', 0, false],
] as const) {
  test(`on a phone ${who}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await showing(page, { ...crowded(), phase: 'roll' }, [], undefined, seat);
    await expect(page.locator('.stage.ready')).toBeVisible();
    await expect(page.locator('.over-labels')).toBeVisible();
    const corners = () =>
      page.locator('.lab.corner').evaluateAll((all) =>
        all.every((corner) => {
          const { left, right, top, bottom } = corner.getBoundingClientRect();
          return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
        }),
      );
    await expect.poll(corners).toBe(whole);
  });
}

test('the recorded game is left for the start screen', async ({ page }) => {
  await page.goto('/?recorded');
  await expect(page.locator('.players')).toBeVisible();
  await page.getByRole('button', { name: 'Меню' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('menuitem', { name: 'Нова гра' }).click();
  await page.waitForTimeout(500);
  await page.locator('.list .sure').click();
  await expect(page.locator(LONG)).toBeEnabled();
  await expect(page.locator('.table')).toHaveCount(0);
});

test('a bot speaks in the game and is silent when it is left', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  // Every chance to speak and to answer comes true.
  await page.addInitScript(() => {
    const { random } = Math;
    Math.random = () => random() * 0.25;
  });
  await serve(page);
  await page.clock.install();
  await page.goto('/');
  await page.clock.runFor(700);
  await page.locator(LONG).click();
  await expect(page.locator('.stage.ready')).toBeVisible();
  // The first batch: «Бублик», seat 1, buys a place.
  const bubble = page.locator('.over-say');
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(bubble).toBeVisible({ timeout: 1 });
  }).toPass();
  await expect(bubble).toHaveAttribute('data-seat', '1');
  await expect(bubble.locator('.over-name')).toHaveText('Бублик');
  await expect(page.locator('.over-said')).toHaveText(/^Бублик: ./);
  await page.goBack();
  await expect(page.locator(LONG)).toBeVisible();
  // The answer of another bot was still to come.
  await page.clock.runFor(10_000);
  await expect(page.locator('.over-say, .over-said')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the line of a bot that has won stands in the result, with no bubble over it', async ({ page }) => {
  await page.clock.install();
  const room = new FakeRoom();
  room.head = recording.batches.length - 1;
  const before = snapshot(room.state(), recording.yourSeat, room.version());
  await cuttable(page, before, room.batch(room.head));
  await page.goto(`/g/${GAME}`);
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(page.locator('#result-title')).toBeVisible({ timeout: 1 });
  }).toPass();
  await expect(page.locator('#result-title')).toContainText('Гречка');
  await expect(page.locator('dialog .said')).toHaveText(/^«.+»$/);
  for (let time = 0; time < 20; time++) {
    expect(await page.locator('.over-say').isVisible()).toBe(false);
    await page.clock.runFor(200);
  }
  await expect(page.locator('.over-said')).toBeEmpty();
});

for (const space of [11, 19]) {
  test(`on a phone the card of a place leaves it in sight: ${space} from 15`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const seats = crowded().seats.map((seat, i) => (i === 0 ? { ...seat, position: 15 } : seat));
    await showing(page, { ...crowded(), phase: 'roll', seats });
    await expect(page.locator('.stage.ready')).toBeVisible();
    await expect(page.locator('.over-labels')).toBeVisible();
    await page.waitForTimeout(500);
    const middle = async () => {
      const box = await page.locator(`.lab[data-space="${space}"]`).boundingBox();
      if (!box) throw new Error('no words');
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const { x, y } = await middle();
    await page.mouse.click(x, y);
    await expect(page.locator('.card')).toBeVisible();
    const inSight = async () => {
      const at = await middle();
      const top = await page.locator('.players').boundingBox();
      const card = await page.locator('.card').boundingBox();
      if (!top || !card) throw new Error('no card');
      return at.x > 0 && at.x < 390 && at.y > top.y + top.height && at.y < card.y;
    };
    await expect.poll(inSight).toBe(true);
  });
}

// Beside the piece the board of a phone is all words: with the menu open no place is left for the hint.
test('on a phone the hint gives way to the open menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await showing(page, { ...crowded(), phase: 'roll' });
  await expect(page.locator('.stage.ready')).toBeVisible();
  const hint = page.locator('.over-hint');
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Меню' }).click();
  const covers = () =>
    page.evaluate(() => {
      const note = document.querySelector('.over-hint') as HTMLElement;
      const [a, b] = [note, document.querySelector('.list') as Element].map((part) => part.getBoundingClientRect());
      if (!a || !b || getComputedStyle(note).visibility === 'hidden') return false;
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
  // At once: a press on an item must not meet the hint.
  await page.evaluate(() => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))));
  expect(await covers()).toBe(false);
  await page.keyboard.press('Escape');
  await expect(hint).toBeVisible();
});

test('on a phone the hint gives way to the open menu before the board has come', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error.stack)));
  await page.setViewportSize({ width: 390, height: 844 });
  // Never answered: the board stays on its way, and in Firefox the page is never said to be loaded.
  await page.route('**/table-scene.js*', () => {});
  await showing(page, { ...crowded(), phase: 'roll' }, [], undefined, 0, 'commit');
  const hint = page.locator('.over-hint');
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Меню' }).click();
  await expect(page.getByRole('menu', { name: 'Меню' })).toBeVisible();
  await expect(hint).toBeHidden();
  await expect(page.locator('.stage.ready')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(hint).toBeVisible();
  // The press that leaves the game asks the hint to look once more, when the table is gone.
  await page.getByRole('button', { name: 'Меню' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('menuitem', { name: 'Нова гра' }).click();
  await page.waitForTimeout(500);
  await page.locator('.list .sure').click();
  await expect(page.locator('.go.primary')).toBeEnabled();
  await expect(hint).toHaveCount(0);
  await page.evaluate(() => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))));
  expect(errors).toEqual([]);
});
