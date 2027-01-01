// The sound subscriber with a fake kit and a fake clock: what the person in seat 2 of the recorded game hears.
import { evolve, type GameEvent, type GameState, ROUND_LIMIT, type SeatId, standings, type Trade } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import { type Showing, sound, soundsOf } from '../src/listen/sound.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat as SeatId;
const OTHER = ((ME + 1) % 4) as SeatId;
const THIRD = ((ME + 2) % 4) as SeatId;
const START = recording.start;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

function page(showing: Partial<Showing> = {}) {
  const heard: [string, object][] = [];
  const out = {
    play: (name: string, options?: object) => heard.push([name, { ...options }]),
    pass: (name: string) => heard.push([name, { city: true }]),
    busy: () => 0,
  };
  const store = new Store();
  store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state: START, recent: [] });
  const pace = new Pace();
  const subscriber = sound(store, pace, out, () => ({ walks: false, quick: false, ...showing }));
  return { heard, store, pace, subscriber };
}

// The names one event makes, with everything it left for later.
function hearing(event: GameEvent, shown: GameState = START, after: GameState = evolve(shown, event), showing = {}) {
  const { heard, subscriber } = page(showing);
  expect(subscriber.hear(event, shown, after)).toBeUndefined();
  // The end of a game waits for the podium.
  if (event.type === 'gameFinished') expect(heard).toEqual([]);
  subscriber.cheer('win', false);
  vi.runAllTimers();
  return heard;
}

const trade = (from: SeatId, to: SeatId): Trade => ({
  from,
  to,
  give: { deeds: [], cash: 100_000 },
  take: { deeds: [1], cash: 0 },
});
// A state in which these seats, and no other, have the most.
const ahead = (...first: SeatId[]): GameState => ({
  ...START,
  seats: START.seats.map((seat) => (first.includes(seat.id) ? { ...seat, cash: seat.cash + 5_000_000 } : seat)),
});
const owned = (seat: SeatId): GameState => ({ ...START, deeds: { 1: { owner: seat, floors: 0 } } });

// For every event: what the own seat hears and what it hears of another one.
const TABLE: Record<GameEvent['type'], [(seat: SeatId) => GameEvent, string[], string[]]> = {
  rolled: [(seat) => ({ type: 'rolled', seat, dice: [1, 2] }), ['dice'], ['dice']],
  moved: [(seat) => ({ type: 'moved', seat, from: 0, to: 2 }), ['step', 'step'], ['step', 'step']],
  salaryPaid: [(seat) => ({ type: 'salaryPaid', seat, amount: 1 }), ['coinsIn'], ['coinsIn']],
  purchaseOffered: [(seat) => ({ type: 'purchaseOffered', seat, space: 1, price: 1 }), ['open'], []],
  cannotAfford: [(seat) => ({ type: 'cannotAfford', seat, space: 1, price: 1 }), [], []],
  deedBought: [(seat) => ({ type: 'deedBought', seat, space: 1, price: 1 }), ['buy'], ['buy']],
  purchaseDeclined: [(seat) => ({ type: 'purchaseDeclined', seat, space: 1 }), [], []],
  auctionStarted: [(seat) => ({ type: 'auctionStarted', space: 1, in: [seat] }), ['open'], ['open']],
  bidAsked: [(seat) => ({ type: 'bidAsked', seat }), ['turn'], []],
  bidPlaced: [(seat) => ({ type: 'bidPlaced', seat, space: 1, amount: 1 }), ['tap'], ['tap']],
  bidPassed: [(seat) => ({ type: 'bidPassed', seat, space: 1, reason: 'choice' }), ['tap'], ['tap']],
  auctionWon: [(seat) => ({ type: 'auctionWon', seat, space: 1, amount: 1 }), ['buy'], ['buy']],
  auctionUnsold: [() => ({ type: 'auctionUnsold', space: 1 }), [], []],
  rentPaid: [(seat) => ({ type: 'rentPaid', seat, to: THIRD, space: 1, amount: 1 }), ['rentOut'], ['coinsOut']],
  taxPaid: [(seat) => ({ type: 'taxPaid', seat, space: 4, amount: 1 }), ['coinsOut'], ['coinsOut']],
  cardDrawn: [(seat) => ({ type: 'cardDrawn', seat, space: 2, card: 'grandma' }), [], []],
  cardCollected: [(seat) => ({ type: 'cardCollected', seat, card: 'grandma', amount: 1 }), ['good'], ['good']],
  cardPaid: [(seat) => ({ type: 'cardPaid', seat, card: 'cat-vase', amount: 1 }), ['coinsOut'], ['coinsOut']],
  sentToJail: [(seat) => ({ type: 'sentToJail', seat }), ['tow'], ['tow']],
  finePaid: [(seat) => ({ type: 'finePaid', seat, amount: 1 }), ['coinsOut'], ['coinsOut']],
  jailWaited: [(seat) => ({ type: 'jailWaited', seat }), [], []],
  buildStarted: [(seat) => ({ type: 'buildStarted', seat }), [], []],
  floorBuilt: [(seat) => ({ type: 'floorBuilt', seat, space: 1, cost: 1 }), ['buy'], ['buy']],
  floorSold: [(seat) => ({ type: 'floorSold', seat, space: 1, amount: 1 }), ['coinsIn'], ['coinsIn']],
  deedSold: [(seat) => ({ type: 'deedSold', seat, space: 1, amount: 1 }), ['coinsIn'], ['coinsIn']],
  wentBankrupt: [(seat) => ({ type: 'wentBankrupt', seat, creditor: null, place: 4 }), ['bad'], ['bad']],
  tradeProposed: [(seat) => ({ type: 'tradeProposed', trade: trade(THIRD, seat) }), ['proposal'], ['proposal']],
  tradeAccepted: [(seat) => ({ type: 'tradeAccepted', trade: trade(seat, THIRD) }), ['agreed'], ['agreed']],
  tradeDeclined: [(seat) => ({ type: 'tradeDeclined', trade: trade(seat, THIRD) }), ['refused'], ['refused']],
  turnStarted: [(seat) => ({ type: 'turnStarted', seat, round: 1 }), ['turn'], []],
  gameFinished: [
    (seat) => ({ type: 'gameFinished', reason: 'round_limit', winner: seat, standings: [] }),
    ['win', 'clap'],
    ['winBot', 'clap'],
  ],
};

