// What the window of the gift tells, read off the first state of a short game.
import { createGame, drawDeal, GROUPS, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { giftOf } from '../src/table/gift.js';
import { seeded } from './helpers/game.js';
import { recording } from './helpers/room.js';

const first = (mode: 'long' | 'short', gift = mode === 'short') =>
  createGame({
    mode,
    deal: gift ? drawDeal(seeded(1)) : null,
    seats: recording.start.seats.map(({ name, piece }) => ({ kind: 'human' as const, name, piece })),
  });

describe('the gift', () => {
  it('names the district, the two places, the third one and what the others got', () => {
    const state = first('short');
    const gift = giftOf(state, 2);
    const district = GROUPS.find((group) => group.id === gift?.district);
    expect(gift && [...gift.places, gift.third].sort((a, b) => a - b)).toEqual(district?.spaces);
    expect(gift?.places.map((space) => state.deeds[space]?.owner)).toEqual([2, 2]);
    expect(gift?.others.map(({ seat, places }) => [seat, places.length])).toEqual([
      [0, 2],
      [1, 2],
      [3, 2],
    ]);
  });

  it('is not told in a long game, without the gift, or to a viewer', () => {
    expect(giftOf(first('long'), 0)).toBeNull();
    expect(giftOf(first('short', false), 0)).toBeNull();
    expect(giftOf(first('short'), null)).toBeNull();
  });

  it('is not told after the first throw', () => {
    const state = first('short');
    const walked = { ...state, seats: state.seats.map((seat) => ({ ...seat, position: 7 })) };
    expect(giftOf(walked, 0 as SeatId)).toBeNull();
    expect(giftOf({ ...state, round: 2 }, 0)).toBeNull();
  });
});
