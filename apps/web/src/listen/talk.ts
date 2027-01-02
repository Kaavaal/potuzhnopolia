// The bots speak at the table (docs/architecture.md section 8): what happens is told to talk/when.js, which says who
// speaks and for how long, and the bubble of the layer shows it. Nothing waits for it.
import {
  BOARD,
  type BotProfile,
  type GameEvent,
  type GameState,
  holdsDistrict,
  type Piece,
  type Seat,
  type SeatId,
} from '@game/rules';
import type { Pace } from '../game/playback.js';
import type { Store } from '../game/store.svelte.js';
import type { Subscriber } from '../game/subscribers.js';
import { money } from '../i18n/money.js';
import { vocative } from '../i18n/names.js';
import type { Line } from '../over/bubble.js';
import { createTalk, type Heard, WHEN } from '../talk/when.js';
import { placeShort } from './board.js';

export interface Bubbles {
  say(line: Line): void;
  hush(): void;
}

type Said = Heard extends infer H ? (H extends Heard ? Omit<H, 'bot' | 'others'> : never) : never;
// Who it is about: a seat, or whichever bot of the game.
type Report = [SeatId | 'any', Said];
type Choice = {
  [T in GameEvent['type']]: (
    event: Extract<GameEvent, { type: T }>,
    after: GameState,
    me: SeatId | null,
  ) => Report | null;
};

const none = () => null;

// The person has bought or built and has little left.
const bold = (seat: SeatId, after: GameState, me: SeatId | null): Report | null =>
  seat === me && (after.seats[seat]?.cash ?? 0) < WHEN.boldLeft ? ['any', { event: 'youBold' }] : null;

// The events of talk/README.md. Those of a bot that is not one, the person's own seat, are dropped later.
const CHOICE: Choice = {
  rolled: none,
  // Said when the walk is over, with the next event.
  moved: ({ seat, to }) => (BOARD[to]?.type === 'rest' ? [seat, { event: 'park' }] : null),
  salaryPaid: ({ seat, amount }) => [seat, { event: 'start', sum: amount }],
  purchaseOffered: none,
  cannotAfford: none,
  deedBought: ({ seat, space }, after, me) => {
    if (seat === me) return bold(seat, after, me);
    return [seat, holdsDistrict(after, seat, space) ? { event: 'group' } : { event: 'buy', place: placeShort(space) }];
  },
  purchaseDeclined: ({ seat }) => [seat, { event: 'refuse' }],
  auctionStarted: none,
  bidAsked: none,
  bidPlaced: none,
  bidPassed: none,
  auctionWon: ({ seat }, after, me) => bold(seat, after, me),
  auctionUnsold: none,
  rentPaid: ({ seat, to, amount }, _, me) => {
    if (to === me) return [seat, { event: 'payYou', sum: amount }];
    return seat === me ? [to, { event: 'rentYou', sum: amount }] : null;
  },
  taxPaid: none,
  cardDrawn: none,
  cardCollected: ({ seat, amount }) => [seat, { event: 'cardPlus', sum: amount }],
  cardPaid: ({ seat, amount }) => [seat, { event: 'cardMinus', sum: amount }],
  sentToJail: ({ seat }) => [seat, { event: 'tow' }],
  finePaid: none,
  jailWaited: none,
  buildStarted: none,
  floorBuilt: ({ seat }, after, me) => (seat === me ? bold(seat, after, me) : [seat, { event: 'build' }]),
  floorSold: none,
  deedSold: none,
  wentBankrupt: ({ seat }) => [seat, { event: 'bankrupt' }],
  tradeProposed: none,
  // Of two bots the one that was asked.
  tradeAccepted: ({ trade: { from, to } }, after) => [after.seats[to]?.bot ? to : from, { event: 'deal' }],
  tradeDeclined: ({ trade: { from, to } }, after) =>
    after.seats[to]?.bot ? [to, { event: 'noDeal' }] : [from, { event: 'turnedDown' }],
  turnStarted: none,
  // The winner's line stands in the result (finale/line.ts).
  gameFinished: none,
};

const QUIET = 'quietBots';

function remembered() {
  try {
    return localStorage.getItem(QUIET) === '1';
  } catch {
    return false;
  }
}