describe('the sound of every event', () => {
  it.each(Object.entries(TABLE))('%s', (_, [event, mine, theirs]) => {
    for (const [seat, names, loud] of [
      [ME, mine, 1],
      [OTHER, theirs, 0.42],
    ] as const) {
      // Deeds and bids need their state; a choice reads it and changes nothing, so the start does for both sides.
      const shown = {
        ...ahead(seat),
        deeds: owned(THIRD).deeds,
        auction: { space: 1, price: 0, leader: null, seat, in: [seat] },
      };
      const made = event(seat);
      const heard = hearing(made, shown, shown);
      expect(heard.map(([name]) => name)).toEqual(names);
      // A win and its applause are whole for everybody.
      if (made.type !== 'gameFinished')
        for (const [, options] of heard) expect(options).toMatchObject({ v: expect.closeTo(loud) });
    }
  });

  it('gives a throw the time the dice take', () => {
    const roll = (seat: SeatId, showing: Partial<Showing>) =>
      hearing({ type: 'rolled', seat, dice: [1, 2] }, START, START, showing)[0]?.[1];
    expect(roll(ME, {})).toMatchObject({ ms: 300 });
    expect(roll(ME, { walks: true, quick: true })).toMatchObject({ ms: 950 });
    expect(roll(OTHER, { walks: true, quick: true })).toMatchObject({ ms: 480 });
  });

  it('gives the steps the voice of the piece, six at most', () => {
    const heard = hearing({ type: 'moved', seat: ME, from: 38, to: 9 });
    expect(heard.map(([, options]) => options)).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => ({ kind: START.seats[ME]?.piece, n, v: 1 })),
    );
  });

  it('leaves the steps of a walking piece to the walk', () => {
    const { heard, subscriber } = page({ walks: true });
    const event = { type: 'moved', seat: OTHER, from: 0, to: 3 } as const;
    subscriber.hear(event, START, evolve(START, event));
    vi.runAllTimers();
    expect(heard).toEqual([]);
    subscriber.step(OTHER);
    expect(heard).toEqual([['step', { kind: START.seats[OTHER]?.piece, n: 1, v: 0.42 }]]);
  });

  it('adds the whole district to a purchase and to a trade that complete it', () => {
    const two = (seat: SeatId): GameState => ({ ...START, deeds: { 1: { owner: seat, floors: 0 } } });
    const bought = { type: 'deedBought', seat: ME, space: 3, price: 1 } as const;
    expect(hearing(bought, two(ME)).map(([name]) => name)).toEqual(['buy', 'district']);
    const deal = { from: OTHER, to: ME, give: { deeds: [3], cash: 0 }, take: { deeds: [], cash: 100_000 } };
    const both = { ...START, deeds: { 1: { owner: ME, floors: 0 }, 3: { owner: OTHER, floors: 0 } } };
    expect(hearing({ type: 'tradeAccepted', trade: deal }, both)).toEqual([
      ['agreed', { coins: -1, v: 1 }],
      ['district', { v: 1 }],
    ]);
  });

  it('knocks softer for the person’s own no, and softer still for two others', () => {
    const no = (from: SeatId, to: SeatId) =>
      hearing({ type: 'tradeDeclined', trade: trade(from, to) }, START, START)[0]?.[1];
    expect(no(ME, OTHER)).toEqual({ v: 1 });
    expect(no(OTHER, ME)).toEqual({ v: 0.6 });
    expect(no(OTHER, THIRD)).toEqual({ v: 0.42 });
  });

  it('rings the bell three times when the last round begins, and only then', () => {
    const last = ROUND_LIMIT[START.mode];
    const turn = { type: 'turnStarted', seat: OTHER, round: last } as const;
    expect(hearing(turn, { ...START, round: last - 1 }).map(([name]) => name)).toEqual(['bell', 'bell', 'bell']);
    expect(hearing(turn, { ...START, round: last })).toEqual([]);
  });
});

