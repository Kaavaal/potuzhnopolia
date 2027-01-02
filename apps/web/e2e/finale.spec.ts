// The end of a game in a real browser (design-spec.md section 12, AC-16, AC-17, AC-49): every ending at every size, the
// ways past the podium, the picture to keep. On the still board where the 3D one proves nothing.
import { readFile } from 'node:fs/promises';
import { createGame, evolve, type GameEvent, type GameState, standings } from '@game/rules';
import { expect, type Locator, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/scene.js';
import { SEAT_COLORS } from '../src/scene/index.js';
import { ENDS as AUCTIONS, GAME, open, still } from './auctions.js';
import { AIR, asksChromium, TAB } from './engine.js';
import { ENDS, type End, end as ending, finished, type Kind, moving, NAMES } from './finales.js';

test.describe.configure({ mode: 'parallel' });
test.use({ actionTimeout: 5000 });

declare const dev: typeof Dev;

const SIZES = [
  [1440, 900],
  [868, 1070],
  [844, 390],
  [390, 844],
] as const;

const title = (page: Page) => page.locator('#result-title');
const skip = (page: Page) => page.getByRole('button', { name: 'Пропустити фінал' });
// Several boards load at once.
const ready = async (page: Page) => {
  await expect(page.locator('.stage.ready')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.over-labels')).toBeVisible({ timeout: 20_000 });
};
const last = (room: Awaited<ReturnType<typeof open>>, end: End) => room.after([end.last]);

// What is cut, out of the screen, over something else or too small for a finger, in words: at the top of the window, then
// at its end. A name in the list may end with dots.
const faults = (page: Page, phone: boolean) =>
  page.evaluate(
    async ([phone, air]) => {
      const found: string[] = [];
      const dialog = document.querySelector('dialog') as HTMLElement;
      await Promise.all(dialog.getAnimations().map((one) => one.finished));
      const whole = dialog.getBoundingClientRect();
      const foot = dialog.querySelector('footer') as HTMLElement;
      const over = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > air;
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 0.5 && a.top >= b.top - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5;
      const screen = new DOMRect(0, 0, innerWidth, innerHeight);
      if (!inside(whole, screen)) found.push('the window leaves the screen');
      if (dialog.scrollWidth > dialog.clientWidth) found.push('the window scrolls sideways');
      for (const part of document.querySelectorAll('.still-party li > *')) {
        const box = part.getBoundingClientRect();
        if (over(box, whole)) found.push('the window lies over the podium');
        if (!inside(box, screen)) found.push('the podium leaves the screen');
      }

      // Every piece of text where its letters are.
      const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
      const nodes: { text: string; node: Node; parent: HTMLElement }[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim();
        const parent = node.parentElement as HTMLElement;
        if (text && !parent.closest('.sr')) nodes.push({ text, node, parent });
      }
      const boxOf = (node: Node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect();
      };
      for (const { text, node, parent } of nodes) {
        if (parent.matches('.who')) {
          if (parent.clientWidth < 90) found.push(`no room for a name: ${parent.clientWidth}`);
          continue;
        }
        const box = boxOf(node);
        if (box.left < whole.left || box.right > whole.right) found.push(`out of the window: ${text}`);
        if (getComputedStyle(parent).display !== 'inline' && parent.scrollWidth > parent.clientWidth + 1) {
          found.push(`cut: ${text}`);
        }
      }
      const boxes = nodes.filter(({ parent }) => !parent.matches('.who') && !foot.contains(parent));
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          if (over(boxOf(a.node), boxOf(b.node))) found.push(`${a.text} on ${b.text}`);
      });

      // The buttons are in sight all the time, and the last words come out from behind them.
      const buttons = (when: string) => {
        for (const button of dialog.querySelectorAll('button')) {
          const box = button.getBoundingClientRect();
          const name = button.textContent?.trim() || button.ariaLabel;
          if (!inside(box, whole)) found.push(`${when}: out of sight: ${name}`);
          if (!button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))) {
            found.push(`${when}: covered: ${name}`);
          }
          if (phone && (box.width < 43.5 || box.height < 43.5)) found.push(`small: ${name} ${box.width}x${box.height}`);
        }
      };
      buttons('at the top');
      dialog.scrollTop = dialog.scrollHeight;
      buttons('at the end');
      const end = foot.getBoundingClientRect().top;
      for (const { text, node } of boxes) if (boxOf(node).bottom > end + 8) found.push(`behind the buttons: ${text}`);
      dialog.scrollTop = 0;
      return found;
    },
    [phone, AIR] as const,
  );

