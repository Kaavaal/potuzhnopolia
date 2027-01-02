// The auction window in a real Chromium (design-spec.md section 8, AC-24): every state at every size, what the keyboard
// does, the pace, a reload in the middle. On the still board where the 3D one proves nothing.
import { type GameEvent, type GameState, type SeatId, standings } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import { bidsAfter } from '../src/listen/auction.js';
import { FakeRoom, recording } from '../test/helpers/room.js';
import { bid, ENDS, GAME, ME, open, pass, type Shown, STATES, still, table } from './auctions.js';
import { AIR } from './engine.js';

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 5000 });

const SIZES = [
  [1440, 900],
  [868, 1070],
  [844, 390],
  [390, 844],
  [360, 640],
] as const;

// What of the window is cut, out of the screen, over something else or too small for a finger, in words. A name may end
// with dots.
const faults = (page: Page, phone: boolean) =>
  page.evaluate(
    ([phone, air]) => {
      const found: string[] = [];
      const card = document.querySelector('.card') as HTMLElement;
      const whole = card.getBoundingClientRect();
      const said = (node: Element) => node.textContent?.trim().slice(0, 30);
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 0.5 && a.top >= b.top - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5;
      const over = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > air;
      if (!inside(whole, new DOMRect(0, 0, innerWidth, innerHeight))) found.push('the window leaves the screen');
      if (card.scrollHeight > card.clientHeight + 1)
        found.push(`it scrolls: ${card.scrollHeight}/${card.clientHeight}`);
      for (const other of document.querySelectorAll('.roll, .burger, .bar, .players')) {
        if (over(whole, other.getBoundingClientRect())) found.push(`the window lies over ${other.className}`);
      }
      // Every piece of text where its letters are.
      const texts: { text: string; box: DOMRect }[] = [];
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement as HTMLElement;
        const text = node.textContent?.trim();
        if (!text || getComputedStyle(parent).display === 'none') continue;
        if (parent.closest('.who, .leader')) {
          if (parent.clientWidth < 30) found.push(`no room for a name: ${parent.clientWidth}`);
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        texts.push({ text, box });
        if (!inside(box, whole)) found.push(`out of the window: ${text}`);
        if (parent.scrollWidth > parent.clientWidth + 1 && getComputedStyle(parent).display !== 'inline') {
          found.push(`cut: ${text}`);
        }
      }
      for (const [i, a] of texts.entries()) {
        for (const b of texts.slice(i + 1)) if (over(a.box, b.box)) found.push(`${a.text} on ${b.text}`);
      }
      for (const button of card.querySelectorAll('.act button')) {
        const box = button.getBoundingClientRect();
        const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!button.contains(at)) found.push(`covered: ${said(button)}`);
      }
      for (const button of phone ? document.querySelectorAll('button') : []) {
        const { width, height } = button.getBoundingClientRect();
        if (width && (width < 43.5 || height < 43.5)) found.push(`small: ${said(button)} ${width}x${height}`);
      }
      if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
      return found;
    },
    [phone, AIR] as const,
  );

// The one line, the buttons and what is left of each state; none: the person has nothing to answer any more.
const SAID: Record<string, [line: string, buttons: [string, string] | null, left?: string]> = {
  'own-refusal': [
    'Ви відмовились. Тепер торгуються всі, ви теж.',
    ['Поставити 2,1 млн ₴', 'Пас'],
    'Залишиться у вас 110 240 000 ₴',
  ],
  'bot-refusal': [
    'Жанна-Софія не бере. Хто дасть більше?',
    ['Поставити 2,1 млн ₴', 'Пас'],
    'Залишиться у вас 110 240 000 ₴',
  ],
  'own-short': [
    'Вам бракує 2,75 млн ₴ до ціни банку. Може, вдасться дешевше.',
    ['Поставити 2,1 млн ₴', 'Пас'],
    'На наступну ставку бракує 650 тис ₴',
  ],
  'bot-short': [
    'WWWWWWWWWWWW не має стільки грошей.',
    ['Поставити 2,1 млн ₴', 'Пас'],
    'Залишиться у вас 110 240 000 ₴',
  ],
  'asked-first': [
    'Ви відмовились. Тепер торгуються всі, ви теж.',
    ['Поставити 2,1 млн ₴', 'Пас'],
    'Залишиться у вас 110 240 000 ₴',
  ],
  'asked-again': [
    'Жанна-Софія не бере. Хто дасть більше?',
    ['Підняти до 4,1 млн ₴', 'Пас'],
    'Залишиться у вас 108 240 000 ₴',
  ],
  'bot-thinks': [
    'Ви відмовились. Тепер торгуються всі, ви теж.',
    ['Підняти до 4,1 млн ₴', 'Пас'],
    'Залишиться у вас 108 240 000 ₴',
  ],
  holds: ['Ваша ставка найвища', ['Підняти до 3,1 млн ₴', 'Пас'], 'Залишиться у вас 109 740 000 ₴'],
  passed: ['Ви спасували', null],
  'no-cash': ['На наступну ставку бракує 1,65 млн ₴', null],
  viewer: ['Жанна-Софія не бере. Хто дасть більше?', null],
  'friend-thinks': [
    'Жанна-Софія не бере. Хто дасть більше?',
    ['Підняти до 3,1 млн ₴', 'Пас'],
    'Залишиться у вас 109 240 000 ₴',
  ],
  'seconds-left': [
    'Жанна-Софія не бере. Хто дасть більше?',
    ['Підняти до 3,1 млн ₴ 0:14', 'Пас'],
    'Залишиться у вас 109 240 000 ₴',
  ],
};
const AWAKE = ['asked-first', 'asked-again', 'seconds-left'];
const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

