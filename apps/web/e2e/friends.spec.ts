// The gathering table and a game with friends, over what the room could send (design-spec.md section 18). Two browsers
// in the real room are in game/friends.spec.ts. `PICTURES=<folder>` keeps a picture of every state.
import type { ServerMessage } from '@game/protocol';
import type { GameEvent } from '@game/rules';
import { expect, type Page, test, type WebSocketRoute } from '@playwright/test';
import { uk } from '../src/i18n/uk.js';
import { AWAY, events, game, gathering, MOMENTS, NAMES, snapshot, TABLES, table } from './friends.states.js';

test.describe.configure({ mode: 'parallel' });

const GAME = '00000000-0000-4000-8000-000000000000';
const TOKEN = 'secret-of-this-browser';
const pictures = process.env.PICTURES;

// A room that says `first` to every hello. Gives back what else it says, and what it has heard.
async function room(page: Page, ...first: ServerMessage[]) {
  let line: WebSocketRoute | undefined;
  const heard: { type: string; token?: string | null; after?: number | null }[] = [];
  const answers = { now: first };
  const say = (...messages: ServerMessage[]) => {
    for (const message of messages) line?.send(JSON.stringify(message));
  };
  await page.routeWebSocket(/\/socket$/, (ws) => {
    line = ws;
    ws.onMessage((text) => {
      if (String(text) === 'ping') return ws.send('pong');
      const message = JSON.parse(String(text));
      heard.push(message);
      if (message.type === 'hello') say(...answers.now);
    });
  });
  await page.goto(`/g/${GAME}`);
  await page.evaluate(() => document.fonts.ready);
  return { say, heard, answers, drop: () => line?.close() };
}

