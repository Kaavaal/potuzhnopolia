// A person who plays a whole game with the mouse, and what the room itself says about it.
import type { ServerMessage } from '@game/protocol';
import { type GameState, type Mode, RULES_VERSION, standings } from '@game/rules';
import { expect, type Page } from '@playwright/test';
import { inFull } from '../../src/i18n/money.js';
import { uk } from '../../src/i18n/uk.js';

// Every button a game can be waiting on, the one to press first.
const answers = (page: Page) => [
  page.getByRole('button', { name: /^Купити/ }),
  page.getByRole('button', { name: /^(Пас|Ні, дякую)$/ }),
  page.getByRole('button', { name: /^(До гри|Зрозуміло|Показати підсумок)$/ }),
  page.locator('.roll:enabled'),
];

// The clock of the page is the port through which a test makes the pauses short: the page knows nothing of it.
export const PAUSE = 700;
// A game where nothing can be pressed for this much real time stands still: it fails here, not at the test's limit.
const STILL = 20_000;

// What the room has not answered yet on the line of a page. A `pong` answers a ping and nothing else.
const unanswered = new WeakMap<Page, Set<'line' | 'ping' | 'message'>>();

// Before the page opens its line: `answered` needs it.
export function watchLine(page: Page) {
  unanswered.set(page, new Set());
  page.on('websocket', (socket) => {
    // A page has one line: the one of an address that was left is never said to be closed.
    const open = new Set<'line' | 'ping' | 'message'>(['line']);
    unanswered.set(page, open);
    socket.on('framesent', ({ payload }) => open.add(payload === 'ping' ? 'ping' : 'message'));
    socket.on('framereceived', ({ payload }) => {
      open.delete('line');
      open.delete(payload === 'pong' ? 'ping' : 'message');
    });
    socket.on('close', () => open.clear());
  });
}

// After the clock of a page has run. It is faster than the real room, and the page drops a line that is silent for 10 s
// of that clock: so it goes no further before the room has answered. Until then a question that was answered still
// stands on the screen.
export const answered = (page: Page) => expect.poll(() => unanswered.get(page)?.size, { intervals: [10] }).toBe(0);

export async function start(page: Page, url: string, mode: Mode = 'long') {
  await page.clock.install();
  // As in a tab that has seen the flight over the country: it takes 5 seconds (e2e/world.spec.ts, leave.spec.ts).
  // And in a browser that has seen the tour (e2e/game/tour.spec.ts).
  await page.addInitScript(() => {
    sessionStorage.setItem('flown', '1');
    localStorage.setItem('toured', '1');
  });
  await page.goto(url);
  await page.getByLabel(uk.start.nameLabel).fill('Оля');
  await page.clock.runFor(PAUSE);
  await page.locator(`.go[value="${mode}"]`).click();
  await expect(page.locator('.players')).toBeVisible();
}

export const result = (page: Page) => page.locator('#result-title');

// Presses the first thing the game asks for. Gives back what kept it from that, '' after a press, null when nothing asks.
export async function press(page: Page): Promise<string | null> {
  for (const target of answers(page)) {
    // One look that never waits: the button may go before the next call.
    const button = target.and(page.locator(':enabled'));
    if (!(await button.isVisible())) continue;
    // The clock of the page runs on meanwhile: in an auction «До мого ходу» may go just before the press.
    // A press on a button that is gone or covered gives up, and the loop looks again.
    return button.click({ timeout: 2000 }).then(
      () => '',
      (error: Error) => error.message,
    );
  }
  return null;
}

// Presses what the game asks until `there` says to stop.
export async function play(page: Page, there: () => Promise<boolean>) {
  let pressed = Date.now();
  let refused = '';
  for (let step = 0; step < 1500; step++) {
    await page.clock.runFor(PAUSE);
    if (await there()) return;
    const kept = await press(page);
    if (kept === '') pressed = Date.now();
    if (kept !== null) refused = kept;
    if (Date.now() - pressed > STILL) {
      const screen = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      throw new Error(`the game stands still\n${refused}\non the screen: ${screen}`);
    }
  }
  throw new Error('the game did not get there');
}

// The person's own throw is asked for, so everything the room has said is on the screen.
export const myThrow = (page: Page) => page.locator('.roll.move:enabled', { hasText: uk.button.roll }).isVisible();

// What the standings say, in full sums.
export const rows = (page: Page) =>
  page.locator('.seat').evaluateAll((seats) => seats.map((seat) => seat.getAttribute('aria-label') ?? ''));

// The state of the room, asked anew by a socket of its own.
export async function asked(page: Page): Promise<GameState> {
  const url = new URL(page.url());
  const gameId = url.pathname.split('/').at(-1);
  const token = await page.evaluate((id) => localStorage.getItem(`token:${id}`), gameId);
  const socket = new WebSocket(`ws://${url.host}/api/games/${gameId}/socket`);
  try {
    return await new Promise((resolve, reject) => {
      socket.onerror = () => reject(new Error('the room does not answer'));
      socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token, after: null, rules: RULES_VERSION }));
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(String(data)) as ServerMessage;
        if (message.type === 'snapshot') resolve(message.state);
      };
    });
  } finally {
    socket.close();
  }
}

// Money and worth of every seat on the screen are those of the room.
export async function sameMoney(page: Page) {
  const state = await asked(page);
  const said = await rows(page);
  expect(said).toHaveLength(state.seats.length);
  for (const { seat, netWorth } of standings(state)) {
    const { name, cash } = state.seats[seat] as GameState['seats'][number];
    const row = said.find((text) => text.includes(`, ${name}`)) ?? '';
    expect(row).toContain(uk.standings.cashIs(inFull(cash)));
    expect(row).toContain(uk.standings.worthIs(inFull(netWorth)));
  }
  return state;
}