for (const [width, height] of SIZES) {
  const phone = width !== 1440 && width !== 868;
  test(`every state is whole at ${width}x${height}`, async ({ page }) => {
    await still(page);
    await page.setViewportSize({ width, height });
    const room = await open(page, { state: table({}) });
    const buttons = page.locator('.act button');
    for (const [name, shown] of Object.entries(STATES)) {
      await test.step(name, async () => {
        const [line, labels, left] = SAID[name] as (typeof SAID)[string];
        room.draw(shown);
        await expect(page.locator('.say')).toHaveText(line);
        await expect(buttons).toHaveCount(labels ? 2 : 0);
        expect((await page.locator('.left').allInnerTexts()).map(plain)).toEqual(left ? [left] : []);
        expect((await buttons.allInnerTexts()).map(plain)).toEqual(labels ?? []);
        for (const button of await buttons.all()) expect(await button.isEnabled()).toBe(AWAKE.includes(name));
        // One yellow button at a time: the main one is away while the window asks.
        await expect(page.locator('.roll')).toHaveCount(AWAKE.includes(name) || name === 'viewer' ? 0 : 1);
        expect(await faults(page, phone)).toEqual([]);
        if (!phone) return;
        // The rent is behind a press on the name.
        await page.locator('.card h2 button').click();
        await expect(page.locator('.say')).toHaveText('Оренда 380 тис ₴, з цілим районом 760 тис ₴');
        expect(await faults(page, phone)).toEqual([]);
        await page.locator('.card h2 button').click();
      });
    }
    await page.clock.install();
    for (const [name, { from, events, said }] of Object.entries(ENDS)) {
      await test.step(name, async () => {
        room.draw({ state: from });
        room.after(events);
        await page.clock.runFor(1000);
        await expect(page.locator('.result')).toHaveText(said);
        await expect(page.locator('.over-stamp')).toHaveCount(name === 'unsold' ? 0 : 1);
        expect(await faults(page, phone)).toEqual([]);
        await page.clock.runFor(5000);
        await expect(page.locator('.card')).toHaveCount(0);
      });
    }
  });
}

for (const [width, height] of SIZES) {
  test(`the bids stand apart and whole, the largest too, at ${width}x${height}`, async ({ page }) => {
    await still(page);
    await page.setViewportSize({ width, height });
    const room = await open(page, { state: table({}) });
    for (const top of [3_600_000, 112_350_000]) {
      const state = table({ seat: ME, price: top, leader: 3 }, { turn: 2 });
      room.draw({ state, recent: [bid(1, top - 1_000_000), bid(2, top - 500_000), bid(3, top)] });
      await expect(page.locator('.state', { hasText: 'ставка' })).toHaveCount(3);
      await expect(page.locator('.bid strong')).toContainText(top > 100_000_000 ? '112 350 000' : '3 600 000');
      expect(await faults(page, width !== 1440 && width !== 868)).toEqual([]);
      const gaps = await page.locator('.order .state').evaluateAll((lines) => {
        const boxes = lines.map((line) => {
          const range = document.createRange();
          range.selectNodeContents(line);
          return range.getBoundingClientRect();
        });
        return boxes.slice(1).map((box, i) => box.left - (boxes[i] as DOMRect).right);
      });
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5);
    }
  });
}