// What is cut, covered, out of the window or too small for a finger, in words.
const faults = (page: Page, finger: boolean) =>
  page.evaluate((finger) => {
    const found: string[] = [];
    const scope = document.querySelector('dialog[open]') ?? document.querySelector('.table') ?? document.body;
    const name = (node: Element) => node.textContent?.trim().slice(0, 30) || node.tagName;
    const seen = (node: Element) =>
      !node.closest('.sr, [aria-hidden="true"]') && node.getBoundingClientRect().width > 0;
    for (const control of scope.querySelectorAll('button, input[name="name"], .link input, .face')) {
      if (!seen(control)) continue;
      const box = control.getBoundingClientRect();
      if (finger && (box.width < 43.5 || box.height < 43.5)) {
        found.push(`${name(control)} is ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      for (const [x, y] of [
        [box.left + box.width / 2, box.top + box.height / 2],
        [box.left + 8, box.top + 8],
        [box.right - 8, box.bottom - 8],
      ] as const) {
        const top = document.elementFromPoint(x, y);
        if (!top || !(control.contains(top) || top.contains(control))) found.push(`${name(control)} is covered`);
      }
    }
    // Every line of words stays in the box that holds it, and no two lie on each other.
    const words: { text: string; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement as Element;
      const text = node.textContent?.trim();
      if (!text || !seen(parent) || parent.closest('.stage, .show, .cash')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const holder = parent.closest('button, li, .face, .plate, dialog') as Element;
      const hold = holder?.getBoundingClientRect();
      const shortened = getComputedStyle(parent).textOverflow === 'ellipsis';
      const own = parent.getBoundingClientRect();
      for (const box of shortened ? [own] : range.getClientRects()) {
        if (hold && (box.left < hold.left - 1 || box.right > hold.right + 1 || box.bottom > hold.bottom + 1)) {
          found.push(`${text} leaves its box`);
        }
        if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
          found.push(`${text} leaves the window`);
        }
        words.push({ text, box });
      }
    }
    for (const [i, a] of words.entries()) {
      for (const b of words.slice(i + 1)) {
        const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (x > 1.5 && y > 4) found.push(`${a.text} lies on ${b.text}`);
      }
    }
    // A note lets a press through, and still hides what it lies on. It does not yet give way to the opened standings.
    for (const note of document.querySelectorAll('.over-note:not([hidden])')) {
      const a = note.getBoundingClientRect();
      for (const under of scope.querySelectorAll('button:not(.open *)')) {
        const b = under.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        if (x > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
          found.push(`${name(under)} is under the note ${name(note)}`);
        }
      }
    }
    // The word «гроші» may wrap away, the sum may not.
    for (const row of scope.querySelectorAll('.low')) {
      const mark = row.firstElementChild;
      const sum = row.querySelector('.cash b');
      if (!mark || !sum || !seen(sum)) continue;
      if (mark.getBoundingClientRect().right > sum.getBoundingClientRect().left)
        found.push(`${name(mark)} runs into the cash`);
    }
    if ((document.scrollingElement?.scrollWidth ?? 0) > innerWidth) found.push('the page scrolls sideways');
    return [...new Set(found)];
  }, finger);

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
] as const) {
  const phone = width === 390 || height === 390;
  const shot = (page: Page, name: string) =>
    pictures && page.screenshot({ path: `${pictures}/${width}x${height}-${name}.png` });

  test(`nothing is cut or covered at the gathering table, ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => Object.assign(navigator, { share: async () => {} }));
    const { answers } = await room(page, TABLES['host-alone'] as ServerMessage);
    for (const [name, message] of Object.entries(TABLES)) {
      answers.now = [message];
      await page.reload();
      await expect(page.locator('.gathering')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await shot(page, name);
      expect(await faults(page, phone), name).toEqual([]);
    }
    await page.goto('/');
    await page.getByRole('button', { name: uk.friends.call }).click();
    await shot(page, 'start');
    await expect(page.locator('.more')).toBeInViewport({ ratio: 1 });
  });

  test(`nothing is cut or covered in a game with friends, ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const { say } = await room(page, ...(MOMENTS['friends-turn']?.say ?? []));
    await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 20_000 });
    for (const [name, { say: messages, text }] of Object.entries(MOMENTS)) {
      say(...messages);
      await expect(page.locator('body'), name).toContainText(text);
      await page.clock.runFor(600);
      if (width === 390 && name.startsWith('friend-')) await page.locator('.line').click();
      await shot(page, name);
      expect(await faults(page, phone), name).toEqual([]);
      if (width === 390 && name.startsWith('friend-')) await page.locator('.line').click();
      // What is told of this state does not stand over the next one.
      say(table(null));
      await page.clock.runFor(3500);
    }
  });
}

test.describe('the link', () => {
  test('is copied, and nothing of the page or its requests has the token', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(([game, token]) => localStorage.setItem(`token:${game}`, token as string), [GAME, TOKEN]);
    const asked: string[] = [];
    page.on('request', (request) => asked.push(request.url() + (request.postData() ?? '')));
    const said: string[] = [];
    page.on('console', (message) => said.push(message.text()));
    const { heard } = await room(page, gathering(0, 1));
    await page.getByRole('button', { name: uk.friends.copy }).click();
    await expect(page.getByRole('button', { name: uk.friends.copied })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(page.url());
    await expect(page.getByLabel(uk.friends.link)).toHaveValue(link);
    // Only the hello on the socket has it.
    expect(heard[0]?.token).toBe(TOKEN);
    expect([...asked, ...said, link, await page.content()].filter((text) => text.includes(TOKEN))).toEqual([]);
  });

  test('is selected for the person where the browser lets nothing be copied', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      document.execCommand = () => false;
    });
    await room(page, gathering(0, 1));
    await page.getByRole('button', { name: uk.friends.copy }).click();
    await expect(page.getByText(uk.friends.byHand)).toBeVisible();
    expect(await page.evaluate(() => getSelection()?.toString())).toBe(page.url());
  });

  test('is shared on a phone, and only there', async ({ page }) => {
    await page.addInitScript(() => {
      const shared: unknown[] = [];
      Object.assign(window, { shared });
      Object.assign(navigator, { share: async (what: unknown) => void shared.push(what) });
    });
    await room(page, gathering(0, 1));
    const send = page.getByRole('button', { name: uk.friends.send });
    await expect(send).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await send.click();
    const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
    expect(shared).toEqual([{ title: uk.title, url: page.url() }]);
  });
});

test.describe('a guest', () => {
  // The answers of `POST .../seats`, one for each press; a promise keeps the page waiting for it.
  type Answer = [number, string];
  async function seats(page: Page, ...answers: (Answer | Promise<Answer>)[]) {
    const bodies: { name: string; piece: string }[] = [];
    await page.route('**/seats', async (route) => {
      bodies.push(route.request().postDataJSON());
      const [status, code] = (await answers.shift()) ?? [201, ''];
      const json = code ? { error: { code, message: '' } } : { gameId: GAME, seat: 2, playerToken: TOKEN };
      await route.fulfill({ status, json });
    });
    return bodies;
  }
  function later() {
    let resolve!: (answer: Answer) => void;
    const promise = new Promise<Answer>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }
  const sit = (page: Page) => page.getByRole('button', { name: uk.friends.sit });

  test('is told what the room refuses and keeps what they typed', async ({ page }) => {
    const bodies = await seats(
      page,
      [409, 'name_taken'],
      [409, 'piece_taken'],
      [429, 'too_many_requests'],
      [500, 'internal'],
    );
    const { say } = await room(page, gathering(null, 1));
    const name = page.getByLabel(uk.start.nameLabel);
    // The piece of the host is not offered, and nobody is told that it was taken a moment ago.
    await expect(page.locator('input[value="varenyk"]')).toBeDisabled();
    await expect(page.locator('input[value="melon"]')).toBeChecked();
    await expect(page.getByText(uk.friends.pieceTaken)).toHaveCount(0);

    await name.fill(NAMES[0].toLowerCase());
    await expect(page.getByText(uk.friends.nameTaken(NAMES[0]))).toBeVisible();
    await expect(sit(page)).toBeDisabled();
    await name.fill('Оля');
    await sit(page).click();
    await expect(page.getByText(uk.friends.nameTaken('Оля'))).toBeVisible();
    await name.fill('Ігор');
    await sit(page).click();
    await expect(page.getByText(uk.friends.pieceTaken)).toBeVisible();
    await expect(page.locator('input[value="mug"]')).toBeChecked();
    for (const text of [uk.friends.tooMany, uk.friends.failed]) {
      await sit(page).click();
      await expect(page.getByRole('alert')).toHaveText(text);
      await expect(name).toHaveValue('Ігор');
      await expect(page.locator('input[value="mug"]')).toBeChecked();
    }
    expect(bodies.at(-1)).toEqual({ name: 'Ігор', piece: 'mug' });
    // Somebody else sits down meanwhile, with the piece chosen here.
    say(gathering(null, 3));
    await expect(page.locator('input[value="corn"]')).toBeChecked();
    say(gathering(null, 4));
    await page.getByRole('button', { name: uk.friends.watch }).click();
    await expect(page.getByText(uk.friends.waiting(NAMES[0]))).toBeVisible();
  });

  test('sits down with the keyboard alone and says hello with the new token', async ({ page }) => {
    await seats(page);
    const { heard, answers } = await room(page, gathering(null, 2));
    await expect(sit(page)).toBeFocused();
    answers.now = [gathering(2, 3)];
    await page.keyboard.press('Enter');
    await expect(page.getByText(uk.friends.waiting(NAMES[0]))).toBeVisible();
    await expect(page.getByRole('button', { name: uk.friends.copy })).toBeFocused();
    expect(heard.map(({ type, token }) => [type, token])).toEqual([
      ['hello', null],
      ['hello', TOKEN],
    ]);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  for (const people of [2, 3] as const) {
    test(`is not told that their own seat is somebody else's, with ${people} before them`, async ({ page }) => {
      const answer = later();
      const bodies = await seats(page, answer.promise);
      const { say, heard, answers } = await room(page, gathering(null, people));
      await page.getByLabel(uk.start.nameLabel).fill(NAMES[people]);
      await sit(page).click();
      await expect.poll(() => bodies.length).toBe(1);
      const waits = async () => {
        await expect(page.getByRole('button', { name: uk.friends.sitting })).toBeDisabled();
        await expect(page.locator(`input[value="${bodies[0]?.piece}"]`)).toBeChecked();
        for (const text of [uk.friends.nameTaken(NAMES[people]), uk.friends.pieceTaken, uk.friends.full])
          await expect(page.getByText(text)).toHaveCount(0);
      };
      // The room tells everybody of the new seat before it answers the one who took it.
      say(gathering(null, people + 1));
      await expect(page.locator(`li[data-seat="${people}"]`)).toContainText(NAMES[people]);
      await waits();
      answers.now = [];
      answer.resolve([201, '']);
      await expect.poll(() => heard.length).toBe(2);
      await waits();
      say(gathering(people, people + 1));
      await expect(page.getByText(uk.friends.waiting(NAMES[0]))).toBeVisible();
    });
  }

  test('who was second to a piece gets the next free one', async ({ page }) => {
    const answer = later();
    const bodies = await seats(page, answer.promise);
    const { say } = await room(page, gathering(null, 1));
    await page.getByLabel(uk.start.nameLabel).fill('Ігор');
    await sit(page).click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]?.piece).toBe('melon');
    say(gathering(null, 2));
    await expect(page.locator('li[data-seat="1"]')).toContainText(NAMES[1]);
    answer.resolve([409, 'piece_taken']);
    await expect(page.getByText(uk.friends.pieceTaken)).toBeVisible();
    await expect(page.locator('input[value="mug"]')).toBeChecked();
    await expect(page.locator('input[value="mug"]')).toBeEnabled();
    await expect(sit(page)).toBeEnabled();
  });

  test('plays from their seat when the game starts while they sit down', async ({ page }) => {
    const answer = later();
    const bodies = await seats(page, answer.promise);
    const { say, heard, answers } = await room(page, gathering(null, 1));
    await page.getByLabel(uk.start.nameLabel).fill(NAMES[1]);
    await sit(page).click();
    await expect.poll(() => bodies.length).toBe(1);
    say(gathering(null, 2), snapshot(game(), null, 0), table([0, 45]));
    await expect(page.locator('.gathering')).toHaveCount(0);
    answers.now = [snapshot(game(), 1, 0), table([0, 45])];
    answer.resolve([201, '']);
    await expect(page.locator('.seat.me')).toContainText(NAMES[1]);
    expect(heard.at(-1)).toMatchObject({ type: 'hello', token: TOKEN, after: null });
  });
});

