// What the scene is asked to do, event by event, and that a call which breaks or hangs leaves the board right (AC-59).
import { evolve, type GameEvent, type GameState, ROUND_LIMIT } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../src/game/playback.js';
import { tell } from '../src/game/subscribers.js';
import { sceneMoves } from '../src/listen/scene.js';
import type { Scene } from '../src/scene/index.js';
import { recording } from './helpers/room.js';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const { start } = recording;

// Writes down every call; `broken` answers in place of one of them.
function page({
  walks = true,
  light = 'game' as 'game' | 'day' | 'evening',
  broken = {} as Record<string, () => unknown>,
  loaded = true,
} = {}) {
  const calls: unknown[][] = [];
  const board = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) =>
      broken[name] ??
      ((...given: unknown[]) => {
        calls.push([name, ...given]);
      }),
  }) as unknown as Scene;
  const pace = new Pace();
  const dusk = vi.fn();
  const page = { loaded, light };
  const moves = sceneMoves(pace, {
    scene: () => (page.loaded ? board : undefined),
    walks: () => walks,
    light: () => page.light,
    dusk,
  });
  const said = (name: string) => calls.filter(([call]) => call === name).map(([, ...given]) => given);
  const hear = (event: GameEvent, shown: GameState = start) => {
    calls.length = 0;
    return moves.hear(event, shown, evolve(shown, event));
  };
  return { calls, said, pace, dusk, moves, hear, page };
}
const at = (seat: number, position: number): GameState => ({
  ...start,
  seats: start.seats.map((each) => (each.id === seat ? { ...each, position } : each)),
});