// On the 3D board, where the camera makes room: the place and its price are beside the window, at two sizes of one page,
// so that no more than two pages draw the board at once.
for (const [what, ...sizes] of [
  ['a wide window', [1440, 900], [868, 1070]],
  ['a phone', [844, 390], [390, 844]],
] as const) {
  test(`the place that is sold stays in sight on ${what}`, async ({ page }) => {
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    const room = await open(page, { state: table({ seat: ME }) });
    await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 30_000 });
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const space of [39, 1, 11, 25]) {
        const state = table({ seat: ME, space, price: 1_000_000, leader: 3 }, { space });
        room.draw({ state });
        await expect(page.locator('.card')).toHaveAccessibleName(/^Аукціон, /);
        const hidden = () =>
          page.evaluate((space) => {
            const card = (document.querySelector('.card') as Element).getBoundingClientRect();
            const words = (document.querySelector(`.lab[data-space="${space}"]`) as Element).getBoundingClientRect();
            const top =
              innerWidth < 600 ? (document.querySelector('.players') as Element).getBoundingClientRect().bottom : 0;
            const beside =
              words.right <= card.left ||
              words.left >= card.right ||
              words.bottom <= card.top ||
              words.top >= card.bottom;
            const seen =
              words.left >= 0 && words.right <= innerWidth && words.top >= top && words.bottom <= innerHeight;
            const marked = document.querySelector('.lab.sel')?.getAttribute('data-space');
            return [!beside && 'covered', !seen && 'out of sight', marked !== String(space) && 'not marked'].filter(
              Boolean,
            );
          }, space);
        await expect.poll(hidden, { message: `space ${space} at ${width}x${height}` }).toEqual([]);
      }
    }
  });
}

// The bots' first bids, then the person is asked.
const OPENING: GameEvent[] = [
  { type: 'purchaseDeclined', seat: ME, space: 39 },
  { type: 'auctionStarted', space: 39, in: [1, 2, 3, ME] },
  { type: 'bidAsked', seat: 1 },
  bid(1, 2_100_000),
  { type: 'bidAsked', seat: 2 },
  pass(2),
  { type: 'bidAsked', seat: 3 },
  pass(3),
  { type: 'bidAsked', seat: ME },
];

async function declined(page: Page) {
  await still(page);
  await page.clock.install();
  const state = { ...table({}), phase: 'buy' as const, auction: null };
  const room = await open(page, { state });
  // From here the time goes only as the test says.
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.getByRole('button', { name: 'Не сьогодні' }).click();
  room.after(OPENING);
  return room;
}

test('by keyboard alone: the title, «Підняти», «Пас», and nothing by mistake', async ({ page }) => {
  const room = await declined(page);
  const title = page.locator('.card h2');
  const raise = page.getByRole('button', { name: /^Підняти/ });
  const passes = page.getByRole('button', { name: 'Пас' });
  // Each bot thinks for 0.9 s with the person's buttons in sight and off.
  await page.clock.runFor(700);
  const window = page.getByRole('dialog', { name: 'Аукціон, Буковель' });
  await expect(window.locator('.asked')).toHaveText(/думає/);
  await expect(passes).toBeDisabled();
  await page.clock.runFor(900);
  await expect(window.locator('strong')).toHaveText('2 100 000 ₴');
  await expect(passes).toBeDisabled();
  await page.clock.runFor(1900);
  await expect(passes).toBeEnabled();
  await expect(title).toBeFocused();
  await expect(page.locator('.over-heard')).toHaveText(
    'WWWWWWWWWWWW ставить 2 100 000 гривень. Ваша черга: підняти до 2 600 000 гривень або пас',
  );

  // Keys meant for the turn before: they bid nothing and pass nothing.
  const before = room.acts.length;
  for (const key of ['Enter', 'Space', 'Escape']) await page.keyboard.press(key);
  await page.keyboard.press('Tab');
  await expect(raise).toBeFocused();
  await page.keyboard.press('Enter');
  expect(room.acts).toHaveLength(before);

  // Tab stays inside, both ways.
  for (const [key, there] of [
    ['Tab', passes],
    ['Tab', raise],
    ['Shift+Tab', passes],
    ['Shift+Tab', raise],
  ] as const) {
    await page.keyboard.press(key);
    await expect(there).toBeFocused();
  }
  await page.clock.runFor(300);
  await page.keyboard.press('Enter');
  expect(room.acts).toEqual(['decline', 'bid']);
  // Until the room answers nothing can be pressed again.
  await expect(raise).toBeDisabled();
  room.after([
    bid(ME, 2_600_000),
    { type: 'bidAsked', seat: 1 },
    pass(1),
    ENDS['won-by-me']?.events.at(-1) as GameEvent,
  ]);
  await page.clock.runFor(200);
  await expect(page.locator('.say')).toHaveText('Ваша ставка найвища');
  await page.clock.runFor(900);
  await expect(page.locator('.over-stamp')).toHaveAttribute('data-seat', String(ME));
  // Reduced motion, as these tests run.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.clock.runFor(3000);
  await expect(window).toHaveCount(0);
});

