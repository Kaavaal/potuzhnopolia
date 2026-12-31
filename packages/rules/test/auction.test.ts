// rules.md section 7: the auction.
import { describe, expect, it } from 'vitest';
import {
  type Action,
  actor,
  apply,
  evolve,
  type GameEvent,
  type GameState,
  IllegalAction,
  legalActions,
  nextBid,
  type SeatId,
  type SeatSetup,
} from '../src/index.js';
import { BOTS, chance, game, roll } from './table.js';

const act = (state: GameState, type: 'buy' | 'decline' | 'bid' | 'pass') =>
  apply(state, actor(state), { type }, chance(1, 1));

// The actions one after another, with all their events.
function play(state: GameState, ...types: ('decline' | 'bid' | 'pass')[]) {
  const events: GameEvent[] = [];
  let current = state;
  for (const type of types) {
    const step = act(current, type);
    current = step.state;
    events.push(...step.events);
  }
  return { state: current, events };
}

// The seat in turn is offered Фора (1 900 000, space 16).
const atFora = (turn: SeatId = 0, change: Parameters<typeof game>[0] = {}, setup = BOTS) =>
  roll(
    game({ ...change, turn, seats: { ...change.seats, [turn]: { position: 13, ...change.seats?.[turn] } } }, setup),
    1,
    2,
  ).state;

describe('the example of rules.md section 7', () => {
  // Бублик is in turn; Калач sits after them, then the person, then Гречка.
  const setup = [BOTS[0], BOTS[1], BOTS[2], { kind: 'human', name: 'Оля', piece: 'corn' }] as SeatSetup[];
  const KALACH: SeatId = 2;
  const PERSON: SeatId = 3;

  it('gives exactly its events', () => {
    const offered = atFora(1, {}, setup);
    const { state, events } = play(offered, 'decline', 'bid', 'bid', 'pass', 'pass', 'bid', 'pass');
    expect(events).toEqual([
      { type: 'purchaseDeclined', seat: 1, space: 16 },
      { type: 'auctionStarted', space: 16, in: [KALACH, PERSON, 0, 1] },
      { type: 'bidAsked', seat: KALACH },
      { type: 'bidPlaced', seat: KALACH, space: 16, amount: 950_000 },
      { type: 'bidAsked', seat: PERSON },
      { type: 'bidPlaced', seat: PERSON, space: 16, amount: 1_150_000 },
      { type: 'bidAsked', seat: 0 },
      { type: 'bidPassed', seat: 0, space: 16, reason: 'choice' },
      { type: 'bidAsked', seat: 1 },
      { type: 'bidPassed', seat: 1, space: 16, reason: 'choice' },
      { type: 'bidAsked', seat: KALACH },
      { type: 'bidPlaced', seat: KALACH, space: 16, amount: 1_350_000 },
      { type: 'bidAsked', seat: PERSON },
      { type: 'bidPassed', seat: PERSON, space: 16, reason: 'choice' },
      { type: 'auctionWon', seat: KALACH, space: 16, amount: 1_350_000 },
      { type: 'turnStarted', seat: 2, round: 1 },
    ]);
    expect(state).toMatchObject({ phase: 'roll', auction: null });
    expect(state.deeds[16]).toEqual({ owner: KALACH, floors: 0 });
    expect(state.seats.map((seat) => seat.cash)).toEqual([15_000_000, 15_000_000, 13_650_000, 15_000_000]);
    expect(events.reduce(evolve, offered)).toEqual(state);
  });

  it('shows the standing bid, who holds it, who is in and the next bid at the decision of a person', () => {
    const { state } = play(atFora(1, {}, setup), 'decline', 'bid');
    expect(state.auction).toEqual({ space: 16, price: 950_000, leader: KALACH, seat: PERSON, in: [2, 3, 0, 1] });
    expect(nextBid(state)).toBe(1_150_000);
  });

  it('goes on the same from a state that was stored in the middle', () => {
    const { state } = play(atFora(1, {}, setup), 'decline', 'bid');
    const stored = JSON.parse(JSON.stringify(state)) as GameState;
    expect(play(stored, 'bid', 'pass', 'pass', 'pass')).toEqual(play(state, 'bid', 'pass', 'pass', 'pass'));
  });
});

describe('the next bid', () => {
  // half the price, then the price plus one step
  it.each([
    ['Кулиничі, 600 000', 1, 300_000, 400_000],
    ['Фора, 1 900 000', 16, 950_000, 1_150_000],
    ['Нова пошта, 2 000 000', 15, 1_000_000, 1_200_000],
    ['Rozetka, 2 900 000', 29, 1_450_000, 1_750_000],
    ['Буковель, 4 200 000', 39, 2_100_000, 2_600_000],
  ])('of %s', (_name, space, first, second) => {
    const auction = { space, price: 0, leader: null, seat: 0 as SeatId, in: [0, 1] as SeatId[] };
    const state: GameState = { ...game(), phase: 'auction', auction };
    expect(nextBid(state)).toBe(first);
    expect(nextBid({ ...state, auction: { ...auction, price: first, leader: 1 } })).toBe(second);
  });

  it('is nothing outside an auction', () => {
    expect(nextBid(game())).toBe(0);
  });
});

