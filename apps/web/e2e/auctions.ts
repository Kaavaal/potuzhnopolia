// Every state of the auction window (design-spec.md section 8) as the room could send it, with the longest names the
// protocol takes and the largest sums.
import type { Deadline } from '@game/protocol';
import { BOARD, type GameEvent, type GameState, type SeatId } from '@game/rules';
import type { Page } from '@playwright/test';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recording } from '../test/helpers/room.js';

type Lot = NonNullable<GameState['auction']>;
export interface Shown {
  state: GameState;
  recent?: GameEvent[];
  yourSeat?: SeatId | null;
  deadline?: Deadline;
  // Of the state; that of `recent` alone when the page is to know the whole game.
  version?: number;
}

export const ME: SeatId = 0;
const NAMES = ['Щ'.repeat(12), 'WWWWWWWWWWWW', 'Жанна-Софія', 'Пампушка'];
const RICH = 112_340_000;

// `cash` is what the seat in turn has, `mine` the person. The place is the dearest one.
export function table(
  auction: Partial<Lot>,
  { turn = ME as SeatId, cash = RICH, mine = RICH, space = 39, names = NAMES, people = [ME] as SeatId[] } = {},
): GameState {
  const seats = recording.start.seats.map((seat, i) => {
    const human = people.includes(i as SeatId);
    return {
      ...seat,
      kind: human ? ('human' as const) : ('bot' as const),
      bot: human ? null : ('steady' as const),
      name: names[i] as string,
      piece: MOCKUP.seats[i]?.piece ?? seat.piece,
      position: i === turn ? space : (MOCKUP.seats[i]?.position ?? 0),
      cash: i === turn ? cash : i === ME ? mine : RICH,
    };
  });
  const { [space]: _, ...deeds } = MOCKUP.deeds;
  const asked = ((turn + 1) % 4) as SeatId;
  const lot: Lot = { space, price: 0, leader: null, seat: asked, in: [0, 1, 2, 3], ...auction };
  return { ...recording.start, round: 7, turn, phase: 'auction', deeds, seats, auction: lot };
}

export const bid = (seat: SeatId, amount: number): GameEvent => ({ type: 'bidPlaced', seat, space: 39, amount });
export const pass = (seat: SeatId, reason: 'choice' | 'cash' = 'choice'): GameEvent => ({
  type: 'bidPassed',
  seat,
  space: 39,
  reason,
});
const PRICE = BOARD[39]?.price as number;

export const STATES: Record<string, Shown> = {
  'own-refusal': { state: table({}) },
  'bot-refusal': { state: table({}, { turn: 2 }) },
  'own-short': { state: table({}, { cash: 1_450_000 }) },
  'bot-short': { state: table({}, { turn: 1, cash: 1_450_000 }) },
  'asked-first': { state: table({ seat: ME, in: [0, 2, 3] }), recent: [pass(1, 'cash')] },
  'asked-again': {
    state: table({ seat: ME, price: 3_600_000, leader: 3, in: [0, 3] }, { turn: 2 }),
    recent: [bid(3, 2_100_000), bid(ME, 2_600_000), pass(1, 'cash'), pass(2), bid(3, 3_600_000)],
  },
  'bot-thinks': {
    state: table({ seat: 2, price: 3_600_000, leader: 1, in: [0, 1, 2, 3] }),
    recent: [bid(1, 2_100_000), bid(2, 2_600_000), bid(3, 3_100_000), bid(1, 3_600_000)],
  },
  holds: {
    state: table({ seat: 1, price: 2_600_000, leader: ME, in: [0, 1, 3] }, { turn: 2 }),
    recent: [bid(3, 2_100_000), bid(ME, 2_600_000)],
  },
  passed: {
    state: table({ seat: 1, price: 2_600_000, leader: 3, in: [1, 3] }, { turn: 2 }),
    recent: [bid(1, 2_100_000), pass(ME), pass(2), bid(3, 2_600_000)],
  },
  'no-cash': {
    state: table({ seat: 1, price: 2_600_000, leader: 3, in: [1, 3] }, { turn: 2, mine: 1_450_000 }),
    recent: [pass(ME, 'cash'), bid(1, 2_100_000), pass(2), bid(3, 2_600_000)],
  },
  viewer: {
    state: table({ seat: 1, price: 2_600_000, leader: 3, in: [0, 1, 3] }, { turn: 2 }),
    recent: [bid(3, 2_600_000), pass(2)],
    yourSeat: null,
  },
  'friend-thinks': {
    state: table({ seat: 1, price: 2_600_000, leader: 3 }, { turn: 2, people: [0, 1] }),
    recent: [bid(3, 2_600_000)],
    deadline: { seat: 1, leftMs: 14_000 },
  },
  'seconds-left': {
    state: table({ seat: ME, price: 2_600_000, leader: 3 }, { turn: 2, people: [0, 1] }),
    recent: [bid(3, 2_600_000)],
    deadline: { seat: ME, leftMs: 14_000 },
  },
};

