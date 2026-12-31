// The 8 cards, each with the numbers of its row in rules.md section 9 (PRD AC-08).
import { describe, expect, it } from 'vitest';
import { actor, apply, type CardId, type GameState, legalActions, type SeatId } from '../src/index.js';
import { chance, game, roll } from './table.js';

// Seat 0 stands two spaces before a card space and throws 1+1.
const draw = (card: CardId, space = 7, cash = 15_000_000, owns: Record<number, SeatId> = {}) =>
  roll(game({ seats: { 0: { position: space - 2, cash } }, owns }), 1, 1, card);
// What the card did: the events between the card and the next turn.
const after = ({ events }: ReturnType<typeof draw>) => events.slice(3, -1);

describe('a card space', () => {
  it.each([2, 7, 17, 22, 33, 36])('at %i draws the card it is dealt', (space) => {
    const step = draw('grandma', space);
    expect(step.events[2]).toEqual({ type: 'cardDrawn', seat: 0, space, card: 'grandma' });
    expect(step.state.turn).toBe(1);
  });
});

describe('a card of money', () => {
  it.each([
    ['grandma', 1_000_000],
    ['water-refund', 800_000],
  ] as const)('%s brings %i', (card, amount) => {
    const step = draw(card);
    expect(after(step)).toEqual([{ type: 'cardCollected', seat: 0, card, amount }]);
    expect(step.state.seats.map((seat) => seat.cash)).toEqual([
      15_000_000 + amount,
      15_000_000,
      15_000_000,
      15_000_000,
    ]);
  });

  it.each([
    ['cat-vase', 600_000],
    ['colleague-gift', 400_000],
  ] as const)('%s takes %i', (card, amount) => {
    const step = draw(card);
    expect(after(step)).toEqual([{ type: 'cardPaid', seat: 0, card, amount }]);
    expect(step.state.seats.map((seat) => seat.cash)).toEqual([
      15_000_000 - amount,
      15_000_000,
      15_000_000,
      15_000_000,
    ]);
  });

  it('sells a deed when the cash is short', () => {
    const step = draw('cat-vase', 7, 300_000, { 1: 0 });
    expect(after(step)).toEqual([
      { type: 'deedSold', seat: 0, space: 1, amount: 300_000 },
      { type: 'cardPaid', seat: 0, card: 'cat-vase', amount: 600_000 },
    ]);
    expect(step.state.seats[0]).toMatchObject({ cash: 0, bankrupt: false });
  });

  it('ends a seat that cannot pay, with the bank as the creditor', () => {
    const step = draw('cat-vase', 7, 500_000);
    expect(after(step)).toEqual([
      { type: 'cardPaid', seat: 0, card: 'cat-vase', amount: 500_000 },
      { type: 'wentBankrupt', seat: 0, creditor: null, place: 4 },
    ]);
    expect(step.state.seats[0]).toMatchObject({ cash: 0, bankrupt: true, place: 4 });
    expect(step.state.turn).toBe(1);
  });

  it('ends the game when the last but one cannot pay', () => {
    const out = { bankrupt: true, cash: 0 };
    const state = game({ seats: { 0: { position: 5, cash: 0 }, 2: out, 3: out } });
    const { state: end, events } = roll(state, 1, 1, 'colleague-gift');
    expect(events.at(-1)).toMatchObject({ type: 'gameFinished', reason: 'last_standing', winner: 1 });
    expect(end.status).toBe('finished');
  });
});

describe('the repairs', () => {
  // Floors are built from slice 3: the state is made by hand.
  const built = (state: GameState, floors: Record<number, number>): GameState => ({
    ...state,
    deeds: Object.fromEntries(
      Object.entries(state.deeds).map(([space, deed]) => [space, { ...deed, floors: floors[Number(space)] ?? 0 }]),
    ),
  });

  it('take 250 000 for every floor of the seat, and for no floor of another', () => {
    const state = game({ seats: { 0: { position: 5 } }, owns: { 1: 0, 3: 0, 37: 1, 39: 1 } });
    const { state: end, events } = roll(built(state, { 1: 2, 3: 1, 37: 5 }), 1, 1, 'repairs');
    expect(events).toContainEqual({ type: 'cardPaid', seat: 0, card: 'repairs', amount: 750_000 });
    expect(end.seats.map((seat) => seat.cash)).toEqual([14_250_000, 15_000_000, 15_000_000, 15_000_000]);
  });

  it('take nothing from a seat without floors', () => {
    const step = draw('repairs', 7, 15_000_000, { 1: 0 });
    expect(after(step)).toEqual([]);
    expect(step.state.seats[0]?.cash).toBe(15_000_000);
  });
});