describe('an auction', () => {
  it('leaves the place with the bank when all pass, and the turn goes on after the seat in turn', () => {
    const { state, events } = play(atFora(2), 'decline', 'pass', 'pass', 'pass', 'pass');
    expect(events.slice(-3)).toEqual([
      { type: 'bidPassed', seat: 2, space: 16, reason: 'choice' },
      { type: 'auctionUnsold', space: 16 },
      { type: 'turnStarted', seat: 3, round: 1 },
    ]);
    expect(state).toMatchObject({ phase: 'roll', auction: null, deeds: {} });
  });

  it('passes on the turn from the seat in turn, not from the winner', () => {
    const { state } = play(atFora(), 'decline', 'pass', 'pass', 'bid', 'pass');
    expect(state.deeds[16]?.owner).toBe(3);
    expect(state.turn).toBe(1);
  });

  it('is won by the last seat in it as soon as it bids', () => {
    const { events } = play(atFora(), 'decline', 'pass', 'pass', 'pass', 'bid');
    expect(events.slice(-3)).toEqual([
      { type: 'bidPlaced', seat: 0, space: 16, amount: 950_000 },
      { type: 'auctionWon', seat: 0, space: 16, amount: 950_000 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
  });

  it('never asks the leader against its own bid', () => {
    const { events } = play(atFora(), 'decline', 'bid', 'pass', 'pass', 'pass');
    expect(events.filter((event) => event.type === 'bidAsked' && event.seat === 1)).toHaveLength(1);
    expect(events).toContainEqual({ type: 'auctionWon', seat: 1, space: 16, amount: 950_000 });
  });

  it('passes a seat with less cash than the next bid and never asks it', () => {
    const offered = atFora(0, { seats: { 1: { cash: 900_000 }, 3: { cash: 1_100_000 } } });
    const { events } = play(offered, 'decline', 'bid');
    expect(events.slice(2)).toEqual([
      { type: 'bidPassed', seat: 1, space: 16, reason: 'cash' },
      { type: 'bidAsked', seat: 2 },
      { type: 'bidPlaced', seat: 2, space: 16, amount: 950_000 },
      { type: 'bidPassed', seat: 3, space: 16, reason: 'cash' },
      { type: 'bidAsked', seat: 0 },
    ]);
  });

  it('lets a seat bid its last hryvnia', () => {
    const { state } = play(atFora(0, { seats: { 1: { cash: 950_000 } } }), 'decline', 'bid', 'pass', 'pass', 'pass');
    expect(state.seats[1]?.cash).toBe(0);
    expect(state.deeds[16]?.owner).toBe(1);
  });

  it('ends at once when nobody has the cash', () => {
    const poor = { cash: 900_000 };
    const { state, events } = roll(game({ seats: { 0: { ...poor, position: 13 }, 1: poor, 2: poor, 3: poor } }), 1, 2);
    expect(events.map((event) => event.type).slice(2)).toEqual([
      'cannotAfford',
      'auctionStarted',
      'bidPassed',
      'bidPassed',
      'bidPassed',
      'bidPassed',
      'auctionUnsold',
      'turnStarted',
    ]);
    expect(state).toMatchObject({ phase: 'roll', turn: 1, auction: null });
  });

  it('asks a seat in the pound and leaves out a bankrupt one', () => {
    const { events } = play(atFora(0, { seats: { 1: { bankrupt: true, cash: 0 }, 2: { inJail: true } } }), 'decline');
    expect(events.slice(1)).toEqual([
      { type: 'auctionStarted', space: 16, in: [2, 3, 0] },
      { type: 'bidAsked', seat: 2 },
    ]);
  });

  it('after the last turn of the last round ends the game', () => {
    const offered = atFora(3, { round: 40 });
    const { state, events } = play(offered, 'decline', 'pass', 'pass', 'pass', 'pass');
    expect(events.at(-1)).toMatchObject({ type: 'gameFinished', reason: 'round_limit' });
    expect(state).toMatchObject({ status: 'finished', auction: null, phase: 'roll' });
  });

  it('is for the seat that is asked only', () => {
    const { state } = play(atFora(), 'decline', 'pass');
    expect(actor(state)).toBe(2);
    expect(legalActions(state, 2)).toEqual([{ type: 'bid' }, { type: 'pass' }]);
    // the seat that passed, and one that is not asked yet
    for (const seat of [1, 3] as const) {
      expect(legalActions(state, seat)).toEqual([]);
      for (const type of ['bid', 'pass'] as const) {
        expect(() => apply(state, seat, { type }, chance(1, 1))).toThrow(IllegalAction);
      }
    }
  });

  it.each<Action>([{ type: 'roll' }, { type: 'buy' }, { type: 'decline' }, { type: 'endTurn' }])(
    'has no $type',
    (action) => {
      const { state } = play(atFora(), 'decline');
      expect(() => apply(state, actor(state), action, chance(1, 1))).toThrow(IllegalAction);
    },
  );

  it('takes no bid above the cash', () => {
    const { state } = play(atFora(), 'decline');
    const poor = { ...state, seats: state.seats.map((seat) => ({ ...seat, cash: 900_000 })) };
    expect(legalActions(poor, 1)).toEqual([{ type: 'pass' }]);
    expect(() => apply(poor, 1, { type: 'bid' }, chance(1, 1))).toThrow(IllegalAction);
  });
});
