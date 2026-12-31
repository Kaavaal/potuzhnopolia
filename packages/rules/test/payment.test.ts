// rules.md section 6: payment, liquidation, bankruptcy.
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

// Floors of district 0 cost 500 000 and of district 3 1 400 000: the bank pays half.
describe('a seat short of a payment with floors', () => {
  const built = (cash: number, floors: Record<number, number>, position = 2) =>
    game({ seats: { 0: { cash, position } }, owns: { 1: 0, 3: 0, 16: 0, 18: 0, 19: 0 }, floors });

  it('sells floors before any deed, the most built street first, the higher index on a tie', () => {
    const { state, events } = roll(built(0, { 1: 1, 3: 1, 16: 2, 18: 2, 19: 1 }), 1, 1);
    expect(events.slice(2, -1)).toEqual([
      { type: 'floorSold', seat: 0, space: 18, amount: 700_000 },
      { type: 'floorSold', seat: 0, space: 16, amount: 700_000 },
      { type: 'floorSold', seat: 0, space: 19, amount: 700_000 },
      { type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 },
    ]);
    expect(Object.values(state.deeds).map((deed) => deed.floors)).toEqual([1, 1, 1, 1, 0]);
    expect(state.seats[0]).toMatchObject({ cash: 600_000, bankrupt: false });
  });

  it('sells no floor beyond what it needs', () => {
    const { events } = roll(built(1_250_000, { 1: 1 }), 1, 1);
    expect(events.slice(2, -1)).toEqual([
      { type: 'floorSold', seat: 0, space: 1, amount: 250_000 },
      { type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 },
    ]);
  });

  // 100 000 + 3 floors of 250 000 + deeds 1 and 3 (700 000) = 1 550 000 against the rent of Буковель with 5 floors
  it('returns built streets to the bank when it goes bankrupt, floors first', () => {
    const state = game({
      seats: { 0: { cash: 100_000, position: 37 } },
      owns: { 1: 0, 3: 0, 37: 2, 39: 2 },
      floors: { 1: 2, 3: 1, 37: 5, 39: 5 },
    });
    const { state: after, events } = roll(state, 1, 1);
    expect(events.slice(2, -1)).toEqual([
      { type: 'floorSold', seat: 0, space: 1, amount: 250_000 },
      { type: 'floorSold', seat: 0, space: 3, amount: 250_000 },
      { type: 'floorSold', seat: 0, space: 1, amount: 250_000 },
      { type: 'deedSold', seat: 0, space: 1, amount: 300_000 },
      { type: 'deedSold', seat: 0, space: 3, amount: 400_000 },
      { type: 'rentPaid', seat: 0, to: 2, space: 39, amount: 1_550_000 },
      { type: 'wentBankrupt', seat: 0, creditor: 2, place: 4 },
    ]);
    expect(Object.keys(after.deeds)).toEqual(['37', '39']);
    expect(after.seats[0]).toMatchObject({ cash: 0, bankrupt: true });
  });

  it('pays the repairs for each floor it owned when the card came', () => {
    // «Сезон ремонту» on space 7: 3 floors, 750 000
    const { state, events } = roll(built(2_000_000, { 1: 1, 3: 1, 16: 1 }, 5), 1, 1, 'repairs');
    expect(events).toContainEqual({ type: 'cardPaid', seat: 0, card: 'repairs', amount: 750_000 });
    expect(state.seats[0]?.cash).toBe(1_250_000);

    const short = roll(built(0, { 1: 1, 3: 1, 16: 1 }, 5), 1, 1, 'repairs');
    expect(short.events.slice(3, -1)).toEqual([
      { type: 'floorSold', seat: 0, space: 16, amount: 700_000 },
      { type: 'floorSold', seat: 0, space: 3, amount: 250_000 },
      { type: 'cardPaid', seat: 0, card: 'repairs', amount: 750_000 },
    ]);
  });
});