// How each way to end comes after a pass or a bid of a bot.
export const ENDS: Record<string, { from: GameState; events: GameEvent[]; said: string }> = {
  'won-by-me': {
    from: table({ seat: 3, price: PRICE, leader: ME, in: [0, 3] }, { turn: 2 }),
    events: [pass(3), { type: 'auctionWon', seat: ME, space: 39, amount: PRICE }],
    said: 'Буковель ваше за 4,2 млн ₴',
  },
  'won-by-bot': {
    from: table({ seat: 3, price: PRICE, leader: 1, in: [1, 3] }, { turn: 2 }),
    events: [pass(3), { type: 'auctionWon', seat: 1, space: 39, amount: PRICE }],
    said: 'WWWWWWWWWWWW забирає Буковель за 4,2 млн ₴',
  },
  unsold: {
    from: table({ seat: 2, in: [2] }, { turn: 2 }),
    events: [pass(2), { type: 'auctionUnsold', space: 39 }],
    said: 'Ніхто не взявБуковель лишається в банку',
  },
};

export const GAME = '00000000-0000-4000-8000-000000000000';

// Draws a state; `after` lets more events come. What the page sends is kept in `acts`.
export async function open(page: Page, { state, recent = [], yourSeat = ME, deadline, version = 1 }: Shown) {
  const acts: string[] = [];
  let send = (_: object) => {};
  await page.routeWebSocket(/\/api\/games\/[^/]+\/socket$/, (ws) => {
    send = (message) => ws.send(JSON.stringify(message));
    ws.onMessage((text) => {
      const message = JSON.parse(String(text) === 'ping' ? '{}' : String(text));
      if (message.type === 'act') acts.push(message.action.type);
      if (message.type !== 'hello') return;
      send({ type: 'snapshot', yourSeat, host: ME, version, state, recent });
      const seats = state.seats.map(() => ({ online: true, away: false }));
      send({ type: 'table', seats, deadline: deadline ?? null });
    });
  });
  await page.goto(`/g/${GAME}`);
  await page.locator('.players').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const tell = (deadline: Deadline | null = null) =>
    send({ type: 'table', seats: state.seats.map(() => ({ online: true, away: false })), deadline });
  return {
    acts,
    // The room's word of who is here and how long is left.
    tell,
    // Another state on the same page, as after a hello: the board stays.
    draw(next: Shown) {
      const seats = next.state.seats.map(() => ({ online: true, away: false }));
      const seat = next.yourSeat === undefined ? ME : next.yourSeat;
      send({
        type: 'snapshot',
        yourSeat: seat,
        host: ME,
        version: ++version,
        state: next.state,
        recent: next.recent ?? [],
      });
      send({ type: 'table', seats, deadline: next.deadline ?? null });
    },
    after(events: GameEvent[], deadline?: Deadline) {
      const from = version;
      version += events.length;
      send({ type: 'events', from, version, events });
      if (deadline) tell(deadline);
    },
  };
}

// The same page without a graphics card: the still board, where the 3D one proves nothing.
export const still = (page: Page) =>
  page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (getContext as (...all: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof getContext;
  });