const [ME, W, ZH, SH] = NAMES;
// What each ending says (AC-16, AC-17): the title, the line of the winner, the person's own line, the places, the facts.
const SAID: Record<
  Kind,
  { title: string; bot?: boolean; line: string | null; order: [place: number, name?: string][]; facts: number }
> = {
  wins: {
    title: `${ME}, місто ваше!`,
    line: 'Попереду на 63,01 млн ₴. Сусіди плескають стоячи.',
    order: [
      [1, ME],
      [2, W],
      [3, ZH],
      [4, SH],
    ],
    facts: 4,
  },
  'bot-wins': {
    title: `Перемагає ${W}`,
    bot: true,
    line: 'Ви другі, бракувало 57,81 млн ₴. Гарно зіграли, реванш чекає.',
    order: [
      [1, W],
      [2, ME],
      [3, ZH],
      [4, SH],
    ],
    facts: 4,
  },
  bankrupt: {
    title: `Перемагає ${W}`,
    line: 'Ви збанкрутували',
    order: [
      [1, W],
      [2, ZH],
      [3, SH],
      [4, ME],
    ],
    facts: 4,
  },
  'last-standing': {
    title: `${ME}, місто ваше!`,
    line: 'Попереду на 309,15 млн ₴. Сусіди плескають стоячи.',
    order: [
      [1, ME],
      [2, W],
      [3, ZH],
      [4, SH],
    ],
    facts: 4,
  },
  draw: {
    title: `Нічия! Місто ділять ${ME} і ${W}`,
    line: 'Рівно до гривні. Таке ще треба зуміти.',
    order: [
      [1, ME],
      [1, W],
      [3, ZH],
      [4, SH],
    ],
    facts: 4,
  },
  viewer: {
    title: `Перемагає ${W}`,
    bot: true,
    line: null,
    order: [
      [1, W],
      [2, ME],
      [3, ZH],
      [4, SH],
    ],
    facts: 3,
  },
  late: {
    title: `${ME}, місто ваше!`,
    line: 'Попереду на 63,01 млн ₴. Сусіди плескають стоячи.',
    order: [
      [1, ME],
      [2, W],
      [3, ZH],
      [4, SH],
    ],
    facts: 1,
  },
};

