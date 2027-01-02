// Playback with a fake clock, fake subscribers and a room that follows protocol.md.
import type { ClientMessage, ServerMessage } from '@game/protocol';
import { evolve, type GameEvent, type GameState, type SeatId, standings } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayback, Pace } from '../src/game/playback.js';
import { createSession } from '../src/game/session.js';
import { Store } from '../src/game/store.svelte.js';
import type { Subscriber } from '../src/game/subscribers.js';
import { toasts } from '../src/listen/toasts.js';
import { FakeRoom, recording } from './helpers/room.js';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flush = () => vi.advanceTimersByTimeAsync(0);
const events = (batch: number) => recording.batches[batch]?.events ?? [];

// Hears everything and takes a second of the pace for each event, as an animation would.
function watcher(pace: () => Pace, heard: GameEvent[] = []) {
  const hear = (event: GameEvent) => {
    heard.push(event);
    return pace().sleep(1000);
  };
  return { name: 'watcher', hear };
}

function page({ head = 0, others = [] as Subscriber[], hidden = (): boolean => false } = {}) {
  const room = new FakeRoom();
  room.head = head;
  const heard: GameEvent[] = [];
  const drawn: GameState[] = [];
  const session = createSession({
    url: 'ws://host/api/games/one/socket',
    open: room.open,
    status: async () => 426,
    token: () => 'secret',
    hidden,
    subscribers: (_store, pace) => [
      ...others,
      { ...watcher(() => pace, heard), snapshot: (state) => drawn.push(state) },
    ],
  });
  const { store } = session;
  // Lets the clock run until everything received is shown.
  const played = async () => {
    do await vi.advanceTimersByTimeAsync(1000);
    while (store.queue.length > 0);
  };
  return { room, session, store, heard, drawn, played };
}

