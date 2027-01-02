// The menu and the windows it opens (AC-27, AC-28), on the still board: none of them asks anything of the 3D one.
import type { GameState } from '@game/rules';
import { expect, type Locator, type Page } from '@playwright/test';
import { table } from './auctions.js';
import { asksChromium, launched, TAB, test } from './engine.js';
import { moment, showing } from './windows.helpers.js';

test.use({
  actionTimeout: 5000,
  ...launched({ webgl: false }),
});
test.describe.configure({ mode: 'parallel' });

const burger = (page: Page) => page.locator('.burger');
const list = (page: Page) => page.getByRole('menu', { name: 'Меню' });
const item = (page: Page, name: string) => page.getByRole('menuitem', { name: new RegExp(`^${name}`) });
const places = (page: Page) => page.getByRole('dialog', { name: 'Місця' });
const filter = (page: Page, name: string) => places(page).getByRole('button', { name, exact: true });
const tile = (page: Page, space: number) => places(page).locator(`.row[data-space="${space}"]`);

// A window is not closed by a key or a press in its first moment.
async function esc(page: Page) {
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
}

async function open(page: Page, name: string) {
  await burger(page).click();
  await item(page, name).click();
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('the menu by mouse: its items, and both ways to close it', async ({ page }) => {
  await showing(page, moment());
  await burger(page).click();
  await expect(list(page).getByRole('menuitem')).toHaveText([
    /^\s*Місця/,
    /^\s*Обмін/,
    /^\s*Журнал/,
    /^\s*Налаштування/,
    /^\s*Як грати/,
    /^\s*Правила\s*$/,
    /^\s*Нова гра\s*$/,
  ]);
  await burger(page).click();
  await expect(list(page)).toHaveCount(0);
  await expect(burger(page)).toBeFocused();
  await burger(page).click();
  await page.mouse.click(700, 500);
  await expect(list(page)).toHaveCount(0);
});

test('the menu by keyboard: M, arrows, Home and End, Esc gives the focus back', async ({ page }) => {
  await showing(page, moment());
  await page.keyboard.press('m');
  await expect(item(page, 'Місця')).toBeFocused();
  for (const [key, name] of [
    ['ArrowUp', 'Нова гра'],
    ['ArrowDown', 'Місця'],
    ['End', 'Нова гра'],
    ['Home', 'Місця'],
    ['ArrowDown', 'Обмін'],
    ['ArrowDown', 'Журнал'],
    ['ArrowDown', 'Налаштування'],
    ['ArrowDown', 'Як грати'],
    ['ArrowDown', 'Правила'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(item(page, name)).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(burger(page)).toBeFocused();
  await expect(burger(page)).toHaveAttribute('aria-expanded', 'false');
});

test.describe('by touch on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('the menu, a window and its cross', async ({ page }) => {
    await showing(page, moment());
    await burger(page).tap();
    await page.touchscreen.tap(195, 250);
    await expect(list(page)).toHaveCount(0);
    for (const name of ['Місця', 'Журнал', 'Налаштування', 'Правила']) {
      await burger(page).tap();
      await item(page, name).tap();
      const dialog = page.getByRole('dialog', { name });
      // Over the whole screen: nothing beside it is left to press.
      expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
      await dialog.getByRole('button', { name: 'Закрити' }).tap();
      await expect(dialog).toHaveCount(0);
      await expect(burger(page)).toBeFocused();
    }
  });

  test('the places of a player from the line of the standings', async ({ page }) => {
    await showing(page, moment());
    await page.locator('.line').tap();
    await page.locator('li[data-seat="2"] .seat').tap();
    await expect(filter(page, 'Борщик 4')).toHaveAttribute('aria-pressed', 'true');
    await tile(page, 31).tap();
    await expect(places(page)).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Ощадбанк' })).toBeVisible();
    await page.getByRole('button', { name: 'Закрити картку' }).tap();
    await expect(filter(page, 'Борщик 4')).toHaveAttribute('aria-pressed', 'true');
    await places(page).getByRole('button', { name: 'Закрити' }).tap();
    await expect(page.locator('.drop')).toBeHidden();
    await expect(page.locator('.line')).toBeFocused();
  });
});

for (const [width, height] of [
  [868, 1070],
  [844, 390],
  [390, 844],
  [360, 640],
] as const) {
  test(`the hint does not lie over the open menu at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await showing(page, moment());
    await expect(page.locator('.over-hint')).toBeVisible();
    await burger(page).click();
    const over = () =>
      page.evaluate(() => {
        const [hint, menu] = ['.over-hint', '.list'].map((part) => document.querySelector(part));
        if (!hint || !menu) return 'not there';
        // Until the scene is there, it is not seen where the menu leaves it no place.
        if (getComputedStyle(hint).visibility === 'hidden') return false;
        const [a, b] = [hint.getBoundingClientRect(), menu.getBoundingClientRect()];
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      });
    await expect.poll(over).toBe(false);
    const cut = await page.locator('.list').evaluate((list) => list.scrollHeight - list.clientHeight);
    expect(cut, 'the whole list is in sight').toBeLessThanOrEqual(0);
  });
}

test('a new game is asked about in place', async ({ page }) => {
  await showing(page, moment());
  await burger(page).click();
  await page.waitForTimeout(500);
  await item(page, 'Нова гра').click();
  const sure = item(page, 'Точно почати нову\\?');
  await expect(sure).toContainText('Ця лишиться за посиланням');
  // A double click does not leave the game.
  await sure.click();
  await expect(sure).toBeVisible();
  await page.keyboard.press('Escape');
  await burger(page).click();
  await expect(item(page, 'Нова гра')).toBeVisible();
  await page.waitForTimeout(500);
  await item(page, 'Нова гра').click();
  await page.waitForTimeout(500);
  await sure.click();
  await expect(page).toHaveURL('/');
});

for (const name of ['Місця', 'Журнал', 'Налаштування', 'Правила']) {
  test(`«${name}» closes by the cross, Esc and a press beside it, and keeps Tab inside`, async ({ page }) => {
    await showing(page, moment());
    for (const close of [
      (dialog: Locator) => dialog.getByRole('button', { name: 'Закрити' }).click(),
      () => esc(page),
      async () => {
        await page.waitForTimeout(500);
        await page.mouse.click(4, 600);
      },
    ]) {
      const dialog = await open(page, name);
      await expect(dialog.getByRole('button', { name: 'Закрити' })).toBeFocused();
      await dialog.locator('.pane').click({ position: { x: 3, y: 3 } });
      await expect(dialog).toBeVisible();
      await close(dialog);
      await expect(dialog).toHaveCount(0);
      await expect(burger(page)).toBeFocused();
    }
    await open(page, name);
    for (let press = 0; press < 40; press++) {
      await page.keyboard.press(TAB);
      const outside = await page.evaluate(
        () => document.activeElement !== document.body && !document.activeElement?.closest('dialog'),
      );
      expect(outside).toBe(false);
    }
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
}

test('28 places in 10 groups with their owners, floors and sums', async ({ page }) => {
  await showing(page, moment());
  await open(page, 'Місця');
  await expect(places(page).locator('.set')).toHaveCount(10);
  await expect(places(page).locator('.row')).toHaveCount(28);
  await expect(places(page).locator('.row.mine')).toHaveCount(5);
  const said = (space: number) => tile(page, space).getAttribute('aria-label');
  const plain = async (space: number) => (await said(space))?.replaceAll('\u00a0', ' ');
  expect(await plain(3)).toBe('Аврора, вільне, ціна 800 000 ₴');
  expect(await plain(9)).toBe('Пузата Хата, Пампушка, оренда 1 260 000 ₴, 2 поверхи');
  expect(await plain(11)).toBe('PROSTOR, ваше, оренда 110 000 ₴');
  expect(await plain(12)).toBe('Київстар, Оля, оренда 40 000 ₴, помножити на кубики');
  await expect(tile(page, 9)).toHaveText(/2 поверхи\s*Пузата Хата\s*оренда\s*1,26\u00a0млн$/);
  await expect(tile(page, 9).locator('.tok')).toHaveAttribute('data-seat', '1');
  const group = (name: string) => places(page).getByRole('region', { name, exact: true }).locator('header');
  await expect(group('Кава і їжа')).toContainText('усі у Пампушки');
  await expect(group('Продукти')).toContainText('у вас 2 з 3');
  await expect(group('Щодня')).toHaveText('Щодня');
});

test('the filters and the empty one', async ({ page }) => {
  await showing(page, moment());
  await open(page, 'Місця');
  for (const [name, count] of [
    ['Вільні 11', 11],
    ['Мої 5', 5],
    ['Усі 28', 28],
  ] as const) {
    await filter(page, name).click();
    await expect(filter(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(places(page).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(places(page).locator('.row')).toHaveCount(count);
  }
  await showing(page, moment({ deeds: {} }));
  await open(page, 'Місця');
  await filter(page, 'Мої 0').click();
  await expect(places(page).getByText('Поки нічого немає')).toBeVisible();
});

test('a row of the standings opens the places of that player', async ({ page }) => {
  await showing(page, moment());
  const row = (seat: number) => page.locator(`li[data-seat="${seat}"] .seat`);
  await row(3).focus();
  await page.keyboard.press('Enter');
  await expect(filter(page, 'Оля 4')).toHaveAttribute('aria-pressed', 'true');
  await expect(places(page).locator('.row')).toHaveCount(4);
  await expect(places(page).getByText('у гравця Оля 1 з 4')).toBeVisible();
  await esc(page);
  await expect(row(3)).toBeFocused();
  // The own row is the filter that is always there.
  await row(0).click();
  await expect(filter(page, 'Мої 5')).toHaveAttribute('aria-pressed', 'true');
  await expect(places(page).locator('.pick button')).toHaveCount(3);
});

test('a place opens its card, which closes back to that place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await showing(page, moment());
  await open(page, 'Місця');
  await filter(page, 'Вільні 11').click();
  await tile(page, 34).focus();
  await page.keyboard.press('Enter');
  await expect(places(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'ПриватБанк' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Закрити картку' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(filter(page, 'Вільні 11')).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 34)).toBeFocused();
  await expect(tile(page, 34)).toBeInViewport({ ratio: 1 });
  // The list once closed is closed.
  await esc(page);
  await expect(page.locator('dialog, .card')).toHaveCount(0);
});

test('Esc closes the window over a card and not the card under it', async ({ page }) => {
  const say = await showing(page, moment());
  await open(page, 'Місця');
  await tile(page, 34).click();
  const card = page.getByRole('region', { name: 'ПриватБанк' });
  await expect(card).toBeVisible();
  await page.keyboard.press('m');
  await item(page, 'Місця').click();
  await filter(page, 'Вільні 11').click();
  await tile(page, 3).focus();
  // A friend buys the place that has the focus: its tile goes, and the focus stays in the window.
  say([{ type: 'deedBought', seat: 3, space: 3, price: 800_000 }]);
  await expect(tile(page, 3)).toHaveCount(0);
  await expect(places(page).getByRole('heading', { name: 'Місця' })).toBeFocused();
  await esc(page);
  await expect(places(page)).toHaveCount(0);
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(tile(page, 34)).toBeFocused();
});

test('while a purchase asks, a place from the list is only marked', async ({ page }) => {
  const seats = moment().seats.map((seat, i) => (i === 0 ? { ...seat, position: 3 } : seat));
  await showing(page, moment({ phase: 'buy', seats }));
  await expect(page.getByRole('dialog', { name: 'Аврора' })).toBeVisible();
  await open(page, 'Місця');
  await expect(tile(page, 3)).toHaveClass(/sel/);
  await tile(page, 34).click();
  await expect(page.getByRole('dialog', { name: 'Аврора' })).toBeVisible();
  await open(page, 'Місця');
  await expect(tile(page, 34)).toHaveClass(/sel/);
});

test('while an auction is open the list marks its lot', async ({ page }) => {
  await showing(page, table({}));
  await expect(page.getByRole('dialog', { name: 'Аукціон, Буковель' })).toBeVisible();
  await open(page, 'Місця');
  await expect(places(page).locator('.sel')).toHaveCount(1);
  await expect(tile(page, 39)).toHaveClass(/sel/);
  // Another place is only marked, the auction keeps its window.
  await tile(page, 1).click();
  await expect(page.getByRole('dialog', { name: 'Аукціон, Буковель' })).toBeVisible();
});

test('a viewer has no places of their own', async ({ page }) => {
  await showing(page, moment(), null);
  await open(page, 'Місця');
  await expect(places(page).locator('.pick button')).toHaveText([/^Усі\s28$/, /^Вільні\s11$/]);
  await expect(places(page).locator('.mine, .share, .purse')).toHaveCount(0);
});

test('the rules of the game that is played', async ({ page }) => {
  await showing(page, moment({ mode: 'long' }));
  let rules = await open(page, 'Правила');
  await expect(rules.locator('li')).toHaveCount(8);
  await expect(rules.locator('li').first()).toContainText('Після 40 кіл');
  await expect(rules).not.toContainText('У швидкій грі');
  await showing(page, moment({ mode: 'short' }));
  rules = await open(page, 'Правила');
  await expect(rules.locator('li')).toHaveCount(9);
  await expect(rules.locator('li').first()).toContainText('Після 20 кіл');
  await expect(rules.locator('li').nth(7)).toContainText('У швидкій грі');
});

test('the rules from the start screen', async ({ page }) => {
  await page.goto('/');
  const ask = page.getByRole('button', { name: 'Правила' });
  // By the key: in WebKit a press of the mouse gives a button no focus that could come back.
  await ask.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Правила' }).locator('li')).toHaveCount(8);
  await esc(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(ask).toBeFocused();
  await expect(page).toHaveURL('/');
});

for (const [width, height] of [
  [844, 390],
  [667, 375],
] as const) {
  test(`on a phone on its side nothing covers the buttons of the start screen at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const go = page.getByRole('button', { name: 'Звичайна гра' });
    const ask = page.getByRole('button', { name: 'Правила' });
    for (const button of [go, ask]) {
      await button.scrollIntoViewIfNeeded();
      const open = await button.evaluate((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return [left + 4, right - 4].map((x) => node.contains(document.elementFromPoint(x, (top + bottom) / 2)));
      });
      expect(open).toEqual([true, true]);
    }
    const [above, below] = [await go.boundingBox(), await ask.boundingBox()];
    if (!above || !below) throw new Error('no buttons');
    // It stands with «Покликати друзів» under the name, over the two lengths.
    const gap = above.y - below.y - below.height;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(20);
  });
}

