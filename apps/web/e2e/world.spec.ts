// The camera, the flight, the settings of the look, the town and the scene that rests (design-spec.md sections 4 and 5;
// AC-29, AC-30, AC-55).
import { BOARD, type GameState } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import type { dev as Dev } from '../dev/over.js';
import type { Scene } from '../src/scene/index.js';
import { engine } from './engine.js';
import { faults } from './faults.js';
import { moment, showing } from './windows.helpers.js';
import { covered, words } from './words.js';

declare const dev: typeof Dev;
// What the look has for checks.
type Look = Omit<Scene, 'camera'> & {
  limits(): { az: number; zoom: [number, number]; usual: number };
  aim(az: number, zoom: number): void;
  camera(): { az: number; tx: number; tz: number; r: number; zoom: number };
  town: { things(): { id: string; x: number; y: number }[] };
  world: { rareEvery(gap: [number, number]): void; frame(dt: number, calm: boolean): void };
  post: { look: { uVig: { value: number } } };
};
declare const opened: { scene: Look; view: { shown: GameState | null; yourSeat: number } };

test.describe.configure({ mode: 'parallel' });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const home = (page: Page) => button(page, 'Звичний вигляд');
const flight = (page: Page) => button(page, 'Пропустити політ над країною');
const camera = (page: Page) =>
  page.evaluate(() => {
    const { az, tx, tz, zoom } = opened.scene.camera();
    // The way back may leave the last bit of a turn.
    return { az: Math.round(az * 1e9) / 1e9 + 0, tx, tz, zoom };
  });

// The recorded game; from its second batch on it is the person's throw.
async function recorded(page: Page, size = DESKTOP, batch = 1) {
  await page.setViewportSize(size);
  await page.goto(`/?recorded=${batch}`);
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
}
async function openSettings(page: Page) {
  await page.keyboard.press('m');
  await page.getByRole('menuitem', { name: /Налаштування/ }).click();
  return page.getByRole('dialog', { name: 'Налаштування' });
}