test('the host starts with the keyboard alone', async ({ page }) => {
  const { say, heard } = await room(page, gathering(0, 2));
  await expect(page.getByRole('button', { name: uk.friends.copy })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: uk.friends.start })).toBeFocused();
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await expect.poll(() => heard.at(-1)?.type).toBe('start');
  await expect(page.getByRole('button', { name: uk.friends.start })).toBeDisabled();
  say(snapshot(game()), table([0, 45]));
  await expect(page.locator('.gathering')).toHaveCount(0);
  await expect(page.locator('.roll')).toBeEnabled();
});

const BOT_ROLLS: GameEvent[] = [
  { type: 'rolled', seat: 2, dice: [1, 2] },
  { type: 'turnStarted', seat: 0, round: 8 },
];

test.describe('a window', () => {
  for (const [item, place] of [
    ['places', false],
    ['rules', false],
    ['settings', false],
    ['tour', false],
    ['the card of a place', true],
  ] as const) {
    test(`${item}: closes when the person must decide`, async ({ page }) => {
      await page.clock.install();
      const { say } = await room(page, snapshot(game({ turn: 2 })), table(null));
      await expect(page.locator('.players')).toBeVisible();
      await page.keyboard.press('m');
      const titles: Record<string, string> = {
        rules: uk.rules.title,
        settings: uk.settings.title,
        tour: uk.tour.title,
      };
      const name = titles[item] ?? uk.menu.places;
      await page.getByRole('menuitem', { name: new RegExp(name) }).click();
      if (place)
        await page
          .locator('dialog')
          .getByRole('button', { name: /ПриватБанк/ })
          .click();
      const open = page.locator(place ? '.card' : 'dialog[open]');
      await expect(open).toBeVisible();
      say(events(1, ...BOT_ROLLS), table([0, 53]));
      await page.clock.runFor(6000);
      await expect(open).toHaveCount(0);
      await expect(page.locator('.roll')).toHaveText(/Кинути кубики/);
    });
  }

  const journal = (page: Page) => page.getByRole('dialog', { name: uk.menu.journal });
  async function openJournal(page: Page) {
    // The key is heard once the table is there.
    await expect(page.locator('.players')).toBeVisible();
    await page.keyboard.press('m');
    await page.getByRole('menuitem', { name: new RegExp(uk.menu.journal) }).click();
    await expect(journal(page)).toBeVisible();
  }

  test('that is read holds nobody and closes when the person must decide', async ({ page }) => {
    await page.clock.install();
    const { say } = await room(page, snapshot(game({ turn: 2 })), table(null));
    await openJournal(page);
    say(events(1, ...BOT_ROLLS), table([0, 53]));
    await page.clock.runFor(6000);
    await expect(journal(page)).toHaveCount(0);
    await expect(page.locator('.roll')).toHaveText(/Кинути кубики\s*0:\d\d/);
    // Opened in the own turn it stays: the person wants to look before they decide.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await openJournal(page);
    await expect(journal(page)).toContainText(/Ваш хід · 0:\d\d/);
    await page.clock.runFor(3000);
    await expect(journal(page)).toBeVisible();
  });

  test('closes once when the time of the person has ended, and can be read again while they are away', async ({
    page,
  }) => {
    const { say } = await room(page, snapshot(game({ turn: 1 })), table([1, 45]));
    await openJournal(page);
    say(table([1, 44], { 0: AWAY }));
    await expect(journal(page)).toHaveCount(0);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await openJournal(page);
    say(table([1, 30], { 0: AWAY }));
    await expect(page.locator('li[data-seat="1"]')).toContainText(/0:(30|2\d)/);
    await expect(journal(page)).toBeVisible();
  });

  test('that asks shows the time, and closes with it: the page shows what the room did', async ({ page }) => {
    await page.clock.install();
    const poor = game({ deeds: { 1: { owner: 0, floors: 0 } } }, { cash: 100_000 });
    const { say } = await room(page, snapshot(poor), table([0, 45]));
    say(
      events(
        1,
        { type: 'deedSold', seat: 0, space: 1, amount: 300_000 },
        { type: 'taxPaid', seat: 0, space: 4, amount: 350_000 },
        { type: 'turnStarted', seat: 1, round: 7 },
      ),
      table([1, 45]),
    );
    const sale = page.getByRole('dialog', { name: uk.sale.title });
    await expect(async () => {
      await page.clock.runFor(500);
      await expect(sale).toBeVisible({ timeout: 1 });
    }).toPass();
    // The friend has played, the room waits for the person behind their window.
    say(events(4, { type: 'rolled', seat: 1, dice: [1, 2] }, { type: 'turnStarted', seat: 0, round: 8 }));
    say(table([0, 20]));
    await expect(sale).toContainText(/Ваш хід · 0:20/);
    await page.clock.runFor(6000);
    await expect(sale.locator('[aria-live]')).toHaveText(uk.friends.soon);
    await expect(sale).toBeVisible();
    say(events(6, { type: 'rolled', seat: 0, dice: [2, 2] }, { type: 'turnStarted', seat: 1, round: 8 }));
    say(table(null, { 0: AWAY }));
    await expect(sale).toHaveCount(0);
    await expect(page.locator('.bar')).toContainText(uk.friends.standIn);
    await page.clock.runFor(3000);
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
  });

  test('with the own card closes with the time, and the card a bot draws for them stops nothing', async ({ page }) => {
    await page.clock.install();
    const { say } = await room(page, snapshot(game()), table([0, 45]));
    const card = page.getByRole('dialog', { name: 'Сповіщення' });
    const draws = (from: number, round: number) =>
      events(
        from,
        { type: 'cardDrawn', seat: 0, space: 7, card: 'grandma' },
        { type: 'cardCollected', seat: 0, card: 'grandma', amount: 1_000_000 },
        { type: 'turnStarted', seat: 1, round },
      );
    say(draws(1, 7));
    await expect(card).toBeVisible();
    await page.clock.runFor(6000);
    await expect(card).toBeVisible();
    // The time of the person has ended: the card goes, and the turns behind it are played.
    say(table(null, { 0: AWAY }));
    await expect(card).toHaveCount(0);
    await page.clock.runFor(6000);
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
    say(events(4, { type: 'turnStarted', seat: 0, round: 8 }), draws(5, 8));
    await page.clock.runFor(12_000);
    await expect(card).toHaveCount(0);
    await expect(page.locator('.round')).toHaveText(uk.head.round(8, 20));
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
  });

  test('of what a bot did while the line was lost stops nothing, and the next own card is shown', async ({ page }) => {
    await page.clock.install();
    const poor = game({ deeds: { 1: { owner: 0, floors: 0 } } }, { cash: 100_000 });
    const { say, heard, answers, drop } = await room(page, snapshot(poor), table([0, 45]));
    await expect(page.locator('.players')).toBeVisible();
    const card: GameEvent[] = [
      { type: 'rolled', seat: 0, dice: [1, 2] },
      { type: 'cardDrawn', seat: 0, space: 7, card: 'grandma' },
      { type: 'cardCollected', seat: 0, card: 'grandma', amount: 1_000_000 },
    ];
    answers.now = [
      events(1, ...card, { type: 'turnStarted', seat: 1, round: 7 }),
      events(
        5,
        { type: 'turnStarted', seat: 0, round: 8 },
        { type: 'rolled', seat: 0, dice: [1, 3] },
        { type: 'deedSold', seat: 0, space: 1, amount: 300_000 },
        { type: 'taxPaid', seat: 0, space: 4, amount: 1_400_000 },
        { type: 'turnStarted', seat: 1, round: 8 },
      ),
      table([1, 45]),
    ];
    drop();
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(heard.at(-1)).toMatchObject({ type: 'hello', after: 1 });
    }).toPass();
    await page.clock.runFor(12_000);
    await expect(page.locator('.round')).toHaveText(uk.head.round(8, 20));
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    say(events(10, { type: 'turnStarted', seat: 0, round: 9 }), table([0, 45]));
    await page.clock.runFor(6000);
    await page.locator('.roll.move').click();
    await expect.poll(() => heard.at(-1)?.type).toBe('act');
    say(events(11, ...card, { type: 'turnStarted', seat: 1, round: 9 }), table([1, 45]));
    await page.clock.runFor(6000);
    await expect(page.getByRole('dialog', { name: 'Сповіщення' })).toBeVisible();
  });

  test('of the tour closes when a bot has played the turn while the line was lost, and can be opened again', async ({
    page,
  }) => {
    await page.clock.install();
    const { heard, answers, drop } = await room(page, snapshot(game()), table([0, 45]));
    const tour = page.locator('dialog[open] .step');
    const open = async () => {
      await page.locator('.burger').click();
      await page.getByRole('menuitem', { name: new RegExp(uk.tour.title) }).click();
      await expect(tour).toBeVisible();
    };
    await open();
    answers.now = [
      events(1, { type: 'rolled', seat: 0, dice: [4, 6] }, { type: 'turnStarted', seat: 1, round: 7 }),
      table([1, 45]),
    ];
    drop();
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(heard.at(-1)).toMatchObject({ type: 'hello', after: 1 });
    }).toPass();
    await expect(tour).toHaveCount(0);
    await page.clock.runFor(6000);
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
    await open();
    await page.clock.runFor(1000);
    await expect(tour).toBeVisible();
  });

  test('of the gift closes when a bot has played the first turn while the line was lost', async ({ page }) => {
    await page.clock.install();
    const deeds = { 6: { owner: 0, floors: 0 }, 8: { owner: 0, floors: 0 } } as const;
    const first = game({ round: 1, deeds }, { position: 0 });
    const { heard, answers, drop } = await room(page, snapshot(first), table([0, 45]));
    await expect(page.getByRole('dialog', { name: /^Ваш подарунок/ })).toBeVisible();
    answers.now = [
      events(
        1,
        { type: 'rolled', seat: 0, dice: [4, 6] },
        { type: 'moved', seat: 0, from: 0, to: 10 },
        { type: 'turnStarted', seat: 1, round: 1 },
      ),
      table([1, 45]),
    ];
    drop();
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(heard.at(-1)).toMatchObject({ type: 'hello', after: 1 });
    }).toPass();
    await page.clock.runFor(6000);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.locator('li[data-seat="1"]')).toContainText(uk.standings.turn);
  });
});