for (const [width, height] of SIZES) {
  const phone = Math.min(width, height) < 500;
  for (const [kind, end] of Object.entries(ENDS) as [Kind, End][]) {
    test(`${kind} at ${width}x${height}`, async ({ page }) => {
      const said = SAID[kind];
      await page.setViewportSize({ width, height });
      await still(page);
      const room = await open(page, end);
      last(room, end);
      // Reduced motion: the still podium passes by itself and stays beside the result.
      await expect(skip(page)).toBeVisible();
      await expect(page.locator('.players')).toBeHidden();
      await expect(title(page)).toHaveText(said.title);
      await expect(skip(page)).toHaveCount(0);
      await expect(page.locator('.still-party i')).toHaveText(
        // The second stands at the left of the first.
        [1, 0, 2].map((at) => String(said.order[at]?.[0])),
      );
      await expect(page.locator('.said')).toHaveCount(said.bot ? 1 : 0);
      if (said.line) await expect(page.locator('dialog .line')).toHaveText(said.line);
      else await expect(page.locator('dialog .line')).toHaveCount(0);
      await expect(page.locator('dialog li .who')).toHaveText(said.order.map(([place, name]) => `${place}. ${name}`));
      await expect(page.locator('dialog dt')).toHaveCount(said.facts);
      await expect(page.locator('dialog .primary')).toBeFocused();
      await expect.poll(() => faults(page, phone)).toEqual([]);
    });
  }

  test(`«Пропустити» is in sight alone at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await still(page);
    await page.clock.install();
    const room = await open(page, ENDS.wins);
    last(room, ENDS.wins);
    await expect(skip(page)).toBeFocused();
    await expect(page.getByRole('button')).toHaveCount(1);
    const plate = page.locator('.skip .plate');
    await expect(plate).toBeInViewport({ ratio: 1 });
    expect((await plate.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(title(page)).toHaveCount(0);
  });
}

// The room gives a new game to who asks for one.
async function newGame(page: Page) {
  const next = '11111111-1111-4111-8111-111111111111';
  const state = createGame({
    mode: 'long',
    deal: null,
    seats: ENDS.wins.state.seats.map(({ kind, bot, name, piece }) =>
      kind === 'bot' ? { kind, bot: bot ?? 'steady', name, piece } : { kind, name, piece },
    ) as Parameters<typeof createGame>[0]['seats'],
  });
  await page.route('**/api/games', (route) =>
    route.fulfill({ status: 201, json: { gameId: next, seat: 0, playerToken: 'token' } }),
  );
  await page.routeWebSocket(new RegExp(`${next}/socket$`), (ws) =>
    ws.onMessage((text) => {
      if (!String(text).includes('"hello"')) return;
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: 0, state, recent: [] }));
      const seats = state.seats.map(() => ({ online: true, away: false }));
      ws.send(JSON.stringify({ type: 'table', seats, deadline: null }));
    }),
  );
  return next;
}

test.describe('on the board in 3D', () => {
  moving();
  // Null: the podium is seen to its end.
  for (const [moment, past] of [
    [600, 'press'],
    [2200, 'key'],
    [4200, 'press'],
    [null, 'nothing'],
  ] as const) {
    test(`the next game starts clean after the finale: ${past}, ${moment ?? 'to its end'}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error.stack)));
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      const room = await open(page, ENDS.wins);
      const next = await newGame(page);
      await ready(page);
      last(room, ENDS.wins);
      await expect(skip(page)).toBeVisible();
      await expect(page.locator('.over-labels')).toBeHidden();
      if (moment !== null) {
        await page.waitForTimeout(moment);
        await expect(title(page)).toHaveCount(0);
        if (past === 'press') await page.mouse.click(200, 300);
        else await page.keyboard.press('x');
        await expect(title(page)).toBeVisible({ timeout: 1000 });
      } else await expect(title(page)).toBeVisible({ timeout: 9500 });
      await expect(page.locator('body.finale')).toHaveCount(1);
      await page.waitForTimeout(500);
      await page.locator('dialog .primary').click();
      await expect(page).toHaveURL(`/g/${next}`, { timeout: 20_000 });
      await ready(page);
      // The next game begins with its flight.
      await page.getByRole('button', { name: 'Пропустити політ над країною' }).click();
      await expect(page.locator('.roll.move')).toBeEnabled();
      await expect(page.locator('body.finale, .table.finale, dialog, .skip')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }

  test('a closed result gives the table back, with the same view of the board', async ({ page }) => {
    const room = await open(page, ENDS.wins);
    await ready(page);
    const label = page.locator('.lab[data-space="24"]');
    await expect(page.locator('.over-labels')).toBeVisible();
    await page.waitForTimeout(800);
    const before = await label.boundingBox();
    last(room, ENDS.wins);
    await page.keyboard.press('Shift');
    await page.waitForTimeout(600);
    await expect(title(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(title(page)).toBeVisible();
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await expect(page.locator('.players')).toBeVisible();
    await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');
    await expect(page.locator('.over-labels')).toBeVisible();
    await expect
      .poll(async () => {
        const now = await label.boundingBox();
        return now && before ? Math.hypot(now.x - before.x, now.y - before.y) : 999;
      })
      .toBeLessThan(3);
  });

  const cameraButtons = (page: Page) => page.getByRole('group', { name: 'Відстань камери', includeHidden: true });

  test('a closed result gives back the chosen view, its buttons and the time of day', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ camera: 'far', light: 'day' })));
    const room = await open(page, ENDS.wins);
    await ready(page);
    await expect(cameraButtons(page)).toBeVisible();
    const corners = () =>
      page.evaluate(() =>
        [0, 10, 20, 30].flatMap((space) => {
          const label = document.querySelector(`.lab[data-space="${space}"]`) as HTMLElement;
          const { e, f } = new DOMMatrix(label.style.transform);
          return [e, f];
        }),
      );
    // How light the land is at the left edge of the window, 0 to 255: nothing else lies there.
    const light = async () => {
      const shot = await page.screenshot({ clip: { x: 0, y: 300, width: 150, height: 300 } });
      return page.evaluate(
        async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: 150, height: 300 });
          const x = canvas.getContext('2d') as CanvasRenderingContext2D;
          x.drawImage(image, 0, 0);
          const { data } = x.getImageData(0, 0, 150, 300);
          return data.reduce((sum, value, k) => (k % 4 === 3 ? sum : sum + value), 0) / (150 * 300 * 3);
        },
        `data:image/png;base64,${shot.toString('base64')}`,
      );
    };
    await page.waitForTimeout(800);
    const [stood, lit] = [await corners(), await light()];
    last(room, ENDS.wins);
    await expect(skip(page)).toBeVisible();
    await expect(cameraButtons(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await expect(title(page)).toBeVisible();
    await expect(cameraButtons(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await expect(cameraButtons(page)).toBeVisible();
    await expect
      .poll(async () => Math.hypot(...(await corners()).map((value, k) => value - (stood[k] as number))))
      .toBeLessThan(3);
    await expect.poll(async () => Math.abs((await light()) - lit)).toBeLessThan(5);
  });

  test('a camera button held when the finale comes is let go', async ({ page }) => {
    const room = await open(page, ENDS.wins);
    await ready(page);
    const nearer = page.getByRole('button', { name: 'Наблизити' });
    await nearer.hover();
    await page.mouse.down();
    last(room, ENDS.wins);
    await expect(cameraButtons(page)).toHaveCount(0);
    await page.waitForTimeout(2500);
    await page.mouse.up();
    await page.keyboard.press('Enter');
    await expect(title(page)).toBeVisible();
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    // Held on, it would be as near as it can.
    await expect(nearer).toHaveAttribute('aria-disabled', 'false');
  });

  test('the line of the town does not stand over the podium', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const room = await open(page, ENDS.wins);
    await ready(page);
    await page.waitForTimeout(800);
    // The fountain.
    await page.mouse.click(1097, 396);
    const line = page.locator('.over-town');
    await expect(line).toHaveText(/Плюсь|Бульк|Вода/);
    await expect(line).toBeVisible();
    last(room, ENDS.wins);
    await expect(page.locator('body.finale')).toHaveCount(1);
    expect(await line.isVisible()).toBe(false);
  });

  test('ten finales one after another leave nothing in the scene', async ({ page }) => {
    test.skip(...asksChromium);
    test.setTimeout(60_000);
    await page.goto('/dev/scene.html');
    await page.waitForSelector('body[data-ready]', { timeout: 20_000 });
    const cdp = await page.context().newCDPSession(page);
    const left = async () => {
      const { geometries, textures } = (await page.evaluate(() => dev.scene?.stats())) ?? {};
      const counts: unknown[] = [textures, await page.locator('#stage *').count()];
      for (const expression of ['window', 'document', "document.querySelector('#stage canvas')"]) {
        const { result } = await cdp.send('Runtime.evaluate', { expression });
        const found = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId as string });
        counts.push(found.listeners.length);
      }
      return { counts, geometries: Number(geometries) };
    };
    const finale = () =>
      page.evaluate(async () => {
        const party = dev.scene?.party;
        void party?.start([0, 1, 2, 3], [1, 2, 3, 4]);
        await new Promise((seen) => setTimeout(seen, 250));
        party?.skip();
        party?.fire();
        await new Promise((seen) => setTimeout(seen, 250));
        party?.stop();
        await new Promise((seen) => setTimeout(seen, 100));
      });
    await finale();
    const first = await left();
    for (let time = 0; time < 9; time++) await finale();
    const last = await left();
    expect(last.counts).toEqual(first.counts);
    // The town makes a thing of its own now and then, a finale that leaks makes nine.
    expect(last.geometries - first.geometries).toBeLessThan(9);
  });

  test('a tab hidden during the finale has the result when it is seen again', async ({ page }) => {
    const room = await open(page, ENDS.wins);
    await ready(page);
    last(room, ENDS.wins);
    await expect(skip(page)).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(title(page)).toBeVisible({ timeout: 1000 });
  });

  test('a context lost during the finale leaves the flat podium and the result', async ({ page }) => {
    const room = await open(page, ENDS.wins);
    await ready(page);
    last(room, ENDS.wins);
    await expect(skip(page)).toBeVisible();
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas');
      canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    await expect(page.locator('.still-party i')).toHaveText(['2', '1', '3']);
    await expect(title(page)).toBeVisible();
    expect(await faults(page, false)).toEqual([]);
  });
});

