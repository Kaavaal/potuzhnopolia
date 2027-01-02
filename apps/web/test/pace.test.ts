// The speeds of the bots and «Чекати на мене» (design-spec.md section 6) with a fake clock, the real toasts and a board
// whose movements last as long as those of the 3D one.
import type { ServerMessage } from '@game/protocol';
import { createGame, evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayback, Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import { sceneMoves } from '../src/listen/scene.js';
import { toasts } from '../src/listen/toasts.js';
import type { Scene } from '../src/scene/index.js';
import { recording } from './helpers/room.js';

const [CALM, USUAL, QUICK, AT_ONCE] = [0, 1, 2, 3];
const ME: SeatId = 0;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

// Seven spaces and a purchase, the turn section 6 gives the seconds of.
const buys = (seat: SeatId, next: SeatId): GameEvent[] => [
  { type: 'rolled', seat, dice: [3, 4] },
  { type: 'moved', seat, from: 0, to: 7 },
  { type: 'purchaseOffered', seat, space: 8, price: 1_100_000 },
  { type: 'deedBought', seat, space: 8, price: 1_100_000 },
  { type: 'turnStarted', seat: next, round: next === ME ? 2 : 1 },
];
const strolls = (seat: SeatId, next: SeatId): GameEvent[] => [
  { type: 'rolled', seat, dice: [3, 4] },
  { type: 'moved', seat, from: 0, to: 7 },
  { type: 'turnStarted', seat: next, round: next === ME ? 2 : 1 },
];

function page({
  start = START,
  turn = 1 as SeatId,
  friend = false,
  yourSeat = ME as SeatId | null,
  hidden = (): boolean => false,
} = {}) {
  const store = new Store();
  const pace = new Pace();
  const heard: GameEvent[] = [];
  const said: string[] = [];
  const after = (ms: number) => () => pace.hurried || new Promise((done) => setTimeout(done, ms));
  const reset = vi.fn();
  const calls: Partial<Scene> = {
    reset,
    roll: async (_, quick) => void (await after(quick ? 600 : 1070)()),
    // Measured: seven spaces take 4460, 2570 and 2070 ms at the speeds 0.8, 1.65 and 2.4.
    move: async (_, path, speed = 1) => void (await after(800 + (path.length * 420) / speed)()),
    raiseFlag: async () => void (await after(900)()),
  };
  const board = new Proxy(calls, { get: (of, name) => of[name as keyof Scene] ?? (() => {}) }) as Scene;
  const moves = sceneMoves(pace, { scene: () => board, walks: () => true });
  const ear = {
    name: 'ear',
    hear(event: GameEvent) {
      heard.push(event);
      if (!pace.hurried) said.push(event.type);
    },
  };
  const playback = createPlayback(
    store,
    [ear, moves, toasts(store, pace, moves.settled)],
    pace,
    () => {},
    () => hidden(),
  );
  store.hold = (all) => pace.hold(all);
  const seats = start.seats.map((seat) =>
    friend && seat.id === 3 ? { ...seat, kind: 'human' as const, bot: null } : seat,
  );
  const state: GameState = { ...start, turn, seats };
  const receive = (message: ServerMessage) => {
    store.receive(message);
    playback.update();
  };
  receive({ type: 'snapshot', yourSeat, host: ME, version: 0, state, recent: [] });
  const play = (...events: GameEvent[]) => {
    const from = store.version as number;
    receive({ type: 'events', from, version: from + events.length, events });
  };
  // How long until so many events have been shown.
  const until = async (there: () => boolean) => {
    const since = performance.now();
    for (let step = 0; step < 6000 && !there(); step++) await vi.advanceTimersByTimeAsync(10);
    expect(there()).toBe(true);
    return performance.now() - since;
  };
  return { store, pace, playback, heard, said, play, until, reset };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('a speed', () => {
  it.each([
    ['Спокійно', CALM, 11_000],
    ['Звичайно', USUAL, 7000],
    ['Швидко', QUICK, 4000],
  ])('«%s» gives a bot its seconds', async (_, speed, ms) => {
    const { store, playback, play, until } = page();
    playback.choose(speed, false);
    play(...buys(1, 2));
    const took = await until(() => !store.playing);
    expect(took).toBeGreaterThan(ms * 0.9);
    expect(took).toBeLessThan(ms * 1.1);
  });

  it('«Миттєво» shows the turns of the bots at once', async () => {
    const { store, playback, play, until } = page();
    playback.choose(AT_ONCE, false);
    play(...buys(1, 2), ...strolls(2, 3));
    expect(await until(() => !store.playing)).toBeLessThanOrEqual(100);
    expect(store.toast).toBeNull();
  });

  it("leaves the person's own turn as it is", async () => {
    const lengths = [];
    for (const speed of [CALM, USUAL, QUICK, AT_ONCE]) {
      const { store, playback, play, until } = page({ turn: ME });
      playback.choose(speed, false);
      play(...buys(ME, 1).slice(0, 4));
      lengths.push(await until(() => !store.playing));
    }
    expect(new Set(lengths).size).toBe(1);
    expect(lengths[0]).toBeGreaterThan(5000);
  });

  it('changes the pause that runs, both ways', async () => {
    const pace = new Pace();
    pace.botsTurn = true;
    const done = vi.fn();
    void pace.sleep(1000).then(done);
    await pass(900);
    pace.choose(CALM, false);
    await pass(2099);
    expect(done).not.toHaveBeenCalled();
    await pass(1);
    expect(done).toHaveBeenCalledTimes(1);
    void pace.sleep(1000).then(done);
    await pass(1200);
    pace.choose(QUICK, false);
    await pass(0);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('«Миттєво» ends the turn that is being shown, and a slower one is back with the next', async () => {
    const { store, playback, play, until } = page();
    play(...buys(1, 2));
    await pass(1500);
    playback.choose(AT_ONCE, false);
    await pass(0);
    expect(store.playing).toBe(false);
    playback.choose(USUAL, false);
    play(...buys(2, 3));
    expect(await until(() => !store.playing)).toBeGreaterThan(6000);
  });

  it.each([
    ['a bot', 1, 2],
    ['the person', ME, 1],
  ] as const)('lets %s walk over 38 spaces to the end at «Спокійно»', async (_, seat, next) => {
    const failed = vi.spyOn(console, 'error');
    const { store, playback, play, until, heard, reset } = page({ turn: seat });
    playback.choose(CALM, false);
    reset.mockClear();
    play(
      { type: 'moved', seat, from: 2, to: 0 },
      { type: 'salaryPaid', seat, amount: 2_000_000 },
      { type: 'turnStarted', seat: next, round: 1 },
    );
    expect(await until(() => heard.length > 1)).toBeGreaterThan(5000);
    await until(() => !store.playing);
    // A walk that is given up puts the pieces where the rules have them.
    expect([failed.mock.calls, reset.mock.calls]).toEqual([[], []]);
  });

  it('a hidden tab and a newer batch still hurry, at any speed', async () => {
    let away = false;
    const { store, playback, play } = page({ hidden: () => away });
    playback.choose(CALM, true);
    play(...strolls(1, 2));
    play(...buys(2, 3));
    await pass(6000);
    expect(store.shown?.turn).toBe(2);
    expect(store.stopped).toBe(false);
    away = true;
    playback.update();
    await pass(6000);
    expect([store.playing, store.stopped]).toEqual([false, false]);
  });
});

describe('an auction', () => {
  const called: GameEvent[] = [
    { type: 'rolled', seat: 1, dice: [3, 4] },
    { type: 'moved', seat: 1, from: 0, to: 8 },
    { type: 'purchaseOffered', seat: 1, space: 8, price: 1_100_000 },
    { type: 'purchaseDeclined', seat: 1, space: 8 },
    { type: 'auctionStarted', space: 8, in: [1, 2, 3, 0] },
    { type: 'bidAsked', seat: 1 },
    { type: 'bidPassed', seat: 1, space: 8, reason: 'choice' },
    { type: 'bidAsked', seat: 2 },
    { type: 'bidPlaced', seat: 2, space: 8, amount: 550_000 },
    { type: 'bidAsked', seat: 3 },
    { type: 'bidPassed', seat: 3, space: 8, reason: 'choice' },
    { type: 'bidAsked', seat: ME },
  ];

  it.each([
    ['Спокійно', CALM, 1500],
    ['Звичайно', USUAL, 900],
    ['Швидко', QUICK, 500],
    ['Миттєво', AT_ONCE, 0],
  ])('at «%s» a bot thinks so long before its answer', async (_, speed, ms) => {
    const { playback, play, until, heard } = page({ turn: ME });
    playback.choose(speed, false);
    play(
      { type: 'auctionStarted', space: 8, in: [1, 2, 3, ME] },
      { type: 'bidAsked', seat: 1 },
      { type: 'bidPlaced', seat: 1, space: 8, amount: 550_000 },
    );
    // What comes before the answer takes no time.
    const took = await until(() => heard.at(-1)?.type === 'bidPlaced');
    expect(Math.abs(took - ms)).toBeLessThanOrEqual(10);
  });

  it("at «Миттєво» stops at the person's decision and shows what it came to", async () => {
    const { store, playback, play, said, until } = page();
    playback.choose(AT_ONCE, true);
    play(...called);
    expect(await until(() => !store.playing)).toBeLessThanOrEqual(100);
    expect(store.choices().map(({ type }) => type)).toContain('pass');
    await pass(60_000);
    expect(store.choices().map(({ type }) => type)).toContain('pass');
    said.length = 0;
    play(
      { type: 'bidPassed', seat: ME, space: 8, reason: 'choice' },
      { type: 'auctionWon', seat: 2, space: 8, amount: 550_000 },
      { type: 'turnStarted', seat: 2, round: 1 },
    );
    await pass(100);
    expect(store.toast?.title).toContain('Борщик');
    await until(() => !store.playing);
    expect(said).toEqual(['bidPassed', 'auctionWon']);
  });

  it("at «Миттєво» hurries the bids of bots in the person's turn too, and nothing else of it", async () => {
    const { playback, play, until, store, said } = page({ turn: ME });
    playback.choose(AT_ONCE, false);
    const own: GameEvent[] = [
      { type: 'moved', seat: ME, from: 0, to: 8 },
      { type: 'purchaseOffered', seat: ME, space: 8, price: 1_100_000 },
      { type: 'purchaseDeclined', seat: ME, space: 8 },
      { type: 'auctionStarted', space: 8, in: [ME, 1, 2, 3] },
      { type: 'bidAsked', seat: ME },
    ];
    play(...own);
    await until(() => !store.playing);
    expect(said).toEqual(own.map(({ type }) => type));
    said.length = 0;
    play(
      { type: 'bidPassed', seat: ME, space: 8, reason: 'choice' },
      { type: 'bidAsked', seat: 1 },
      { type: 'bidPlaced', seat: 1, space: 8, amount: 550_000 },
      { type: 'bidAsked', seat: 2 },
      { type: 'bidPassed', seat: 2, space: 8, reason: 'choice' },
      { type: 'bidAsked', seat: 3 },
      { type: 'bidPassed', seat: 3, space: 8, reason: 'choice' },
      { type: 'auctionWon', seat: 1, space: 8, amount: 550_000 },
    );
    await until(() => !store.playing);
    expect(said).toEqual(['bidPassed', 'auctionWon']);
  });
});

describe('«Чекати на мене»', () => {
  const round = [...strolls(1, 2), ...strolls(2, 3), ...strolls(3, ME)];

  it('stops once after each turn of a bot, until the person goes on', async () => {
    const { store, playback, play, until, heard } = page();
    playback.choose(USUAL, true);
    play(...round);
    for (const seat of [1, 2, 3]) {
      await until(() => store.stopped);
      const before = heard.length;
      await pass(60_000);
      expect([store.shown?.turn, heard.length, store.stopped]).toEqual([seat, before, true]);
      playback.hurryTurn();
      await pass(0);
      // The press goes on and does not hurry the next turn.
      expect(store.stopped).toBe(false);
      expect(heard).toHaveLength(before + 1);
    }
    await until(() => !store.playing);
    expect(store.stopped).toBe(false);
  });

  it.each([
    ['played', false],
    ['hurried by a press', true],
  ])("keeps the last message of a bot's turn that was %s until the person goes on", async (_, pressed) => {
    const { store, playback, play, until } = page();
    playback.choose(USUAL, true);
    play(...buys(1, 2), ...strolls(2, 3));
    if (pressed) playback.hurryTurn();
    await until(() => store.stopped);
    await pass(60_000);
    expect(store.toast?.title).toContain('Пампушка купує');
    playback.hurryTurn();
    await pass(0);
    expect([store.stopped, store.toast]).toEqual([false, null]);
  });

  const ROLL = 'Пампушка: 1 + 3 = 4';
  const TAX = 'Комуналка: −1 500 000 ₴. Пампушка';
  it.each([
    ['as it comes and not again at the stop', USUAL, false, [ROLL, TAX]],
    ['at the stop, when a press has hurried the turn', USUAL, true, [TAX]],
    ['at the stop, when the bots are quick', QUICK, false, [TAX]],
  ])("says the last message of a bot's turn %s", async (_, speed, pressed, said) => {
    const { store, playback, play, until } = page();
    const heard = vi.spyOn(store, 'heard', 'set');
    const tax: GameEvent = { type: 'taxPaid', seat: 1, space: 4, amount: 1_500_000 };
    playback.choose(speed, true);
    play({ type: 'rolled', seat: 1, dice: [1, 3] }, { type: 'moved', seat: 1, from: 0, to: 4 }, tax, {
      type: 'turnStarted',
      seat: 2,
      round: 1,
    });
    if (pressed) playback.hurryTurn();
    await until(() => store.stopped);
    await pass(60_000);
    expect(heard.mock.calls.map(([text]) => text.replaceAll('\u00a0', ' '))).toEqual(said);
    expect(store.said.has(tax)).toBe(true);
  });

  const silentEnds: [string, GameEvent[], string][] = [
    [
      'the start of building',
      [
        { type: 'rentPaid', seat: 1, to: 2, space: 8, amount: 300_000 },
        { type: 'buildStarted', seat: 1 },
      ],
      'Пампушка платить',
    ],
    [
      'the walk of a card',
      [
        { type: 'cardDrawn', seat: 1, space: 2, card: 'to-post' },
        { type: 'moved', seat: 1, from: 2, to: 5 },
      ],
      'Прийшла посилка',
    ],
  ];
  it.each(
    silentEnds.flatMap(([what, events, title]) => [
      { what, how: 'played', events, title },
      { what, how: 'hurried by a press', events, title },
    ]),
  )('keeps the last message over $what that tells nothing, $how', async ({ how, events, title }) => {
    const { store, playback, play, until } = page();
    playback.choose(USUAL, true);
    play(...events, { type: 'turnStarted', seat: 2, round: 1 });
    if (how !== 'played') playback.hurryTurn();
    await until(() => store.stopped);
    await pass(60_000);
    expect(store.toast?.title).toContain(title);
    playback.hurryTurn();
    await pass(0);
    expect([store.stopped, store.toast]).toEqual([false, null]);
  });

  it.each([
    ['played', false],
    ['hurried by a press', true],
  ])('keeps the floor a bot has built last on the screen, %s', async (_, pressed) => {
    const deeds = Object.fromEntries([6, 8, 9].map((space) => [space, { owner: 1 as SeatId, floors: 0 }]));
    const { store, playback, play, until } = page({ start: { ...START, deeds } });
    playback.choose(USUAL, true);
    play(
      { type: 'buildStarted', seat: 1 },
      { type: 'floorBuilt', seat: 1, space: 6, cost: 500_000 },
      { type: 'turnStarted', seat: 2, round: 1 },
    );
    if (pressed) playback.hurryTurn();
    await until(() => store.stopped);
    await pass(60_000);
    expect(store.toast?.title).toContain('Aroma Kava: 1 поверх');
    playback.hurryTurn();
    await pass(0);
    expect([store.stopped, store.toast]).toEqual([false, null]);
  });

  it('takes the message of a card away as the piece walks on when nobody is waited for', async () => {
    const { store, play, until, heard } = page();
    play({ type: 'cardDrawn', seat: 1, space: 2, card: 'to-post' }, { type: 'moved', seat: 1, from: 2, to: 5 });
    await pass(100);
    expect(store.toast).not.toBeNull();
    await until(() => heard.length === 2);
    expect(store.toast).toBeNull();
  });

  it.each([
    ['played', false],
    ['hurried by presses', true],
  ])('has a message at every stop of the recorded game, %s', async (_, pressed) => {
    const { start, yourSeat, batches } = recording;
    const { store, playback, play } = page({ start, turn: start.turn, yourSeat });
    playback.choose(QUICK, true);
    const stops: (string | undefined)[] = [];
    for (const { events } of batches) {
      play(...events);
      while (store.playing) {
        if (store.stopped) stops.push(store.toast?.title);
        if (store.stopped || pressed) playback.hurryTurn();
        await pass(500);
      }
    }
    // Every turn of a bot begins with a throw or the pound, so each one has told something.
    const turns = batches.flatMap(({ events }) => events).filter(({ type }) => type === 'turnStarted').length;
    expect(stops.length).toBeGreaterThan(turns / 2);
    expect(stops.filter((title) => !title)).toEqual([]);
  });

  it("takes a refusal away when the auction opens, and keeps the auction's result after it has closed", async () => {
    const { store, playback, play, until } = page();
    playback.choose(USUAL, true);
    play(
      { type: 'purchaseOffered', seat: 1, space: 8, price: 1_100_000 },
      { type: 'purchaseDeclined', seat: 1, space: 8 },
      { type: 'auctionStarted', space: 8, in: [2, 3, ME, 1] },
      { type: 'bidAsked', seat: 2 },
      { type: 'bidPlaced', seat: 2, space: 8, amount: 550_000 },
      { type: 'bidAsked', seat: 3 },
      { type: 'bidPassed', seat: 3, space: 8, reason: 'choice' },
      { type: 'bidAsked', seat: ME },
    );
    await until(() => !store.playing);
    expect(store.toast).toBeNull();
    play(
      { type: 'bidPassed', seat: ME, space: 8, reason: 'choice' },
      { type: 'bidAsked', seat: 1 },
      { type: 'bidPassed', seat: 1, space: 8, reason: 'choice' },
      { type: 'auctionWon', seat: 2, space: 8, amount: 550_000 },
      { type: 'turnStarted', seat: 2, round: 1 },
    );
    await until(() => store.stopped);
    await pass(60_000);
    expect(store.shown?.auction).toBeNull();
    expect(store.toast?.title).toContain('Борщик забирає');
  });

  it("does not stop after the person's own turn", async () => {
    const { store, playback, play, until } = page({ turn: ME });
    playback.choose(USUAL, true);
    play(...strolls(ME, 1), { type: 'rolled', seat: 1, dice: [1, 2] });
    await until(() => store.shown?.turn === 1 || store.stopped);
    expect(store.stopped).toBe(false);
  });

  it('stops after a turn that was hurried by a press too', async () => {
    const { store, playback, play } = page();
    playback.choose(USUAL, true);
    play(...round);
    playback.hurryTurn();
    await pass(1100);
    expect([store.stopped, store.shown?.turn]).toEqual([true, 1]);
  });

  it.each([
    ['«Самі далі» is chosen', (playback: ReturnType<typeof createPlayback>) => playback.choose(USUAL, false)],
    ['«Миттєво» is chosen', (playback: ReturnType<typeof createPlayback>) => playback.choose(AT_ONCE, true)],
    ['the person skips to their turn', (playback: ReturnType<typeof createPlayback>) => playback.skip()],
  ])('goes on when %s', async (_, act) => {
    const { store, playback, play, until } = page();
    playback.choose(USUAL, true);
    play(...round);
    await until(() => store.stopped);
    act(playback);
    await pass(0);
    expect(store.stopped).toBe(false);
    await until(() => store.shown?.turn === ME);
  });

  it('goes on when the tab is hidden', async () => {
    let away = false;
    const { store, playback, play, until } = page({ hidden: () => away });
    playback.choose(USUAL, true);
    play(...round);
    await until(() => store.stopped);
    away = true;
    playback.update();
    await pass(0);
    expect([store.stopped, store.playing]).toEqual([false, false]);
  });

  it.each([
    ['with friends', { friend: true }, USUAL],
    ['for a viewer', { yourSeat: null }, USUAL],
    ['at «Миттєво»', {}, AT_ONCE],
  ])('does not stop %s', async (_, options, speed) => {
    const { store, playback, play, until } = page(options);
    playback.choose(speed, true);
    play(...strolls(1, 2));
    await until(() => !store.playing || store.stopped);
    expect(store.stopped).toBe(false);
  });

  it('is forgotten with the snapshot that comes meanwhile', async () => {
    const { store, playback, play, until, heard } = page();
    playback.choose(USUAL, true);
    play(...round);
    await until(() => store.stopped);
    const before = heard.length;
    const state = round.reduce(evolve, store.shown as GameState);
    store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 40, state, recent: [] });
    playback.update();
    await pass(1000);
    expect([store.stopped, heard.length, store.shown]).toEqual([false, before, state]);
  });

  describe.each([
    ['another bot', 1, 2],
    ['the person', 3, ME],
  ] as const)('in the settings, before the turn of %s', (_, seat, next) => {
    const ended = (wait: boolean) => {
      const all = page({ turn: seat });
      all.playback.choose(USUAL, wait);
      all.play(...buys(seat, next));
      const told = () => all.heard.some(({ type }) => type === 'turnStarted');
      return { ...all, told };
    };

    it('stops after the turn on the screen when it is chosen there', async () => {
      const { store, playback, until, heard, told } = ended(false);
      await until(() => heard.at(-1)?.type === 'deedBought');
      const close = store.hold(false);
      await pass(60_000);
      playback.choose(USUAL, true);
      close();
      await pass(60_000);
      expect([store.stopped, told()]).toEqual([true, false]);
      playback.hurryTurn();
      await until(() => !store.playing);
      expect([store.stopped, told()]).toEqual([false, true]);
    });

    it.each([
      ['«Миттєво»', AT_ONCE, true],
      ['«Самі далі»', USUAL, false],
    ])('keeps the stop over a choice of %s that is taken back', async (_, speed, wait) => {
      const { store, playback, until, told } = ended(true);
      await until(() => store.stopped);
      const close = store.hold(false);
      playback.choose(speed, wait);
      await pass(1000);
      playback.choose(USUAL, true);
      await pass(1000);
      close();
      await pass(60_000);
      expect([store.stopped, told()]).toEqual([true, false]);
      expect(store.toast?.title).toContain('купує');
    });

    it('goes on when the window closes on «Самі далі»', async () => {
      const { store, playback, until, told } = ended(true);
      await until(() => store.stopped);
      const close = store.hold(false);
      playback.choose(USUAL, false);
      close();
      await until(() => !store.playing);
      expect([store.stopped, told()]).toEqual([false, true]);
    });

    it('does not stop again when the person has gone on', async () => {
      const { store, playback, until, told } = ended(true);
      await until(() => store.stopped);
      const close = store.hold(false);
      playback.hurryTurn();
      await pass(1000);
      close();
      await until(() => !store.playing);
      expect([store.stopped, told()]).toEqual([false, true]);
    });
  });

  it('a window that is read holds the bots at every speed', async () => {
    for (const speed of [CALM, AT_ONCE]) {
      const { store, playback, play, heard, until } = page();
      playback.choose(speed, false);
      const close = store.hold(false);
      play(...strolls(1, 2));
      await pass(60_000);
      expect(heard).toEqual([]);
      close();
      await until(() => !store.playing);
    }
  });
});
