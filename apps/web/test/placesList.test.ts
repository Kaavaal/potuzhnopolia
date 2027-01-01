import { BOARD, type GameState, GROUPS, rentFor } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { countPlaces, placesGroups } from '../src/table/placesList.js';
import { recording } from './helpers/room.js';

// Seat 0 holds all of «Щодня» with a floor, seat 1 one of the two connections, seat 2 two of the transport.
const state: GameState = {
  ...recording.start,
  deeds: {
    1: { owner: 0, floors: 1 },
    3: { owner: 0, floors: 0 },
    12: { owner: 1, floors: 0 },
    5: { owner: 2, floors: 0 },
    15: { owner: 2, floors: 0 },
  },
};
const group = (id: string, ...[filter, seat]: [Parameters<typeof placesGroups>[1], 0 | 1 | 2 | null]) =>
  placesGroups(state, filter, seat).find((one) => one.id === id);

describe('the places window', () => {
  it('has all 28 places in 10 groups, each once', () => {
    const groups = placesGroups(state, 'all', 0);
    const spaces = groups.flatMap((one) => one.places.map((place) => place.space));
    expect(groups).toHaveLength(GROUPS.length);
    expect(spaces.sort((a, b) => a - b)).toEqual(BOARD.filter((space) => space.price).map((space) => space.i));
    // Each colour is that of the scene's district, whatever the order.
    expect(groups.map((one) => one.key)).toEqual('1 2 0 7 connection transport 3 4 5 6'.split(' '));
  });

  it('fills whole rows by six and by ten places', () => {
    const sizes = placesGroups(state, 'all', 0).map((one) => one.size);
    expect(sizes).toEqual([3, 3, 2, 2, 2, 4, 3, 3, 3, 3]);
  });

  it('says the price of a free place and the rent paid now of an owned one', () => {
    const [built, bare] = group('daily', 'all', 0)?.places ?? [];
    expect(built).toMatchObject({ space: 1, owner: 0, floors: 1, amount: rentFor(state, 1, 7), die: false });
    expect(bare?.amount).toBe((BOARD[3]?.rent?.[0] ?? 0) * 2);
    expect(group('food', 'all', 0)?.places[0]).toMatchObject({ owner: null, amount: BOARD[6]?.price });
  });

  it('says the rent of a connection for one point of the dice, and only when it is owned', () => {
    const [owned, free] = group('connection', 'all', 0)?.places ?? [];
    expect(owned).toMatchObject({ amount: rentFor(state, 12, 1), die: true });
    expect(free).toMatchObject({ amount: BOARD[28]?.price, die: false });
  });

  it('tells who holds a whole group and the share of the asked seat', () => {
    expect(group('daily', 'all', 2)).toMatchObject({ whole: 0, held: 0 });
    expect(group('transport', 'all', 2)).toMatchObject({ whole: null, held: 2, size: 4 });
    expect(group('transport', 'all', null)?.held).toBe(0);
  });

  it('filters, leaves empty groups out and counts what it shows', () => {
    for (const [filter, count] of [
      ['all', 28],
      ['free', 23],
      [0, 2],
      [2, 2],
      [3, 0],
    ] as const) {
      const shown = placesGroups(state, filter, 0).flatMap((one) => one.places);
      expect(shown).toHaveLength(count);
      expect(countPlaces(state, filter)).toBe(count);
    }
    expect(placesGroups(state, 3, 3)).toEqual([]);
    // A group is whole by all its places, not by those that are shown.
    expect(group('transport', 2, 2)).toMatchObject({ whole: null, size: 4 });
  });
});