test('a game opened after its end shows the result at once, and no podium', async ({ page }) => {
  await still(page);
  await open(page, finished(ENDS.wins));
  await expect(title(page)).toHaveText(SAID.wins.title);
  await expect(page.locator('.still-party, .skip, body.finale')).toHaveCount(0);
  // It came with the whole of this short game.
  await expect(page.locator('dialog dt')).toHaveCount(4);
});

test('the result by keyboard alone: every button in its turn, nothing under them, Esc', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await still(page);
  const room = await open(page, ENDS['bot-wins']);
  last(room, ENDS['bot-wins']);
  await expect(page.locator('dialog .primary')).toBeFocused();
  const names: string[] = [];
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press(TAB);
    names.push(await page.evaluate(() => document.activeElement?.textContent?.trim() || ''));
  }
  expect(names.slice(0, 2)).toEqual(['Швидка гра, 20 кіл', 'Зберегти картку']);
  // The arrows reach the facts below the edge, from any button: after the last one Tab may have left the page.
  const dialog = page.locator('dialog');
  await dialog.locator('.primary').focus();
  // WebKit drops the arrows that come faster than it scrolls.
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    expect(await dialog.evaluate((node) => node.scrollTop)).toBeGreaterThan(50);
  }).toPass({ intervals: [100], timeout: 5000 });
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.locator('.roll')).toHaveText('Зіграти ще раз');
});

