// The two endings (rules.md section 6, AC-16 for the long game).
import { describe, expect, it } from 'vitest';
import { legalActions, netWorth, type Seat, type SeatId, standings } from '../src/index.js';
import { game, roll } from './table.js';

const gone = (place: Seat['place']) => ({ bankrupt: true, cash: 0, place });
// A roll of 1+1 from space 18 ends on «Парковка», where nothing happens.
const still = (seat: Partial<Seat> = {}) => ({ position: 18, ...seat });

describe('the turn order', () => {
  it('goes to the next seat, a round ends after the last', () => {
    expect(roll(game({ turn: 1, seats: { 1: still() } }), 1, 1).state).toMatchObject({ turn: 2, round: 1 });
    expect(roll(game({ turn: 3, seats: { 3: still() } }), 1, 1).state).toMatchObject({ turn: 0, round: 2 });
  });

  it('skips the bankrupt', () => {
    const state = game({ turn: 2, seats: { 2: still(), 3: gone(4), 0: gone(3) } });
    expect(roll(state, 1, 1).state).toMatchObject({ turn: 1, round: 2 });
  });
});

describe('the last seat standing', () => {
  it('wins at once', () => {
    const state = game({ seats: { 0: { cash: 0, position: 2 }, 2: gone(4), 3: gone(3) } });
    const { state: after, events } = roll(state, 1, 1);
    const table = [
      { seat: 1, place: 1, netWorth: 15_000_000 },
      { seat: 0, place: 2, netWorth: 0 },
      { seat: 3, place: 3, netWorth: 0 },
      { seat: 2, place: 4, netWorth: 0 },
    ];
    expect(events.slice(-2)).toEqual([
      { type: 'wentBankrupt', seat: 0, creditor: null, place: 2 },
      { type: 'gameFinished', reason: 'last_standing', winner: 1, standings: table },
    ]);
    expect(after.status).toBe('finished');
    expect(after.result).toEqual({ reason: 'last_standing', winner: 1, standings: table });
    expect(after.seats.map((seat) => seat.place)).toEqual([2, 1, 4, 3]);
    for (const seat of [0, 1, 2, 3] as SeatId[]) expect(legalActions(after, seat)).toEqual([]);
  });
});

describe('the round limit', () => {
  it('ends the long game after the last turn of round 40', () => {
    const state = game({ turn: 3, round: 40, seats: { 2: { cash: 16_000_000 }, 3: still() } });
    const { state: after, events } = roll(state, 1, 1);
    expect(events.at(-1)).toMatchObject({ type: 'gameFinished', reason: 'round_limit', winner: 2 });
    expect(after).toMatchObject({ status: 'finished', round: 40, turn: 3 });
  });

  it('does not end it before the last turn', () => {
    const state = game({ turn: 2, round: 40, seats: { 2: still() } });
    expect(roll(state, 1, 1).state).toMatchObject({ status: 'active', turn: 3, round: 40 });
    expect(roll(game({ turn: 3, round: 39, seats: { 3: still() } }), 1, 1).state.round).toBe(40);
  });

  it('ends it after the last seat still playing', () => {
    const state = game({ turn: 2, round: 40, seats: { 2: still(), 3: gone(4) } });
    expect(roll(state, 1, 1).state.result?.reason).toBe('round_limit');
  });

  it('ranks by net worth, then cash, then seat', () => {
    // seat 0: 14 000 000 + 600 000; seat 1: the same worth in cash; seats 2 and 3 are equal in all
    const state = game({
      seats: { 0: { cash: 14_000_000 }, 1: { cash: 14_600_000 }, 2: { cash: 9_000_000 }, 3: { cash: 9_000_000 } },
      owns: { 1: 0 },
    });
    expect(netWorth(state, 0)).toBe(14_600_000);
    expect(standings(state)).toEqual([
      { seat: 1, place: 1, netWorth: 14_600_000 },
      { seat: 0, place: 2, netWorth: 14_600_000 },
      { seat: 2, place: 3, netWorth: 9_000_000 },
      { seat: 3, place: 4, netWorth: 9_000_000 },
    ]);
  });

  // 500 000 a floor in district 0, 2 000 000 in district 7
  it('counts every floor at its cost', () => {
    const state = game({
      turn: 3,
      round: 40,
      seats: { 0: { cash: 1_000_000 }, 1: { cash: 16_000_000 }, 3: still() },
      owns: { 1: 0, 3: 0, 37: 0, 39: 0 },
      floors: { 1: 2, 3: 1, 37: 1, 39: 1 },
    });
    // 1 000 000 + 9 400 000 of places + 1 500 000 + 4 000 000 of floors
    expect(netWorth(state, 0)).toBe(15_900_000);
    const { state: after } = roll(
      { ...state, seats: state.seats.map((s) => (s.id === 1 ? { ...s, cash: 15_800_000 } : s)) },
      1,
      1,
    );
    expect(after.result?.winner).toBe(0);
    expect(after.result?.standings[0]).toEqual({ seat: 0, place: 1, netWorth: 15_900_000 });
  });
});
