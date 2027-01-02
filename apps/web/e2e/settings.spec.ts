// The settings, the speed of the bots and the button of the sound on the recorded game (AC-25, AC-58), over the still
// board: nothing here needs the 3D one.
import { createGame, drawDeal, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { expect, type Page, test } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recording } from '../test/helpers/room.js';

test.describe.configure({ mode: 'parallel' });
test.use({ launchOptions: { args: ['--disable-3d-apis', '--mute-audio'] } });

type Opened = { opened: { view: { shown: GameState | null } } };

const main = (page: Page) => page.locator('.roll');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Налаштування' });
const speed = (page: Page) => page.getByRole('slider', { name: 'Швидкість ботів' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const turn = (page: Page) => page.evaluate(() => (window as unknown as Opened).opened.view.shown?.turn);
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('settings') ?? 'null'));

// The bots of seats 0 and 1 begin, then the person of seat 2 is to throw.
async function open(page: Page, chosen?: object) {
  if (chosen) await page.addInitScript((text) => localStorage.setItem('settings', text), JSON.stringify(chosen));
  await page.clock.install();
  await page.goto('/?recorded');
  await expect(page.locator('.stage.ready')).toBeVisible();
}
async function openSettings(page: Page) {
  await page.keyboard.press('m');
  await page.getByRole('menuitem', { name: /Налаштування/ }).click();
  await expect(dialog(page)).toBeVisible();
}

// Names as long as the protocol takes them and the largest sums, at the person's throw.
function crowded(friend = false): GameState {
  const names = ['Щ'.repeat(12), 'WWWWWWWWWWWW', 'Жанна-Софія', '🍉'.repeat(12)];
  const seats = recording.start.seats.map((seat, i) => ({
    ...seat,
    ...(friend && i === 3 && { kind: 'human' as const, bot: null }),
    name: names[i] as string,
    cash: 112_340_000,
  }));
  return { ...recording.start, round: 40, turn: recording.yourSeat, deeds: { ...MOCKUP.deeds }, seats };
}
const show = (page: Page, state: GameState) =>
  page.evaluate((shown) => {
    (window as unknown as Opened).opened.view.shown = shown;
  }, state);

// What is cut, lies over something else or is too small for a finger, in words.
const faults = (page: Page, root: string, apart: string[] = []) =>
  page.evaluate(
    ([root, apart]) => {
      const found: string[] = [];
      const name = (e: Element) => e.getAttribute('aria-label') ?? (e.textContent?.trim() || e.className);
      const inside = [...document.querySelectorAll(root)].flatMap((top) => [top, ...top.querySelectorAll('*')]);
      for (const e of inside) {
        const box = e.getBoundingClientRect();
        if (box.width === 0 || e.closest('svg') || e.closest('.sr')) continue;
        if (box.left < 0 || box.right > innerWidth) found.push(`out of the window: ${name(e)}`);
        if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.matches('.who')) found.push(`cut: ${name(e)}`);
        if (e.matches('button, input') && (box.width < 43.5 || box.height < 43.5)) {
          found.push(`small: ${name(e)} ${Math.round(box.width)}x${Math.round(box.height)}`);
        }
      }
      const boxes = apart.map((part) => ({ part, box: document.querySelector(part)?.getBoundingClientRect() }));
      for (const [i, a] of boxes.entries()) {
        if (!a.box?.width) found.push(`${a.part} is not there`);
        for (const b of boxes.slice(i + 1)) {
          if (!a.box || !b.box) continue;
          const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          if (x > 1 && y > 1) found.push(`${a.part} lies over ${b.part}`);
        }
      }
      return found;
    },
    [root, apart] as const,
  );