for (const [width, height] of [
  [390, 844],
  [868, 1070],
  [1440, 900],
  [2560, 1400],
] as const) {
  test(`from one building to the whole land every space has its name and price at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/dev/over.html');
    await page.waitForSelector('body[data-ready]');
    await page.evaluate(() => document.fonts.ready);
    const { az, zoom, usual } = await page.evaluate(() => (dev.scene as unknown as Look).limits());
    const [far, near] = [zoom[0] * usual, zoom[1] * usual];
    const named = (await words(page)).length;
    // The names, the sums of the 28 places, of the two fees and of the start.
    expect(named).toBe(40 + 28 + 2 + 1);
    const wrong: string[] = [];
    for (let step = 0; step <= 8; step++) {
      const at = far * (near / far) ** (step / 8);
      // Near by it turns a little, from afar all the way round.
      const most = at >= 1 ? az : az + ((1 - at) / (1 - far)) * (Math.PI - az);
      for (const share of [0, 0.25, 0.5, 0.75, 1, -0.5]) {
        await page.evaluate(([az, zoom]) => (dev.scene as unknown as Look).aim(az, zoom), [
          most * share,
          at / usual,
        ] as const);
        const where = `zoom ${at.toFixed(2)}, turned ${(most * share).toFixed(2)}`;
        const seen = await page.evaluate(
          () =>
            [...document.querySelectorAll('.over-labels :is(b, .tag:not(.none))')].filter((word) =>
              word.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
            ).length,
        );
        if (seen !== named) wrong.push(`${where}: ${seen} of ${named}`);
        for (const pair of await covered(page)) wrong.push(`${where}: ${pair}`);
      }
    }
    expect(wrong).toEqual([]);
  });
}

test('on a desktop the sums on the board have their whole ₴', async ({ page }) => {
  await recorded(page);
  // As large as the number beside it: smaller, down to a dot, is for a board with no room. The sums of the 28 places,
  // of the two fees and of the start.
  await expect
    .poll(() =>
      page.locator('.over-labels .cur').evaluateAll((all) =>
        all.map((cur) => {
          const size = (of: Element) => Number.parseFloat(getComputedStyle(of).fontSize);
          return Number((size(cur) / size(cur.parentElement as Element)).toFixed(2));
        }),
      ),
    )
    .toEqual(Array(28 + 2 + 1).fill(1));
});

test('the mouse moves the camera: wheel, buttons, both drags and Space, and the way back', async ({ page }) => {
  await recorded(page);
  const start = await camera(page);
  await expect(home(page)).toHaveCount(0);

  await page.mouse.move(900, 400);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(1.2);
  await home(page).click();
  expect(await camera(page)).toEqual(start);
  await expect(home(page)).toHaveCount(0);

  // One step at once, then on while it is held.
  const nearer = (await button(page, 'Наблизити').boundingBox()) as { x: number; y: number };
  await page.mouse.move(nearer.x + 20, nearer.y + 20);
  await page.mouse.down();
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(1.5);
  await page.mouse.up();
  const { zoom } = await camera(page);
  await page.waitForTimeout(300);
  expect((await camera(page)).zoom).toBeCloseTo(zoom, 1);

  const drag = async (options?: { button: 'right' }, held?: string) => {
    await page.mouse.move(700, 250);
    await page.mouse.down(options);
    if (held) await page.keyboard.down(held);
    await page.mouse.move(760, 290, { steps: 3 });
    await page.mouse.up(options);
    return camera(page);
  };
  const before = await camera(page);
  const turned = await drag();
  expect(turned.az).not.toBeCloseTo(before.az, 2);
  const moved = await drag({ button: 'right' });
  expect(moved.az).toBe(turned.az);
  // Firefox joins the last moves of a mouse into one, and the camera goes a little less.
  const least = engine === 'firefox' ? 0.1 : 0.2;
  expect(moved.tx).toBeLessThan(turned.tx - least);

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.down(' ');
  const spaced = await drag(undefined, ' ');
  await page.keyboard.up(' ');
  expect(spaced.az).toBe(turned.az);
  expect(spaced.tx).toBeLessThan(moved.tx - least);
  // Letting Space go after a drag throws no dice.
  await expect(page.locator('.roll')).toHaveText('Кинути кубики');
  expect(await page.locator('.roll').isEnabled()).toBe(true);
  await home(page).click();
  expect(await camera(page)).toEqual(start);
});

test('the keys move the camera to both ends, and give it back', async ({ page }) => {
  await recorded(page);
  const start = await camera(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  const moved = await camera(page);
  expect(moved.tx).toBeGreaterThan(start.tx);
  expect(moved.tz).toBeLessThan(start.tz);
  await page.keyboard.press('0');
  expect(await camera(page)).toEqual(start);
  const ends = [button(page, 'Віддалити'), button(page, 'Наблизити')] as const;
  const { zoom } = await page.evaluate(() => opened.scene.limits());
  for (const [key, end, limit] of [
    ['-', ends[0], zoom[0]],
    ['+', ends[1], zoom[1]],
  ] as const) {
    await expect(end).toHaveAttribute('aria-disabled', 'false');
    for (let n = 0; n < 12; n++) await page.keyboard.press(key);
    await expect(end).toHaveAttribute('aria-disabled', 'true');
    expect((await camera(page)).zoom).toBeCloseTo(limit, 5);
  }
  // The button goes with its own press, the focus stays beside it.
  await home(page).focus();
  await page.keyboard.press('Enter');
  expect(await camera(page)).toEqual(start);
  await expect(ends[1]).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(1.22, 2);
  // In a window the keys are not the camera's.
  await openSettings(page);
  await page.keyboard.press('+');
  await page.keyboard.press('Escape');
  expect((await camera(page)).zoom).toBeCloseTo(1.22, 2);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true });

  test('one finger turns, two move and bring nearer, and one button gives the view back', async ({ page }) => {
    await recorded(page, PHONE);
    const start = await camera(page);
    await expect(button(page, 'Наблизити')).toBeHidden();
    await expect(home(page)).toHaveCount(0);
    const canvas = page.locator('.stage canvas');
    await expect(canvas).toHaveCSS('touch-action', 'none');
    // Only the protocol of Chromium has two fingers: the other engines get the events of their pointers.
    const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
    type Point = [number, number];
    const fingers = async (from: Point[], to: Point[]) => {
      const points = (k: number) =>
        from.map(([x, y], id) => {
          const [a, b] = to[id] as Point;
          return { id, x: x + (a - x) * k, y: y + (b - y) * k };
        });
      const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: ReturnType<typeof points>) => {
        if (cdp) return cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        const name = { touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' }[type];
        for (const { id, x, y } of touchPoints.length ? touchPoints : points(1)) {
          const pointer = { pointerId: id + 10, pointerType: 'touch', isPrimary: id === 0, clientX: x, clientY: y };
          await canvas.dispatchEvent(name, { ...pointer, bubbles: true });
        }
      };
      await send('touchStart', points(0));
      for (const k of [0.25, 0.5, 0.75, 1]) await send('touchMove', points(k));
      await send('touchEnd', []);
      return camera(page);
    };
    const turned = await fingers([[150, 400]], [[200, 400]]);
    expect(turned.az).not.toBeCloseTo(start.az, 2);
    const further = await fingers(
      [
        [120, 300],
        [280, 500],
      ],
      [
        [170, 360],
        [230, 440],
      ],
    );
    expect(further.zoom).toBeLessThan(start.zoom * 0.7);
    const moved = await fingers(
      [
        [170, 300],
        [270, 400],
      ],
      [
        [120, 300],
        [220, 400],
      ],
    );
    expect(moved.zoom).toBeCloseTo(further.zoom, 2);
    expect(moved.tx).toBeGreaterThan(further.tx + 0.1);
    await home(page).tap();
    expect(await camera(page)).toEqual(start);
    await expect(home(page)).toHaveCount(0);
  });
});

for (const mode of ['all', 'follow'] as const) {
  test(`over three rounds only the turn of the person may move the camera in «${mode}»`, async ({ page }) => {
    await page.addInitScript((camera) => localStorage.setItem('settings', JSON.stringify({ camera, speed: 0 })), mode);
    await page.clock.install();
    await recorded(page, DESKTOP, 0);
    // Whose turn it was at each movement, looked at in every frame.
    const moves = await page.evaluateHandle(() => {
      const moves: (number | undefined)[] = [];
      const look = () => {
        const { az, tx, tz, zoom } = opened.scene.camera();
        return [az, tx, tz, zoom].join();
      };
      let before = look();
      requestAnimationFrame(function watch() {
        const now = look();
        if (now !== before) moves.push(opened.view.shown?.turn);
        before = now;
        requestAnimationFrame(watch);
      });
      return moves;
    });
    const press = page.getByRole('button', { name: /^(Кинути кубики|Пас|Зрозуміло)$/ });
    await expect(async () => {
      await page.clock.runFor(400);
      if (await press.isEnabled({ timeout: 1 }).catch(() => false)) await press.click();
      expect(await page.evaluate(() => opened.view.shown?.round)).toBe(4);
    }).toPass({ intervals: [0] });
    const me = await page.evaluate(() => opened.view.yourSeat);
    expect(await moves.jsonValue()).toEqual(mode === 'all' ? [] : [me, me, me]);
    expect(await page.evaluate(() => [0, 1, 2, 3].map((seat) => opened.scene.tileOf(seat)))).not.toContain(0);
  });
}

test('over three rounds the camera in «Усе поле» does not move by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    sessionStorage.setItem('flown', '1');
    localStorage.setItem('settings', JSON.stringify({ camera: 'all', speed: 2 }));
  });
  await page.clock.install();
  await recorded(page);
  const start = await camera(page);
  const rounds = new Set<number>();
  // Any answer brings the next turns; the bots are not hurried.
  const asked = page.locator('dialog button, .card .act button:enabled, .roll:enabled:not(.skip)');
  await expect(async () => {
    await page.clock.runFor(700);
    expect(await camera(page)).toEqual(start);
    rounds.add(await page.evaluate(() => opened.view.shown?.round ?? 0));
    if (await asked.count()) await asked.last().press('Enter', { timeout: 1000 });
    expect(rounds.size).toBeGreaterThan(3);
  }).toPass({ intervals: [0], timeout: 80_000 });
});

test('a viewer begins with the whole board on a phone too, and has no piece to go with', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await showing(page, moment(), null);
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  const corners = [0, 10, 20, 30].map((space) => page.locator(`.lab[data-space="${space}"]`));
  for (const corner of corners) await expect(corner).toBeInViewport({ ratio: 0.9 });
  const view = (await openSettings(page)).getByRole('group', { name: 'Камера' });
  await expect(view.getByRole('button')).toHaveText(['Усе поле', 'Здалеку']);
  await expect(view.getByRole('button', { name: 'Усе поле' })).toHaveAttribute('aria-pressed', 'true');
});

test('at a bankruptcy the camera stays, and the way back from the piece that is gone is the whole board', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ camera: 'follow' })));
  await page.setViewportSize(PHONE);
  let say = (_state: GameState) => {};
  const state = moment({ turn: 1, deeds: {} });
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    let version = 0;
    say = (state) =>
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: ++version, state, recent: [] }));
    ws.onMessage((message) => {
      if (String(message).includes('"type":"hello"')) say(state);
    });
  });
  await page.goto('/g/00000000-0000-4000-8000-000000000000');
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  await expect(home(page)).toHaveCount(0);
  const places = () =>
    page.locator('.lab').evaluateAll((labels) => labels.map((label) => (label as HTMLElement).style.transform));
  const before = await places();
  say({ ...state, seats: state.seats.map((seat) => (seat.id === 0 ? { ...seat, cash: 0, bankrupt: true } : seat)) });
  await expect(home(page)).toBeVisible();
  expect(await places()).toEqual(before);
  const view = (await openSettings(page)).getByRole('group', { name: 'Камера' });
  await expect(view.getByRole('button')).toHaveText(['Усе поле', 'Здалеку']);
  await expect(view.getByRole('button', { name: 'Усе поле' })).toHaveAttribute('aria-pressed', 'true');
  // A window is not closed by a key in its first moment.
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  for (const space of [0, 10, 20, 30]) {
    await expect(page.locator(`.lab[data-space="${space}"]`)).toBeInViewport({ ratio: 0.9 });
  }
  await expect(home(page)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('settings') ?? '{}').camera)).toBe('follow');
});

test('the camera, the time of day and the events change at once and are there after a reload', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recorded(page);
  const light = () => page.evaluate(() => opened.scene.post.look.uVig.value);
  const calm = () =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const { world } = opened.scene;
          const { frame } = world;
          world.frame = (dt, calm) => {
            world.frame = frame;
            resolve(calm);
            frame.call(world, dt, calm);
          };
        }),
    );
  const morning = await light();
  expect(await calm()).toBe(false);
  const window = await openSettings(page);
  await window.getByRole('button', { name: 'Здалеку' }).click();
  await window.getByRole('button', { name: 'Вечір' }).click();
  await page.evaluate(() => {
    const { world } = opened.scene;
    const { rareEvery } = world;
    world.rareEvery = (gap) => {
      document.body.dataset.gap = gap.join();
      rareEvery.call(world, gap);
    };
  });
  await window.getByRole('button', { name: 'Рідко' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-gap', '105,135');
  await window.getByRole('button', { name: 'Вимкнено' }).click();
  expect(await calm()).toBe(true);
  await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(0.7);
  await page.waitForTimeout(1700);
  const evening = await light();
  expect(evening).not.toBeCloseTo(morning, 2);

  await page.reload();
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  await expect.poll(light).toBeCloseTo(evening, 3);
  expect((await camera(page)).zoom).toBeLessThan(0.7);
  expect(await calm()).toBe(true);
  await openSettings(page);
  for (const name of ['Здалеку', 'Вечір', 'Вимкнено']) {
    await expect(window.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  }
  await window.getByRole('button', { name: 'За грою' }).click();
  await expect.poll(light).toBeCloseTo(morning, 3);
  // The way back from the land is the table, and the settings say so.
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  await openSettings(page);
  await expect(window.getByRole('button', { name: 'Усе поле' })).toHaveAttribute('aria-pressed', 'true');
});

test('what has no effect is not offered: no events with reduced motion, no view at all without WebGL', async ({
  page,
}) => {
  await recorded(page);
  const window = await openSettings(page);
  await expect(window.getByRole('group')).toHaveCount(3);
  await expect(window.getByText('Події світу')).toHaveCount(0);
  await expect(button(page, 'Наблизити')).toHaveCount(1);
  // The graphics card gives up while the window is open.
  await page.evaluate(() =>
    document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
  );
  await expect(window.getByText('Вигляд')).toHaveCount(0);
  await expect(window.getByRole('group')).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Відстань камери', includeHidden: true })).toHaveCount(0);
});

// Nobody has moved yet.
const fresh = (change: Partial<GameState> = {}) => {
  const state = moment({ round: 1, deeds: {}, ...change });
  return { ...state, seats: state.seats.map((seat) => ({ ...seat, position: 0 })) };
};

// Firefox answers a question of a test only when the flight is over, so the tests that watch it go are not for it.
const watched = [engine === 'firefox', 'a test cannot look at the page while the camera flies'] as const;

// The page itself writes down what it sees of the flight.
test('the flight begins, has the focus and ends by a key or by itself', async ({ page, context }) => {
  const fly = async (next: Page) => {
    const began = next.waitForEvent('console', { predicate: (one) => one.text() === 'flies', timeout: 30_000 });
    await next.emulateMedia({ reducedMotion: 'no-preference' });
    await next.addInitScript((name) => {
      const seen = { began: 0, ended: 0, focused: false };
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const plate = document.querySelector(`[aria-label="${name}"]`);
        if (plate && !seen.began) {
          seen.began = performance.now();
          requestAnimationFrame(() => {
            seen.focused = document.activeElement === plate;
            console.log('flies');
          });
        }
        if (!plate && seen.began && !seen.ended) seen.ended = performance.now();
      }).observe(document, { childList: true, subtree: true });
    }, 'Пропустити політ над країною');
    // It is not awaited before the flight: in Firefox it ends after it.
    const shown = showing(next, fresh());
    await began;
    return async () => {
      await shown;
      await expect(flight(next)).toHaveCount(0, { timeout: 15_000 });
      await expect(next.getByRole('menuitem')).toHaveCount(0);
      await expect(next.locator('.roll')).toBeEnabled();
      const seen = await next.evaluate(
        () => (window as unknown as { seen: { began: number; ended: number; focused: boolean } }).seen,
      );
      expect(seen.focused).toBe(true);
      return seen.ended - seen.began;
    };
  };
  const pressed = await fly(page);
  await page.keyboard.press('m');
  const short = await pressed();
  await page.close();
  const long = await (await fly(await context.newPage()))();
  expect(long).toBeGreaterThan(2500);
  expect(short).toBeLessThan(long - 1000);
});

test('the flight opens a new game once, and the key that ends it does nothing else', async ({ page }) => {
  test.skip(...watched);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize(DESKTOP);
  await showing(page, fresh());
  await expect(flight(page)).toBeFocused({ timeout: 30_000 });
  await expect(page.locator('.head')).toBeHidden();
  await expect(page.locator('.menu')).toBeHidden();
  await expect(page.locator('.roll')).toHaveCount(0);
  await expect(page.locator('.over-hint')).toBeHidden();
  await page.keyboard.press('Shift');
  await expect(flight(page)).toBeVisible();
  await page.keyboard.press('m');
  await expect(flight(page)).toHaveCount(0);
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect(page.locator('.head')).toBeVisible();
  await expect(page.locator('.over-hint')).toBeVisible();
  await expect(page.locator('.roll')).toBeEnabled();
  // The camera comes home.
  for (const space of [0, 10, 20, 30]) {
    await expect(page.locator(`.lab[data-space="${space}"]`)).toBeInViewport({ ratio: 0.9 });
  }
  await expect(home(page)).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(flight(page)).toHaveCount(0);
});

test('a press ends the flight, left alone it ends by itself', async ({ page, context }) => {
  test.skip(...watched);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await showing(page, fresh());
  await expect(flight(page)).toBeVisible({ timeout: 30_000 });
  await page.mouse.click(300, 300);
  await expect(flight(page)).toHaveCount(0);
  await page.close();
  const other = await context.newPage();
  await other.emulateMedia({ reducedMotion: 'no-preference' });
  await showing(other, fresh());
  await expect(flight(other)).toBeVisible({ timeout: 30_000 });
  await expect(flight(other)).toHaveCount(0, { timeout: 8000 });
  await expect(other.locator('.roll')).toBeEnabled();
});

test('a flight that fails leaves the screen open and the game going, and the console says why', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route(/\/table-scene\.js/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('async intro(ms = 9500) {', "$& throw new Error('no wings');");
    await route.fulfill({ response, body });
  });
  const said = page.waitForEvent('console', {
    predicate: (message) => message.text().startsWith('the flight failed'),
    timeout: 30_000,
  });
  // The turn is a bot's: what it does is shown only when the playback is let go.
  const say = await showing(page, fresh({ turn: 2 }));
  // Of an error Firefox gives a test only the word for it, so the error itself is asked.
  expect(await (await said).args()[1]?.evaluate((error) => (error as Error).message)).toBe('no wings');
  await expect(flight(page)).toHaveCount(0);
  await expect(page.locator('.head')).toBeVisible();
  say([
    { type: 'rolled', seat: 2, dice: [4, 6] },
    { type: 'moved', seat: 2, from: 0, to: 10 },
    { type: 'turnStarted', seat: 3, round: 1 },
  ]);
  await expect(page.locator('li[data-seat="3"]', { hasText: 'хід' })).toBeAttached({ timeout: 15_000 });
});

// The settings are open when the 3D board comes.
async function settingsFirst(page: Page, state: GameState) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize(DESKTOP);
  let arrive = () => {};
  const slow = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route(/\/table-scene\.js/, async (route) => {
    await slow;
    await route.continue();
  });
  const say = await showing(page, state);
  const window = await openSettings(page);
  arrive();
  await expect(page.locator('.stage.ready canvas')).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(flight(page)).toHaveCount(0);
  return { say, close: () => window.getByRole('button', { name: 'Закрити' }).click() };
}

test('the flight waits for an open window of the menu', async ({ page }) => {
  test.skip(...watched);
  const { close } = await settingsFirst(page, fresh());
  await close();
  await expect(flight(page)).toBeFocused();
});

for (const [when, played] of [
  ['has begun', true],
  ['is being played', false],
] as const) {
  test(`there is no flight after a window of the menu behind which the game ${when}`, async ({ page }) => {
    const { say, close } = await settingsFirst(page, fresh({ turn: 2 }));
    say([
      { type: 'rolled', seat: 2, dice: [4, 6] },
      { type: 'moved', seat: 2, from: 0, to: 10 },
      { type: 'turnStarted', seat: 3, round: 1 },
    ]);
    const turn = page.locator('li[data-seat="3"]', { hasText: 'хід' });
    if (played) await expect(turn).toBeAttached({ timeout: 15_000 });
    await close();
    await page.waitForTimeout(500);
    await expect(flight(page)).toHaveCount(0);
    await expect(turn).toBeVisible({ timeout: 15_000 });
    await expect(flight(page)).toHaveCount(0);
  });
}

for (const [how, skipped] of [
  ['left alone', false],
  ['skipped', true],
] as const) {
  test(`the camera comes home from the flight in one movement, ${how}`, async ({ page }) => {
    test.skip(...watched);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize(DESKTOP);
    await page.clock.install();
    await showing(page, fresh());
    await expect(flight(page)).toBeVisible({ timeout: 30_000 });
    // From here on the time goes only with the test, so that no frame is lost.
    // A busy machine may be past the moment when it is asked for.
    await expect(async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))).toPass();
    // A skipped one has flown too: its first frame is a cut to another place, and not a part of the way home.
    await page.clock.runFor(skipped ? 500 : 3000);
    // Where the corners of the board are, frame by frame.
    const ways = page.evaluate(
      () =>
        new Promise<number[][]>((resolve) => {
          const seen: number[][] = [];
          const look = () => {
            seen.push(
              [0, 10, 20, 30].flatMap((space) => {
                const label = document.querySelector(`.lab[data-space="${space}"]`) as HTMLElement;
                const { e, f } = new DOMMatrix(label.style.transform);
                return [e, f];
              }),
            );
            if (seen.length < 150) requestAnimationFrame(look);
            else resolve(seen);
          };
          look();
        }),
    );
    if (skipped) await page.keyboard.press('m');
    await page.clock.runFor(3000);
    const seen = await ways;
    const steps = seen
      .slice(1)
      .map((at, n) => Math.hypot(...at.map((value, k) => value - (seen[n]?.[k] as number))))
      .filter((step) => step > 0)
      .slice(-25);
    const way = steps.reduce((sum, step) => sum + step, 0);
    expect(way).toBeGreaterThan(20);
    expect(Math.max(...steps) / way).toBeLessThan(0.25);
    await expect(flight(page)).toHaveCount(0);
  });
}

for (const [why, state, motion, hidden] of [
  ['in a game that has begun', moment({ round: 1 }), 'no-preference', false],
  ['with reduced motion', fresh(), 'reduce', false],
  ['in a hidden tab', fresh(), 'no-preference', true],
] as const) {
  test(`there is no flight ${why}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    if (hidden) await page.addInitScript(() => Object.defineProperty(document, 'hidden', { get: () => true }));
    await showing(page, state);
    await expect(page.locator('.stage.ready canvas')).toBeAttached({ timeout: 30_000 });
    await page.waitForTimeout(500);
    await expect(flight(page)).toHaveCount(0);
    await expect(page.locator('.roll')).toBeEnabled();
  });
}

