// Building on the page (design-spec.md section 9): what the bar offers and every line of the card. The district is the
// second one: Aroma Kava (6), the croissants (8), Puzata (9).
import { BOARD, type GameState, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { floorCard, offers } from '../src/table/build.js';
import { mainButton } from '../src/table/mainButton.js';
import { district as state } from './helpers/district.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat;
const BOT: SeatId = 3;
const COST = BOARD[6]?.floorCost as number;

describe('the bar', () => {
  it('offers each place that can take a floor now, and only those', () => {
    expect(offers(state(), ME)).toEqual([6, 8, 9].map((space) => ({ space, floor: 1, cost: COST })));
    expect(offers(state([1, 0, 0]), ME).map((offer) => offer.space)).toEqual([8, 9]);
    expect(offers(state([2, 2, 1]), ME)).toEqual([{ space: 9, floor: 2, cost: COST }]);
  });

  it('offers nothing outside the build phase, to another seat, without the cash or after the fifth floor', () => {
    expect(offers({ ...state(), phase: 'roll' }, ME)).toEqual([]);
    expect(offers(state(), BOT)).toEqual([]);
    expect(offers(state(), null)).toEqual([]);
    expect(offers(state([0, 0, 0], { cash: COST - 100_000 }), ME)).toEqual([]);
    expect(offers(state([5, 5, 5]), ME)).toEqual([]);
  });

  it('keeps «Завершити хід», off, while a floor of the person is shown', () => {
    expect(mainButton(state(), ME, { playing: true, ready: true })).toMatchObject({
      seat: ME,
      label: 'Завершити хід',
      off: true,
    });
    expect(mainButton(state(), ME, { playing: false, ready: true })).toMatchObject({
      label: 'Завершити хід',
      off: false,
    });
  });
});

describe('the card', () => {
  const card = (shown: GameState, space = 6) => floorCard(shown, space, ME);

  it('names the places of the district that are missing', () => {
    const part = state();
    delete part.deeds[8];
    part.deeds[9] = { owner: BOT, floors: 0 };
    expect(card(part)).toEqual({ kind: 'missing', places: [8, 9] });
    // A place of the district that is not the person's says the same.
    expect(card(part, 9)).toEqual({ kind: 'missing', places: [8, 9] });
  });

  it('says to wait for the own throw outside the build phase', () => {
    expect(card({ ...state(), phase: 'roll' })).toEqual({ kind: 'later' });
    expect(card({ ...state(), turn: BOT, phase: 'roll' })).toEqual({ kind: 'later' });
  });

  it('asks to build evenly, and names a place that is lower', () => {
    expect(card(state([1, 1, 0]))).toEqual({ kind: 'uneven', offer: { space: 6, floor: 2, cost: COST }, place: 9 });
  });

  it('says how much is missing for a floor', () => {
    expect(card(state([0, 0, 0], { cash: COST - 200_000 }))).toMatchObject({ kind: 'cash', missing: 200_000 });
    // Lower neighbours come first: money would not help.
    expect(card(state([1, 0, 0], { cash: 0 }))).toMatchObject({ kind: 'uneven', place: 8 });
  });

  it('stops at five floors, in any phase', () => {
    expect(card(state([5, 5, 5]))).toEqual({ kind: 'full' });
    expect(card({ ...state([5, 5, 5]), phase: 'roll' })).toEqual({ kind: 'full' });
  });

  it('gives the button where the rules allow the floor', () => {
    expect(card(state())).toEqual({ kind: 'build', offer: { space: 6, floor: 1, cost: COST } });
  });

  it('says nothing to one who holds none of the district, to a viewer, of a transport place or after the end', () => {
    expect(floorCard(state(), 6, BOT)).toBeNull();
    expect(floorCard(state(), 6, null)).toBeNull();
    expect(floorCard(state(), 5, ME)).toBeNull();
    expect(card({ ...state(), status: 'finished' })).toBeNull();
  });
});