for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
  [360, 640],
] as const) {
  test(`nothing is cut or covered at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, { speed: 0, wait: true });
    await page.evaluate(() => document.fonts.ready);
    // «Далі» stands where the main button does.
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(main(page)).toHaveText('Далі', { timeout: 1 });
    }).toPass();
    const plates = ['.head', '.players', '.menu', '.roll'];
    expect(await faults(page, '.head, .controls', plates)).toEqual([]);
    await show(page, crowded());
    await expect(page.locator('.round')).toHaveText('Останнє коло!');
    expect(await faults(page, '.head, .controls', plates)).toEqual([]);
    // The title and the round are beside the drawing of the sound, not under it.
    expect(await faults(page, '.head', ['.head svg', '.round'])).toEqual([]);

    // Every value at its longest: «вимкнено» for both volumes, the silence on.
    await openSettings(page);
    for (const bus of ['Ефекти', 'Місто']) await page.getByRole('slider', { name: bus }).fill('0');
    await page.getByRole('switch').click();
    await expect(page.getByText('вимкнено')).toHaveCount(2);
    expect(await faults(page, 'dialog')).toEqual([]);
    await page.locator('dialog .pane').evaluate((pane) => pane.scrollTo(0, pane.scrollHeight));
    await expect(page.getByRole('slider', { name: 'Місто' })).toBeInViewport({ ratio: 1 });

    await show(page, crowded(true));
    await expect(page.getByText('Разом із друзями гра не чекає')).toBeVisible();
    await expect(button(page, 'Чекати на мене')).toBeDisabled();
    await expect(button(page, 'Самі далі')).toHaveAttribute('aria-pressed', 'true');
    expect(await faults(page, 'dialog')).toEqual([]);
  });
}

test('everything is chosen by the keyboard alone and is there after a reload', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: /Налаштування/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('button', { name: 'Закрити' })).toBeFocused();
  await expect(speed(page)).toHaveAttribute('aria-valuetext', 'Звичайно');
  // The part that scrolls, then the slider.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(speed(page)).toHaveAttribute('aria-valuetext', 'Швидко');
  await expect(dialog(page)).toContainText('Швидкість ботів: Швидко');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const after = dialog(page).getByRole('group', { name: 'Після ходу бота' });
  await expect(after.getByRole('button', { name: 'Чекати на мене' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.getByRole('switch', { name: 'Тиша ботів' })).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Home');
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, 'Меню')).toBeFocused();
  expect(await saved(page)).toEqual({ speed: 2, wait: true, sound: true, fx: 100, city: 0 });

  await page.reload();
  await expect(page.locator('.stage.ready')).toBeVisible();
  await openSettings(page);
  await expect(speed(page)).toHaveValue('2');
  await expect(button(page, 'Чекати на мене')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('switch', { name: 'Тиша ботів' })).toBeChecked();
  await expect(page.getByRole('slider', { name: 'Ефекти' })).toHaveValue('100');
  await expect(page.getByRole('slider', { name: 'Місто' })).toHaveValue('0');
});

test('a browser that blocks storage has the settings for as long as the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await open(page);
  await openSettings(page);
  await speed(page).fill('3');
  await page.getByRole('switch').click();
  await page.clock.runFor(700);
  await page.keyboard.press('Escape');
  await page.clock.runFor(1000);
  await expect(main(page)).toHaveText('Кинути кубики');
  await openSettings(page);
  await expect(speed(page)).toHaveValue('3');
  await expect(page.getByRole('switch')).toBeChecked();
  expect(errors).toEqual([]);
});

test('the bots stand while the settings are open, then go at the chosen speed', async ({ page }) => {
  await open(page);
  await page.clock.runFor(300);
  await openSettings(page);
  await page.clock.runFor(60_000);
  expect(await turn(page)).toBe(0);
  await speed(page).fill('3');
  await page.clock.runFor(1000);
  expect(await turn(page)).toBe(0);
  await page.keyboard.press('Escape');
  await page.clock.runFor(300);
  expect(await turn(page)).toBe(2);
  await expect(main(page)).toHaveText('Кинути кубики');
});

test('with «Чекати на мене» the next bot waits for the button, Enter, Space or the board', async ({ page }) => {
  await open(page, { speed: 2, wait: true });
  const stops = async (seat: number) => {
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(main(page)).toHaveText('Далі', { timeout: 1 });
    }).toPass();
    await page.clock.runFor(60_000);
    expect(await turn(page)).toBe(seat);
  };
  const goes = async (on: () => Promise<unknown>) => {
    await on();
    await expect(main(page)).not.toHaveText('Далі');
  };
  const answer = async () => {
    for (let step = 0; step < 30; step++) {
      await page.clock.runFor(700);
      if ((await main(page).isVisible()) && (await main(page).innerText()).trim() === 'Далі') return;
      for (const name of [/^Купити/, /^Пас$/, /^Кинути кубики$/]) {
        const asked = page.getByRole('button', { name });
        if ((await asked.isVisible()) && (await asked.isEnabled())) await asked.click();
      }
    }
  };
  await stops(0);
  await goes(() => main(page).click());
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await stops(1);
  await goes(() => page.keyboard.press('Enter'));
  // The person's own turn does not stop; after it the bot of seat 3 does.
  await answer();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await stops(3);
  await goes(() => page.keyboard.press('Space'));
  await stops(0);
  // Beside the board's own spaces and dice.
  const dice = await page.locator('.still-die').first().boundingBox();
  await goes(() => page.mouse.click((dice?.x ?? 0) - 40, (dice?.y ?? 0) - 20));
});

test('with «Чекати на мене» the bots wait for the gift to be read, then stop after each turn', async ({ page }) => {
  // The bots of seats 0 and 1 throw before the person of seat 2, so their turns come while the gift is open.
  const state = createGame({
    mode: 'short',
    deal: drawDeal(() => 0),
    seats: recording.start.seats.map(({ kind, bot, name, piece }) => ({ kind, bot, name, piece })) as never,
  });
  // Longer than a bot's turn, and shorter than the page waits for a `pong`.
  const WHILE = 9000;
  const walks = (seat: SeatId): GameEvent[] => [
    { type: 'rolled', seat, dice: [4, 6] },
    { type: 'moved', seat, from: 0, to: 10 },
    { type: 'turnStarted', seat: (seat + 1) as SeatId, round: 1 },
  ];
  const events = [...walks(0), ...walks(1)];
  await page.routeWebSocket(/\/socket$/, (ws) => {
    ws.onMessage((message) => {
      if (String(message) === 'ping') return ws.send('pong');
      const yourSeat = recording.yourSeat;
      ws.send(JSON.stringify({ type: 'snapshot', yourSeat, host: yourSeat, version: 0, state, recent: [] }));
      ws.send(JSON.stringify({ type: 'events', from: 0, version: events.length, events }));
    });
  });
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ speed: 2, wait: true })));
  await page.clock.install();
  await page.goto('/g/00000000-0000-4000-8000-000000000000');
  const gift = page.getByRole('dialog', { name: /^Ваш подарунок/ });
  await expect(gift).toBeVisible();
  await page.clock.runFor(WHILE);
  await expect(gift).toBeVisible();
  await gift.getByRole('button', { name: 'До гри' }).click();
  await expect(gift).toHaveCount(0);
  // Not one turn was played behind the window, else playback would stand at its stop already.
  await expect(main(page)).toBeVisible();
  await expect(main(page)).not.toHaveText('Далі');
  for (const _ of [0, 1]) {
    await expect(async () => {
      await page.clock.runFor(1000);
      await expect(main(page)).toHaveText('Далі', { timeout: 1 });
    }).toPass();
    await page.clock.runFor(WHILE);
    await expect(main(page)).toHaveText('Далі');
    await main(page).click();
    await expect(main(page)).not.toHaveText('Далі');
  }
  await page.clock.runFor(1000);
  await expect(main(page)).toHaveText('Кинути кубики');
});

test('«Тиша ботів» takes the bubble away at once', async ({ page }) => {
  await page.addInitScript(() => {
    const { random } = Math;
    Math.random = () => random() * 0.25;
  });
  await open(page, { speed: 0 });
  const bubble = page.locator('.over-say');
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(bubble).toBeVisible({ timeout: 1 });
  }).toPass();
  await openSettings(page);
  await page.getByRole('switch', { name: 'Тиша ботів' }).click();
  await expect(bubble).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('quietBots'))).toBe('1');
});

declare const heard: { contexts: AudioContext[]; gains: Map<AudioParam, number> };

// Keeps every audio context and the level each gain is led to.
const listen = (page: Page) =>
  page.addInitScript(() => {
    const heard = { contexts: [] as AudioContext[], gains: new Map<AudioParam, number>() };
    Object.assign(window, { heard });
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        heard.contexts.push(this);
      }
    };
    const { setTargetAtTime } = AudioParam.prototype;
    AudioParam.prototype.setTargetAtTime = function (value, ...rest) {
      heard.gains.set(this, value);
      return setTargetAtTime.call(this, value, ...rest);
    };
  });
const audio = (page: Page) => page.evaluate(() => heard.contexts.map((context) => context.state));
const levels = (page: Page) => page.evaluate(() => [...heard.gains.values()]);

test('the sound waits for a press, and its button and volumes work at once and are remembered', async ({ page }) => {
  await listen(page);
  await open(page);
  await page.clock.runFor(2000);
  expect(await audio(page)).toEqual([]);
  const sound = button(page, 'Звук');
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.clock.runFor(1000);
  await expect.poll(() => audio(page)).toEqual(['suspended']);

  // A volume above zero turns the sound on.
  await openSettings(page);
  await page.getByRole('slider', { name: 'Ефекти' }).fill('100');
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1000);
  await expect.poll(() => audio(page)).toEqual(['running']);
  const loud = await levels(page);
  await page.getByRole('slider', { name: 'Ефекти' }).fill('0');
  await expect.poll(() => levels(page)).not.toEqual(loud);
  await page.keyboard.press('Escape');
  await sound.click();

  await page.reload();
  await expect(page.locator('.stage.ready')).toBeVisible();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.click(5, 300);
  await page.clock.runFor(1000);
  expect(await audio(page)).toEqual([]);
});

test('a volume is heard when it is let go, not while it is moved', async ({ page }) => {
  await listen(page);
  // The sounds that each release starts itself: the town sounds by its own clock.
  await page.addInitScript(() => {
    const releases: number[] = [];
    Object.assign(window, { releases });
    let started = 0;
    for (const kind of [OscillatorNode, AudioBufferSourceNode]) {
      const { start } = kind.prototype;
      kind.prototype.start = function (this: AudioScheduledSourceNode, ...args: number[]) {
        started++;
        return start.apply(this, args as []);
      };
    }
    let before = 0;
    addEventListener('change', () => (before = started), true);
    addEventListener('change', () => releases.push(started - before));
  });
  const releases = () => page.evaluate(() => (window as unknown as { releases: number[] }).releases);
  await open(page);
  await openSettings(page);
  await expect.poll(() => audio(page)).toEqual(['running']);
  for (const [at, name] of ['Ефекти', 'Місто'].entries()) {
    const slider = page.getByRole('slider', { name });
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    if (!box) throw new Error('no slider');
    const was = await slider.inputValue();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 3 });
    await expect(slider).not.toHaveValue(was);
    expect(await releases()).toHaveLength(at);
    await page.mouse.up();
    await expect.poll(releases).toHaveLength(at + 1);
    expect((await releases())[at]).toBeGreaterThan(0);
  }
});
