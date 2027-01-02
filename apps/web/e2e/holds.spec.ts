// The game survives a reload, a lost line, a silent line, a second tab and a viewer in every phase (AC-32, design-spec.md
// section 13). The room behind the fake socket is the real engine with its versions, so what it refuses it refuses for a
// reason.
import {
  type Action,
  apply,
  type CardId,
  type Chance,
  type Die,
  type GameEvent,
  type GameState,
  runBots,
  type SeatId,
} from '@game/rules';
import { type BrowserContext, expect, type Page, test, type WebSocketRoute } from '@playwright/test';
import { uk } from '../src/i18n/uk.js';
import { still, WHOLE } from './engine.js';
import { faults } from './faultsOf.js';
import { game } from './friends.states.js';

test.describe.configure({ mode: 'parallel' });

const GAME = '00000000-0000-4000-8000-000000000000';
const ME = 0;
type Move = [seat: 0 | 1, action: Action, chance?: { dice?: [Die, Die]; card?: CardId }];

// A room of two people and two bots. Its pages are one person's, `yourSeat: null` is a viewer.
async function room(context: BrowserContext, start: GameState, yourSeat: 0 | null = ME) {
  let state = start;
  const batches: { from: number; version: number; events: GameEvent[] }[] = [];
  const lines = new Set<WebSocketRoute>();
  const acts: string[] = [];
  const now = () => batches.at(-1)?.version ?? 0;
  const is = {
    // No line can be opened.
    down: false,
    // The line stands and nothing comes over it.
    silent: false,
    // Batches are written and not yet on their way.
    late: false,
    // Its rules are newer than the page's.
    newer: false,
    refused: 0,
  };
  const say = (ws: WebSocketRoute, message: object) => {
    if (!is.silent) ws.send(JSON.stringify(message));
  };
  function play(move: Move) {
    const [seat, action, { dice = [1, 3] as [Die, Die], card = 'grandma' as CardId } = {}] = move;
    const chance: Chance = { dice, card, nerve: 90 };
    const own = apply(state, seat, action, chance);
    const rest = runBots(own.state, () => chance, []);
    state = rest.state;
    const events = [...own.events, ...rest.events];
    batches.push({ from: now(), version: now() + events.length, events });
    if (!is.late) tell();
  }
  const tell = () => {
    for (const ws of lines) say(ws, { type: 'events', ...batches.at(-1) });
  };
  const here = { online: true, away: false };
  await context.routeWebSocket(/\/socket$/, (ws) => {
    if (is.down) return void ws.close();
    ws.onMessage((raw) => {
      if (String(raw) === 'ping') return is.silent ? undefined : ws.send('pong');
      const message = JSON.parse(String(raw));
      if (message.type === 'hello') {
        if (is.newer) is.refused++;
        if (is.newer) return say(ws, { type: 'refused', code: 'outdated', message: 'reload' });
        lines.add(ws);
        const at = [0, ...batches.map(({ version }) => version)].indexOf(message.after ?? -1);
        const recent = batches.flatMap(({ events }) => events).slice(-40);
        if (at < 0) say(ws, { type: 'snapshot', yourSeat, host: ME, version: now(), state, recent });
        else for (const batch of batches.slice(at)) say(ws, { type: 'events', ...batch });
        return say(ws, { type: 'table', seats: [here, here, here, here], deadline: null });
      }
      if (message.type !== 'act' || is.silent) return;
      acts.push(message.action.type);
      if (message.version !== now()) return say(ws, { type: 'refused', code: 'conflict', message: 'late' });
      play([ME, message.action]);
    });
  });
  return {
    is,
    acts,
    play,
    tell,
    async cut() {
      is.down = true;
      for (const ws of lines) await ws.close();
      lines.clear();
    },
  };
}

async function open(page: Page) {
  await page.clock.install();
  await page.goto(`/g/${GAME}`);
  await expect(page.locator('.players')).toBeVisible();
  await expect(page.locator('.still-piece')).toHaveCount(4);
}

// What acts for the person, awake.
const ACTS =
  'dialog .act button:enabled, .roll.move:enabled, .card .act button:enabled, .controls :not(.bar) > button.quiet:enabled:not([aria-disabled="true"])';

