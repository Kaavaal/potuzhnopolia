// The finale subscriber with a fake podium and a fake clock.
import { evolve, type GameEvent, type GameState, standings } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/game/store.svelte.js';
import { finale } from '../src/listen/finale.js';
import type { PartyCue, Scene } from '../src/scene/index.js';
import { recording } from './helpers/room.js';

const BEFORE = recording.batches
  .flatMap(({ events }) => events)
  .slice(0, -1)
  .reduce(evolve, recording.start);
const list = standings(BEFORE);
const LAST: GameEvent = {
  type: 'gameFinished',
  reason: 'round_limit',
  winner: list[0]?.seat ?? 0,
  standings: list,
};
const AFTER = evolve(BEFORE, LAST);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
});

// A podium on which the winner stands after 3 s and everybody after 5 s.
function podium() {
  const calls: string[] = [];
  let cue: (name: PartyCue) => void = () => {};
  const timers: ReturnType<typeof setTimeout>[] = [];
  const party = {
    on: false,
    pad: {},
    start: vi.fn((_order: number[], _places: number[], tell: typeof cue) => {
      party.on = true;
      cue = tell;
      timers.push(setTimeout(() => cue('win'), 3000));
      return new Promise<void>((resolve) => timers.push(setTimeout(resolve, 5000)));
    }),
    fire: (tell: typeof cue) => {
      calls.push('fire');
      tell('win');
    },
    skip: () => {
      calls.push('skip');
      for (const timer of timers) clearTimeout(timer);
    },
    stop: () => {
      calls.push('stop');
      party.on = false;
    },
  };
  return { party, calls, scene: { party, setFast: vi.fn(), leave: vi.fn(async () => {}) } as unknown as Scene };
}

function page({ reduced = false, hidden = false, board = podium() as ReturnType<typeof podium> | null } = {}) {
  const store = new Store();
  store.receive({ type: 'snapshot', yourSeat: 2, host: 2, version: 0, state: BEFORE, recent: [] });
  const cheers: [PartyCue, boolean][] = [];
  const subscriber = finale(store, {
    scene: () => board?.scene,
    reduced: () => reduced,
    hidden: () => hidden,
    cheer: (cue, soft) => cheers.push([cue, soft]),
  });
  // The time the last event held the playback, null while it still does.
  let held: number | null = null;
  const began = performance.now();
  const told = subscriber.hear(LAST, BEFORE, AFTER);
  void told?.then(() => {
    held = performance.now() - began;
  });
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  return { store, subscriber, board, cheers, told, pass, held: () => held };
}
const wins = (cheers: [PartyCue, boolean][]) => cheers.filter(([cue]) => cue === 'win');

describe('the finale', () => {
  it('stands everybody by their places, and ends when they stand', async () => {
    const { store, board, pass, held } = page();
    expect(store.finale).toBe(true);
    expect(board?.party.start.mock.calls[0]?.slice(0, 2)).toEqual([
      list.map(({ seat }) => seat),
      list.map(({ place }) => place),
    ]);
    await pass(4999);
    expect(held()).toBeNull();
    await pass(1);
    expect(held()).toBe(5000);
    // The podium stays beside the result.
    expect(store.finale).toBe(true);
    expect(board?.calls).toEqual([]);
    store.finale = false;
  });

  it('is told to who cannot see it', () => {
    expect(page().store.heard).toContain(AFTER.seats[list[0]?.seat ?? 0]?.name);
  });

  it.each([
    ['a bot, and the person shares it', 0, [3_000_000, 1_000_000, 3_000_000, 2_000_000], 'Гречка і Оля'],
    ['the person, and a bot shares it', 2, [1_000_000, 2_000_000, 3_000_000, 3_000_000], 'Оля і Калач'],
  ] as const)('is told as a draw when the rules name %s', (_, winner, cash, names) => {
    const tied = { ...BEFORE, deeds: {}, seats: BEFORE.seats.map((seat, i) => ({ ...seat, cash: cash[i] ?? 0 })) };
    const last: GameEvent = { type: 'gameFinished', reason: 'round_limit', winner, standings: standings(tied) };
    const { store, subscriber } = page({ hidden: true });
    subscriber.hear(last, tied, evolve(tied, last));
    expect(store.heard).toBe(`Нічия! Місто ділять ${names}`);
  });

  it.each([0, 1500, 3500])('is passed by after %s ms: everybody stands, the fireworks come once', async (ms) => {
    const { store, subscriber, board, cheers, pass, held } = page();
    await pass(ms);
    subscriber.hurry();
    await pass(0);
    expect(held()).toBe(ms);
    expect(board?.calls).toEqual(ms < 3000 ? ['skip', 'fire'] : ['skip']);
    expect(wins(cheers).length).toBeGreaterThan(0);
    // A second press changes nothing.
    subscriber.hurry();
    expect(board?.calls.filter((call) => call === 'skip')).toHaveLength(1);
    expect(store.finale).toBe(true);
  });

  it('is a still picture for a moment with reduced motion, and no fireworks after a press', async () => {
    const still = page({ reduced: true });
    await still.pass(1299);
    expect(still.held()).toBeNull();
    await still.pass(1);
    expect(still.held()).toBe(1300);

    const pressed = page({ reduced: true });
    pressed.subscriber.hurry();
    await pressed.pass(0);
    expect(pressed.held()).toBe(0);
    expect(pressed.board?.calls).not.toContain('fire');
  });

  it.each([
    ['in a hidden tab', { hidden: true }],
    ['while there is no board', { board: null }],
  ])('is not there %s: the result at once, with the win heard', (_, options) => {
    const { store, told, cheers } = page(options);
    expect(told).toBeUndefined();
    expect(store.finale).toBe(false);
    expect(wins(cheers)).toEqual([['win', false]]);
  });

  it('leaves the result when the podium throws', async () => {
    const board = podium();
    board.party.start.mockImplementation(() => {
      throw new Error('no podium');
    });
    const store = new Store();
    store.receive({ type: 'snapshot', yourSeat: 2, host: 2, version: 0, state: BEFORE, recent: [] });
    const cheer = vi.fn();
    const subscriber = finale(store, { scene: () => board.scene, reduced: () => false, hidden: () => false, cheer });
    await expect(subscriber.hear(LAST, BEFORE, AFTER)).rejects.toThrow('no podium');
    expect(store.finale).toBe(false);
    expect(cheer).toHaveBeenCalledWith('win', false);
  });

  it.each(['stop', 'snapshot'] as const)('goes away with the game: %s', async (end) => {
    const { store, subscriber, board, cheers, pass, held } = page();
    await pass(1000);
    subscriber[end]();
    await pass(0);
    expect(held()).toBe(1000);
    expect(store.finale).toBe(false);
    expect(board?.party.on).toBe(false);
    await pass(0);
    expect(wins(cheers)).toEqual([]);
  });

  it('hears of no other event', () => {
    const { subscriber, board } = page();
    const turn: GameEvent = { type: 'turnStarted', seat: 0, round: 2 };
    expect(subscriber.hear(turn, BEFORE, BEFORE as GameState)).toBeUndefined();
    expect(board?.party.start).toHaveBeenCalledTimes(1);
  });
});
