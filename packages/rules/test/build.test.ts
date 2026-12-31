// The build phase and the build rule (rules.md sections 4 and 5, AC-07). District 3 is Фора 16, Сільпо 18 and АТБ 19,
// a floor costs 1 400 000; district 0 is Кулиничі 1 and Аврора 3, a floor costs 500 000.
import { describe, expect, it } from 'vitest';
import { apply, type GameState, IllegalAction, legalActions, type Seat, type SeatId } from '../src/index.js';
import { chance, game, roll } from './table.js';

const DISTRICT = { 16: 0, 18: 0, 19: 0 } as Record<number, SeatId>;

interface Change {
  owns?: Record<number, SeatId>;
  floors?: Record<number, number>;
  seat?: Partial<Seat>;
}

// Seat 0 at the end of its turn.
const building = ({ owns = DISTRICT, floors = {}, seat = {} }: Change = {}): GameState => ({
  ...game({ owns, floors, seats: { 0: seat } }),
  phase: 'build',
});
const builds = (state: GameState) =>
  legalActions(state, 0).flatMap((action) => (action.type === 'build' ? [action.space] : []));
const build = (state: GameState, space: number) => apply(state, 0, { type: 'build', space }, chance(1, 1));

describe('the build rule', () => {
  it('lets the whole district be built, one choice for a street, or the turn be ended', () => {
    expect(legalActions(building(), 0)).toEqual([
      { type: 'build', space: 16 },
      { type: 'build', space: 18 },
      { type: 'build', space: 19 },
      { type: 'endTurn' },
    ]);
  });

  it.each([
    ['a district the seat does not hold whole', { owns: { 16: 0, 18: 0, 19: 1 } as Record<number, SeatId> }, 16],
    ['a transport place', { owns: { 5: 0, 15: 0, 25: 0, 35: 0 } as Record<number, SeatId> }, 5],
    ['a sixth floor', { floors: { 16: 5, 18: 5, 19: 5 } }, 16],
    ['a street ahead of its district', { floors: { 16: 1 } }, 16],
    ['a floor above the cash', { seat: { cash: 1_300_000 } }, 16],
    ['a street of another seat', { owns: { ...DISTRICT, 1: 1, 3: 1 } as Record<number, SeatId> }, 1],
  ])('refuses %s', (_name, change: Change, space) => {
    const state = building(change);
    expect(builds(state)).not.toContain(space);
    expect(() => build(state, space)).toThrow(IllegalAction);
  });

  it('asks for the streets that are behind', () => {
    expect(builds(building({ floors: { 16: 3, 18: 2, 19: 3 } }))).toEqual([18]);
    expect(builds(building({ floors: { 16: 5, 18: 4, 19: 4 } }))).toEqual([18, 19]);
  });

  it('takes cash that is just enough, and then ends the turn', () => {
    const { state, events } = build(building({ seat: { cash: 1_400_000 } }), 18);
    expect(events).toEqual([
      { type: 'floorBuilt', seat: 0, space: 18, cost: 1_400_000 },
      { type: 'turnStarted', seat: 1, round: 1 },
    ]);
    expect(state.deeds[18]).toEqual({ owner: 0, floors: 1 });
    expect(state.seats[0]?.cash).toBe(0);
  });

  it('goes on while another floor is possible', () => {
    const { state, events } = build(building(), 16);
    expect(events).toEqual([{ type: 'floorBuilt', seat: 0, space: 16, cost: 1_400_000 }]);
    expect(state).toMatchObject({ phase: 'build', turn: 0 });
    expect(builds(state)).toEqual([18, 19]);
  });

  it('ends the turn with the last floor of the district', () => {
    const state = building({ owns: { 1: 0, 3: 0 }, floors: { 1: 5, 3: 4 } });
    expect(build(state, 3).events.map((event) => event.type)).toEqual(['floorBuilt', 'turnStarted']);
  });

  it('ends the turn when the seat says so', () => {
    const { state, events } = apply(building(), 0, { type: 'endTurn' }, chance(1, 1));
    expect(events).toEqual([{ type: 'turnStarted', seat: 1, round: 1 }]);
    expect(state.phase).toBe('roll');
  });

  it('is only for the seat in turn', () => {
    expect(legalActions(building(), 1)).toEqual([]);
    expect(() => apply(building(), 1, { type: 'endTurn' }, chance(1, 1))).toThrow(IllegalAction);
  });
});

// Seat 0 owns district 3 and throws 1+1.
const at = (position: number, seat: Partial<Seat> = {}, owns = DISTRICT) =>
  game({ owns, seats: { 0: { position, ...seat } } });
const types = (step: { events: { type: string }[] }) => step.events.map((event) => event.type);
const act = (state: GameState, type: 'buy' | 'wait' | 'payFine' | 'pass' | 'bid' | 'decline', seat: SeatId = 0) =>
  apply(state, seat, { type }, chance(1, 1));

describe('the build phase', () => {
  it('opens at the end of a turn with something to build', () => {
    // «Парковка», space 20
    const { state, events } = roll(at(18), 1, 1);
    expect(events.at(-1)).toEqual({ type: 'buildStarted', seat: 0 });
    expect(types({ events })).not.toContain('turnStarted');
    expect(state).toMatchObject({ phase: 'build', turn: 0 });
  });

  it('does not open with nothing to build', () => {
    expect(types(roll(at(18, { cash: 1_300_000 }), 1, 1))).toEqual(['rolled', 'moved', 'turnStarted']);
  });

  it('opens with the last street of a district bought', () => {
    const offered = roll(at(17, {}, { 16: 0, 18: 0 }), 1, 1).state;
    expect(types(act(offered, 'buy'))).toEqual(['deedBought', 'buildStarted']);
  });

  it('opens after the auction of that turn, whoever won it', () => {
    let state = act(roll(at(3), 1, 1).state, 'decline').state;
    for (const seat of [1, 2, 3] as SeatId[]) state = act(state, 'pass', seat).state;
    expect(types(act(state, 'pass'))).toEqual(['bidPassed', 'auctionUnsold', 'buildStarted']);
  });

  it('opens for a seat towed to the pound', () => {
    const step = roll(at(28), 1, 1);
    expect(types(step)).toEqual(['rolled', 'moved', 'sentToJail', 'buildStarted']);
    expect(step.state.seats[0]?.inJail).toBe(true);
  });

  it('never opens for a seat that waits in the pound', () => {
    const state = at(10, { inJail: true });
    expect(types(act(state, 'wait'))).toEqual(['jailWaited', 'turnStarted']);
    // the fine is followed by the throw, and only that turn can end in building
    expect(types(act(state, 'payFine'))).toEqual(['finePaid']);
  });

  it('can end the game when the turn ends', () => {
    const state: GameState = { ...building(), turn: 3, round: 40 };
    const owns = Object.fromEntries([16, 18, 19].map((space) => [space, { owner: 3 as SeatId, floors: 0 }]));
    const step = apply({ ...state, deeds: owns }, 3, { type: 'endTurn' }, chance(1, 1));
    expect(types(step)).toEqual(['gameFinished']);
  });
});
