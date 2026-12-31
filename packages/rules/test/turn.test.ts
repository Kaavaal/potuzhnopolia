import { describe, expect, it } from 'vitest';
import { type Action, actor, apply, canOffer, createGame, IllegalAction, legalActions } from '../src/index.js';
import { BOTS, chance, game, roll } from './table.js';

describe('a new game', () => {
  it('starts as rules.md section 2 says', () => {
    const state = createGame({ mode: 'long', deal: null, seats: BOTS });
    expect(state).toMatchObject({ mode: 'long', status: 'active', round: 1, turn: 0, phase: 'roll', dice: null });
    expect(state).toMatchObject({ deeds: {}, auction: null, trade: null, result: null });
    expect(state.seats).toHaveLength(4);
    expect(state.seats[1]).toEqual({
      id: 1,
      kind: 'bot',
      bot: 'steady',
      name: 'Бублик',
      piece: 'melon',
      cash: 15_000_000,
      position: 0,
      inJail: false,
      bankrupt: false,
      lastOffer: null,
      place: null,
    });
    const person = createGame({
      mode: 'long',
      deal: null,
      seats: [{ kind: 'human', name: 'Оля', piece: 'corn' }, ...BOTS.slice(1)],
    });
    expect(person.seats[0]).toMatchObject({ kind: 'human', bot: null });
  });

  it('holds the gift it is given', () => {
    const state = createGame({
      mode: 'short',
      deal: [
        [11, 13],
        [16, 18],
        [21, 23],
        [26, 27],
      ],
      seats: BOTS,
    });
    expect(state.deeds[13]).toEqual({ owner: 0, floors: 0 });
    expect(state.deeds[27]).toEqual({ owner: 3, floors: 0 });
    expect(Object.keys(state.deeds)).toHaveLength(8);
    expect(state.seats.map((seat) => seat.cash)).toEqual([15_000_000, 15_000_000, 15_000_000, 15_000_000]);
  });
});

describe('a roll', () => {
  it('moves the seat by the sum and leaves the cash', () => {
    const { state, events } = roll(game(), 1, 2);
    expect(events.slice(0, 2)).toEqual([
      { type: 'rolled', seat: 0, dice: [1, 2] },
      { type: 'moved', seat: 0, from: 0, to: 3 },
    ]);
    expect(state.seats[0]).toMatchObject({ position: 3, cash: 15_000_000 });
    expect(state.dice).toEqual([1, 2]);
  });

  it('pays the salary for reaching Start', () => {
    const { state, events } = roll(game({ seats: { 0: { position: 38 } } }), 1, 1);
    expect(events).toContainEqual({ type: 'salaryPaid', seat: 0, amount: 2_000_000 });
    expect(state.seats[0]).toMatchObject({ position: 0, cash: 17_000_000 });
  });

  it('pays the salary for passing Start, before the landing', () => {
    const { state, events } = roll(game({ seats: { 0: { position: 39 } } }), 2, 3);
    expect(events.map((event) => event.type)).toEqual(['rolled', 'moved', 'salaryPaid', 'taxPaid', 'turnStarted']);
    expect(state.seats[0]).toMatchObject({ position: 4, cash: 15_500_000 });
  });

  it.each([
    [4, 1_500_000],
    [38, 1_000_000],
  ])('takes the fee of space %i', (space, fee) => {
    const { state, events } = roll(game({ seats: { 0: { position: space - 2 } } }), 1, 1);
    expect(events).toContainEqual({ type: 'taxPaid', seat: 0, space, amount: fee });
    expect(state.seats[0]?.cash).toBe(15_000_000 - fee);
  });

  // Slice 1: card spaces and the tow truck do nothing; neither do a rest, the pound passed by and an own place.
  it.each([2, 7, 10, 20, 30, 17, 3])('does nothing more on space %i', (space) => {
    const state = game({ seats: { 0: { position: space - 2 } }, owns: { 3: 0 } });
    expect(roll(state, 1, 1).events.map((event) => event.type)).toEqual(['rolled', 'moved', 'turnStarted']);
  });
});

describe('a bank property', () => {
  const offered = () => roll(game({ seats: { 0: { cash: 800_000 } } }), 1, 2);

  it('is offered to a seat that has the price', () => {
    const { state, events } = offered();
    expect(events.at(-1)).toEqual({ type: 'purchaseOffered', seat: 0, space: 3, price: 800_000 });
    expect(state.phase).toBe('buy');
    expect(state.turn).toBe(0);
    expect(legalActions(state, 0)).toEqual([{ type: 'buy' }, { type: 'decline' }]);
  });

  it('becomes a deed for the price', () => {
    const { state, events } = apply(offered().state, 0, { type: 'buy' }, chance(1, 1));
    expect(events).toEqual([
      { type: 'deedBought', seat: 0, space: 3, price: 800_000 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(state.deeds[3]).toEqual({ owner: 0, floors: 0 });
    expect(state.seats[0]?.cash).toBe(0);
    expect(state.phase).toBe('roll');
  });

  it('goes to an auction when declined', () => {
    const { state, events } = apply(offered().state, 0, { type: 'decline' }, chance(1, 1));
    expect(events).toEqual([
      { type: 'purchaseDeclined', seat: 0, space: 3 },
      { type: 'auctionStarted', space: 3, in: [1, 2, 3, 0] },
      { type: 'bidAsked', seat: 1 },
    ]);
    expect(state).toMatchObject({ phase: 'auction', turn: 0, deeds: {} });
    expect(state.seats[0]?.cash).toBe(800_000);
  });

  it('is not offered to a seat without the price, it goes to an auction at once', () => {
    const { state, events } = roll(game({ seats: { 0: { cash: 700_000 } } }), 1, 2);
    expect(events.slice(2)).toEqual([
      { type: 'cannotAfford', seat: 0, space: 3, price: 800_000 },
      { type: 'auctionStarted', space: 3, in: [1, 2, 3, 0] },
      { type: 'bidAsked', seat: 1 },
    ]);
    expect(state.deeds).toEqual({});
  });
});

describe('who may do what', () => {
  it('is the actor only', () => {
    const state = game({ turn: 2 });
    expect(actor(state)).toBe(2);
    expect(legalActions(state, 2)).toEqual([{ type: 'roll' }]);
    expect(legalActions(state, 0)).toEqual([]);
    expect(() => apply(state, 0, { type: 'roll' }, chance(1, 1))).toThrow(IllegalAction);
  });

  it.each<Action>([
    { type: 'buy' },
    { type: 'decline' },
    { type: 'payFine' },
    { type: 'wait' },
    { type: 'bid' },
    { type: 'pass' },
    { type: 'build', space: 1 },
    { type: 'endTurn' },
    { type: 'proposeTrade', to: 1, give: { deeds: [1], cash: 0 }, take: { deeds: [], cash: 0 } },
    { type: 'acceptTrade' },
    { type: 'declineTrade' },
  ])('is not $type before the roll', (action) => {
    expect(() => apply(game({ owns: { 1: 0 } }), 0, action, chance(1, 1))).toThrow(IllegalAction);
  });

  it('is nothing in a finished game', () => {
    const state = { ...game(), status: 'finished' as const };
    expect(legalActions(state, 0)).toEqual([]);
    expect(() => apply(state, 0, { type: 'roll' }, chance(1, 1))).toThrow(IllegalAction);
  });

  it('offers no trade yet', () => {
    expect(canOffer(game({ owns: { 1: 0 } }), 0)).toBe(false);
  });
});