test('with friends the flight takes no time of the person: it ends when their clock starts, and none begins after', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let clock = (_seat: number) => {};
  const open = async (next: Page, state: GameState, first: number) => {
    await next.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
      clock = (seat) => {
        const seats = state.seats.map(() => ({ online: true, away: false }));
        ws.send(JSON.stringify({ type: 'table', seats, deadline: { seat, leftMs: 60_000 } }));
      };
      ws.onMessage((message) => {
        if (!String(message).includes('"type":"hello"')) return;
        ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: 1, state, recent: [] }));
        clock(first);
      });
    });
    await next.goto('/g/00000000-0000-4000-8000-000000000000');
  };
  // A friend thinks, so there is time to fly; then it is the person's turn.
  await open(page, fresh({ turn: 3 }), 3);
  await expect(flight(page)).toBeVisible({ timeout: 30_000 });
  clock(0);
  await expect(flight(page)).toHaveCount(0, { timeout: 1000 });

  const other = await page.context().newPage();
  await other.emulateMedia({ reducedMotion: 'no-preference' });
  await open(other, fresh(), 0);
  await expect(other.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  await other.waitForTimeout(500);
  await expect(flight(other)).toHaveCount(0);
  await expect(other.locator('.roll')).toBeEnabled();
});

test('a phone that nobody touches stops drawing, the hint included, and a touch wakes it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await recorded(page, PHONE);
  const frames = () => page.evaluate(() => opened.scene.stats().frames);
  await page.clock.runFor(1000);
  expect(await frames()).toBeGreaterThan(10);
  // Frame by frame: what the pieces do by themselves every few seconds does not count as a move.
  await page.clock.runFor(40_000);
  await frames();
  await page.clock.runFor(10_000);
  expect(await frames()).toBe(0);
  await page.mouse.click(60, 300);
  await page.clock.runFor(1000);
  expect(await frames()).toBeGreaterThan(10);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await frames();
  await page.clock.runFor(2000);
  expect(await frames()).toBe(0);
});