test('a press in the first 0.3 s after the buttons wake up does nothing', async ({ page }) => {
  const room = await declined(page);
  await page.clock.runFor(1200);
  await page.getByRole('button', { name: 'До мого ходу' }).click();
  // Played at once up to the person's decision, and not past it.
  const passes = page.getByRole('button', { name: 'Пас' });
  await expect(passes).toBeEnabled();
  await expect(page.locator('.bid strong')).toHaveText('2 100 000 ₴');
  await passes.click();
  await page.clock.runFor(290);
  await passes.click();
  expect(room.acts).toEqual(['decline']);
  await page.clock.runFor(20);
  await passes.click();
  expect(room.acts).toEqual(['decline', 'pass']);
});

test('Space hurries the bots that bid and never answers for the person', async ({ page }) => {
  const room = await declined(page);
  await page.clock.runFor(700);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Пас' })).toBeEnabled();
  await page.keyboard.press('Space');
  await page.clock.runFor(1000);
  expect(room.acts).toEqual(['decline']);
});

// protocol.md section 5: the room counts from when it sends, and the page plays the turn before the window opens.
for (const [who, seat, order] of [
  ['the person', ME, [ME, 1]],
  ['a friend', 1, [1, ME]],
] as const) {
  test(`the seconds of ${who} run while the turn before the auction is played`, async ({ page }) => {
    await still(page);
    await page.clock.install();
    const turn = 3;
    const before = table({}, { turn, people: [ME, 1], cash: 1_450_000, space: 30 });
    const room = await open(page, { state: { ...before, phase: 'roll', auction: null } });
    await page.clock.pauseAt(Date.now() + 60_000);
    room.after(
      [
        { type: 'rolled', seat: turn, dice: [4, 5] },
        { type: 'moved', seat: turn, from: 30, to: 39 },
        { type: 'cannotAfford', seat: turn, space: 39, price: 4_200_000 },
        { type: 'auctionStarted', space: 39, in: [...order, 2, turn] },
        { type: 'bidAsked', seat },
      ],
      { seat, leftMs: 28_000 },
    );
    const time = page.locator(seat === ME ? '.act .primary small' : '.order .asked .state');
    // Half a second off the change of a second.
    let passed = 500;
    await page.clock.runFor(passed);
    while ((await time.count()) === 0) {
      expect(passed).toBeLessThan(20_000);
      await page.clock.runFor(1000);
      passed += 1000;
    }
    expect(passed).toBeGreaterThan(3000);
    await expect(time).toHaveText(new RegExp(`0:${String(Math.ceil(28 - passed / 1000)).padStart(2, '0')}$`));
  });
}

test('with «Чекати на мене» the result stays over the board until «Далі»', async ({ page }) => {
  await still(page);
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ speed: 2, wait: true })));
  const { from, events, said } = ENDS['won-by-bot'] as (typeof ENDS)[string];
  const { after } = await open(page, { state: from });
  await page.clock.install();
  after([...events, { type: 'turnStarted', seat: 3, round: 7 }]);
  await page.clock.runFor(5000);
  const next = page.getByRole('button', { name: 'Далі', exact: true });
  await expect(next).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(0);
  await expect(page.locator('.over-toast')).toBeVisible();
  await expect(page.locator('.over-toast')).toContainText(said);
  await next.click();
  await expect(page.locator('.over-toast')).toBeHidden();
});

test('another space is only marked, and the auction takes the mark back', async ({ page }) => {
  await still(page);
  // `opened` of main.ts: what the page knows and its table.
  type Opened = {
    opened: { view: { shown: GameState; playing: boolean }; table: { select(space: number): void } };
  };
  // From its second batch on the recorded game waits for the person, and writes no state of its own.
  await page.goto('/?recorded=1');
  await page.locator('.players').waitFor();
  await page.waitForFunction(() => !(window as unknown as Opened).opened.view.playing);
  const mark = () =>
    page.locator('.lab.sel').evaluateAll((all) => all.map((lab) => (lab as HTMLElement).dataset.space));
  const show = (shown?: Shown) =>
    page.evaluate((state) => {
      (window as unknown as Opened).opened.view.shown = state as GameState;
    }, shown?.state);
  await show(STATES['bot-refusal']);
  await expect.poll(mark).toEqual(['39']);
  await page.evaluate(() => (window as unknown as Opened).opened.table.select(11));
  await expect.poll(mark).toEqual(['11']);
  await expect(page.locator('.card')).toHaveAccessibleName('Аукціон, Буковель');
  await show(STATES['friend-thinks']);
  await expect.poll(mark).toEqual(['39']);
});

