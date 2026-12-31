// rules.md section 11: the purchase, the build, the roll, the stand-in and runBots.
import { describe, expect, it } from 'vitest';
import { actor, apply, botAction, type GameState, runBots, type SeatId, type SeatSetup } from '../src/index.js';
import { BOTS, chance, game } from './table.js';

const CAUTIOUS: SeatId = 0;
const STEADY: SeatId = 1;
const BOLD: SeatId = 2;
const PERSON: SeatSetup = { kind: 'human', name: 'Оля', piece: 'corn' };

// The seat stands on a bank property and must say buy or decline.
function decides(turn: SeatId, position: number, cash: number, owns: Record<number, SeatId> = {}, setup = BOTS) {
  const state: GameState = { ...game({ turn, seats: { [turn]: { position, cash } }, owns }, setup), phase: 'buy' };
  return botAction(state, chance(1, 1)).type;
}

describe('a bot offered a place', () => {
  // Сільпо, 1 900 000
  it.each([
    [CAUTIOUS, 2_500_000],
    [STEADY, 1_500_000],
    [BOLD, 500_000],
  ])('in seat %i keeps its reserve of %i', (seat, reserve) => {
    expect(decides(seat, 18, 1_900_000 + reserve)).toBe('buy');
    expect(decides(seat, 18, 1_900_000 + reserve - 100_000)).toBe('decline');
  });

  it('buys the last place of its district with all it has', () => {
    expect(decides(CAUTIOUS, 18, 1_900_000, { 16: CAUTIOUS, 19: CAUTIOUS })).toBe('buy');
    // two connection places are not a district
    expect(decides(CAUTIOUS, 28, 1_500_000, { 12: CAUTIOUS })).toBe('decline');
  });

  it('leaves a district another seat stands in, unless it is cautious', () => {
    expect(decides(STEADY, 18, 9_000_000, { 16: BOLD })).toBe('decline');
    expect(decides(BOLD, 18, 9_000_000, { 16: STEADY })).toBe('decline');
    expect(decides(CAUTIOUS, 18, 9_000_000, { 16: BOLD })).toBe('buy');
    expect(decides(STEADY, 18, 9_000_000, { 16: STEADY })).toBe('buy');
  });

  it('buys transport and connection beside another seat', () => {
    expect(decides(STEADY, 15, 9_000_000, { 5: BOLD })).toBe('buy');
    expect(decides(STEADY, 28, 9_000_000, { 12: BOLD })).toBe('buy');
  });

  it('rolls before the dice', () => {
    expect(botAction(game(), chance(1, 1))).toEqual({ type: 'roll' });
  });

  it('plays a person who is away as steady', () => {
    const setup = [PERSON, ...BOTS.slice(1)];
    expect(decides(0, 18, 3_400_000, {}, setup)).toBe('buy');
    expect(decides(0, 18, 3_300_000, {}, setup)).toBe('decline');
    expect(decides(0, 18, 9_000_000, { 16: BOLD }, setup)).toBe('decline');
  });
});

// Seat `turn` is in the build phase and holds the whole district of 3 (500 000 a floor) and of 16 (1 400 000).
function builds(turn: SeatId, cash: number, floors: Record<number, number> = {}, setup = BOTS, seat = {}) {
  const owns = Object.fromEntries([1, 3, 16, 18, 19].map((space) => [space, turn]));
  const state: GameState = {
    ...game({ turn, seats: { [turn]: { cash, ...seat } }, owns, floors }, setup),
    phase: 'build',
  };
  return botAction(state, chance(1, 1));
}

