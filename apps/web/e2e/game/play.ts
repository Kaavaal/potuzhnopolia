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
const PAUSE = 700;

export async function start(page: Page, url: string, mode: Mode = 'long') {
  await page.clock.install();
  await page.goto(url);
  await page.getByLabel(uk.start.nameLabel).fill('Оля');
  await page.clock.runFor(PAUSE);
  await page.locator(`.go[value="${mode}"]`).click();
  await expect(page.locator('.players')).toBeVisible();
}

export const result = (page: Page) => page.locator('#result-title');

// Presses what the game asks until `there` says to stop.
export async function play(page: Page, there: () => Promise<boolean>) {
  for (let step = 0; step < 1500; step++) {
    await page.clock.runFor(PAUSE);
    if (await there()) return;
    for (const target of answers(page)) {
      if (!(await target.isVisible()) || !(await target.isEnabled())) continue;
      // The clock of the page runs on meanwhile: in an auction «До мого ходу» may go just before the press.
      await target.click({ timeout: 2000 }).catch(() => {});
      break;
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