// The whole screen in words, and where the focus is.
const screen = (page: Page) =>
  page.evaluate((acts) => {
    const text = (node: Element | null | undefined) =>
      // biome-ignore lint/performance/useDomNodeTextContent: what is hidden is not on the screen
      (node as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '';
    const at = document.activeElement;
    return {
      round: text(document.querySelector('.round')),
      rows: [...document.querySelectorAll('.seat')].map((row) => row.getAttribute('aria-label')),
      board: [...document.querySelectorAll('.lab')].map((label) => label.textContent),
      pieces: [...document.querySelectorAll<HTMLElement>('.still-piece')].map((piece) => piece.style.cssText),
      card: text(document.querySelector('.card')),
      windows: [...document.querySelectorAll('dialog[open]')].map(text),
      main: text(document.querySelector('.controls')),
      acts: [...document.querySelectorAll(acts)].map(text),
      focus: at === document.body ? 'the page' : at?.getAttribute('aria-label') || text(at),
    };
  }, ACTS);

const bar = (page: Page) => page.locator('.controls .bar');

// Plays what the room has said to its end; a window that waits for the person is left open.
async function settled(page: Page) {
  const shown = () => page.evaluate(() => document.body.textContent);
  let before: string | null = '';
  for (let step = 0; step < 60; step++) {
    await page.clock.runFor(2500);
    const now = await shown();
    if (now === before && !(await page.locator('.skip:enabled').count())) return;
    before = now;
  }
  throw new Error(`the page does not come to rest: ${before}`);
}

// The line is back. In small steps: what comes over it is not timed by the clock of the page.
const back = (page: Page) =>
  expect(async () => {
    await page.clock.runFor(500);
    expect(await bar(page).count()).toBe(0);
  }).toPass({ intervals: [0], timeout: 15_000 });

// What is told of an event: nothing of it comes again with a state.
const told = (page: Page) => page.locator('.over-toast:visible, .recap').count();

const home = { 1: { owner: ME, floors: 0 }, 3: { owner: ME, floors: 0 } } as const;
const offer = {
  type: 'proposeTrade',
  to: ME as SeatId,
  give: { deeds: [25], cash: 0 },
  take: { deeds: [5], cash: 0 },
} satisfies Action;

interface Phase {
  from: GameState;
  moves: Move[];
  // What has the focus: of a window that asks its button or its title.
  focus?: RegExp;
  // A window tells of an event: it is not opened again.
  told?: string;
  // The person decides nothing here.
  rests?: true;
}
const PHASES: Record<string, Phase> = {
  'the own throw': { from: game({ turn: 1, phase: 'build' }), moves: [[1, { type: 'endTurn' }]] },
  'a friend’s turn': { from: game({ phase: 'build' }), moves: [[ME, { type: 'endTurn' }]], rests: true },
  'an open purchase': { from: game({}, { position: 35 }), moves: [[ME, { type: 'roll' }]], focus: /^Купити/ },
  'an auction that asks the person': {
    from: game({}, { position: 35 }),
    moves: [
      [ME, { type: 'roll' }],
      [ME, { type: 'decline' }],
      [1, { type: 'bid' }],
    ],
    focus: /^Буковель/,
  },
  'an auction that asks a friend': {
    from: game({}, { position: 35 }),
    moves: [
      [ME, { type: 'roll' }],
      [ME, { type: 'decline' }],
    ],
    rests: true,
  },
  building: { from: game({ deeds: home }, { position: 16 }), moves: [[ME, { type: 'roll' }]] },
  'the pound': {
    from: game({ turn: 1, phase: 'build' }, { inJail: true, position: 10 }),
    moves: [[1, { type: 'endTurn' }]],
  },
  'a card that is read': {
    from: game({}, { position: 3 }),
    moves: [[ME, { type: 'roll' }, { card: 'to-pound' }]],
    told: uk.spaces['notice-1'] as string,
    rests: true,
  },
  'a forced sale': {
    from: game({}, { cash: 1_000_000, position: 0 }),
    moves: [[ME, { type: 'roll' }]],
    told: uk.sale.title,
    rests: true,
  },
  'an offer of a friend': { from: game({ turn: 1 }), moves: [[1, offer]], focus: /пропонує обмін$/ },
  'an offer to a friend': {
    from: game(),
    moves: [[ME, { ...offer, to: 1, give: offer.take, take: offer.give }]],
    rests: true,
  },
};
async function arrive(page: Page, context: BrowserContext, { from, moves }: Phase, yourSeat: 0 | null = ME) {
  await still(context);
  const served = await room(context, from, yourSeat);
  await open(page);
  for (const move of moves) served.play(move);
  await settled(page);
  return served;
}

for (const [name, phase] of Object.entries(PHASES)) {
  const { focus, told: window, rests } = phase;

  test(`${name}: a reload and a lost line bring the same screen`, async ({ page, context }) => {
    const served = await arrive(page, context, phase);
    const before = await screen(page);
    if (window) expect(before.windows.join()).toContain(window);
    await page.reload();
    await expect(page.locator('.still-piece')).toHaveCount(4);
    expect(await told(page)).toBe(0);
    await expect(page.locator('.over-heard')).toHaveText('');
    await settled(page);
    const after = await screen(page);
    if (window) expect(after.windows).toEqual([]);
    else expect(after).toEqual(before);
    expect(after.focus).toMatch(focus ?? /^the page$/);
    expect(after.acts.length > 0).toBe(!rests);

    await served.cut();
    await page.clock.runFor(3000);
    await expect(bar(page)).toContainText(uk.connection.lost);
    expect(await page.locator(ACTS).count()).toBe(0);
    served.is.down = false;
    await back(page);
    expect(await told(page)).toBe(0);
    expect(await screen(page)).toEqual(after);
  });

  test(`${name}: a viewer sees it and is asked nothing`, async ({ page, context }) => {
    await arrive(page, context, phase, null);
    await expect(bar(page)).toContainText(uk.connection.viewer);
    expect(await page.locator(ACTS).count()).toBe(0);
    await page.reload();
    await expect(bar(page)).toContainText(uk.connection.viewer);
    expect(await page.locator(`${ACTS}, dialog[open]`).count()).toBe(0);
  });

  if (rests) continue;

  test(`${name}: what is pressed on a silent line is not lost for the person`, async ({ page, context }) => {
    const served = await arrive(page, context, phase);
    const before = await screen(page);
    served.is.silent = true;
    await page.locator(ACTS).first().click();
    await page.clock.runFor(1000);
    expect(await page.locator(ACTS).count()).toBe(0);
    await page.clock.runFor(12_000);
    await expect(bar(page)).toContainText(uk.connection.lost);
    served.is.silent = false;
    await back(page);
    // The page does not repeat it by itself: the buttons are there again.
    expect(served.acts).toEqual([]);
    expect(await screen(page)).toEqual(before);
    await page.locator(ACTS).first().click();
    await expect.poll(() => served.acts.length).toBe(1);
  });

  test(`${name}: two tabs of one person, a press in both`, async ({ page, context }) => {
    const served = await arrive(page, context, phase);
    const other = await context.newPage();
    await open(other);
    await settled(other);
    served.is.late = true;
    await other.locator(ACTS).first().click();
    await expect.poll(() => served.acts.length).toBe(1);
    await page.locator(ACTS).first().click();
    await expect(page.locator('.over-toast')).toContainText(uk.toast.conflict);
    served.is.late = false;
    served.tell();
    await settled(page);
    await settled(other);
    const { focus: _, ...seen } = await screen(page);
    expect(await screen(other)).toMatchObject(seen);
    // Nothing is left of the press that was refused.
    await page.reload();
    await settled(page);
    expect(await screen(page)).toMatchObject({ ...seen, windows: [] });
  });
}

for (const name of ['an open purchase', 'an auction that asks the person']) {
  test(`${name}: the menu opened on a lost line keeps the focus when the line is back`, async ({ page, context }) => {
    const served = await arrive(page, context, PHASES[name] as Phase);
    await served.cut();
    await page.clock.runFor(3000);
    await expect(bar(page)).toContainText(uk.connection.lost);
    await page.keyboard.press('m');
    await page.keyboard.press('ArrowDown');
    const item = page.getByRole('menuitem').nth(1);
    await expect(item).toBeFocused();
    served.is.down = false;
    await back(page);
    await expect(page.locator(ACTS).first()).toBeEnabled();
    await expect(item).toBeFocused();
  });
}

test('a refusal by the keyboard on a silent line is a refusal again when the line is back', async ({
  page,
  context,
}) => {
  const served = await arrive(page, context, PHASES['an open purchase'] as Phase);
  const decline = page.getByRole('button', { name: uk.card.decline });
  await page.keyboard.press('Tab');
  await expect(decline).toBeFocused();
  served.is.silent = true;
  await page.keyboard.press('Enter');
  await expect(decline).toBeDisabled();
  await page.clock.runFor(13_000);
  await expect(bar(page)).toContainText(uk.connection.lost);
  served.is.silent = false;
  await back(page);
  await expect(decline).toBeFocused();
  expect(served.acts).toEqual([]);
  await page.clock.runFor(500);
  await page.keyboard.press('Enter');
  await expect.poll(() => served.acts).toEqual(['decline']);
});

for (const held of [true, false]) {
  const name = held ? 'leaves the focus on the refusal' : 'takes no focus that the card did not have';
  test(`a line lost for a moment ${name}`, async ({ page, context }) => {
    const served = await arrive(page, context, PHASES['an open purchase'] as Phase);
    const decline = page.getByRole('button', { name: uk.card.decline });
    await page.keyboard.press('Tab');
    await expect(decline).toBeFocused();
    if (!held) await decline.blur();
    await served.cut();
    await expect(decline).toBeDisabled();
    served.is.down = false;
    await expect(async () => {
      await page.clock.runFor(100);
      expect(await decline.isEnabled()).toBe(true);
    }).toPass({ intervals: [0], timeout: 15_000 });
    await page.clock.runFor(500);
    if (held) await expect(decline).toBeFocused();
    else expect((await screen(page)).focus).toBe('the page');
    await page.keyboard.press('Enter');
    if (held) await expect.poll(() => served.acts).toEqual(['decline']);
    else expect(served.acts).toEqual([]);
  });
}

// What the page says when there is no line or no game, over every window that asks, with the longest names and sums.
// `PICTURES=<folder>` keeps a picture of each.
const pictures = process.env.PICTURES;
for (const [width, height] of [
  [1440, 900],
  [868, 1070],
  [390, 844],
  [844, 390],
] as const) {
  const phone = Math.min(width, height) < 500;
  const whole = async (page: Page, name: string) => {
    await page.evaluate(() => document.fonts.ready);
    if (pictures) await page.screenshot({ path: `${pictures}/${width}x${height}-${name}.png` });
    expect(await faults(page, phone), name).toEqual([]);
  };
  const LOST = ['the own throw', 'an open purchase', 'an auction that asks the person', 'building', 'the pound'];
  for (const name of [...LOST, 'an offer of a friend']) {
    test(`a line lost for a minute covers nothing at ${width}x${height}: ${name}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height });
      const served = await arrive(page, context, PHASES[name] as Phase);
      await page.clock.runFor(4000);
      await served.cut();
      await page.clock.runFor(61_000);
      await expect(bar(page).getByRole('button', { name: uk.connection.reload })).toBeVisible();
      await whole(page, `lost-${Object.keys(PHASES).indexOf(name)}`);
    });
  }

  test(`what stands instead of the game is whole at ${width}x${height}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await still(context);
    const served = await room(context, game());
    // Nothing is said yet, then nothing for too long.
    served.is.silent = true;
    await page.clock.install();
    await page.goto(`/g/${GAME}`);
    await expect(page.getByText(uk.connection.loading)).toBeVisible();
    await expect(page.locator('button')).toHaveCount(0);
    await whole(page, 'loading');
    await page.clock.runFor(13_000);
    await expect(bar(page)).toContainText(uk.connection.lost);
    await whole(page, 'loading-lost');
    served.is.silent = false;
    await expect(async () => {
      await page.clock.runFor(500);
      expect(await page.locator('.roll').count()).toBe(1);
    }).toPass({ intervals: [0], timeout: 15_000 });

    // Another tab was faster.
    served.is.late = true;
    served.play([ME, { type: 'roll' }]);
    await page.clock.runFor(700);
    await page.locator('.roll').click();
    await expect(page.locator('.over-toast')).toContainText(uk.toast.conflict);
    await whole(page, 'conflict');

    // The room has newer rules: one reload, then the word of it.
    served.is.newer = true;
    await page.reload();
    await expect.poll(() => served.is.refused).toBe(2);
    await expect(page.getByText(uk.connection.outdated)).toBeVisible();
    await whole(page, 'outdated');
    served.is.newer = false;
    await page.getByRole('button', { name: uk.connection.reload }).click();
    await expect(page.locator('.players')).toBeVisible();

    // There is no such game any more: nothing of it asks the person.
    await expect(page.locator('.card')).toBeVisible();
    await page.route(/\/socket$/, (route) => route.fulfill({ status: 404, json: {} }));
    await served.cut();
    await expect(async () => {
      await page.clock.runFor(1000);
      expect(await page.getByText(uk.connection.gone).count()).toBe(1);
    }).toPass({ intervals: [0], timeout: 15_000 });
    await expect(page.locator('.card')).toHaveCount(0);
    if (pictures) await page.screenshot({ path: `${pictures}/${width}x${height}-gone.png` });
    await expect(page.locator('.middle[role="alert"]')).toBeInViewport({ ratio: WHOLE });
    await page.getByRole('button', { name: uk.connection.home }).click();
    await expect(page.locator('.go[value="long"]')).toBeVisible();
  });
}
