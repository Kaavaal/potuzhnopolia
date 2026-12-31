// rules.md section 10.
import { describe, expect, it } from 'vitest';
import { holdsDistrict, rentFor, type SeatId } from '../src/index.js';
import { game, roll } from './table.js';

const owns = (...spaces: number[]) => game({ owns: Object.fromEntries(spaces.map((space) => [space, 1 as SeatId])) });

describe('a whole district', () => {
  it('is held by the owner of all its streets, at each of them', () => {
    const state = owns(16, 18, 19);
    expect([16, 18, 19].map((space) => holdsDistrict(state, 1, space))).toEqual([true, true, true]);
    expect(holdsDistrict(state, 0, 16)).toBe(false);
  });

  it('is not held while a street is free or belongs to another seat', () => {
    expect(holdsDistrict(owns(16, 18), 1, 16)).toBe(false);
    expect(holdsDistrict(owns(16, 18), 1, 19)).toBe(false);
    expect(holdsDistrict(game({ owns: { 1: 1, 3: 2 } }), 1, 1)).toBe(false);
  });

  it('is never made of transport, connection or a space without an owner', () => {
    expect(holdsDistrict(owns(5, 15, 25, 35), 1, 5)).toBe(false);
    expect(holdsDistrict(owns(12, 28), 1, 12)).toBe(false);
    expect(holdsDistrict(game(), 1, 0)).toBe(false);
  });
});

describe('rent', () => {
  it('of a street is its base rent', () => {
    expect(rentFor(owns(16), 16, 7)).toBe(150_000);
    expect(rentFor(owns(16, 18), 16, 7)).toBe(150_000);
    expect(rentFor(owns(39), 39, 7)).toBe(380_000);
  });

  it('is doubled by the whole district', () => {
    expect(rentFor(owns(16, 18, 19), 16, 7)).toBe(300_000);
    expect(rentFor(owns(16, 18, 19), 19, 7)).toBe(340_000);
    expect(rentFor(owns(1, 3), 1, 7)).toBe(40_000);
  });

  // Фора with its district
  it.each([
    [1, 750_000],
    [2, 2_100_000],
    [3, 4_800_000],
    [4, 6_000_000],
    [5, 7_500_000],
  ])('with %i floors is its row of the board, not doubled', (floors, rent) => {
    const state = game({ owns: { 16: 1, 18: 1, 19: 1 }, floors: { 16: floors } });
    expect(rentFor(state, 16, 7)).toBe(rent);
  });

  it('without floors stays doubled beside a built street', () => {
    const state = game({ owns: { 37: 1, 39: 1 }, floors: { 39: 1 } });
    expect(rentFor(state, 37, 7)).toBe(680_000);
    expect(rentFor(state, 39, 7)).toBe(1_900_000);
  });

  it('is doubled and built on only for the seat that holds the whole district', () => {
    const state = owns(16, 18, 19, 5, 15, 25, 35);
    expect(holdsDistrict(state, 1, 18)).toBe(true);
    expect(holdsDistrict(state, 2, 18)).toBe(false);
    expect(holdsDistrict(owns(16, 18), 1, 18)).toBe(false);
    // transport places are a group, not a district
    expect(holdsDistrict(state, 1, 5)).toBe(false);
  });

  it('is not doubled by a district of two owners', () => {
    expect(rentFor(game({ owns: { 1: 1, 3: 2 } }), 1, 7)).toBe(20_000);
  });

  it.each([
    [[5], 250_000],
    [[5, 15], 500_000],
    [[5, 15, 25], 1_000_000],
    [[5, 15, 25, 35], 2_000_000],
  ])('of transport counts the places %j', (spaces, rent) => {
    expect(rentFor(owns(...spaces), 5, 7)).toBe(rent);
  });

  it('of connection is the dice sum times 40 or 100 thousand', () => {
    expect(rentFor(owns(12), 12, 7)).toBe(280_000);
    expect(rentFor(owns(12, 28), 28, 7)).toBe(700_000);
  });

  it('of a place of the bank is nothing', () => {
    expect(rentFor(game(), 16, 7)).toBe(0);
    expect(rentFor(game(), 0, 7)).toBe(0);
  });

  it('goes to the owner, also from the pound', () => {
    const state = game({ seats: { 1: { inJail: true, position: 10 } }, owns: { 12: 1 } });
    const { state: after, events } = roll(state, 6, 6);
    expect(events).toContainEqual({ type: 'rentPaid', seat: 0, to: 1, space: 12, amount: 480_000 });
    expect(after.seats.map((seat) => seat.cash)).toEqual([14_520_000, 15_480_000, 15_000_000, 15_000_000]);
  });
});