// AC-22 on the screen.
test('a reload in the middle of an auction shows the same window', async ({ page }) => {
  await still(page);
  const me = recording.yourSeat;
  // The first time the person is asked while the window tells more than the state: who had no cash, or who was outbid.
  const at = recording.batches.findIndex(({ events }, i) => {
    const { auction } = new FakeRoom().state(i + 1);
    if (auction?.seat !== me) return false;
    const bids = Object.entries(events.reduce(bidsAfter, {}));
    return bids.some(
      ([seat, last]) =>
        last === 'cash' ||
        (typeof last === 'number' &&
          Number(seat) !== me &&
          Number(seat) !== auction.leader &&
          auction.in.includes(Number(seat) as SeatId)),
    );
  });
  expect(at).toBeGreaterThan(0);
  const room = new FakeRoom();
  room.head = at;
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    const socket = room.open(ws.url());
    socket.onmessage = ({ data }) => ws.send(String(data));
    ws.onMessage((message) => {
      socket.send(String(message));
      if (String(message).includes('"type":"hello"')) room.accept();
    });
  });
  await page.clock.install();
  await page.goto(`/g/${GAME}`);
  await page.locator('.players').waitFor();
  room.publish();
  const passes = page.getByRole('button', { name: 'Пас' });
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(passes).toBeEnabled({ timeout: 1 });
  }).toPass();
  const seen = () =>
    page.locator('.card').evaluate((card) => [card.textContent, card.querySelectorAll('button:enabled').length]);
  const before = await seen();
  await page.reload();
  await expect(passes).toBeEnabled();
  expect(await seen()).toEqual(before);
});

// AC-42 with an auction: everybody is called by a tag.
test('a name with a tag is text all through an auction', async ({ page }) => {
  const names = Array.from({ length: 4 }, () => '<b id=x>');
  const state = table({ seat: 3, price: 2_100_000, leader: 1 }, { turn: 2, names, people: [0, 1, 2, 3] });
  await still(page);
  await page.clock.install();
  const room = await open(page, { state, recent: [bid(1, 2_100_000)] });
  await expect(page.locator('.leader')).toHaveText('<b id=x>');
  await expect(page.locator('.say')).toHaveText('<b id=x> не бере. Хто дасть більше?');
  const tags = () => page.locator('#x').count();
  expect(await tags()).toBe(0);
  room.after([pass(3), { type: 'bidAsked', seat: ME }]);
  await page.clock.runFor(1000);
  await expect(page.locator('.over-heard')).toHaveText(/^<b id=x> ставить/);
  expect(await tags()).toBe(0);
  room.after([
    pass(ME),
    pass(2),
    { type: 'auctionWon', seat: 1, space: 39, amount: 2_100_000 },
    { type: 'turnStarted', seat: 3, round: 7 },
    { type: 'rolled', seat: 3, dice: [1, 2] },
    { type: 'moved', seat: 3, from: 1, to: 4 },
    { type: 'deedBought', seat: 3, space: 3, price: 800_000 },
    { type: 'rentPaid', seat: 3, to: 1, space: 39, amount: 380_000 },
    { type: 'turnStarted', seat: ME, round: 8 },
  ]);
  for (let time = 0; time < 30; time++) {
    await page.clock.runFor(400);
    expect(await tags()).toBe(0);
  }
  await expect(page.locator('.recap')).toContainText('<b id=x> забирає Буковель');
  await page.keyboard.press('m');
  await page.getByRole('menuitem', { name: /Журнал/ }).click();
  await expect(page.getByRole('dialog', { name: 'Журнал' })).toContainText('<b id=x> забирає Буковель за 2 100 000 ₴');
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  room.after([{ type: 'gameFinished', winner: 1, reason: 'round_limit', standings: standings(state) }]);
  await page.clock.runFor(3000);
  await expect(page.locator('#result-title')).toContainText('<b id=x>');
  expect(await tags()).toBe(0);
});
