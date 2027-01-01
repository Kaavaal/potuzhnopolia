// The talk subscriber with a fake table and a fake clock, over the events of the real engine.
import { BOARD, createGame, evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayback, Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import { talk } from '../src/listen/talk.js';
import type { Line } from '../src/over/bubble.js';
import { TALK, type TalkEvent } from '../src/talk/talk.js';
import { WHEN } from '../src/talk/when.js';
import { game, seeded } from './helpers/game.js';

const storage = new Map<string, string>();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The person in seat 0 and the bots in 1 to 3, as in `game`.
const START: GameState = createGame({
  mode: 'long',
  deal: null,
  seats: [
    { kind: 'human', name: 'Оля', piece: 'varenyk' },
    { kind: 'bot', bot: 'cautious', name: 'Пампушка', piece: 'melon' },
    { kind: 'bot', bot: 'steady', name: 'Борщик', piece: 'mug' },
    { kind: 'bot', bot: 'bold', name: 'Деруник', piece: 'corn' },
  ],
});
const ME: SeatId = 0;
const PARKING = BOARD.findIndex((space) => space.type === 'rest');

// Every line is spoken about unless another `random` is given.
function page(random = () => 0, state = START) {
  // What the table shows now, and everything it has shown, with its time.
  let now: Line | null = null;
  const said: (Line & { at: number; until: number })[] = [];
  const bubbles = {
    say(line: Line) {
      // At most one bubble: the one before is taken away first.
      expect(now).toBeNull();
      now = line;
      said.push({ ...line, at: performance.now(), until: Number.POSITIVE_INFINITY });
    },
    hush() {
      const last = said.at(-1);
      if (now && last) last.until = performance.now();
      now = null;
    },
  };
  const store = new Store();
  store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state, recent: [] });
  const pace = new Pace();
  const subscriber = talk(store, pace, bubbles, { random });
  let shown = state;
  const hear = (event: GameEvent, after = evolve(shown, event)) => {
    expect(subscriber.hear(event, shown, after)).toBeUndefined();
    shown = after;
  };
  const pass = (ms: number) => vi.advanceTimersByTime(ms);
  return { subscriber, store, pace, said, hear, pass, on: () => now };
}

const rich = (state: GameState, seat: SeatId, cash: number): GameState => ({
  ...state,
  seats: state.seats.map((one) => (one.id === seat ? { ...one, cash } : one)),
});

const bought = (seat: SeatId, space = 1): GameEvent => ({ type: 'deedBought', seat, space, price: 600_000 });
const rent = (seat: SeatId, to: SeatId): GameEvent => ({ type: 'rentPaid', seat, to, space: 1, amount: 100_000 });
const offered: GameEvent = { type: 'purchaseOffered', seat: ME, space: 39, price: 4_000_000 };
const turn = (seat: SeatId): GameEvent => ({ type: 'turnStarted', seat, round: 1 });

const PROFILE = { 1: 'cautious', 2: 'steady', 3: 'bold' } as const;
// Whether the words are a line of this event, without its filled places.
function isLine(text: string | undefined, seat: 1 | 2 | 3, event: TalkEvent) {
  return TALK[PROFILE[seat]][event].some((line) => {
    const parts = line.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&'));
    return new RegExp(`^${parts.join('.+')}$`).test(text ?? '');
  });
}