describe('playback', () => {
  it('shows one event at a time, in order, and changes `shown` only by evolve', async () => {
    const { room, store, heard } = page();
    room.accept();
    room.publish();
    let expected = recording.start;
    for (const [index, event] of events(0).entries()) {
      expect(heard).toHaveLength(index + 1);
      expect(store.shown).toEqual(expected);
      expected = evolve(expected, event);
      await vi.advanceTimersByTimeAsync(1800);
      expect(store.shown).toEqual(expected);
    }
    expect(heard).toEqual(events(0));
    expect(store.queue).toEqual([]);
  });

  it('applies an event even when a subscriber throws or its promise fails', async () => {
    const throws = {
      name: 'throws',
      hear: () => {
        throw new Error('broken');
      },
    };
    const rejects = { name: 'rejects', hear: () => Promise.reject(new Error('broken')) };
    const { room, store, heard, played } = page({ others: [throws, rejects] });
    room.accept();
    room.publish();
    await played();
    expect(heard).toEqual(events(0));
    expect(store.shown).toEqual(room.state());
  });

  it('drops a subscriber that never answers after 10 seconds', async () => {
    const hangs = { name: 'hangs', hear: () => new Promise(() => {}) };
    const { room, store } = page({ others: [hangs] });
    room.accept();
    room.publish();
    await vi.advanceTimersByTimeAsync(9999);
    expect(store.shown).toEqual(recording.start);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.shown).toEqual(evolve(recording.start, events(0)[0] as GameEvent));
  });

  it('stands still while a window waits, however long, and then goes on', async () => {
    const { room, session, store, heard, played } = page();
    room.accept();
    room.publish();
    const release = session.view.hold();
    await vi.advanceTimersByTimeAsync(30_000);
    // The event that was being shown is finished, the next one waits, and nothing was given up as too slow.
    expect(heard).toEqual(events(0).slice(0, 1));
    expect(store.shown).toEqual(evolve(recording.start, events(0)[0] as GameEvent));
    expect(store.playing).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
    release();
    await played();
    expect(heard).toEqual(events(0));
    expect(store.shown).toEqual(room.state());
  });

  it('lets a window that is only read hold the bots, not the person', async () => {
    const { room, session, store, heard, played } = page();
    room.accept();
    // The bots open the game, so the first event is theirs.
    const release = session.view.hold(false);
    room.publish();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(heard).toEqual([]);
    release();
    await played();
    // The person's own throw is shown with the window open.
    session.view.hold(false);
    room.publish();
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.shown?.dice).toEqual((events(1)[0] as { dice: unknown }).dice);
  });

  it('forgets a held playback when a snapshot comes', async () => {
    const { room, session, store, played } = page();
    room.accept();
    const release = session.view.hold();
    room.publish();
    room.head = 4;
    room.socket.receive({
      type: 'snapshot',
      yourSeat: recording.yourSeat,
      host: recording.yourSeat,
      version: room.version(),
      state: room.state(),
      recent: [],
    });
    release();
    await played();
    expect(store.shown).toEqual(room.state());
  });

  it('plays to the end of the queue at once when the person skips, and paces the next batch again', async () => {
    const { room, session, store, heard } = page();
    room.accept();
    room.publish();
    session.view.skip();
    await flush();
    expect(store.shown).toEqual(room.state());
    expect(heard).toEqual(events(0));
    room.publish();
    await vi.advanceTimersByTimeAsync(999);
    expect(store.shown).toEqual(room.state(1));
  });

  it('a press on the board hurries the turn that is played, and the next one has its pace again', async () => {
    const { room, session, store, heard } = page();
    room.accept();
    room.publish();
    const turn = events(0).findIndex((event) => event.type === 'turnStarted');
    session.view.hurry();
    await flush();
    // The rest of the first bot's turn is over, the start of the second one is being shown.
    expect(heard).toEqual(events(0).slice(0, turn + 1));
    expect(store.shown).toEqual(events(0).slice(0, turn).reduce(evolve, recording.start));
    await vi.advanceTimersByTimeAsync(1800);
    expect(heard).toHaveLength(turn + 2);
    await vi.advanceTimersByTimeAsync(1799);
    expect(heard).toHaveLength(turn + 2);
  });

  it("in the person's own turn a press ends only what moves", async () => {
    const finish = vi.fn();
    const { room, session, heard, played } = page({ others: [{ name: 'scene', hear: () => {}, hurry: finish }] });
    room.accept();
    room.publish();
    await played();
    room.publish();
    finish.mockClear();
    const before = heard.length;
    session.view.hurry();
    expect(finish).toHaveBeenCalledTimes(1);
    // The pause goes on: the news of the own turn are read whole.
    await vi.advanceTimersByTimeAsync(999);
    expect(heard).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(1);
    expect(heard).toHaveLength(before + 1);
  });

  it('a press with nothing to play does not hurry what comes next', async () => {
    const { room, session, heard } = page();
    room.accept();
    session.view.hurry();
    room.publish();
    await vi.advanceTimersByTimeAsync(1799);
    expect(heard).toHaveLength(1);
  });

  it('a game that is left plays nothing more and leaves no timer', async () => {
    const { room, session, heard } = page();
    room.accept();
    room.publish();
    session.close();
    await flush();
    expect(heard).toHaveLength(1);
    expect(room.socket.closed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows a snapshot at once, without playing it', () => {
    const { room, store, heard, drawn } = page({ head: 3 });
    room.accept();
    expect(store.shown).toEqual(room.state());
    expect(store.version).toBe(room.version());
    expect(drawn).toEqual([room.state()]);
    expect(heard).toEqual([]);
  });

  it('drops what it was playing when a snapshot comes', async () => {
    const { room, store, heard, played } = page();
    room.accept();
    room.publish();
    const before = heard.length;
    room.head = 4;
    room.socket.receive({
      type: 'snapshot',
      yourSeat: recording.yourSeat,
      host: recording.yourSeat,
      version: room.version(),
      state: room.state(),
      recent: [],
    });
    await played();
    expect(heard).toHaveLength(before);
    expect(store.shown).toEqual(room.state());
    room.publish();
    await played();
    expect(store.shown).toEqual(room.state());
  });

  it('finishes an older batch at once when a new one comes', async () => {
    const hurried = vi.fn();
    const { room, store, heard } = page({ others: [{ name: 'scene', hear: () => {}, hurry: hurried }] });
    room.accept();
    room.publish();
    expect(heard).toHaveLength(1);
    room.publish();
    await flush();
    // The whole first batch is shown, the second plays at its own pace again.
    expect(store.shown).toEqual(room.state(1));
    expect(heard).toHaveLength(events(0).length + 1);
    expect(hurried).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(store.shown).toEqual(room.state(1));
  });

  it('plays the batches it missed, the older ones at once', async () => {
    const { room, store, heard, drawn, played } = page({ head: 2 });
    room.accept();
    room.socket.drop();
    room.head = 4;
    await vi.advanceTimersByTimeAsync(500);
    room.accept();
    await flush();
    expect(JSON.parse(room.socket.sent[0] ?? '')).toMatchObject({ type: 'hello', after: room.version(2) });
    expect(store.shown).toEqual(room.state(3));
    expect(heard).toEqual([...events(2), events(3)[0]]);
    await played();
    expect(store.shown).toEqual(room.state());
    expect(drawn).toHaveLength(1);
  });

  it('says hello again when a batch does not start where the queue ends', async () => {
    const { room, store, played } = page({ head: 1 });
    room.accept();
    room.head = 3;
    room.socket.receive(room.batch(2));
    expect(store.connection).toBe('lost');
    expect(store.queue).toEqual([]);
    await vi.advanceTimersByTimeAsync(500);
    room.accept();
    expect(JSON.parse(room.socket.sent[0] ?? '')).toMatchObject({ after: room.version(1) });
    await played();
    expect(store.shown).toEqual(room.state());
  });

  it('asks for a snapshot at an event it does not know, and plays on from it', async () => {
    let hidden = false;
    const { room, session, store, heard, played } = page({ hidden: () => hidden });
    room.accept();
    const known = events(0)[0] as GameEvent;
    const unknown = { type: 'fromNewerRules', seat: 0 } as unknown as GameEvent;
    room.head = 1;
    room.socket.receive({ type: 'events', from: 0, version: room.version(), events: [known, unknown] });
    await vi.advanceTimersByTimeAsync(1800);
    expect(store.connection).toBe('lost');
    expect(console.error).toHaveBeenCalledTimes(1);
    // Until the snapshot comes nothing is played again and nothing is asked.
    hidden = true;
    session.visibility();
    hidden = false;
    expect([heard, store.choices()]).toEqual([[known], []]);
    await vi.advanceTimersByTimeAsync(500);
    room.accept();
    expect(JSON.parse(room.socket.sent[0] ?? '')).toMatchObject({ type: 'hello', after: null });
    expect(store.shown).toEqual(room.state());
    room.publish();
    await played();
    expect(heard).toEqual([known, ...events(1)]);
    expect(store.shown).toEqual(room.state());
  });

  it('does not pace what comes while the tab is hidden', async () => {
    let hidden = false;
    const { room, store, session } = page({ hidden: () => hidden });
    room.accept();
    room.publish();
    hidden = true;
    session.visibility();
    await flush();
    expect(store.shown).toEqual(room.state());
    room.publish();
    await flush();
    expect(store.shown).toEqual(room.state());
  });

  it.each([
    ['at «Миттєво»', { speed: 3, skip: false, bankrupt: false }],
    ['after «До мого ходу»', { speed: 1, skip: true, bankrupt: false }],
    ['with the only person bankrupt', { speed: 1, skip: false, bankrupt: true }],
  ])('a message of the room does not hurry the end of the game %s, a hidden tab does', async (_, how) => {
    let hidden = false;
    const store = new Store();
    const pace = new Pace();
    const hurried = vi.fn();
    const ending = {
      name: 'ending',
      hear: (event: GameEvent) =>
        event.type === 'gameFinished' ? new Promise((seen) => setTimeout(seen, 5000)) : pace.sleep(1000),
      hurry: hurried,
    };
    const playback = createPlayback(
      store,
      [ending],
      pace,
      () => {},
      () => hidden,
    );
    playback.choose(how.speed, false);
    const yourSeat = recording.yourSeat;
    const seats = recording.start.seats.map((seat) => ({ ...seat, bankrupt: how.bankrupt && seat.id === yourSeat }));
    const state = { ...recording.start, seats };
    const last: GameEvent = { type: 'gameFinished', reason: 'round_limit', winner: 0, standings: standings(state) };
    store.receive({ type: 'snapshot', yourSeat, host: yourSeat, version: 0, state, recent: [] });
    store.receive({ type: 'events', from: 0, version: 2, events: [events(0)[0] as GameEvent, last] });
    playback.update();
    if (how.skip) playback.skip();
    await vi.advanceTimersByTimeAsync(1000);
    hurried.mockClear();

    const here = seats.map(() => ({ online: true, away: false }));
    store.receive({ type: 'table', seats: here, deadline: null });
    playback.update();
    expect(hurried).not.toHaveBeenCalled();
    expect(store.playing).toBe(true);
    hidden = true;
    playback.update();
    expect(hurried).toHaveBeenCalledTimes(1);
  });

  it('plays the game out at once after the last person went bankrupt', async () => {
    const store = new Store();
    const pace = new Pace();
    const playback = createPlayback(
      store,
      [watcher(() => pace)],
      pace,
      () => {},
      () => false,
    );
    const bankrupt: GameEvent = { type: 'wentBankrupt', seat: recording.yourSeat, creditor: null, place: 4 };
    const state = recording.start;
    store.receive({
      type: 'snapshot',
      yourSeat: recording.yourSeat,
      host: recording.yourSeat,
      version: 0,
      state,
      recent: [],
    });
    store.receive({ type: 'events', from: 0, version: 3, events: [bankrupt, ...events(0).slice(0, 2)] });
    playback.update();
    // The person sees their own bankruptcy, the rest follows at once.
    expect(store.shown).toEqual(state);
    await vi.advanceTimersByTimeAsync(1800);
    expect(store.queue).toEqual([]);
  });

  it('asks only when everything is shown, and sends at the version on the screen', async () => {
    const { room, store, played } = page();
    room.accept();
    room.publish();
    expect([store.playing, store.choices()]).toEqual([true, []]);
    store.act({ type: 'roll' });
    expect(room.socket.sent).toHaveLength(1);
    await played();
    expect(store.shown?.turn).toBe(recording.yourSeat);
    expect([store.playing, store.ready, store.choices()]).toEqual([false, true, [{ type: 'roll' }]]);
    // Not what the engine offers: nothing is sent.
    store.act({ type: 'buy' });
    store.act({ type: 'roll' });
    const act: ClientMessage = { type: 'act', version: room.version(), action: { type: 'roll' } };
    expect(JSON.parse(room.socket.sent.at(-1) ?? '')).toEqual(act);
    // A second press sends nothing.
    store.act({ type: 'roll' });
    expect(room.socket.sent.filter((text) => text.includes('"act"'))).toHaveLength(1);
    expect(store.ready).toBe(false);
    const refused: ServerMessage = { type: 'refused', code: 'conflict', message: 'old version' };
    room.socket.receive(refused);
    expect(store.ready).toBe(true);
    // Over a lost line the question stays and the buttons are off.
    room.socket.drop();
    expect([store.ready, store.choices()]).toEqual([false, [{ type: 'roll' }]]);
  });

  it('keeps a plain copy of `shown` for the frame loop', async () => {
    const { room, store, played } = page();
    expect(store.board).toBeNull();
    room.accept();
    expect(store.board).toBe(store.shown);
    room.publish();
    await played();
    expect(store.board).toBe(store.shown);
  });

  it('reloads a page that is older than the game once, and not again for the same version', () => {
    const memory = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => memory.set(key, value),
    });
    const reload = vi.fn();
    for (const _load of [1, 2]) {
      const room = new FakeRoom();
      const session = createSession({
        url: 'ws://host/api/games/one/socket',
        open: room.open,
        token: () => null,
        subscribers: () => [],
        reload,
      });
      room.socket.open();
      room.socket.receive({ type: 'refused', code: 'outdated', message: 'reload' });
      expect(session.view.connection).toBe('outdated');
    }
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('plays the whole recorded game to the state of the engine', async () => {
    const { room, store, heard, played } = page();
    room.accept();
    for (const _ of recording.batches) {
      room.publish();
      await played();
    }
    expect(heard).toEqual(recording.batches.flatMap((batch) => batch.events));
    expect(store.shown).toEqual(recording.end);
    // AC-26: the result keeps the order of the standings block, which is drawn from `standings(shown)`.
    expect(store.shown?.result?.standings).toEqual(standings(recording.end));
  });
});