describe('a bot that may build', () => {
  it.each([
    [CAUTIOUS, 2_500_000],
    [STEADY, 1_500_000],
    [BOLD, 500_000],
  ])('in seat %i keeps its reserve of %i', (turn, reserve) => {
    expect(builds(turn, reserve + 1_400_000)).toEqual({ type: 'build', space: 16 });
    // too little for the latest district, enough for the cheap one
    expect(builds(turn, reserve + 1_300_000)).toEqual({ type: 'build', space: 1 });
    expect(builds(turn, reserve + 400_000)).toEqual({ type: 'endTurn' });
  });

  it('builds in the latest district, at its lowest street that is behind', () => {
    expect(builds(STEADY, 15_000_000, { 16: 1 })).toEqual({ type: 'build', space: 18 });
    expect(builds(STEADY, 15_000_000, { 16: 5, 18: 5, 19: 5 })).toEqual({ type: 'build', space: 1 });
  });

  it('builds from the pound too', () => {
    const towed = { inJail: true, position: 10 };
    expect(builds(STEADY, 15_000_000, {}, BOTS, towed)).toEqual({ type: 'build', space: 16 });
  });

  it('plays a person who is away as steady', () => {
    const setup = [PERSON, ...BOTS.slice(1)];
    expect(builds(0, 2_900_000, {}, setup)).toEqual({ type: 'build', space: 16 });
    expect(builds(0, 2_800_000, {}, setup)).toEqual({ type: 'build', space: 1 });
  });
});

// The seat is asked at an auction. The next bid is `next`: the standing one is a step below it.
function asked(
  seat: SeatId,
  space: number,
  next: number,
  step: number,
  cash: number,
  owns: Record<number, SeatId> = {},
  setup = BOTS,
) {
  const auction = { space, price: next - step, leader: ((seat + 1) % 4) as SeatId, seat, in: [0, 1, 2, 3] as SeatId[] };
  const state: GameState = { ...game({ seats: { [seat]: { cash } }, owns }, setup), phase: 'auction', auction };
  return (nerve: number) => botAction(state, { ...chance(1, 1), nerve }).type;
}

describe('a bot at an auction', () => {
  // Фора 16, its district 16, 18 and 19, step 200 000
  const fora = (next: number, cash: number, owns: Record<number, SeatId> = {}, seat: SeatId = STEADY) =>
    asked(seat, 16, next, 200_000, cash, owns);

  it.each([
    [CAUTIOUS, 2_500_000],
    [STEADY, 1_500_000],
    [BOLD, 500_000],
  ])('in seat %i keeps its reserve of %i', (seat, reserve) => {
    // 1 000 000 above the reserve, and at nerve 85 only 850 000 of it
    const cash = reserve + 1_000_000;
    expect(fora(1_000_000, cash, {}, seat)(100)).toBe('bid');
    expect(fora(1_100_000, cash, {}, seat)(100)).toBe('pass');
    expect(fora(850_000, cash, {}, seat)(85)).toBe('bid');
    expect(fora(900_000, cash, {}, seat)(85)).toBe('pass');
  });

  it.each([
    ['its first in a district nobody holds: the list price', {}, 1_900_000, 1_600_000],
    ['the second, the third is free: 1.3 times', { 18: STEADY }, 2_470_000, 2_099_500],
    ['another seat holds one: 0.7', { 18: BOLD }, 1_330_000, 1_130_500],
    ['its own and another seat: 0.7 too', { 18: STEADY, 19: BOLD }, 1_330_000, 1_130_500],
    ['the last one of its district: 2 times', { 18: STEADY, 19: STEADY }, 3_800_000, 3_230_000],
  ])('values a street as %s', (_name, owns, full, shaken) => {
    expect(fora(full, 20_000_000, owns)(100)).toBe('bid');
    expect(fora(full + 100_000, 20_000_000, owns)(100)).toBe('pass');
    expect(fora(shaken, 20_000_000, owns)(85)).toBe('bid');
    expect(fora(shaken + 100_000, 20_000_000, owns)(85)).toBe('pass');
  });

  it.each([
    ['the first transport place', 15, {}, 2_000_000],
    ['the third transport place', 15, { 5: STEADY, 25: STEADY, 35: BOLD }, 2_800_000],
    ['the second connection place, no district', 28, { 12: STEADY }, 1_800_000],
  ])('adds a fifth for each of the group it holds: %s', (_name, space, owns, limit) => {
    expect(asked(STEADY, space, limit, 200_000, 20_000_000, owns)(100)).toBe('bid');
    expect(asked(STEADY, space, limit + 100_000, 200_000, 20_000_000, owns)(100)).toBe('pass');
    // the reserve is kept for them
    expect(asked(STEADY, space, limit, 200_000, limit + 1_400_000, owns)(100)).toBe('pass');
  });

  it('gives all it has for the last place of its district, and no more', () => {
    const owns = { 18: CAUTIOUS, 19: CAUTIOUS };
    expect(fora(1_500_000, 1_500_000, owns, CAUTIOUS)(100)).toBe('bid');
    expect(fora(1_600_000, 1_500_000, owns, CAUTIOUS)(100)).toBe('pass');
    // Буковель with Smartass: the district of two
    expect(asked(BOLD, 39, 8_400_000, 500_000, 15_000_000, { 37: BOLD })(100)).toBe('bid');
    expect(asked(BOLD, 39, 8_500_000, 500_000, 15_000_000, { 37: BOLD })(100)).toBe('pass');
  });

  it('plays a person who is away as steady', () => {
    const setup = [PERSON, ...BOTS.slice(1)];
    expect(asked(0, 16, 1_000_000, 200_000, 2_500_000, {}, setup)(100)).toBe('bid');
    expect(asked(0, 16, 1_100_000, 200_000, 2_500_000, {}, setup)(100)).toBe('pass');
  });
});