describe('a card that moves', () => {
  it.each([2, 36])('to Start from %i pays the salary and nothing else', (from) => {
    const step = draw('to-start', from);
    expect(after(step)).toEqual([
      { type: 'moved', seat: 0, from, to: 0 },
      { type: 'salaryPaid', seat: 0, amount: 2_000_000 },
    ]);
    expect(step.state.seats[0]).toMatchObject({ position: 0, cash: 17_000_000 });
  });

  it('to the post ahead offers it, without a salary', () => {
    const { state, events } = draw('to-post', 2);
    expect(events.slice(3)).toEqual([
      { type: 'moved', seat: 0, from: 2, to: 5 },
      { type: 'purchaseOffered', seat: 0, space: 5, price: 2_000_000 },
    ]);
    expect(state).toMatchObject({ phase: 'buy', turn: 0 });
    expect(legalActions(state, 0)).toEqual([{ type: 'buy' }, { type: 'decline' }]);
  });

  it('to the post past Start pays the salary before the landing', () => {
    // the salary is what makes the price
    const { state, events } = draw('to-post', 7, 100_000);
    expect(events.slice(3)).toEqual([
      { type: 'moved', seat: 0, from: 7, to: 5 },
      { type: 'salaryPaid', seat: 0, amount: 2_000_000 },
      { type: 'purchaseOffered', seat: 0, space: 5, price: 2_000_000 },
    ]);
    expect(state).toMatchObject({ phase: 'buy', turn: 0 });
    expect(state.seats[0]?.cash).toBe(2_100_000);
  });

  it('to the post of another seat pays it the rent', () => {
    const step = draw('to-post', 2, 15_000_000, { 5: 2, 15: 2 });
    expect(after(step)).toEqual([
      { type: 'moved', seat: 0, from: 2, to: 5 },
      { type: 'rentPaid', seat: 0, to: 2, space: 5, amount: 500_000 },
    ]);
    expect(step.state.seats.map((seat) => seat.cash)).toEqual([14_500_000, 15_000_000, 15_500_000, 15_000_000]);
  });

  it('to the pound passes no Start and pays no salary', () => {
    const step = draw('to-pound', 36);
    expect(after(step)).toEqual([{ type: 'sentToJail', seat: 0 }]);
    expect(step.state.seats[0]).toMatchObject({ position: 10, inJail: true, cash: 15_000_000 });
  });
});

describe('a card that moves to a place too dear', () => {
  // Seat 0 is sent from space 2 to «Укрпошта», 2 000 000, with 1 500 000 and no salary on the way.
  const dealt = () => draw('to-post', 2, 1_500_000);
  const then = (...types: ('bid' | 'pass')[]) =>
    types.reduce(
      (step, type) => {
        const next = apply(step.state, actor(step.state), { type }, chance(1, 1));
        return { state: next.state, events: [...step.events, ...next.events] };
      },
      { state: dealt().state, events: dealt().events },
    );

  it('starts an auction in the turn of the seat that drew the card', () => {
    const { state, events } = dealt();
    expect(events.slice(3)).toEqual([
      { type: 'moved', seat: 0, from: 2, to: 5 },
      { type: 'cannotAfford', seat: 0, space: 5, price: 2_000_000 },
      { type: 'auctionStarted', space: 5, in: [1, 2, 3, 0] },
      { type: 'bidAsked', seat: 1 },
    ]);
    expect(state).toMatchObject({ phase: 'auction', turn: 0 });
  });

  it.each([
    ['the seat that drew it', ['bid', 'pass', 'pass', 'bid', 'pass'], 0, 1_200_000],
    ['another seat', ['pass', 'bid', 'pass', 'pass'], 2, 1_000_000],
  ] as const)('goes on from the seat in turn when %s wins', (_name, types, winner, amount) => {
    const { state, events } = then(...types);
    expect(events.slice(-2)).toEqual([
      { type: 'auctionWon', seat: winner, space: 5, amount },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(state).toMatchObject({ phase: 'roll', turn: 1, auction: null });
  });
});
