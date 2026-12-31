import { describe, expect, it } from 'vitest';
import { lookOwners, lookTiles } from '../src/scene/lookInput.js';
import { BOARD } from './fixtures/board.js';
import { MOCKUP } from './fixtures/mockup.js';

describe('what the look is told', () => {
  it('speaks its own words for transport, connection and the card spaces', () => {
    const types = Object.fromEntries(lookTiles(BOARD).map((t) => [t.i, t.type]));
    expect([types[5], types[12], types[2], types[7], types[1], types[30]]).toEqual([
      'ferry',
      'util',
      'mail',
      'bottle',
      'street',
      'gojail',
    ]);
  });

  it('keeps the index, the district and the price', () => {
    expect(lookTiles(BOARD)[39]).toEqual({ i: 39, type: 'street', g: 7, price: 4_200_000 });
  });

  it('splits the deeds into owners and floors, and says nothing of a place the bank holds', () => {
    const { owner, houses } = lookOwners(MOCKUP);
    expect([owner[11], owner[6], owner[3]]).toEqual([0, 1, undefined]);
    expect(houses).toEqual({ 6: 1, 8: 1, 9: 2, 21: 1, 23: 1, 24: 2 });
  });
});