test('«Чекати на мене» saved in a game alone does not stop a game with friends', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ wait: true })));
  const { say } = await room(page, snapshot(game({ turn: 2 })), table(null));
  await expect(page.locator('.players')).toBeVisible();
  const next = [2, 3] as const;
  say(
    events(
      1,
      ...next.flatMap((seat): GameEvent[] => [
        { type: 'rolled', seat, dice: [1, 2] },
        { type: 'turnStarted', seat: seat === 2 ? 3 : 0, round: 8 },
      ]),
    ),
    table([0, 53]),
  );
  const roll = page.locator('.roll');
  for (let step = 0; step < 40 && !(await page.locator('.roll.move').isVisible()); step++) {
    expect(await roll.innerText()).not.toContain(uk.button.next);
    await page.clock.runFor(500);
  }
  await expect(roll).toHaveText(/Кинути кубики/);
});

test('«Я тут» takes the seat back', async ({ page }) => {
  const { say, heard } = await room(page, snapshot(game({ turn: 1 })), table(null, { 0: AWAY }));
  await page.getByRole('button', { name: uk.friends.imHere }).click();
  await expect.poll(() => heard.at(-1)).toEqual({ type: 'back' });
  say(table([1, 45]));
  await expect(page.locator('.bar')).toHaveCount(0);
  await expect(page.locator('.roll')).toContainText('0:45');
});