describe('pace', () => {
  it('has one pace for a person and the pace of «Звичайно» for a bot', async () => {
    const pace = new Pace();
    for (const [botsTurn, walk, ms] of [
      [false, 1.15, 1000],
      [true, 1.65, 1800],
    ] as const) {
      pace.botsTurn = botsTurn;
      expect(pace.walk).toBe(walk);
      const done = vi.fn();
      void pace.sleep(1000).then(done);
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toHaveBeenCalled();
    }
  });

  it('gives a long message of a bot more time', async () => {
    const pace = new Pace();
    pace.botsTurn = true;
    const done = vi.fn();
    void pace.read(100, 'x'.repeat(100)).then(done);
    await vi.advanceTimersByTimeAsync(4499);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});

// Seat 0 is a bot, the person sits in seat 2; `turn` declines and the others are asked after it.
describe('an auction', () => {
  const bid = (seat: SeatId, amount: number): GameEvent => ({ type: 'bidPlaced', seat, space: 5, amount });
  const ask = (seat: SeatId): GameEvent => ({ type: 'bidAsked', seat });
  const pass = (seat: SeatId, reason: 'choice' | 'cash' = 'choice'): GameEvent => ({
    type: 'bidPassed',
    seat,
    space: 5,
    reason,
  });
  const PERSON = recording.yourSeat;
  const opens: GameEvent[] = [{ type: 'auctionStarted', space: 5, in: [3, 0, 1, PERSON] }, ask(3)];

  // Nobody else takes time: what is measured is the pace of the bids and of the toasts.
  function table(list: GameEvent[], turn: SeatId = PERSON) {
    const store = new Store();
    const state = { ...recording.start, turn, phase: 'buy' as const };
    store.receive({ type: 'snapshot', yourSeat: PERSON, host: PERSON, version: 0, state, recent: [] });
    const pace = new Pace();
    const heard: string[] = [];
    const ear = { name: 'ear', hear: (event: GameEvent) => void heard.push(event.type) };
    const playback = createPlayback(
      store,
      [toasts(store, pace), ear],
      pace,
      () => {},
      () => false,
    );
    playback.update();
    store.receive({ type: 'events', from: 0, version: list.length, events: list });
    playback.update();
    return { store, pace, heard, playback };
  }

  it.each<[string, SeatId]>([
    ['the person’s own turn', PERSON],
    ['a bot’s turn', 1],
  ])('gives a bot 0.9 s for its answer in %s, and a seat without the cash none', async (_whose, turn) => {
    const { store, heard } = table([...opens, bid(3, 1_000_000), pass(0, 'cash'), ask(1), pass(1), ask(PERSON)], turn);
    await vi.advanceTimersByTimeAsync(899);
    expect(heard).toEqual(['auctionStarted', 'bidAsked']);
    expect(store.shown?.auction).toMatchObject({ seat: 3, leader: null });
    await vi.advanceTimersByTimeAsync(1);
    expect(heard.slice(2)).toEqual(['bidPlaced', 'bidPassed', 'bidAsked']);
    expect(store.shown?.auction).toMatchObject({ price: 1_000_000, leader: 3, seat: 1, in: [3, 1, PERSON] });
    await vi.advanceTimersByTimeAsync(899);
    expect(store.choices()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.choices()).toEqual([{ type: 'bid' }, { type: 'pass' }]);
  });

  it('shows the person’s own answer at once', async () => {
    const { store, playback } = table([...opens, bid(3, 1_000_000), ask(PERSON)]);
    await vi.advanceTimersByTimeAsync(900);
    store.receive({ type: 'events', from: 4, version: 6, events: [bid(PERSON, 1_200_000), ask(0)] });
    playback.update();
    await flush();
    expect(store.shown?.auction).toMatchObject({ price: 1_200_000, leader: PERSON, seat: 0 });
  });

  it.each(['skip', 'hurryTurn'] as const)('%s plays the bids up to the person and never past them', async (how) => {
    const { store, playback } = table([
      ...opens,
      bid(3, 1_000_000),
      ask(0),
      bid(0, 1_200_000),
      ask(1),
      pass(1),
      ask(PERSON),
    ]);
    await vi.advanceTimersByTimeAsync(100);
    playback[how]();
    await flush();
    expect(store.playing).toBe(false);
    expect(store.shown?.auction).toMatchObject({ price: 1_200_000, leader: 0, seat: PERSON });
    expect(store.choices()).toHaveLength(2);
  });

  it('reads the result whole when the bids of the person’s own turn were hurried', async () => {
    const won: GameEvent = { type: 'auctionWon', seat: 3, space: 5, amount: 1_000_000 };
    const list = [...opens, bid(3, 1_000_000), pass(0, 'cash'), ask(1), pass(1), pass(PERSON, 'cash'), won];
    const { store, playback } = table(list);
    await vi.advanceTimersByTimeAsync(100);
    playback.hurryTurn();
    await flush();
    expect(store.toast?.at).toBe('auction');
    await vi.advanceTimersByTimeAsync(1099);
    expect(store.toast).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(store.toast).toBeNull();
    expect(store.shown?.deeds[5]?.owner).toBe(3);
  });

  it('drops a bid that a bot was thinking of when a snapshot comes', async () => {
    const { store, heard, playback } = table([...opens, bid(3, 1_000_000)]);
    await vi.advanceTimersByTimeAsync(500);
    const state = { ...recording.start, turn: PERSON };
    store.receive({ type: 'snapshot', yourSeat: PERSON, host: PERSON, version: 9, state, recent: [] });
    playback.update();
    await vi.advanceTimersByTimeAsync(2000);
    expect(heard).not.toContain('bidPlaced');
    expect(store.shown).toBe(state);
  });

  it('waits with the bots’ bids for a window that is read, in the person’s own turn too', async () => {
    const { heard, pace } = table([...opens, bid(3, 1_000_000)]);
    const release = pace.hold(false);
    await vi.advanceTimersByTimeAsync(10_000);
    const before = [...heard];
    release();
    await vi.advanceTimersByTimeAsync(900);
    expect([before.includes('bidPlaced'), heard.includes('bidPlaced')]).toEqual([false, true]);
  });
});