test('the bots wait while a window is open and go on after it', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?recorded');
  await expect(page.locator('.roll')).toHaveText('До мого ходу');
  const shown = () =>
    page.evaluate(() =>
      JSON.stringify((window as unknown as { opened: { view: { shown: unknown } } }).opened.view.shown),
    );
  await page.clock.runFor(700);
  await open(page, 'Місця');
  // The event that is being shown is finished first.
  await page.clock.runFor(5000);
  const before = await shown();
  await page.clock.runFor(30_000);
  expect(await shown()).toBe(before);
  await page.keyboard.press('Escape');
  await page.clock.runFor(10_000);
  expect(await shown()).not.toBe(before);
});

// Every place held, five floors on every street, whole groups of people with the longest names.
function crowded(): GameState {
  const owners = [
    [5, 15, 25, 35, 21, 23, 24],
    [11, 13, 14, 26, 27, 29, 31, 32, 34],
    [1, 3, 6, 8, 9],
    [16, 18, 19, 12, 28, 37, 39],
  ];
  const plain = [5, 15, 25, 35, 12, 28];
  const deeds = owners.flatMap((spaces, owner) =>
    spaces.map((space) => [space, { owner, floors: plain.includes(space) ? 0 : 5 }]),
  );
  return moment({ deeds: Object.fromEntries(deeds) }, true);
}