describe('runBots', () => {
  const setup = [BOTS[0], PERSON, BOTS[2], PERSON] as SeatSetup[];
  // every roll is 1+2
  const chances = () => {
    let made = 0;
    const next = () => {
      made++;
      return chance(1, 2);
    };
    return { next, made: () => made };
  };

  it('plays until a person who is present must decide', () => {
    const dice = chances();
    const { state, events } = runBots(game({}, setup), dice.next, []);
    expect(actor(state)).toBe(1);
    expect(events[0]).toEqual({ type: 'rolled', seat: 0, dice: [1, 2] });
    expect(events.at(-1)).toEqual({ type: 'turnStarted', seat: 1, round: 1 });
    // roll and buy, a fresh Chance for each
    expect(dice.made()).toBe(2);
  });

  // Seat 0 is a bot that cannot afford the place it reaches; the person in seat 1 is asked first.
  it("stops in the middle of a bot's turn for the bid of a person, and goes on from there", () => {
    const poor = game({ seats: { 0: { cash: 700_000 } } }, setup);
    const stopped = runBots(poor, chances().next, []).state;
    expect(stopped).toMatchObject({ phase: 'auction', turn: 0, auction: { seat: 1, space: 3, leader: null } });
    expect(actor(stopped)).toBe(1);
    expect(runBots(stopped, chances().next, [])).toEqual({ state: stopped, events: [] });

    const passed = apply(stopped, 1, { type: 'pass' }, chance(1, 1)).state;
    const { events } = runBots(passed, chances().next, []);
    // the next bot bids, the other person is asked
    expect(events[0]).toEqual({ type: 'bidPlaced', seat: 2, space: 3, amount: 400_000 });
    expect(events.at(-1)).toEqual({ type: 'bidAsked', seat: 3 });
  });

  it('holds an auction without a person to its end and finishes the turn', () => {
    const { state, events } = runBots(game({ seats: { 0: { cash: 700_000 } } }, setup), chances().next, [1, 3]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'auctionWon', space: 3 }));
    expect(events).toContainEqual({ type: 'turnStarted', seat: 1, round: 1 });
    expect(state.status).toBe('finished');
  });

  it('does nothing when that is the case already', () => {
    const state = game({ turn: 1 }, setup);
    expect(runBots(state, chances().next, [])).toEqual({ state, events: [] });
  });

  it('plays a person who is away, up to the next present one', () => {
    const { state } = runBots(game({ turn: 1 }, setup), chances().next, [1]);
    expect(actor(state)).toBe(3);
    expect(state.seats[1]?.position).toBe(3);
  });

  it('plays a game of bots to its end', () => {
    const { state } = runBots(game(), chances().next, []);
    expect(state.status).toBe('finished');
    expect(state.result?.standings).toHaveLength(4);
  });
});