describe('a draw', () => {
  const last = (shown: GameState, winner: SeatId): GameEvent => ({
    type: 'gameFinished',
    reason: 'round_limit',
    winner,
    standings: standings(shown),
  });
  it('is a whole win for the person who shares it, whoever the rules name', () => {
    expect(hearing(last(ahead(0, ME), 0), ahead(0, ME)).map(([name]) => name)).toEqual(['win', 'clap']);
    expect(hearing(last(ahead(0, 1), 0), ahead(0, 1)).map(([name]) => name)).toEqual(['winBot', 'clap']);
  });
});

describe('thinning and pile-up', () => {
  const tap = (seat: SeatId): GameEvent => ({ type: 'bidPlaced', seat, space: 1, amount: 1 });
  const buy = (seat: SeatId): GameEvent => ({ type: 'deedBought', seat, space: 1, price: 1 });

  // The names heard when each event comes so many milliseconds after the one before.
  function told(quick: boolean, events: [number, GameEvent][]) {
    const { heard, subscriber } = page({ quick });
    for (const [ms, event] of events) {
      vi.advanceTimersByTime(ms);
      subscriber.hear(event, START, START);
    }
    return heard.map(([name]) => name);
  }

  it('does not pile the same sound up', () => {
    expect(
      told(false, [
        [0, tap(ME)],
        [44, tap(ME)],
        [1, tap(ME)],
      ]),
    ).toEqual(['tap', 'tap']);
    expect(
      told(false, [
        [0, tap(OTHER)],
        [59, tap(OTHER)],
        [1, tap(OTHER)],
      ]),
    ).toEqual(['tap', 'tap']);
  });

  it('thins the others out at the fast speeds and never the person’s own', () => {
    const near: [number, GameEvent][] = [
      [0, tap(OTHER)],
      [149, buy(OTHER)],
      [0, buy(ME)],
      [40, tap(OTHER)],
      [1, tap(OTHER)],
    ];
    expect(told(true, near)).toEqual(['tap', 'buy', 'tap']);
    expect(told(false, near)).toEqual(['tap', 'buy', 'tap']);
    expect(
      told(true, [
        [0, buy(OTHER)],
        [149, tap(OTHER)],
      ]),
    ).toEqual(['buy']);
  });

  it('lets every second step of another through at the fast speeds', () => {
    const { heard, subscriber } = page({ walks: true, quick: true });
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(200);
      subscriber.step(OTHER);
    }
    expect(heard).toHaveLength(2);
  });

  it('adds nothing to a kit that is full', () => {
    const played: string[] = [];
    const out = { play: (name: string) => played.push(name), pass: () => {}, busy: () => 27 };
    sound(new Store(), new Pace(), out).hear(tap(ME), START, START);
    expect(played).toEqual([]);
  });
});