test('the next game asked for with the first Enter leaves the focus beside its button', async ({ page }) => {
  await still(page);
  await open(page, finished(ENDS.wins));
  // The room is slow to answer.
  await page.route('**/api/games', () => {});
  const again = page.locator('dialog .primary');
  const save = page.getByRole('button', { name: 'Зберегти картку' });
  await expect(again).toBeFocused();
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(again).toBeDisabled();
  await expect(save).toBeFocused();
});

test.describe('on the still board, with its motion', () => {
  moving();
  const choose = (page: Page, chosen: object) =>
    page.addInitScript((text) => localStorage.setItem('settings', text), JSON.stringify(chosen));
  const podium = (page: Page) => page.locator('.skip, .still-party, body.finale');
  const next = (page: Page) => page.getByRole('button', { name: 'Далі', exact: true });
  // These events, and the end of the game right after them.
  const ending = (from: GameState, events: GameEvent[]): GameEvent[] => {
    const list = standings(events.reduce(evolve, from));
    return [...events, { type: 'gameFinished', reason: 'round_limit', winner: list[0]?.seat ?? 0, standings: list }];
  };

  for (const [how, twice] of [
    ['a double click beside the window', (page: Page) => page.mouse.dblclick(200, 300)],
    [
      'Esc twice',
      async (page: Page) => {
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      },
    ],
  ] as const) {
    test(`${how} goes past the podium and leaves the result open`, async ({ page }) => {
      await still(page);
      const room = await open(page, ENDS.wins);
      last(room, ENDS.wins);
      await expect(skip(page)).toBeVisible();
      await page.waitForTimeout(500);
      await expect(title(page)).toHaveCount(0);
      await twice(page);
      await expect(title(page)).toBeVisible({ timeout: 1000 });
      await page.waitForTimeout(500);
      await expect(title(page)).toBeVisible();
      await expect(page.locator('body.finale')).toHaveCount(1);
      // The same press a moment later closes it.
      if (how === 'Esc twice') await page.keyboard.press('Escape');
      else await page.mouse.click(200, 300);
      await expect(title(page)).toHaveCount(0);
    });
  }

  // On a phone both lie where the finger that passes the podium is.
  for (const name of ['Зберегти картку', 'Поділитися']) {
    test(`a double press past the podium does not press «${name}»`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await still(page);
      await page.addInitScript(() => {
        Object.assign(navigator, {
          canShare: () => true,
          share: async () => Object.assign(window, { shared: true }),
        });
      });
      let files = 0;
      page.on('download', () => files++);
      const room = await open(page, ENDS.wins);
      const parade = async () => {
        last(room, ENDS.wins);
        await expect(skip(page)).toBeVisible();
        await page.waitForTimeout(500);
        await expect(title(page)).toHaveCount(0);
      };
      const middle = async (part: Locator) => {
        const box = await part.boundingBox();
        if (!box) throw new Error('not there');
        return [box.x + box.width / 2, box.y + box.height / 2] as const;
      };
      const button = page.getByRole('button', { name });
      await parade();
      const plate = await middle(page.locator('.skip .plate'));
      await skip(page).click();
      await expect(title(page)).toBeVisible();
      await page.locator('dialog').evaluate((node) => Promise.all(node.getAnimations().map((one) => one.finished)));
      const at = name === 'Поділитися' ? await middle(button) : plate;
      expect(await button.evaluate((node, [x, y]) => node.contains(document.elementFromPoint(x, y)), at)).toBe(true);

      await page.reload();
      await page.locator('.players').waitFor();
      await parade();
      await page.mouse.dblclick(...at);
      await expect(title(page)).toBeVisible({ timeout: 1000 });
      await page.waitForTimeout(1000);
      await expect(page.locator('.keep button').first()).toHaveText('Зберегти картку');
      expect(files).toBe(0);
      expect(await page.evaluate(() => 'shared' in window)).toBe(false);
    });
  }

  test('with «Чекати на мене» the finale waits for «Далі»', async ({ page }) => {
    await choose(page, { speed: 1, wait: true });
    await still(page);
    const room = await open(page, ENDS.wins);
    last(room, ENDS.wins);
    await expect(next(page)).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(next(page)).toBeVisible();
    await expect(podium(page)).toHaveCount(0);
    await expect(title(page)).toHaveCount(0);
    await next(page).click();
    await expect(skip(page)).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    await expect(title(page)).toBeVisible({ timeout: 9500 });
  });

  test('at «Миттєво» the podium stands, and a message of the room does not end it', async ({ page }) => {
    await choose(page, { speed: 3, wait: false });
    await still(page);
    const room = await open(page, ENDS.wins);
    last(room, ENDS.wins);
    await expect(skip(page)).toBeVisible();
    await page.waitForTimeout(500);
    room.tell();
    await page.waitForTimeout(300);
    await expect(title(page)).toHaveCount(0);
    await skip(page).click();
    await expect(title(page)).toBeVisible({ timeout: 1000 });
  });

  for (const wait of [false, true]) {
    test(`the toast of an auction is not over the finale${wait ? ', with «Чекати на мене»' : ''}`, async ({ page }) => {
      await choose(page, { speed: 2, wait });
      await still(page);
      const { from, events, said } = AUCTIONS['won-by-bot'] as (typeof AUCTIONS)[string];
      const room = await open(page, { state: from });
      room.after(ending(from, events));
      // Told in the window of the auction, and over the board while playback waits.
      await expect(page.locator(wait ? '.over-toast' : '.card')).toContainText(said);
      if (wait) {
        await expect(next(page)).toBeVisible();
        await expect(page.locator('.over-toast')).toBeVisible();
        await page.waitForTimeout(500);
        await next(page).click();
      }
      const told = page.locator('.over-toast, .card').filter({ visible: true });
      await expect(skip(page)).toBeVisible();
      expect(await told.count()).toBe(0);
      await page.waitForTimeout(500);
      await skip(page).click();
      await expect(title(page)).toBeVisible();
      expect(await told.count()).toBe(0);
    });
  }

  // The last turn is the person's, who has less than the rent.
  const poor = (cash: number): GameState => ({
    ...ENDS.wins.state,
    turn: 0,
    seats: ENDS.wins.state.seats.map((seat) => (seat.id === 0 ? { ...seat, cash } : seat)),
  });
  const rent = (amount: number): GameEvent => ({ type: 'rentPaid', seat: 0, to: 1, space: 24, amount });
  const sale = (page: Page) => page.locator('#sale-title');

  test('the window of a forced sale comes after the podium and before the result', async ({ page }) => {
    await still(page);
    const from = poor(500_000);
    const room = await open(page, { state: from });
    room.after(ending(from, [{ type: 'deedSold', seat: 0, space: 11, amount: 1_000_000 }, rent(1_200_000)]));
    await expect(skip(page)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('dialog')).toHaveCount(0);
    await page.waitForTimeout(500);
    await skip(page).click();
    await expect(sale(page)).toBeVisible();
    await expect(skip(page)).toHaveCount(0);
    await expect(title(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Зрозуміло' }).click();
    await expect(title(page)).toBeVisible();
    await expect(sale(page)).toHaveCount(0);
  });

  test('the window of a bankruptcy comes before the podium', async ({ page }) => {
    await still(page);
    const from = { ...poor(500_000), deeds: {} };
    const room = await open(page, { state: from });
    room.after(ending(from, [rent(500_000), { type: 'wentBankrupt', seat: 0, creditor: 1, place: 4 }]));
    await expect(sale(page)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await expect(podium(page)).toHaveCount(0);
    await page.locator('dialog .primary').click();
    await expect(skip(page)).toBeVisible();
    await expect(sale(page)).toHaveCount(0);
    await expect(title(page)).toBeVisible({ timeout: 9500 });
  });
});

test.describe('the picture', () => {
  for (const [kind, size] of [
    ['bot-wins', [1440, 900]],
    ['draw', [390, 844]],
  ] as const) {
    test(`is a real file of 1080x1350, and nothing is sent: ${kind}`, async ({ page }, info) => {
      await page.setViewportSize({ width: size[0], height: size[1] });
      await still(page);
      await open(page, finished(ENDS[kind]));
      await page.waitForTimeout(500);
      const asked: string[] = [];
      page.on('request', (request) => asked.push(`${request.method()} ${request.url()}`));
      // Everything the picture says, as it is drawn.
      await page.evaluate(() => {
        const { fillText } = CanvasRenderingContext2D.prototype;
        const words: string[] = [];
        Object.assign(window, { words });
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
          const { width } = this.measureText(text);
          const left = this.textAlign === 'center' ? x - width / 2 : x;
          if (left < 20 || left + width > 1060) words.push(`OUT ${text}`);
          words.push(text);
          fillText.call(this, text, x, y);
        };
      });
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Зберегти картку' }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe('potuzhnopoliya.png');
      const path = info.outputPath('picture.png');
      await file.saveAs(path);
      const bytes = await readFile(path);
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350]);
      await expect(page.getByRole('status').filter({ hasText: 'Збережено' })).toHaveCount(1);

      const words = await page.evaluate(() => (window as unknown as { words: string[] }).words);
      expect(words).toContain(ME);
      expect(words.filter((text) => text.startsWith('OUT'))).toEqual([]);
      const all = words.join(' ');
      expect(all).not.toMatch(/(?<!\p{L})(ви|ваш|ваше|вас)(?!\p{L})/iu);
      expect(all).not.toMatch(/http|localhost|\/g\/|token/i);
      expect(all).not.toContain(GAME);
      // Only its own pictures and fonts, and the blob of the file.
      expect(asked.filter((one) => !/^GET (blob:|http:\/\/localhost:\d+\/(img|fonts)\/)/.test(one))).toEqual([]);
    });
  }

  test('says so when it cannot be made, and can be asked for again', async ({ page }) => {
    await still(page);
    await open(page, finished(ENDS.wins));
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const { toBlob } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.toBlob = (done) => {
        HTMLCanvasElement.prototype.toBlob = toBlob;
        done(null);
      };
    });
    const button = page.locator('.keep button').first();
    await button.click();
    await expect(button).toHaveText('Не вийшло');
    // Chromium makes the file when it has nothing else to do: on a busy machine it took 7 seconds.
    const download = page.waitForEvent('download', { timeout: 30_000 });
    await button.click();
    await download;
  });

  test('is shared as a file where the browser can, and the button is not there where it cannot', async ({ page }) => {
    await still(page);
    await page.addInitScript(() => {
      Object.assign(navigator, {
        canShare: ({ files }: ShareData) => files?.[0]?.type === 'image/png',
        share: async (data: ShareData) => Object.assign(window, { shared: { ...data, files: data.files?.length } }),
      });
    });
    await open(page, finished(ENDS.wins));
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Поділитися' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared?: object }).shared))
      .toEqual({ files: 1, title: 'Потужнополія' });

    await page.addInitScript(() => Object.assign(navigator, { canShare: () => false }));
    await page.reload();
    await expect(title(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Поділитися' })).toHaveCount(0);
  });
});