// What of the open window is cut, runs into something else, leaves the screen or is small for a finger, in words.
const faults = (page: Page) =>
  page.evaluate(async () => {
    // The window may be the first to use a weight; its tiles are fitted once the letters are there.
    await document.fonts.ready;
    await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
    const found: string[] = [];
    const dialog = document.querySelector('dialog[open]') as HTMLElement;
    const inside = (inner: Element, outer: Element, what: string, by = 0.5) => {
      const [a, b] = [inner.getBoundingClientRect(), outer.getBoundingClientRect()];
      if (a.left < b.left - by || a.right > b.right + by || a.top < b.top - by || a.bottom > b.bottom + by) {
        found.push(`${what} is cut: ${inner.textContent?.trim()}`);
      }
    };
    const box = dialog.getBoundingClientRect();
    if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)
      found.push('leaves the screen');
    const pane = dialog.querySelector('.pane') as HTMLElement;
    if (pane.scrollWidth > pane.clientWidth) found.push('scrolls sideways');
    for (const row of dialog.querySelectorAll('.row')) {
      // Off the frame of the tile, three pixels thick.
      for (const text of row.querySelectorAll('b, .sum, .up')) inside(text, row, 'a tile', -3);
      const sign = row.querySelector('.tok')?.getBoundingClientRect();
      const name = row.querySelector('b')?.getBoundingClientRect();
      if (sign && name && sign.bottom > name.top) found.push('a sign lies on a name');
    }
    for (const set of dialog.querySelectorAll('.set')) {
      for (const text of set.querySelectorAll('h3, .whole, .share')) inside(text, set, 'a group');
      const share = set.querySelector('.share');
      if (share) {
        const last = share.lastChild as Text;
        const count = document.createRange();
        count.setStart(last, last.data.search(/\d+ з \d+/));
        count.setEnd(last, last.data.trimEnd().length);
        if (count.getBoundingClientRect().right > share.getBoundingClientRect().right + 0.5) {
          found.push(`a number is cut: ${share.textContent?.trim()}`);
        }
      }
    }
    const head = [...dialog.querySelectorAll(':scope > header :is(button, .purse)')];
    for (const [i, a] of head.entries()) {
      inside(a, dialog, 'the head');
      for (const b of head.slice(i + 1)) {
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        const over = Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5;
        if (over && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5) {
          found.push(`${a.textContent?.trim()} lies on ${b.textContent?.trim()}`);
        }
      }
    }
    for (const button of dialog.querySelectorAll('button')) {
      const { width, height } = button.getBoundingClientRect();
      if (width < 43.5 || height < 43.5) found.push(`${button.textContent?.trim()}: ${width}x${height}`);
    }
    return found;
  });