test('a touch while the dice hop keeps the phone drawing for its whole half a minute', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await recorded(page, PHONE);
  await page.clock.runFor(1000);
  await page.mouse.click(60, 300);
  await page.clock.runFor(2000);
  await page.clock.fastForward(24_000);
  await page.evaluate(() => void opened.scene.hop());
  await page.clock.runFor(200);
  await page.mouse.click(60, 300);
  await page.clock.runFor(1000);
  await page.clock.fastForward(7000);
  await page.evaluate(() => opened.scene.stats());
  await page.clock.runFor(500);
  expect(await page.evaluate(() => opened.scene.stats().frames)).toBeGreaterThan(5);
});

test('with reduced motion nothing is drawn while nothing changes', async ({ page }) => {
  await recorded(page);
  await page.waitForTimeout(500);
  await page.evaluate(() => opened.scene.stats());
  await page.waitForTimeout(10_000);
  expect(await page.evaluate(() => opened.scene.stats().frames)).toBe(0);
});

test('a thing of the town answers a press, over no word, and its line goes away', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await recorded(page);
  const line = page.locator('.over-town');
  await expect(line).toBeHidden();
  const { x, y } = await page.evaluate(
    () => opened.scene.town.things().find(({ id }) => id === 'fountain') as { x: number; y: number },
  );
  await page.mouse.click(x, y);
  await expect(line).toHaveText(/Плюсь|Бульк|Вода/);
  await expect(line).toHaveAttribute('aria-hidden', 'true');
  const box = (await line.boundingBox()) as { x: number; y: number; width: number; height: number };
  for (const { quad } of await words(page)) {
    for (const [px, py] of quad) {
      expect(px > box.x && px < box.x + box.width && py > box.y && py < box.y + box.height).toBe(false);
    }
  }
  await openSettings(page);
  await expect(line).toBeHidden();
});