export function talk(
  store: Pick<Store, 'yourSeat'>,
  pace: Pick<Pace, 'hurried'>,
  bubbles: Bubbles,
  { random = Math.random } = {},
) {
  let quiet = remembered();
  let voices: ReturnType<typeof createTalk> | undefined;
  // The bots whose cash is low and was told of.
  const poor = new Set<SeatId>();
  // Stands on the parking, to be said when the walk is over.
  let parked: Report | null = null;
  // The turn has had its youThink.
  let thought = false;
  let thinking: ReturnType<typeof setTimeout> | undefined;
  // The bubbles that are planned or on the table.
  let timers: ReturnType<typeof setTimeout>[] = [];

  function unsay() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    bubbles.hush();
  }

  // Nothing is left on the table and nothing comes.
  function drop() {
    clearTimeout(thinking);
    parked = null;
    unsay();
  }

  // Once a game, from the first state the page sees: the names and pieces do not change.
  function meet(state: GameState) {
    const bots = state.seats.filter((seat): seat is Seat & { bot: BotProfile } => seat.bot !== null);
    const names = Object.fromEntries(bots.map(({ bot, name }) => [bot, { name, voc: vocative(name) }]));
    const pieces: Partial<Record<BotProfile, Piece>> = Object.fromEntries(bots.map(({ bot, piece }) => [bot, piece]));
    const own = store.yourSeat === null ? undefined : state.seats[store.yourSeat]?.piece;
    const made = createTalk({ money, now: () => performance.now(), random, names, pieces, ...(own && { own }) });
    made.setQuiet(quiet);
    for (const seat of state.seats) if (seat.cash < WHEN.lowBelow) poor.add(seat.id);
    return made;
  }

  function tell([by, said]: Report, state: GameState) {
    const bots = state.seats.filter((seat) => seat.bot && !seat.bankrupt);
    const seat = by === 'any' ? bots[Math.floor(random() * bots.length)] : state.seats[by];
    // A bot that is out of the game says only that it is.
    if (!voices || !seat?.bot || (seat.bankrupt && said.event !== 'bankrupt')) return;
    const others = bots.flatMap((one) => one.bot ?? []);
    const out = voices.hear({ ...said, bot: seat.bot, others } as Heard);
    if (out.length === 0) return;
    unsay();
    for (const { bot, text, sr, at, ms } of out) {
      const { id, name, piece } = state.seats.find((one) => one.bot === bot) as Seat;
      timers.push(
        setTimeout(() => bubbles.say({ seat: id, name, piece, text, sr }), at),
        setTimeout(() => bubbles.hush(), at + ms),
      );
    }
  }

  // Cash that has fallen low, told once until it is well above again.
  function fallen(state: GameState): Report[] {
    return state.seats.flatMap((seat): Report[] => {
      if (seat.cash > WHEN.lowReset) poor.delete(seat.id);
      if (seat.cash >= WHEN.lowBelow || poor.has(seat.id)) return [];
      poor.add(seat.id);
      return [[seat.id, { event: 'low' }]];
    });
  }

  // The window of the person's purchase is open; any event after means it is answered.
  function wait(state: GameState) {
    if (thought) return;
    thinking = setTimeout(() => {
      thought = true;
      tell(['any', { event: 'youThink' }], state);
    }, WHEN.thinkAfter);
  }

  return {
    name: 'talk',
    hear(event: GameEvent, shown: GameState, after: GameState) {
      clearTimeout(thinking);
      if (event.type === 'gameFinished') return drop();
      voices ??= meet(shown);
      if (event.type === 'turnStarted') thought = false;
      const me = store.yourSeat;
      const report = (CHOICE[event.type] as Choice['rolled'])(event as never, after, me);
      const late = parked;
      parked = event.type === 'moved' ? report : null;
      // In the order of the game: the first that is spoken about silences the rest.
      const reports = [late, parked ? null : report, ...fallen(after)];
      // What a hurry passes by is not said later either.
      if (!pace.hurried) for (const one of reports) if (one) tell(one, after);
      if (event.type === 'purchaseOffered' && event.seat === me) wait(after);
    },
    hurry: drop,
    snapshot(state: GameState) {
      drop();
      thought = false;
      voices ??= meet(state);
      poor.clear();
      for (const seat of state.seats) if (seat.cash < WHEN.lowBelow) poor.add(seat.id);
      // The window of a purchase is open again.
      if (state.status === 'active' && state.phase === 'buy' && state.turn === store.yourSeat) wait(state);
    },
    // The page is left.
    stop: drop,
    // «Тиша», for the switch of the settings.
    get quiet() {
      return quiet;
    },
    setQuiet(on: boolean) {
      quiet = on;
      voices?.setQuiet(on);
      try {
        localStorage.setItem(QUIET, on ? '1' : '');
      } catch {
        // Without storage the choice lasts as long as the page.
      }
      if (on) unsay();
    },
  } satisfies Subscriber & Record<string, unknown>;
}
