// rules.md section 6: payment, liquidation, bankruptcy (floors are slice 3).
import { describe, expect, it } from 'vitest';
import { actor, legalActions, netWorth, type SeatId, standings } from '../src/index.js';
import { game, roll } from './table.js';

// The seat in turn rolls 1+1 onto the fee of 1 500 000 at space 4.
const atTax = (cash: number, spaces: number[], turn: SeatId = 0) =>
  game({
    turn,
    seats: { [turn]: { cash, position: 2 } },
    owns: Object.fromEntries(spaces.map((space) => [space, turn])),
  });

describe('a seat short of a payment', () => {
  it('sells the cheapest deeds at half price until it can pay', () => {
    const { state, events } = roll(atTax(100_000, [39, 5, 3, 1]), 1, 1);
    expect(events.slice(2, -1)).toEqual([
      { type: 'deedSold', seat: 0, space: 1, amount: 300_000 },
      { type: 'deedSold', seat: 0, space: 3, amount: 400_000 },
      { type: 'deedSold', seat: 0, space: 5, amount: 1_000_000 },
      { type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 },
    ]);
    expect(Object.keys(state.deeds)).toEqual(['39']);
    expect(state.seats[0]).toMatchObject({ cash: 300_000, bankrupt: false });
  });

  it('sells the lower space first of two of one price', () => {
    const { state } = roll(atTax(800_000, [13, 12]), 1, 1);
    expect(Object.keys(state.deeds)).toEqual(['13']);
  });

  it('is not bankrupt when the cash is just enough', () => {
    const { state } = roll(atTax(1_500_000, []), 1, 1);
    expect(state.seats[0]).toMatchObject({ cash: 0, bankrupt: false });
  });

  it('gives a seat all it has and leaves the game when that is not enough', () => {
    // 150 000 + 800 000 / 2 = 550 000 against the rent of Буковель with its district, 760 000
    const state = game({ seats: { 0: { cash: 150_000, position: 37 } }, owns: { 3: 0, 37: 2, 39: 2 } });
    const { state: after, events } = roll(state, 1, 1);
    expect(events.slice(2)).toEqual([
      { type: 'deedSold', seat: 0, space: 3, amount: 400_000 },
      { type: 'rentPaid', seat: 0, to: 2, space: 39, amount: 550_000 },
      { type: 'wentBankrupt', seat: 0, creditor: 2, place: 4 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(after.seats[0]).toMatchObject({ cash: 0, bankrupt: true, place: 4 });
    expect(after.seats[2]?.cash).toBe(15_550_000);
    expect(after.deeds[3]).toBeUndefined();
    expect(legalActions(after, 0)).toEqual([]);
    expect(netWorth(after, 0)).toBe(0);
    expect(standings(after).at(-1)).toEqual({ seat: 0, place: 4, netWorth: 0 });
  });

  it('owes the bank in the same way, and the places come after it', () => {
    const state = atTax(0, []);
    const gone = { ...state, seats: state.seats.map((s) => (s.id === 3 ? { ...s, bankrupt: true, cash: 0 } : s)) };
    const { events } = roll(gone, 1, 1);
    expect(events).toContainEqual({ type: 'taxPaid', seat: 0, space: 4, amount: 0 });
    expect(events).toContainEqual({ type: 'wentBankrupt', seat: 0, creditor: null, place: 3 });
  });

  it('is never the next to play', () => {
    const state = atTax(0, [], 3);
    const { state: after } = roll({ ...state, seats: state.seats.map((s) => ({ ...s, bankrupt: s.id === 0 })) }, 1, 1);
    expect(after).toMatchObject({ turn: 1, round: 2 });
    expect(actor(after)).toBe(1);
  });
});
