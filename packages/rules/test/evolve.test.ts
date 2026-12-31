// Rows of rules.md section 3 checked on `evolve` alone: floors, and trade, which no action emits before slice 8.
import { describe, expect, it } from 'vitest';
import { evolve, type GameEvent, type Trade } from '../src/index.js';
import { game } from './table.js';

describe('evolve', () => {
  it('opens the build phase', () => {
    expect(evolve(game(), { type: 'buildStarted', seat: 0 }).phase).toBe('build');
  });

  it('builds a floor for its cost and sells it for what the bank pays', () => {
    const state = game({ owns: { 1: 0, 3: 0 } });
    const built = evolve(state, { type: 'floorBuilt', seat: 0, space: 3, cost: 500_000 });
    expect(built.deeds).toEqual({ 1: { owner: 0, floors: 0 }, 3: { owner: 0, floors: 1 } });
    expect(built.seats[0]?.cash).toBe(14_500_000);
    const sold = evolve(built, { type: 'floorSold', seat: 0, space: 3, amount: 250_000 });
    expect(sold.deeds).toEqual(state.deeds);
    expect(sold.seats[0]?.cash).toBe(14_750_000);
  });

  const trade: Trade = { from: 1, to: 2, give: { deeds: [6], cash: 300_000 }, take: { deeds: [16, 18], cash: 0 } };

  it('keeps an offer until the answer and remembers its round', () => {
    const offered = evolve(game({ turn: 1, round: 5 }), { type: 'tradeProposed', trade });
    expect(offered.trade).toEqual(trade);
    expect(offered.seats.map((seat) => seat.lastOffer)).toEqual([null, 5, null, null]);
    expect(evolve(offered, { type: 'tradeDeclined', trade })).toEqual({ ...offered, trade: null });
  });

  it('moves the deeds and the cash of an accepted deal and nothing else', () => {
    const state = { ...game({ turn: 1, owns: { 6: 1, 8: 1, 16: 2, 18: 2, 39: 3 } }), trade };
    const after = evolve(state, { type: 'tradeAccepted', trade });
    expect(after.deeds).toEqual({
      6: { owner: 2, floors: 0 },
      8: { owner: 1, floors: 0 },
      16: { owner: 1, floors: 0 },
      18: { owner: 1, floors: 0 },
      39: { owner: 3, floors: 0 },
    });
    expect(after.seats.map((seat) => seat.cash)).toEqual([15_000_000, 14_700_000, 15_300_000, 15_000_000]);
    expect(after).toEqual({ ...state, deeds: after.deeds, seats: after.seats, trade: null });
  });

  it('refuses an event it does not know', () => {
    expect(() => evolve(game(), { type: 'somethingElse' } as unknown as GameEvent)).toThrow('unknown event');
  });
});
