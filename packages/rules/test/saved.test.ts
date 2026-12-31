// A game saved in the middle, during an auction, by the engine of RULES_VERSION 1. A room keeps such a state between
// releases (ADR-0002), so today's engine must still take it up and finish it.
// Red here? Saved games break: give the change a new RULES_VERSION and upgrade this state, never make a new fixture.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  actor,
  apply,
  botAction,
  type CardId,
  type Chance,
  type Die,
  evolve,
  type GameEvent,
  type GameState,
  MAX_FLOORS,
  nextBid,
  ROUND_LIMIT,
} from '../src/index.js';
import fixture from './fixtures/saved-v1.json' with { type: 'json' };

// A state as JSON gives it: words and numbers lose their exact values, tuples their length.
type AsJson<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends unknown[]
      ? AsJson<T[number]>[]
      : T extends object
        ? { [K in keyof T]: AsJson<T[K]> }
        : T;
// `pnpm typecheck` fails here when GameState gets a required field that the saved game has not.
// The long name is the message: tsc prints it in the error.
type OldSaveSoRaise_RULES_VERSION<T> = { [K in keyof T]: AsJson<T[K]> };
const saved: OldSaveSoRaise_RULES_VERSION<GameState> = fixture;

const CARDS: CardId[] = [
  'grandma',
  'water-refund',
  'cat-vase',
  'colleague-gift',
  'repairs',
  'to-start',
  'to-post',
  'to-pound',
];

function chances(seed: number) {
  let a = seed;
  const below = (n: number) => {
    a = (a * 48271) % 2147483647;
    return a % n;
  };
  const die = () => (1 + below(6)) as Die;
  return (): Chance => ({ dice: [die(), die()], card: CARDS[below(8)] as CardId, nerve: 85 + below(16) });
}

// Events that move the sum they carry between a seat and the bank: 1 to the seat, -1 from it.
const BANK: Partial<Record<GameEvent['type'], 1 | -1>> = {
  salaryPaid: 1,
  cardCollected: 1,
  deedSold: 1,
  floorSold: 1,
  deedBought: -1,
  auctionWon: -1,
  cardPaid: -1,
  finePaid: -1,
  taxPaid: -1,
  floorBuilt: -1,
};

function moneyOf(event: GameEvent): Record<number, number> {
  if (event.type === 'rentPaid') return { [event.seat]: -event.amount, [event.to]: event.amount };
  if (event.type === 'tradeAccepted') {
    const { from, to, give, take } = event.trade;
    return { [from]: take.cash - give.cash, [to]: give.cash - take.cash };
  }
  const sign = BANK[event.type];
  if (!sign || !('seat' in event)) return {};
  const sum = 'amount' in event ? event.amount : 'price' in event ? event.price : 'cost' in event ? event.cost : NaN;
  return { [event.seat]: sign * sum };
}

// The invariants of rules.md section 12 that a changed reading of a saved field would break.
function check(before: GameState, event: GameEvent, after: GameState) {
  const money = moneyOf(event);
  for (const seat of after.seats) {
    const moved = seat.cash - (before.seats[seat.id]?.cash ?? Number.NaN);
    expect(Number.isInteger(seat.cash) && seat.cash >= 0, `cash of seat ${seat.id}`).toBe(true);
    expect(moved, `money moves by ${event.type}`).toBe(money[seat.id] ?? 0);
    if (seat.bankrupt) expect(seat.cash, 'a bankrupt seat has no cash').toBe(0);
  }
  for (const deed of Object.values(after.deeds)) {
    expect(after.seats[deed.owner]?.bankrupt, 'a deed has a living owner').toBe(false);
    expect(deed.floors).toBeGreaterThanOrEqual(0);
    expect(deed.floors).toBeLessThanOrEqual(MAX_FLOORS);
  }
  expect(after.round).toBeLessThanOrEqual(ROUND_LIMIT[after.mode]);
  expect(after.auction !== null, 'an auction exactly in its phase').toBe(after.phase === 'auction');
}

describe('a saved game (red: raise RULES_VERSION and upgrade it, never remake the fixture)', () => {
  it('is played to the end with the invariants', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const chance = chances(seed);
      let state = saved as GameState;
      for (let actions = 0; state.status === 'active'; actions++) {
        expect(actions, 'the game ends').toBeLessThan(2000);
        const { auction } = state;
        if (auction) {
          expect(auction.in).toContain(auction.seat);
          expect(auction.seat).not.toBe(auction.leader);
          expect(state.seats[auction.seat]?.cash).toBeGreaterThanOrEqual(nextBid(state));
        }
        const next = chance();
        const step = apply(state, actor(state), botAction(state, next), next);
        expect(step.events.length).toBeGreaterThan(0);
        for (const event of step.events) {
          const after = evolve(state, event);
          check(state, event, after);
          state = after;
        }
        expect(isDeepStrictEqual(state, step.state), 'the state is the fold of its events').toBe(true);
      }
      expect(state.result?.standings.map((row) => row.place)).toEqual([1, 2, 3, 4]);
    }
  });
});