describe('what the bots say of', () => {
  it.each<[string, GameEvent, 1 | 2 | 3, TalkEvent]>([
    ['a purchase', bought(1), 1, 'buy'],
    ['a refusal', { type: 'purchaseDeclined', seat: 2, space: 1 }, 2, 'refuse'],
    ['a salary', { type: 'salaryPaid', seat: 3, amount: 2_000_000 }, 3, 'start'],
    ['a rent to the person', rent(1, ME), 1, 'payYou'],
    ['a rent by the person', rent(ME, 2), 2, 'rentYou'],
    ['a card that pays', { type: 'cardCollected', seat: 1, card: 'grandma', amount: 1 }, 1, 'cardPlus'],
    ['a card that costs', { type: 'cardPaid', seat: 2, card: 'repairs', amount: 1 }, 2, 'cardMinus'],
    ['the pound', { type: 'sentToJail', seat: 3 }, 3, 'tow'],
    ['a floor', { type: 'floorBuilt', seat: 1, space: 1, cost: 500_000 }, 1, 'build'],
    ['a bankruptcy', { type: 'wentBankrupt', seat: 2, creditor: null, place: 4 }, 2, 'bankrupt'],
  ])('%s', (_, event, seat, spoken) => {
    const { hear, pass, said } = page();
    hear(event, START);
    pass(0);
    expect(said.map((one) => one.seat)).toEqual([seat]);
    expect(isLine(said[0]?.text, seat, spoken), said[0]?.text).toBe(true);
    expect(said[0]?.name).toBe(START.seats[seat]?.name);
    expect(said[0]?.sr.startsWith(`${START.seats[seat]?.name}: `)).toBe(true);
  });

  it('a completed district, instead of the purchase', () => {
    const { hear, pass, said } = page();
    const after = { ...START, deeds: { 1: { owner: 1 as const, floors: 0 }, 3: { owner: 1 as const, floors: 0 } } };
    hear(bought(1, 3), after);
    pass(0);
    expect(isLine(said[0]?.text, 1, 'group'), said[0]?.text).toBe(true);
  });

  it('the parking, when the walk to it is over', () => {
    const { hear, pass, said } = page();
    hear({ type: 'moved', seat: 2, from: 18, to: PARKING });
    pass(1000);
    expect(said).toEqual([]);
    hear(turn(3));
    pass(0);
    expect(isLine(said[0]?.text, 2, 'park'), said[0]?.text).toBe(true);
  });

  it('nothing the person does with money to spare, nor a rent between two bots', () => {
    const { hear, pass, said } = page();
    for (const event of [bought(ME), rent(1, 2), turn(1)]) hear(event, START);
    pass(60_000);
    expect(said).toEqual([]);
  });

  it('a person who buys or builds and keeps little', () => {
    for (const event of [bought(ME), { type: 'floorBuilt', seat: ME, space: 1, cost: 1 } as const]) {
      const { hear, pass, said } = page();
      hear(event, rich(START, ME, WHEN.boldLeft - 1));
      pass(0);
      expect(said).toHaveLength(1);
      expect(isLine(said[0]?.text, said[0]?.seat as 1, 'youBold'), said[0]?.text).toBe(true);
    }
  });

  it('low cash once, again only after it was well above', () => {
    const { hear, pass, said } = page();
    // The piece of seat 1 has no joke about low cash, so every line of it is one of its own.
    const lows = () => said.filter((one) => one.seat === 1 && isLine(one.text, 1, 'low')).length;
    const at = (cash: number) => {
      hear(turn(1), rich(START, 1, cash));
      pass(60_000);
    };
    at(WHEN.lowBelow - 1);
    expect(lows()).toBe(1);
    at(WHEN.lowBelow - 2);
    at(WHEN.lowReset);
    at(WHEN.lowBelow - 1);
    expect(lows()).toBe(1);
    at(WHEN.lowReset + 1);
    at(WHEN.lowBelow - 1);
    expect(lows()).toBe(2);
  });

  it('not the low cash a snapshot came with', () => {
    const poor = rich(START, 2, 1);
    const { subscriber, hear, pass, said } = page(() => 0, poor);
    subscriber.snapshot(poor);
    hear(turn(1), poor);
    pass(60_000);
    expect(said).toEqual([]);
  });

  it('the silence after a bubble: what happens in it is dropped, not queued', () => {
    const { hear, pass, said } = page();
    hear(bought(1), START);
    pass(10_000);
    const count = said.length;
    const free = (said.at(-1)?.until as number) + WHEN.gap;
    pass(free - performance.now() - 1);
    hear(bought(2), START);
    pass(1);
    expect(said).toHaveLength(count);
    hear(bought(3), START);
    pass(1);
    expect(said.length).toBeGreaterThan(count);
    expect(said.filter((one) => isLine(one.text, 2, 'buy'))).toEqual([]);
  });
});

describe('a long purchase of the person', () => {
  it('is spoken about after 15 s, once a turn', () => {
    const { hear, pass, said } = page();
    hear(offered);
    pass(WHEN.thinkAfter - 1);
    expect(said).toEqual([]);
    // The bubble has a timer of its own, a millisecond on the fake clock.
    pass(2);
    expect(said).toHaveLength(1);
    expect(isLine(said[0]?.text, said[0]?.seat as 1, 'youThink'), said[0]?.text).toBe(true);
    // The same turn asks once more: nothing.
    pass(60_000);
    const before = said.length;
    hear(offered);
    pass(60_000);
    expect(said).toHaveLength(before);
    hear(turn(ME));
    hear(offered);
    pass(60_000);
    expect(said.length).toBeGreaterThan(before);
  });

  it('is not, when it was answered in time', () => {
    const { hear, pass, said } = page();
    hear(offered);
    pass(WHEN.thinkAfter - 1);
    hear({ type: 'purchaseDeclined', seat: ME, space: 39 });
    pass(60_000);
    expect(said).toEqual([]);
  });

  it('is counted again after a reload that finds the window open', () => {
    const buying: GameState = { ...START, phase: 'buy' };
    const { subscriber, pass, said } = page(() => 0, buying);
    subscriber.snapshot(buying);
    pass(WHEN.thinkAfter + 1);
    expect(said).toHaveLength(1);
  });
});