// The room sends the same state once more over a line that holds, so nothing of the page moves and brings the lot back.
test('on a phone a snapshot during an auction leaves the lot in sight', async ({ page }) => {
  const auction = { space: 25, price: 0, leader: null, seat: 0 as const, in: [0, 1, 2, 3] as const };
  const state = { ...moment({ phase: 'auction' }), auction: { ...auction, in: [...auction.in] } };
  let again = () => {};
  await page.setViewportSize(PHONE);
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    let version = 0;
    again = () =>
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat: 0, host: 0, version: ++version, state, recent: [] }));
    ws.onMessage((message) => {
      if (String(message).includes('"type":"hello"')) again();
    });
  });
  await page.goto('/g/00000000-0000-4000-8000-000000000000');
  await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
  const lot = page.locator('.lab[data-space="25"]');
  await expect(lot).toBeInViewport({ ratio: 1 });
  const before = await lot.getAttribute('style');
  again();
  await page.waitForTimeout(300);
  await expect(lot).toBeInViewport({ ratio: 1 });
  expect(await lot.getAttribute('style')).toBe(before);
});

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const) {
  test(`the buttons and the settings of the view are whole at ${width}x${height}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height });
    await showing(page, { ...moment({ round: 40 }, true) });
    await expect(page.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press('+');
    await expect(home(page)).toBeVisible();
    const plates = ['.head', '.players', '.menu', '.roll', '.home'];
    expect(await faults(page, '.camera-area, .head, .controls', plates)).toEqual([]);
    if (width >= 868 && height > 500) {
      expect(await faults(page, '.camera-area', [...plates, '.camera-area button:first-child'])).toEqual([]);
    }
    // From afar the sign of the turn stands under the board, and not on the button.
    for (let n = 0; n < 8; n++) await page.keyboard.press('-');
    await expect.poll(() => faults(page, '.over-hint', ['.over-hint', '.roll', '.home', '.menu'])).toEqual([]);
    const window = await openSettings(page);
    await expect(window.getByText('Події світу')).toBeVisible();
    // It opens with a movement.
    await expect.poll(() => faults(page, 'dialog')).toEqual([]);
  });
}

// The fullest controls: every district to build in, and the choice in the pound.
for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const) {
  test(`the way back stands clear of the floors and of the pound at ${width}x${height}`, async ({ page, context }) => {
    const deeds = Object.fromEntries(
      BOARD.flatMap(({ type, i }) => (type === 'street' ? [[i, { owner: 0 as const, floors: 0 }]] : [])),
    );
    const held = moment({}, true);
    const jailed = held.seats.map((seat, i) => (i === 0 ? { ...seat, position: 10, inJail: true } : seat));
    for (const [state, parts] of [
      [moment({ phase: 'build', deeds }, true), ['.build']],
      [{ ...held, seats: jailed }, ['.pound', '.quiet']],
    ] as const) {
      const next = state.phase === 'build' ? page : await context.newPage();
      await next.setViewportSize({ width, height });
      await showing(next, state);
      await expect(next.locator('.stage.ready canvas')).toBeVisible({ timeout: 30_000 });
      await next.keyboard.press('+');
      await expect(home(next)).toBeVisible();
      const apart = ['.home', ...parts, '.roll', '.head', '.players', '.menu'];
      expect(await faults(next, '.camera-area', apart)).toEqual([]);
    }
  });
}
