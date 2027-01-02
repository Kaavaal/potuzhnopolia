// The trade windows on the screen (AC-44 to AC-48, design-spec.md section 17), on the still board: the 3D one has no part
// in them. The room is the real engine.
import { BOARD, type GameState, type SeatId } from '@game/rules';
import { expect, type Locator, type Page } from '@playwright/test';
import { engine, launched, TAB, test } from './engine.js';
import {
  ATB,
  BUBLYK,
  COMFY,
  FOXTROT,
  ME,
  MONO,
  OSCHAD,
  offered,
  open,
  PRIVAT,
  ROZETKA,
  type Table,
  table,
} from './trades.js';

test.use({
  viewport: { width: 1440, height: 900 },
  actionTimeout: 5000,
  ...launched({ webgl: false }),
});
test.describe.configure({ mode: 'parallel' });

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const seen: string[] = [];
  errors.set(page, seen);
  page.on('pageerror', (error) => seen.push(String(error.stack)));
  page.on('console', (said) => said.type() === 'error' && seen.push(said.text()));
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Обмін', exact: true });
const offer = (page: Page) => page.getByRole('dialog', { name: /пропонує обмін$/ });
const tile = (page: Page, space: number) => dialog(page).locator(`.tile[data-space="${space}"]`);
const say = (page: Page) => dialog(page).locator('.answer b');
const more = (page: Page) => dialog(page).locator('.answer small');
const help = (page: Page) => dialog(page).locator('footer button').first();
const send = (page: Page) => dialog(page).locator('footer button').last();
const cash = (page: Page, side: 'take' | 'give') =>
  dialog(page).getByRole('region', { name: side === 'take' ? 'Я хочу' : 'Я даю' });
const toast = (page: Page) => page.locator('.over-toast');
const item = (page: Page) => page.getByRole('menuitem', { name: /^Обмін/ });
// A button that has just come or changed does not take a press for 0.45 s, and a new window is not closed by Esc.
const settle = (page: Page) => page.waitForTimeout(480);
const menu = async (page: Page) => {
  await page.keyboard.press('m');
  await item(page).click();
  await expect(dialog(page)).toBeVisible();
};
const total = ({ seats }: GameState) => seats.reduce((sum, seat) => sum + seat.cash, 0);
const ownerOf = (state: GameState, space: number) => state.deeds[space]?.owner;

// From the board: the card of a place, as a press on the board opens it.
async function card(page: Page, space: number) {
  await page.locator('.players li[data-seat="2"] .seat').click();
  await page.getByRole('dialog', { name: 'Місця' }).locator(`[data-space="${space}"]`).click();
  await expect(page.locator('.card')).toBeVisible();
}