describe('the scene', () => {
  it('walks a piece over the start, at the pace of the turn', async () => {
    const { hear, said, pace } = page();
    pace.botsTurn = true;
    await hear({ type: 'moved', seat: 1, from: 37, to: 2 }, at(1, 37));
    expect(said('move')).toEqual([[1, [38, 39, 0, 1, 2], pace.walk]]);
  });

  it('throws the dice of a bot shorter at the two quick speeds, never those of the person', async () => {
    const { hear, said, pace } = page();
    const quick = [];
    for (const speed of [0, 1, 2, 3]) {
      pace.choose(speed, false);
      for (pace.botsTurn of [false, true]) {
        await hear({ type: 'rolled', seat: 1, dice: [1, 2] });
        quick.push(said('roll')[0]?.[1]);
      }
    }
    expect(quick).toEqual([false, false, false, false, false, true, false, true]);
  });

  it('gives the gesture of the payer, a flag to a new owner and the pound to a towed piece', async () => {
    const { hear, said, calls } = page();
    await hear({ type: 'rentPaid', seat: 1, to: 2, space: 3, amount: 10 });
    expect(said('pay')).toEqual([[1, 2]]);
    await hear({ type: 'taxPaid', seat: 1, space: 4, amount: 10 });
    expect(said('pay')).toEqual([[1, null]]);
    const bought: GameEvent = { type: 'deedBought', seat: 1, space: 3, price: 10 };
    await hear(bought);
    expect(said('raiseFlag')).toEqual([[3, evolve(start, bought)]]);
    await hear({ type: 'sentToJail', seat: 1 }, at(1, 30));
    expect(said('tow')[0]?.[0]).toBe(1);
    await hear({ type: 'salaryPaid', seat: 1, amount: 10 });
    expect(calls.map(([name]) => name)).toEqual(['setFast', 'setFast']);
  });

  it('tows a piece to the pound from a card space too, not only from «Евакуатор»', async () => {
    const { hear, said, pace } = page();
    pace.botsTurn = true;
    await hear({ type: 'sentToJail', seat: 2 }, at(2, 7));
    expect(said('tow')).toEqual([[2, pace.walk]]);
    expect(said('jump')).toEqual([]);
  });

  it('goes from morning to evening with the rounds and marks the last one', async () => {
    const { hear, said, dusk } = page();
    const last = ROUND_LIMIT[start.mode];
    await hear({ type: 'turnStarted', seat: 0, round: last }, { ...start, round: last - 1, turn: 3 });
    expect(said('turn')).toEqual([[0]]);
    expect(said('day')).toEqual([[1, expect.any(Number)]]);
    expect(said('worldEvent')).toEqual([['last']]);
    expect(dusk).toHaveBeenLastCalledWith(1);
    await hear({ type: 'turnStarted', seat: 1, round: 1 });
    expect([said('day'), said('worldEvent')]).toEqual([[], []]);
    expect(dusk).toHaveBeenLastCalledWith(0);
  });

  it.each(['long', 'short'] as const)('has morning in the first round of a %s game and evening in the last', (mode) => {
    const { moves, said } = page();
    const limit = ROUND_LIMIT[mode];
    for (const round of [1, (limit + 1) / 2, limit]) moves.snapshot({ ...start, mode, round });
    expect(said('day').map(([time]) => time)).toEqual([0, 0.5, 1]);
  });

  it('keeps the light the person has chosen through the rounds, and goes back to the one of the round', async () => {
    const { hear, said, dusk, moves, calls, page: now } = page();
    moves.snapshot({ ...start, round: 1 });
    calls.length = 0;
    now.light = 'evening';
    moves.relight();
    expect(said('day')).toEqual([[1, expect.any(Number)]]);
    expect(dusk).toHaveBeenLastCalledWith(1);
    await hear({ type: 'turnStarted', seat: 0, round: 2 }, { ...start, round: 1, turn: 3 });
    expect(said('day')).toEqual([]);
    now.light = 'game';
    calls.length = 0;
    moves.relight();
    expect(said('day')).toEqual([[1 / (ROUND_LIMIT[start.mode] - 1), expect.any(Number)]]);
  });

  it('plays nothing slowly in a hurry, and is ready to move again after it', async () => {
    const { hear, said, pace, moves, calls } = page({ broken: { roll: () => new Promise(() => {}) } });
    pace.hurry();
    await hear({ type: 'moved', seat: 1, from: 0, to: 2 });
    expect(said('setFast')).toEqual([[true], [false]]);
    calls.length = 0;
    moves.hurry();
    expect(said('setFast')).toEqual([]);
    pace.hurried = false;
    void hear({ type: 'rolled', seat: 1, dice: [1, 1] });
    moves.hurry();
    expect(said('setFast')).toEqual([[false], [true]]);
  });

  it('puts the board as the rules have it after a call that throws', async () => {
    const throws = () => {
      throw new Error('broken');
    };
    const { hear, said } = page({ broken: { move: throws } });
    const event: GameEvent = { type: 'moved', seat: 1, from: 0, to: 2 };
    await expect(hear(event)).rejects.toThrow('broken');
    expect(said('reset')).toEqual([[evolve(start, event)]]);
  });

  it('puts the board right at the event after a call that never ended', async () => {
    const { moves, said, calls } = page({ broken: { move: () => new Promise(() => {}) } });
    const event: GameEvent = { type: 'moved', seat: 1, from: 0, to: 2 };
    const after = evolve(start, event);
    const told = tell([moves], event, start, after);
    await vi.advanceTimersByTimeAsync(10_000);
    await told;
    expect(said('reset')).toEqual([]);
    calls.length = 0;
    const next: GameEvent = { type: 'turnStarted', seat: 2, round: 1 };
    await tell([moves], next, after, evolve(after, next));
    expect(said('reset')).toEqual([[after]]);
    expect(said('turn').at(-1)).toEqual([2]);
  });

  it('that loads in the middle of an event shows how it ends', async () => {
    const { hear, moves, said, calls, page: state } = page({ loaded: false });
    const event: GameEvent = { type: 'moved', seat: 1, from: 0, to: 2 };
    await hear(event);
    expect(calls).toEqual([]);
    state.loaded = true;
    moves.arrived();
    expect(said('reset')).toEqual([[evolve(start, event)]]);
  });

  it('gives a throw its time where nothing moves, but says at once that the dice lie', async () => {
    const { hear, moves, pace } = page({ walks: false });
    for (const [botsTurn, ms] of [
      [false, 900],
      [true, 720],
    ] as const) {
      pace.botsTurn = botsTurn;
      const done = vi.fn();
      void Promise.resolve(hear({ type: 'rolled', seat: 1, dice: [1, 1] })).then(done);
      await moves.settled();
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toHaveBeenCalled();
    }
  });
});