describe('silence', () => {
  it('says nothing while a turn is played in a hurry, and drops what waited', () => {
    const { heard, pace, subscriber } = page();
    const move = { type: 'moved', seat: ME, from: 0, to: 5 } as const;
    subscriber.hear(move, START, evolve(START, move));
    vi.advanceTimersByTime(0);
    pace.hurry();
    subscriber.hurry();
    pace.hurried = false;
    vi.runAllTimers();
    expect(heard).toHaveLength(1);

    pace.hurry();
    subscriber.hear({ type: 'sentToJail', seat: ME }, START, START);
    expect(heard).toHaveLength(1);
    // The end of the game is heard after a play-out too.
    subscriber.hear(
      { type: 'gameFinished', reason: 'last_standing', winner: OTHER, standings: [] },
      START,
      ahead(OTHER),
    );
    subscriber.cheer('win', false);
    vi.runAllTimers();
    expect(heard.map(([name]) => name)).toEqual(['step', 'winBot', 'clap']);
  });

  it('tells the win once, the fireworks softer behind the result, and nothing of a win a snapshot came over', () => {
    const { heard, subscriber } = page();
    const won: GameEvent = { type: 'gameFinished', reason: 'round_limit', winner: ME, standings: [] };
    subscriber.hear(won, START, START);
    for (const cue of ['land', 'win', 'win', 'boom'] as const) subscriber.cheer(cue, false);
    vi.runAllTimers();
    subscriber.cheer('boom', true);
    expect(heard.map(([name]) => name)).toEqual(['step', 'boom', 'win', 'clap', 'boom']);
    const [first, second] = heard.filter(([name]) => name === 'boom').map(([, { v }]: [string, { v?: number }]) => v);
    expect(second).toBeLessThan(first as number);

    subscriber.hear(won, START, START);
    subscriber.snapshot();
    subscriber.cheer('win', false);
    vi.runAllTimers();
    expect(heard).toHaveLength(5);
  });

  it('keeps nothing of a hurried turn for the turn after it', () => {
    const { heard, pace, subscriber } = page();
    const last = ROUND_LIMIT[START.mode];
    const deal = { from: OTHER, to: ME, give: { deeds: [3], cash: 0 }, take: { deeds: [], cash: 100_000 } };
    const both = { ...START, deeds: { 1: { owner: ME, floors: 0 }, 3: { owner: OTHER, floors: 0 } } };
    const hurried: [GameEvent, GameState][] = [
      [{ type: 'tradeAccepted', trade: deal }, both],
      [{ type: 'deedBought', seat: ME, space: 3, price: 1 }, owned(ME)],
      [{ type: 'moved', seat: ME, from: 0, to: 5 }, START],
      [
        { type: 'turnStarted', seat: OTHER, round: last },
        { ...START, round: last - 1 },
      ],
    ];
    pace.hurry();
    subscriber.hurry();
    for (const [event, shown] of hurried) subscriber.hear(event, shown, evolve(shown, event));
    subscriber.step(ME);
    pace.hurried = false;
    vi.runAllTimers();
    expect(heard).toEqual([]);
  });

  it('says nothing for a snapshot, and leaves no timer when stopped', () => {
    const { heard, subscriber } = page();
    const move = { type: 'moved', seat: ME, from: 0, to: 5 } as const;
    subscriber.hear(move, START, evolve(START, move));
    subscriber.snapshot();
    subscriber.hear(move, START, evolve(START, move));
    subscriber.stop();
    vi.runAllTimers();
    expect(heard).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the recorded game', () => {
  it('is heard from start to end', () => {
    const { heard, subscriber } = page();
    let state = START;
    for (const event of recording.batches.flatMap((batch) => batch.events)) {
      const after = evolve(state, event);
      expect(soundsOf(event, state, after, ME)).toBeInstanceOf(Array);
      subscriber.hear(event, state, after);
      vi.advanceTimersByTime(1000);
      state = after;
    }
    expect(state).toEqual(recording.end);
    expect(new Set(heard.map(([name]) => name)).size).toBeGreaterThan(10);
  });
});