test('«I want Rozetka»: its card, the price, what is missing, the deal (AC-48)', async ({ page }) => {
  const room = await open(page, table());
  const before = room.state();
  await card(page, ROZETKA);
  await page.getByRole('button', { name: 'Запропонувати обмін' }).click();
  // The price is there at once, the place is chosen and has the focus.
  await expect(say(page)).toHaveText('Бублику замало, бракує 10,6 млн ₴');
  await expect(more(page)).toHaveText('Ви зберете «Техніка». У вас лишиться 1,8 млн ₴');
  await expect(tile(page, ROZETKA)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, ROZETKA)).toBeFocused();
  await settle(page);
  await help(page).click();
  await expect(say(page)).toHaveText('Бублик погодиться');
  await expect(send(page)).toHaveClass(/primary/);
  await settle(page);
  await send(page).click();
  await expect(dialog(page)).toHaveCount(0);

  await expect(toast(page)).toContainText('Бублик: по руках!');
  await expect(toast(page)).toContainText('Ви зібрали «Техніка». Потужно!');
  await expect(page.locator('.over-heard, [aria-live="polite"]').filter({ hasText: '10 600 000' })).toHaveCount(1);
  const after = room.state();
  expect(total(after)).toBe(total(before));
  expect(ownerOf(after, ROZETKA)).toBe(ME);
  expect(after.seats[ME]?.cash).toBe(1_800_000);
  // The person goes on with their turn, and the way is closed till the next round.
  await expect(page.locator('.roll')).toBeEnabled();
  await page.keyboard.press('m');
  await expect(item(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(item(page)).toContainText('наступний у новому колі');
  await item(page).click({ force: true });
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole('menuitem', { name: /^Журнал/ }).click();
  await expect(page.getByRole('dialog', { name: 'Журнал' }).locator('li').first()).toHaveText(
    'Обмін: ви отримуєте Rozetka, Бублик отримує 10 600 000 ₴',
  );
});

test('an offer that is too low is refused and is the only one of the round', async ({ page }) => {
  const room = await open(page, table());
  const before = room.state();
  await menu(page);
  // From the menu it opens with who holds the missing place.
  await expect(dialog(page).getByRole('button', { name: /^Бублик/ })).toHaveAttribute('aria-pressed', 'true');
  await tile(page, ROZETKA).click();
  await settle(page);
  await expect(send(page)).toHaveText('Усе одно запропонувати');
  await send(page).click();
  await expect(toast(page)).toContainText('Бублик відмовляється');
  await expect(toast(page)).toContainText('Нова пропозиція в наступному колі');
  expect(room.state().deeds).toEqual(before.deeds);
  expect(room.state().seats.map((seat) => seat.cash)).toEqual(before.seats.map((seat) => seat.cash));
  expect(room.may()).toBe(false);
});

test('a deal that breaks the own district, with cash to the person', async ({ page }) => {
  const mine = { [FOXTROT]: ME, [COMFY]: ME, [ROZETKA]: ME, [OSCHAD]: BUBLYK } as Record<number, SeatId>;
  const room = await open(page, table({ owners: mine }));
  await menu(page);
  await tile(page, ROZETKA).click();
  await expect(more(page)).toContainText('Ви розіб’єте «Техніка»');
  await settle(page);
  // What the bot would pay on top, asked for in one step.
  await expect(help(page)).toHaveText(/^Попросити/);
  await help(page).click();
  await expect(say(page)).toHaveText('Бублик погодиться');
  await settle(page);
  await send(page).click();
  await expect(toast(page)).toContainText('Ви отримуєте');
  expect(ownerOf(room.state(), ROZETKA)).toBe(BUBLYK);
  expect(room.state().seats[ME]?.cash).toBeGreaterThan(12_400_000);
});

test('only money is no deal, and cash goes one way', async ({ page }) => {
  const room = await open(page, table());
  await menu(page);
  await expect(say(page)).toHaveText('Оберіть місце, яке хочете');
  for (const button of [help(page), send(page)]) await expect(button).toBeDisabled();
  const plus = (side: 'take' | 'give') => cash(page, side).getByRole('button', { name: /^Більше/ });
  await plus('give').click();
  await expect(cash(page, 'give')).toContainText('і гроші: 100 тис ₴');
  await expect(say(page)).toHaveText('Додайте хоча б одне місце');
  for (const button of [help(page), send(page)]) await expect(button).toBeDisabled();
  await plus('take').click();
  await expect(cash(page, 'take')).toContainText('і гроші: 100 тис ₴');
  await expect(cash(page, 'give')).toContainText('без грошей');
  expect(room.acts).toEqual([]);
});

test('cash runs while + is held and stops with the finger', async ({ page }) => {
  await open(page, table());
  await menu(page);
  const give = cash(page, 'give');
  const slider = give.getByRole('slider');
  await give.getByRole('button', { name: /^Більше/ }).hover();
  await page.mouse.down();
  await expect.poll(() => slider.inputValue().then(Number)).toBeGreaterThan(5);
  await page.mouse.up();
  const stopped = await slider.inputValue();
  await page.waitForTimeout(300);
  expect(await slider.inputValue()).toBe(stopped);
  await slider.focus();
  await page.keyboard.press('End');
  await expect(give).toContainText('і гроші: 12,4 млн ₴');
  await expect(give.getByRole('button', { name: /^Більше/ })).toBeDisabled();
  await expect(slider).toHaveAttribute('aria-valuetext', '12\u00a0400\u00a0000\u00a0₴');
});

test('a key held on + stops at the most and does not run back on −', async ({ page }) => {
  await open(page, table());
  await menu(page);
  const give = cash(page, 'give');
  const slider = give.getByRole('slider');
  const less = give.getByRole('button', { name: /^Менше/ });
  const nearlyAll = async () => {
    await slider.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveValue('123');
    await page.keyboard.press('Tab');
  };
  await nearlyAll();
  await page.keyboard.down('Enter');
  await expect(less).toBeFocused();
  for (let repeat = 0; repeat < 4; repeat++) {
    await page.keyboard.down('Enter');
    await page.waitForTimeout(200);
  }
  await expect(slider).toHaveValue('124');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await expect(slider).toHaveValue('123');

  // One press too many, and then the mouse, which aims at what it presses.
  await nearlyAll();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(slider).toHaveValue('124');
  await less.click();
  await expect(slider).toHaveValue('123');
});

test('a double click on the button that helps does not press what it becomes', async ({ page }) => {
  await open(page, table());
  await menu(page);
  await tile(page, ROZETKA).click();
  await settle(page);
  await help(page).dblclick();
  await expect(say(page)).toHaveText('Бублик погодиться');
  await expect(tile(page, ROZETKA)).toHaveAttribute('aria-pressed', 'true');
  await settle(page);
  await expect(help(page)).toHaveText('Очистити');
  await help(page).click();
  await expect(tile(page, ROZETKA)).toHaveAttribute('aria-pressed', 'false');
});

test('with too little cash an own place makes the deal possible', async ({ page }) => {
  const room = await open(page, table({ cash: [3_000_000, 8_650_000, 14_100_000, 5_400_000] }));
  await menu(page);
  await tile(page, ROZETKA).click();
  await expect(say(page)).toHaveText('Бублику замало, треба 10,6 млн ₴');
  await settle(page);
  await expect(help(page)).toHaveText(/^Додати (ПриватБанк|АТБ|PROSTOR|Укрпошту)/);
  await help(page).click();
  await expect(say(page)).toHaveText(/^Бублик погодиться/);
  await settle(page);
  await send(page).click();
  await expect(toast(page)).toContainText('по руках!');
  expect(ownerOf(room.state(), ROZETKA)).toBe(ME);
});

test('the way in from a player in the standings, and why it is closed', async ({ page }) => {
  await open(page, table());
  const places = page.getByRole('dialog', { name: 'Місця' });
  await page.locator('.players li[data-seat="1"] .seat').click();
  await places.getByRole('button', { name: 'Запропонувати обмін' }).click();
  await expect(places).toHaveCount(0);
  await expect(dialog(page).getByRole('button', { name: /^Копійка/ })).toHaveAttribute('aria-pressed', 'true');
  await settle(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  // The own places lead nowhere, nor does everybody's list.
  await page.locator('.players li[data-seat="0"] .seat').click();
  await expect(places.getByRole('button', { name: 'Запропонувати обмін' })).toHaveCount(0);
  await settle(page);
  await page.keyboard.press('Escape');
  // A place of a district with floors.
  await card(page, 21);
  await expect(page.locator('.card')).toContainText('У районі є поверхи, такі місця не міняють');
  await expect(page.getByRole('button', { name: 'Запропонувати обмін' })).toHaveCount(0);
});

test('in the turn of another the reason stands at each way in', async ({ page }) => {
  await open(page, table({ friends: [1], change: { turn: 1 } }));
  const why = 'у свій хід, до кидка';
  await page.keyboard.press('m');
  await expect(item(page)).toContainText(why);
  await page.keyboard.press('Escape');
  await page.locator('.players li[data-seat="2"] .seat').click();
  const places = page.getByRole('dialog', { name: 'Місця' });
  await expect(places).toContainText(`Обмін: ${why}`);
  await places.locator(`[data-space="${ROZETKA}"]`).click();
  await expect(page.locator('.card')).toContainText(`Обмін: ${why}`);
});

test('in the pound an offer is allowed', async ({ page }) => {
  const state = table();
  const seats = state.seats.map((seat) => (seat.id === ME ? { ...seat, inJail: true, position: 10 } : seat));
  const room = await open(page, { ...state, seats });
  await menu(page);
  await tile(page, ROZETKA).click();
  await settle(page);
  await help(page).click();
  await settle(page);
  await send(page).click();
  await expect(toast(page)).toContainText('по руках!');
  expect(ownerOf(room.state(), ROZETKA)).toBe(ME);
});

test('with the keyboard alone: the menu, a place, the cash, the offer', async ({ page }) => {
  const room = await open(page, table());
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowDown');
  await expect(item(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tile(page, ROZETKA)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(tile(page, ROZETKA)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, ROZETKA)).toBeFocused();
  const tabTo = async (target: Locator) => {
    for (let k = 0; k < 40 && !(await target.evaluate((node) => node === document.activeElement)); k++) {
      await page.keyboard.press(TAB);
    }
    await expect(target).toBeFocused();
  };
  const more = cash(page, 'give').getByRole('button', { name: /^Більше/ });
  await tabTo(more);
  await page.keyboard.press('Enter');
  await expect(cash(page, 'give')).toContainText('і гроші: 100 тис ₴');
  await tabTo(help(page));
  await settle(page);
  await page.keyboard.press('Enter');
  await tabTo(send(page));
  await settle(page);
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('по руках!');
  expect(ownerOf(room.state(), ROZETKA)).toBe(ME);
  // Esc on a new window gives the focus back where it was.
});

test('Esc closes the window and the focus goes back', async ({ page }) => {
  const room = await open(page, table());
  await menu(page);
  await tile(page, ROZETKA).click();
  await settle(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.burger')).toBeFocused();
  // What had the focus went with the card: the main button has it.
  await card(page, ROZETKA);
  await page.getByRole('button', { name: 'Запропонувати обмін' }).click();
  await settle(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.roll')).toBeFocused();
  expect(room.acts).toEqual([]);
});

test.describe('an offer to the person', () => {
  test('shows both sides and what it does to each, and is accepted', async ({ page }) => {
    const room = await open(page, offered());
    const before = room.state();
    await expect(offer(page)).toContainText('«Є думка. Без поспіху, під чай.»');
    await expect(offer(page).getByRole('region', { name: 'Ви даєте' })).toContainText('ПриватБанк');
    await expect(offer(page).getByRole('region', { name: 'Ви отримуєте' })).toContainText('6,4 млн ₴');
    await expect(offer(page).locator('li')).toHaveText([
      'У вас буде 18,8 млн ₴',
      'Бублик збере «Банки», оренда там подвоїться',
    ]);
    await expect(page.locator('.roll')).toHaveCount(0);
    await settle(page);
    await offer(page).getByRole('button', { name: 'Погодитись' }).click();
    await expect(offer(page)).toHaveCount(0);
    await expect(toast(page)).toContainText('Бублик: по руках!');
    expect(ownerOf(room.state(), PRIVAT)).toBe(BUBLYK);
    expect(total(room.state())).toBe(total(before));
    expect(room.acts).toEqual([{ type: 'acceptTrade' }]);
  });

  test('takes no Enter meant for the game, and Esc is a no', async ({ page }) => {
    const room = await open(page, offered());
    await expect(offer(page).getByRole('heading', { level: 2 })).toBeFocused();
    for (const key of ['Enter', 'Space', 'Enter']) await page.keyboard.press(key);
    await settle(page);
    await page.keyboard.press('Enter');
    // A press beside the window answers nothing either.
    await page.mouse.click(1400, 880);
    await expect(offer(page)).toBeVisible();
    expect(room.acts).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(offer(page)).toHaveCount(0);
    expect(room.acts).toEqual([{ type: 'declineTrade' }]);
    expect(ownerOf(room.state(), PRIVAT)).toBe(ME);
    await expect(toast(page)).toContainText('Ви відмовляєтеся від обміну');
  });

  test('is there again after a reload, and «Ні, дякую» declines it', async ({ page }) => {
    const room = await open(page, offered());
    await expect(offer(page)).toBeVisible();
    const seen = await offer(page).innerText();
    await page.reload();
    await expect(offer(page)).toBeVisible();
    expect(await offer(page).innerText()).toBe(seen);
    await settle(page);
    await offer(page).getByRole('button', { name: 'Ні, дякую' }).click();
    await expect(offer(page)).toHaveCount(0);
    expect(room.acts).toEqual([{ type: 'declineTrade' }]);
  });

  test('gives way to the bar of a lost connection, and comes back with the line', async ({ page }) => {
    await page.clock.install();
    const room = await open(page, offered());
    const bar = page.locator('.bar.plate');
    await expect(offer(page)).toBeVisible();
    await room.cut();
    await page.clock.runFor(3000);
    await expect(bar).toContainText('З’єднання втрачено');
    await expect(offer(page)).toHaveCount(0);
    await page.clock.runFor(60_000);
    await bar.getByRole('button', { name: 'Оновити' }).click({ trial: true });
    room.mend();
    await page.clock.runFor(8000);
    await expect(offer(page)).toBeVisible();
    await expect(bar).toHaveCount(0);
    await page.clock.runFor(700);
    await offer(page).getByRole('button', { name: 'Ні, дякую' }).click();
    await expect(offer(page)).toHaveCount(0);
    expect(room.acts).toEqual([{ type: 'declineTrade' }]);
  });

  test('gives way to the plate of an outdated page', async ({ page }) => {
    const room = await open(page, offered());
    await expect(offer(page)).toBeVisible();
    // The first time the page reloads by itself.
    const reloaded = page.waitForEvent('load');
    room.tell({ type: 'refused', code: 'outdated' });
    await reloaded;
    await expect(offer(page)).toBeVisible();
    room.tell({ type: 'refused', code: 'outdated' });
    await expect(page.getByRole('alert')).toContainText('Гра оновилася');
    await expect(offer(page)).toHaveCount(0);
    await page.getByRole('alert').getByRole('button', { name: 'Оновити' }).click({ trial: true });
  });

  test('gives way to the plate of a game that is gone', async ({ page }) => {
    const room = await open(page, offered());
    await expect(offer(page)).toBeVisible();
    await room.cut(404);
    await expect(page.getByRole('alert')).toContainText('Такої гри немає');
    await expect(offer(page)).toHaveCount(0);
    await page.getByRole('alert').getByRole('button', { name: 'На головну' }).click({ trial: true });
    // The browser itself writes the 404 down, Firefox not every time.
    if (engine !== 'firefox') expect(errors.get(page)).toHaveLength(1);
    expect(errors.get(page)?.filter((text) => !text.includes('404'))).toEqual([]);
    errors.set(page, []);
  });

  test('comes and is answered at «Миттєво» too, and the answer is seen', async ({ page }) => {
    const before = { ...offered(), trade: null, seats: offered().seats.map((seat) => ({ ...seat, lastOffer: null })) };
    const room = await open(page, before, { settings: { speed: 3 } });
    const trade = offered().trade as NonNullable<GameState['trade']>;
    room.decide(BUBLYK, { type: 'proposeTrade', to: ME, give: trade.give, take: trade.take });
    await expect(offer(page)).toBeVisible();
    await settle(page);
    await offer(page).getByRole('button', { name: 'Погодитись' }).click();
    await expect(toast(page)).toContainText('Бублик: по руках!');
  });
});

test.describe('with a friend', () => {
  const friendly = { friends: [BUBLYK] as SeatId[] };

  test('the offer is sent, and the main button waits for the answer', async ({ page }) => {
    const room = await open(page, table(friendly), { deadline: { seat: BUBLYK, leftMs: 45_000 } });
    await menu(page);
    await tile(page, ROZETKA).click();
    await expect(say(page)).toHaveText('Бублик побачить пропозицію й відповість');
    await expect(help(page)).toBeDisabled();
    await expect(send(page)).toHaveClass(/primary/);
    await settle(page);
    await send(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('.roll')).toHaveText(/^\s*Чекаємо на відповідь · 0:\d\d\s*$/);
    await expect(page.locator('.roll')).toBeDisabled();
    // The room waits for the person's own throw at once, while the answer is still being read.
    room.decide(BUBLYK, { type: 'declineTrade' }, { seat: ME, leftMs: 45_000 });
    await expect(toast(page)).toContainText('Бублик відмовляється');
    await expect(page.locator('.roll')).toHaveText(/^\s*Чекаємо на відповідь\s*$/);
    await expect(page.locator('.roll')).toBeEnabled();
  });

  test('the time of the person stands in their window, and with its end the window closes', async ({ page }) => {
    const room = await open(page, table(friendly), { deadline: { seat: ME, leftMs: 45_000 } });
    await menu(page);
    await expect(dialog(page)).toContainText(/Ваш хід · 0:\d\d/);
    const seats = [ME, 1, BUBLYK, 3].map((seat) => ({ online: true, away: seat === ME }));
    room.tell({ type: 'table', seats, deadline: null });
    await expect(dialog(page)).toHaveCount(0);
    expect(room.acts).toEqual([]);
  });

  test('who is away cannot be asked', async ({ page }) => {
    await open(page, table(friendly), { away: [BUBLYK] });
    await menu(page);
    await tile(page, ROZETKA).click();
    await expect(say(page)).toHaveText('Гравця Бублик немає за столом, обмін зачекає');
    for (const button of [help(page), send(page)]) await expect(button).toBeDisabled();
  });

  test('an offer of a friend has no line of a bot', async ({ page }) => {
    await open(page, offered(table(friendly)), { deadline: { seat: ME, leftMs: 45_000 } });
    await expect(offer(page)).toBeVisible();
    await expect(offer(page).locator('header p')).toHaveCount(0);
    // With friends the seconds stand on the yellow button.
    await expect(offer(page).locator('.primary')).toHaveText(/^\s*Погодитись 0:\d\d\s*$/);
  });
});

// Nothing is cut, nothing covers a button, on a phone every control is 44 px.
const misfits = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const box = [...document.querySelectorAll<HTMLElement>('dialog[open], .card')].at(-1) as HTMLElement;
    const phone = innerWidth <= 760 || innerHeight <= 500;
    const frame = box.getBoundingClientRect();
    const name = (node: Element) => `${node.className || node.tagName}: ${node.textContent?.trim().slice(0, 40)}`;
    if (frame.left < -0.5 || frame.top < -0.5 || frame.right > innerWidth + 0.5 || frame.bottom > innerHeight + 0.5)
      found.push('out of the window');
    if (box.scrollWidth > box.clientWidth + 1) found.push('scrolls sideways');
    const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const node = words.currentNode as Text;
      const parent = node.parentElement as HTMLElement;
      if (!node.data.trim() || parent.closest('.sr, [role="status"], .close, style')) continue;
      // The tabs of a phone say what is chosen as far as it goes.
      if (parent.closest('.sides small')) continue;
      // In the places window the name of a player gives way, its number does not.
      if (parent.matches('.pick .name, .share .name')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const scroller = parent.closest('.goods')?.getBoundingClientRect();
      for (const line of range.getClientRects()) {
        if (!line.width) continue;
        if (scroller && (line.bottom > scroller.bottom || line.top < scroller.top)) continue;
        const holder = (parent.closest('button, .tile, .chip, .key, section') ?? box).getBoundingClientRect();
        if (line.left < holder.left + 1 || line.right > holder.right - 1) found.push(`cut ${name(parent)}`);
        if (line.left < frame.left || line.right > frame.right) found.push(`out ${name(parent)}`);
      }
    }
    for (const button of box.querySelectorAll<HTMLElement>('button, input')) {
      const at = button.getBoundingClientRect();
      if (!at.width) continue;
      const scroller = button.closest('.goods')?.getBoundingClientRect();
      const [x, y] = [at.left + at.width / 2, at.top + at.height / 2];
      const seen = !scroller || (y > scroller.top && y < scroller.bottom);
      // An offer of many places scrolls under its two buttons, which are always in sight.
      if (seen && !button.contains(document.elementFromPoint(x, y))) found.push(`covered ${name(button)}`);
      if (phone && (at.width < 43.5 || at.height < 43.5))
        found.push(`small ${Math.round(at.width)}x${Math.round(at.height)} ${name(button)}`);
    }
    return [...new Set(found)];
  });

const ALL = Object.fromEntries(BOARD.flatMap(({ i, price }) => (price ? [[i, BUBLYK]] : []))) as Record<number, SeatId>;
const MINE = Object.fromEntries(Object.keys(ALL).map((i) => [i, ME])) as Record<number, SeatId>;
const SIZES = [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const;

// Every row of the table of states, with 12 letters and the largest sums where they can be.
const LONG: Table = { long: true };
const poor = [300_000, 8_650_000, 14_100_000, 5_400_000];
const STATES: [string, GameState, (page: Page) => Promise<unknown>, string, SeatId[]?][] = [
  ['nothing-chosen', table(LONG), async () => {}, 'Оберіть місце, яке хочете'],
  ['only-money', table(LONG), (page) => range(page, 'give', 'End'), 'Додайте хоча б одне місце'],
  ['too-little', table(), (page) => tile(page, ROZETKA).click(), 'Бублику замало, бракує 10,6 млн ₴'],
  ['cash-not-enough', table({ cash: poor }), (page) => tile(page, ROZETKA).click(), 'Бублику замало, треба 10,6 млн ₴'],
  ['asked-too-much', table(), (page) => sell(page, PRIVAT), 'Бублик дасть не більше ніж 6,8 млн ₴'],
  ['enough', table(), (page) => buy(page), 'Бублик погодиться, вистачить і 10,6 млн ₴'],
  [
    'friend',
    table({ ...LONG, friends: [1, 2, 3] }),
    (page) => buy(page),
    `${'W'.repeat(12)} побачить пропозицію й відповість`,
  ],
  [
    'away',
    table({ ...LONG, friends: [1, 2, 3] }),
    (page) => buy(page),
    `Гравця ${'W'.repeat(12)} немає за столом, обмін зачекає`,
    [2],
  ],
  ['nothing-to-swap', table({ ...LONG, owners: {} }), async () => {}, 'Міняти поки нічого'],
];
async function tab(page: Page, side: 'Я хочу' | 'Я даю') {
  const one = dialog(page).locator('.sides button', { hasText: side });
  if (await one.isVisible()) await one.click();
}
async function range(page: Page, side: 'take' | 'give', key: string) {
  await tab(page, side === 'take' ? 'Я хочу' : 'Я даю');
  await cash(page, side).getByRole('slider').focus();
  await page.keyboard.press(key);
}
async function buy(page: Page) {
  await tile(page, ROZETKA).click();
  await range(page, 'give', 'End');
}
async function sell(page: Page, space: number) {
  await tab(page, 'Я даю');
  await tile(page, space).click();
  await range(page, 'take', 'End');
}

const shots = process.env.SHOTS;
const shot = (page: Page, name: string) => shots && page.screenshot({ path: `${shots}/${name}.png` });

for (const [width, height] of SIZES) {
  test.describe(`at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('every state fits', async ({ page }) => {
      for (const [name, state, act, words, away] of STATES) {
        await page.unrouteAll();
        await open(page, state, away ? { away } : {});
        await menu(page);
        await act(page);
        await expect(say(page), name).toHaveText(words);
        await settle(page);
        await shot(page, `${width}x${height}-${name}`);
        expect.soft(await misfits(page), name).toEqual([]);
      }
    });

    test('the card, the places of a player and the offers fit', async ({ page }) => {
      await open(page, table(LONG));
      if (width <= 760) await page.locator('.line').click();
      await page.locator('.players li[data-seat="2"] .seat').click();
      await expect(page.getByRole('button', { name: 'Запропонувати обмін' })).toBeVisible();
      await settle(page);
      await shot(page, `${width}x${height}-from-places`);
      expect.soft(await misfits(page), 'places').toEqual([]);
      await page.getByRole('dialog').locator(`[data-space="${ROZETKA}"]`).click();
      await settle(page);
      await shot(page, `${width}x${height}-from-card`);
      expect.soft(await misfits(page), 'card').toEqual([]);

      const many = {
        give: { deeds: [ROZETKA, OSCHAD, MONO], cash: 112_300_000 },
        take: { deeds: [ATB, PRIVAT, FOXTROT, COMFY], cash: 0 },
      };
      for (const [name, state] of [
        ['offer', offered()],
        [
          'offer-long',
          offered(table({ ...LONG, friends: [1, 2, 3] }), { ...many, take: { deeds: [PRIVAT], cash: 112_300_000 } }),
        ],
        ['offer-many', offered(table(LONG), many)],
      ] as const) {
        await page.unrouteAll();
        await open(page, state, name === 'offer-long' ? { deadline: { seat: ME, leftMs: 45_000 } } : {});
        await expect(offer(page)).toBeVisible();
        await settle(page);
        await shot(page, `${width}x${height}-${name}`);
        expect.soft(await misfits(page), name).toEqual([]);
      }
    });

    test('28 places of one owner are all reached with the keyboard', async ({ page }) => {
      for (const [owners, side] of [
        [ALL, 'take'],
        [MINE, 'give'],
      ] as const) {
        await page.unrouteAll();
        await open(page, table({ ...LONG, owners }));
        await menu(page);
        await tab(page, side === 'take' ? 'Я хочу' : 'Я даю');
        const tiles = cash(page, side).locator('.tile');
        await expect(tiles).toHaveCount(28);
        await settle(page);
        expect.soft(await misfits(page), side).toEqual([]);
        await tiles.first().focus();
        for (let k = 0; k < 28; k++) {
          const seen = await tiles.nth(k).evaluate((node) => {
            const [at, list] = [node, node.closest('.goods') as Element].map((one) => one.getBoundingClientRect());
            return (
              node === document.activeElement &&
              !!at &&
              !!list &&
              at.top < list.bottom - 20 &&
              at.bottom > list.top + 20
            );
          });
          expect(seen, `${side} ${k}`).toBe(true);
          await page.keyboard.press(TAB);
        }
        await shot(page, `${width}x${height}-28-${side}`);
      }
    });
  });
}