for (const [width, height] of [
  [2560, 1440],
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [868, 1070],
  [844, 390],
  [390, 844],
  [360, 640],
] as const) {
  test(`nothing is cut with long names and the largest sums at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const room = () =>
      places(page)
        .locator('.pane')
        .evaluate((pane) => pane.scrollHeight - pane.clientHeight);
    for (const state of [moment(), crowded()]) {
      await showing(page, state);
      if (width < 600) await page.locator('.line').click();
      await page.locator('li[data-seat="1"] .seat').click();
      expect(await faults(page)).toEqual([]);
      await filter(page, 'Усі 28').click();
      await expect(places(page).locator('.row')).toHaveCount(28);
      expect(await faults(page)).toEqual([]);
      if (width >= 868 && height >= 800) expect(await room()).toBe(0);
      await esc(page);
    }
    for (const name of ['Правила', 'Журнал']) {
      await open(page, name);
      expect(await faults(page)).toEqual([]);
      await esc(page);
    }
  });
}

for (const [width, height] of [
  [390, 844],
  [868, 1070],
  [1440, 900],
] as const) {
  test(`the share of a player with a long name keeps its number at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await showing(page, moment({}, true));
    if (width < 600) await page.locator('.line').click();
    await page.locator('li[data-seat="3"] .seat').click();
    const name = `у гравця ${'W'.repeat(12)}`;
    await expect(places(page).locator('.share')).toHaveText([3, 2, 2, 4].map((size) => `${name} 1 з ${size}`));
    expect(await faults(page)).toEqual([]);
  });
}

test('twenty times the places leave nothing behind', async ({ page }) => {
  test.skip(...asksChromium);
  await showing(page, moment());
  const cdp = await page.context().newCDPSession(page);
  const counted = async () => {
    // What the last frame still held goes with the second.
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(200);
    await cdp.send('HeapProfiler.collectGarbage');
    return cdp.send('Memory.getDOMCounters');
  };
  const round = async () => {
    await page.keyboard.press('m');
    await page.keyboard.press('Enter');
    await expect(places(page)).toBeVisible();
    await esc(page);
    await expect(places(page)).toHaveCount(0);
  };
  for (let time = 0; time < 3; time++) await round();
  const before = await counted();
  for (let time = 0; time < 20; time++) await round();
  const after = await counted();
  expect(after.jsEventListeners - before.jsEventListeners).toBeLessThan(5);
  // One open window is more than 300 nodes.
  expect(after.nodes - before.nodes).toBeLessThan(300);
});
