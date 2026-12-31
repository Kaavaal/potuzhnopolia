// The pound (rules.md sections 3, 5, 6 and 11; PRD AC-09).
import { describe, expect, it } from 'vitest';
import {
  actor,
  apply,
  botAction,
  type Die,
  type GameState,
  IllegalAction,
  legalActions,
  runBots,
  type SeatId,
  type SeatSetup,
} from '../src/index.js';
import { BOTS, chance, game, roll } from './table.js';

const towed = (cash = 15_000_000, turn: SeatId = 0) =>
  game({ turn, seats: { [turn]: { inJail: true, position: 10, cash } } });
const act = (state: GameState, type: 'payFine' | 'wait' | 'roll') => apply(state, state.turn, { type }, chance(1, 2));

describe('the tow truck', () => {
  it('takes the seat in turn to the pound, past no Start and with no salary', () => {
    const { state, events } = roll(game({ seats: { 0: { position: 28 } } }), 1, 1);
    expect(events).toEqual([
      { type: 'rolled', seat: 0, dice: [1, 1] },
      { type: 'moved', seat: 0, from: 28, to: 30 },
      { type: 'sentToJail', seat: 0 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(state.seats[0]).toMatchObject({ position: 10, inJail: true, cash: 15_000_000 });
    expect(state.seats.slice(1).map((seat) => [seat.position, seat.inJail])).toEqual([
      [0, false],
      [0, false],
      [0, false],
    ]);
  });

  it('does not take a seat that only passes the pound', () => {
    expect(roll(game({ seats: { 0: { position: 8 } } }), 1, 1).state.seats[0]).toMatchObject({ inJail: false });
  });
});

describe('a seat in the pound', () => {
  it('may pay the fine or wait, and may not roll', () => {
    expect(legalActions(towed(), 0)).toEqual([{ type: 'payFine' }, { type: 'wait' }]);
    expect(() => act(towed(), 'roll')).toThrow(IllegalAction);
  });

  it('pays 600 000, stays in turn and rolls', () => {
    const { state, events } = act(towed(), 'payFine');
    expect(events).toEqual([{ type: 'finePaid', seat: 0, amount: 600_000 }]);
    expect(state).toMatchObject({ turn: 0, phase: 'roll' });
    expect(state.seats[0]).toMatchObject({ inJail: false, position: 10, cash: 14_400_000 });
    expect(legalActions(state, 0)).toEqual([{ type: 'roll' }]);
    expect(act(state, 'roll').state.seats[0]?.position).toBe(13);
  });

  it('waits one turn for free and is let out', () => {
    const { state, events } = act(towed(), 'wait');
    expect(events).toEqual([
      { type: 'jailWaited', seat: 0 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(state.seats[0]).toMatchObject({ inJail: false, position: 10, cash: 15_000_000 });
  });

  it('pays the fine with just enough cash', () => {
    expect(act(towed(600_000), 'payFine').state.seats[0]?.cash).toBe(0);
  });

  it('can only wait with less than the fine', () => {
    expect(legalActions(towed(500_000), 0)).toEqual([{ type: 'wait' }]);
    expect(() => act(towed(500_000), 'payFine')).toThrow(IllegalAction);
  });
});

describe('a bot in the pound', () => {
  const choice = (state: GameState) => botAction(state, chance(1, 1)).type;

  // seats 0, 1, 2: cautious, steady, bold
  it.each([
    [0, 2_500_000],
    [1, 1_500_000],
    [2, 500_000],
  ] as [SeatId, number][])('in seat %i pays when the reserve of %i is left', (seat, reserve) => {
    expect(choice(towed(600_000 + reserve, seat))).toBe('payFine');
    expect(choice(towed(600_000 + reserve - 100_000, seat))).toBe('wait');
  });

  it('waits when the bank holds no property', () => {
    // 28 properties, rules.md section 9
    const sold = [1, 3, 5, 6, 8, 9, 11, 12, 13, 14, 15, 16, 18, 19, 21, 23, 24, 25, 26, 27, 28, 29, 31, 32, 34];
    const owns = Object.fromEntries([...sold, 35, 37, 39].map((space) => [space, 1 as SeatId]));
    const state = game({ seats: { 0: { inJail: true, position: 10 } }, owns });
    expect(choice(state)).toBe('wait');
    const { 39: _, ...oneFree } = state.deeds;
    expect(choice({ ...state, deeds: oneFree })).toBe('payFine');
  });

  const person: SeatSetup = { kind: 'human', name: 'Оля', piece: 'corn' };
  const away = (cash: number) =>
    game({ seats: { 0: { inJail: true, position: 10, cash } } }, [person, ...BOTS.slice(1)]);

  it('stands in as steady for a person who is away', () => {
    expect(choice(away(2_100_000))).toBe('payFine');
    expect(choice(away(2_000_000))).toBe('wait');
  });

  it('pays and then rolls in one run', () => {
    // seat 1 is a person who is present: the run stops there
    const state = game({ seats: { 0: { inJail: true, position: 10 } } }, [person, person, ...BOTS.slice(2)]);
    const { state: after, events } = runBots(state, () => chance(1, 2), [0]);
    expect(events.slice(0, 2)).toEqual([
      { type: 'finePaid', seat: 0, amount: 600_000 },
      { type: 'rolled', seat: 0, dice: [1, 2] },
    ]);
    expect(actor(after)).toBe(1);
  });
});

describe('the pound and the auction', () => {
  const act = (state: GameState, type: 'roll' | 'payFine' | 'wait' | 'bid' | 'pass', a: Die = 1, b: Die = 2) =>
    apply(state, actor(state), { type }, chance(a, b));
  const run = (state: GameState, ...types: ('bid' | 'pass' | 'wait')[]) =>
    types.reduce((now, type) => act(now, type).state, state);

  it('has a seat in the pound bid, win and stay where it is', () => {
    // seat 0 cannot afford «Аврора», seat 2 in the pound outbids nobody and takes it
    const poor = game({ seats: { 0: { cash: 500_000 }, 2: { inJail: true, position: 10 } } });
    const asked = run(act(poor, 'roll').state, 'pass');
    expect(actor(asked)).toBe(2);
    expect(legalActions(asked, 2)).toEqual([{ type: 'bid' }, { type: 'pass' }]);
    expect(botAction(asked, chance(1, 1))).toEqual({ type: 'bid' });
    const after = run(asked, 'bid', 'pass', 'pass');
    expect(after.deeds[3]).toEqual({ owner: 2, floors: 0 });
    expect(after.seats[2]).toMatchObject({ inJail: true, position: 10, cash: 14_600_000 });
    expect(after).toMatchObject({ turn: 1, phase: 'roll' });
  });

  it('happen in one round', () => {
    // seat 0 pays the fine, throws to «Фора» and declines; seat 1, in the pound, wins it and then waits
    const start = game({ seats: { 0: { inJail: true, position: 10 }, 1: { inJail: true, position: 10 } } });
    const paid = act(start, 'payFine').state;
    expect(paid).toMatchObject({ turn: 0, phase: 'roll' });
    const offered = act(paid, 'roll', 3, 3).state;
    const declined = apply(offered, 0, { type: 'decline' }, chance(1, 1)).state;
    const won = run(declined, 'bid', 'pass', 'pass', 'pass');
    expect(won.deeds[16]).toEqual({ owner: 1, floors: 0 });
    expect(won).toMatchObject({ turn: 1, round: 1, phase: 'roll' });
    expect(won.seats[1]?.inJail).toBe(true);
    const freed = run(won, 'wait');
    expect(freed).toMatchObject({ turn: 2, round: 1 });
    expect(freed.seats.map((seat) => seat.inJail)).toEqual([false, false, false, false]);
  });
});