// Which seat's colour most of the stand under a piece has: the lower part of the piece's picture of 300x330, which lies
// at `box` of the picture at `src`. On the picture to keep it is above the step, which has the colour by itself.
const standOf = (page: Page, src: string, box: readonly [number, number, number, number]) =>
  page.evaluate(
    async ({ src, box: [left, top, width, height], colors }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 330 });
      const x = canvas.getContext('2d') as CanvasRenderingContext2D;
      x.drawImage(image, left, top, width, height, 0, 0, 300, 330);
      const { data } = x.getImageData(40, 270, 220, 38);
      const counts = colors.map((color) => {
        const rgb = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
        let near = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] === 255 && Math.hypot(...rgb.map((value, k) => value - (data[i + k] as number))) < 60) near++;
        }
        return near;
      });
      const most = Math.max(...counts);
      return most > 500 ? counts.indexOf(most) : null;
    },
    { src, box, colors: SEAT_COLORS },
  );

for (const seat of [1, 2, 3] as const) {
  test(`the piece of seat ${seat + 1} has its colour in the result and on the picture to keep`, async ({ page }) => {
    const cash: [number, number, number, number] = [1_000_000, 1_000_000, 1_000_000, 1_000_000];
    cash[seat] = 900_000_000;
    const loaded = new Set<string>();
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      // the icon of the tab is asked for by itself
      if (pathname.startsWith('/img/piece-') && pathname !== '/img/piece-varenyk.webp') loaded.add(pathname);
    });
    await still(page);
    await open(page, finished(ending({ cash, deeds: {} }, null)));
    const picture = page.locator('dialog .large img');
    const src = (await picture.getAttribute('src')) as string;
    expect(await standOf(page, src, [0, 0, 300, 330])).toBe(seat);

    await page.waitForTimeout(500); // a button that has just appeared takes no press
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Зберегти картку' }).click();
    const bytes = await readFile(await (await download).path());
    // Where finale/picture.ts puts the piece.
    const saved = `data:image/png;base64,${bytes.toString('base64')}`;
    expect(await standOf(page, saved, [335, 196, 410, 451])).toBe(seat);
    // No other seat's picture, and no other piece's, is asked for.
    expect([...loaded]).toEqual([src]);
  });
}