describe('what takes the bubble away', () => {
  const gone: [string, (at: ReturnType<typeof page>) => void][] = [
    ['a hurry', ({ subscriber }) => subscriber.hurry()],
    ['a snapshot', ({ subscriber }) => subscriber.snapshot(START)],
    ['leaving the game', ({ subscriber }) => subscriber.stop()],
    ['«Тиша»', ({ subscriber }) => subscriber.setQuiet(true)],
  ];

  it.each(gone)('%s: the bubble goes at once and none of the planned comes', (_, act) => {
    const at = page();
    at.hear(bought(1), START);
    at.pass(100);
    expect(at.on()).not.toBeNull();
    act(at);
    expect(at.on()).toBeNull();
    at.pass(60_000);
    expect(at.said).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(gone)('%s: nothing comes of an open purchase either', (_, act) => {
    const at = page();
    at.hear(offered);
    act(at);
    at.pass(60_000);
    expect(at.said).toEqual([]);
  });

  it('nothing is said in a hurry, nor later', () => {
    const { hear, pace, pass, said } = page();
    pace.hurried = true;
    hear(turn(1), rich(START, 2, 1));
    pace.hurried = false;
    hear(turn(2), rich(START, 2, 1));
    pass(60_000);
    expect(said).toEqual([]);
  });

  it('«Тиша» is remembered by the next page, until it is taken back', () => {
    page().subscriber.setQuiet(true);
    const next = page();
    expect(next.subscriber.quiet).toBe(true);
    next.hear(bought(1), START);
    next.pass(60_000);
    expect(next.said).toEqual([]);
    next.subscriber.setQuiet(false);
    next.hear(bought(1), START);
    next.pass(0);
    expect(next.said).toHaveLength(1);
    expect(page().subscriber.quiet).toBe(false);
  });

  it('works without storage', () => {
    vi.stubGlobal('localStorage', undefined);
    const { subscriber } = page();
    expect(subscriber.quiet).toBe(false);
    subscriber.setQuiet(true);
    expect(subscriber.quiet).toBe(true);
  });
});

describe('over a whole game of the engine', () => {
  it.each([
    ['a long game', 3, undefined],
    ['a game of poor seats', 3, 500_000],
    ['another of poor seats', 8, 500_000],
  ])('%s: one bubble at a time, the silence, no line of a bankrupt bot', (_, seed, cash) => {
    const { start, events, state: end } = game(seed, cash);
    expect(end.status).toBe('finished');
    const { hear, pass, said } = page(seeded(11), start);
    let state = start;
    const out = new Map<SeatId, number>();
    for (const event of events) {
      pass(700);
      state = evolve(state, event);
      if (event.type === 'wentBankrupt') out.set(event.seat, performance.now());
      hear(event, state);
    }
    pass(60_000);
    expect(said.length).toBeGreaterThan(5);
    // The bankrupt line is the last of its bot.
    for (const [seat, at] of out) {
      const after = said.filter((one) => one.seat === seat && one.at >= at);
      expect(after.filter((one) => !isLine(one.text, seat as 1, 'bankrupt'))).toEqual([]);
      expect(after.length).toBeLessThanOrEqual(1);
    }
    said.forEach((one, i) => {
      expect(one.until).toBeGreaterThan(one.at);
      expect(one.until).toBeLessThanOrEqual(said[i + 1]?.at ?? Number.POSITIVE_INFINITY);
    });
  });
});

it('the end of the game takes the bubble away: the winner speaks in the result', () => {
  const at = page();
  at.hear(bought(1), START);
  at.pass(100);
  expect(at.on()).not.toBeNull();
  at.hear({ type: 'gameFinished', reason: 'round_limit', winner: 3, standings: [] }, START);
  expect(at.on()).toBeNull();
  at.pass(60_000);
  expect(at.said).toHaveLength(1);
});

describe('a talk that throws', () => {
  it('does not stop the game', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { start, events, state: end } = game(3);
    const store = new Store();
    store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state: start, recent: [] });
    const pace = new Pace();
    const broken = () => {
      throw new Error('broken');
    };
    const playback = createPlayback(store, [talk(store, pace, { say: broken, hush: broken })], pace, broken);
    store.receive({ type: 'events', from: 0, version: 1, events });
    playback.update();
    await vi.runAllTimersAsync();
    expect(store.queue).toEqual([]);
    expect(store.shown).toEqual(end);
  });
});