test('nobody is invited to throw the dice before they have taken their seat back', async ({ page }) => {
  const { say } = await room(page, snapshot(game()), table([0, 45]));
  const hint = page.locator('.over-hint');
  await expect(hint).toBeVisible();
  say(table(null, { 0: AWAY }));
  await expect(page.locator('.bar')).toContainText(uk.friends.standIn);
  await expect(hint).toBeHidden();
  say(table([0, 45]));
  await expect(hint).toBeVisible();
});

test('a bankrupt friend watches on and is asked nothing', async ({ page }) => {
  await page.clock.install();
  const { say } = await room(page, snapshot(game({ deeds: {} }, { cash: 100_000 })), table([0, 45]));
  say(
    events(
      1,
      { type: 'rentPaid', seat: 0, to: 1, space: 39, amount: 100_000 },
      { type: 'wentBankrupt', seat: 0, creditor: 1, place: 4 },
      { type: 'turnStarted', seat: 1, round: 7 },
    ),
    table(null),
  );
  const watch = page.getByRole('button', { name: uk.sale.watch });
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(watch).toBeVisible({ timeout: 1 });
  }).toPass();
  await watch.click();
  await page.clock.runFor(1000);
  await expect(page.locator('.roll')).toHaveText(`Ходить ${NAMES[1]}`);
  await expect(page.locator('li[data-seat="0"]')).toContainText(uk.standings.bankrupt);
  say(events(4, { type: 'rolled', seat: 1, dice: [1, 2] }, { type: 'turnStarted', seat: 2, round: 7 }));
  say(events(6, { type: 'rolled', seat: 2, dice: [1, 2] }, { type: 'turnStarted', seat: 1, round: 8 }));
  await page.clock.runFor(8000);
  await expect(page.locator('.round')).toHaveText(uk.head.round(8, 20));
});

test('after a game with friends the new one gathers a table', async ({ page }) => {
  let asked: unknown;
  await page.route('**/api/games', async (route) => {
    asked = route.request().postDataJSON();
    await route.fulfill({ status: 500, json: { error: { code: 'internal', message: '' } } });
  });
  const standings = ([0, 1, 2, 3] as const).map((seat) => ({
    seat,
    place: (seat + 1) as 1 | 2 | 3 | 4,
    netWorth: 0,
    cash: 0,
  }));
  const result = { reason: 'round_limit' as const, winner: 0 as const, standings };
  await room(page, snapshot(game({ status: 'finished', round: 20, result })), table(null));
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: uk.result.again.short }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(asked).toEqual({ name: NAMES[0], piece: 'varenyk', mode: 'short', friends: true });
});
