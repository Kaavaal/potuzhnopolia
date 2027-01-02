// A game with a friend as one page hears it: the time that is left, who is here, and what the stand-in did. Seat 2 is the
// person of this browser, seat 0 a friend; the clock is fake, the room follows docs/protocol.md.
import type { Deadline, ServerMessage, TableSeat } from '@game/protocol';
import type { Action, GameEvent, GameState, SeatId, Trade } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pace } from '../src/game/playback.js';
import { createSession } from '../src/game/session.js';
import { uk } from '../src/i18n/uk.js';
import { journal } from '../src/listen/journal.js';
import { toasts } from '../src/listen/toasts.js';
import { FakeRoom, recording } from './helpers/room.js';

const ME = 2;
const FRIEND = 0;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const here: TableSeat = { online: true, away: false };
const gone: TableSeat = { online: false, away: true };

function page(turn: SeatId = ME, change: (state: GameState) => void = () => {}) {
  const room = new FakeRoom();
  let pace!: Pace;
  const session = createSession({
    url: 'ws://host/api/games/one/socket',
    open: room.open,
    status: async () => 426,
    token: () => 'secret',
    hidden: () => false,
    subscribers: (store, given) => {
      pace = given;
      return [toasts(store, pace), journal(store, pace)];
    },
  });
  const state: GameState = structuredClone(recording.start);
  Object.assign(state.seats[FRIEND] as object, { kind: 'human', bot: null, name: 'Оля' });
  state.turn = turn;
  change(state);
  let version = 0;
  const say = (message: ServerMessage) => room.socket.receive(message);
  const table = (deadline: Deadline | null = null, seats: Partial<Record<SeatId, TableSeat>> = {}) =>
    say({ type: 'table', seats: [0, 1, 2, 3].map((id) => seats[id as SeatId] ?? here), deadline });
  const events = (...list: GameEvent[]) => {
    const from = version;
    version += list.length;
    say({ type: 'events', from, version, events: list });
  };
  const hello = () => room.socket.open();
  hello();
  say({ type: 'snapshot', yourSeat: ME, host: FRIEND, version, state, recent: [] });
  const played = async () => {
    do await vi.advanceTimersByTimeAsync(500);
    while (session.store.queue.length > 0);
  };
  return { room, session, store: session.store, pace: () => pace, hello, table, events, played };
}

it('never stops after the turn of a bot, whatever was chosen in a game alone', async () => {
  const { session, store, events } = page(1);
  session.choose(1, true);
  events(
    { type: 'rolled', seat: 1, dice: [1, 2] },
    { type: 'turnStarted', seat: 3, round: 1 },
    { type: 'rolled', seat: 3, dice: [1, 2] },
    { type: 'turnStarted', seat: FRIEND, round: 2 },
  );
  for (let at = 0; at < 60_000 && store.playing; at += 250) {
    expect(store.stopped).toBe(false);
    await vi.advanceTimersByTimeAsync(250);
  }
  expect([store.playing, store.shown?.turn]).toEqual([false, FRIEND]);
});

describe('the time that is left', () => {
  it('counts whole seconds from when the message came, and stops at zero', async () => {
    const { store, table } = page();
    expect(store.left).toBeNull();
    table({ seat: ME, leftMs: 32_000 });
    expect(store.left).toEqual({ seat: ME, seconds: 32, soon: false });
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.left?.seconds).toBe(30);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.left).toEqual({ seat: ME, seconds: 0, soon: true });
    table(null);
    expect(store.left).toBeNull();
  });

  it('is said once when 15 seconds are left to the person, and never for a friend', async () => {
    const { store, table } = page();
    const heard: string[] = [];
    const listen = async (ms: number) => {
      for (let at = 0; at < ms; at += 250) {
        store.heard = '';
        await vi.advanceTimersByTimeAsync(250);
        if (store.heard) heard.push(store.heard);
      }
    };
    table({ seat: FRIEND, leftMs: 20_000 });
    await listen(10_000);
    expect(heard).toEqual([]);
    table({ seat: ME, leftMs: 20_000 });
    await listen(7000);
    expect(heard).toEqual([uk.friends.soon]);
    // The same decision is told anew when a friend comes or goes.
    table({ seat: ME, leftMs: 13_000 });
    await listen(5000);
    expect(heard).toHaveLength(1);
  });

  it('ends what is still being shown before it costs the person their turn', async () => {
    const { store, pace, events, table } = page(1);
    const release = pace().hold();
    events({ type: 'rolled', seat: 1, dice: [1, 2] }, { type: 'turnStarted', seat: ME, round: 1 });
    table({ seat: ME, leftMs: 16_000 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.playing).toBe(true);
    // The window that asked is closed at last: nothing is waited out any more.
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.playing).toBe(false);
  });

  it('leaves no timer behind', () => {
    const { session, table } = page();
    table({ seat: ME, leftMs: 45_000 });
    session.close();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('who is here', () => {
  it('tells that a bot plays for a friend, and that they are back', async () => {
    const { store, table } = page();
    table();
    expect(store.notice).toBeNull();
    table(null, { [FRIEND]: gone });
    expect(store.notice?.title).toBe('Оля: далі грає бот, доки гравець не повернеться');
    expect(store.heard).toBe(store.notice?.title);
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.notice).toBeNull();
    table();
    expect(store.notice?.title).toBe('Оля знову за столом');
  });

  it('says nothing of the person themselves, of a line that is only lost, nor when the game ends', () => {
    const { store, table, events } = page();
    table();
    table(null, { [ME]: gone, [FRIEND]: { online: false, away: false } });
    expect(store.notice).toBeNull();
    table(null, { [FRIEND]: gone });
    store.notice = null;
    events(
      { type: 'rolled', seat: ME, dice: [1, 2] },
      { type: 'gameFinished', reason: 'round_limit', winner: ME, standings: [] },
    );
    table();
    expect(store.notice).toBeNull();
  });
});

const BOUGHT: GameEvent[] = [
  { type: 'rolled', seat: ME, dice: [1, 2] },
  { type: 'moved', seat: ME, from: 0, to: 3 },
  { type: 'purchaseOffered', seat: ME, space: 3, price: 600_000 },
  { type: 'deedBought', seat: ME, space: 3, price: 600_000 },
];
const MY_TURN: GameEvent = { type: 'turnStarted', seat: ME, round: 2 };

describe('the recap after a stand-in', () => {
  it('has what the bot did for the person, and only until they play again', async () => {
    const { store, table, events, played } = page();
    table({ seat: ME, leftMs: 1000 });
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table(null, { [ME]: { online: true, away: true } });
    await played();
    table({ seat: FRIEND, leftMs: 1000 });
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);

    store.act({ type: 'roll' });
    events({ type: 'rolled', seat: ME, dice: [1, 2] });
    await played();
    expect(store.recap).toBeNull();
  });

  it('has the fine the bot paid to leave the pound', async () => {
    const { store, table, events, played } = page(ME, (state) => {
      Object.assign(state.seats[ME] as object, { inJail: true, position: 10 });
    });
    table({ seat: ME, leftMs: 1000 });
    events(
      { type: 'finePaid', seat: ME, amount: 600_000 },
      { type: 'rolled', seat: ME, dice: [4, 6] },
      { type: 'moved', seat: ME, from: 10, to: 20 },
      { type: 'turnStarted', seat: FRIEND, round: 1 },
    );
    table(null, { [ME]: { online: true, away: true } });
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви сплачуєте штраф 600/) }]);
  });

  it('has it too when the line was lost and the missed batches come after the hello', async () => {
    const { room, store, table, events, played, hello } = page();
    table();
    room.socket.drop();
    await vi.advanceTimersByTimeAsync(1000);
    hello();
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    events(MY_TURN);
    table({ seat: ME, leftMs: 45_000 });
    await played();
    expect(store.recap).toMatchObject([{ seat: ME }]);
  });

  const auctionOf = (seat: SeatId, asked: SeatId[]): GameEvent[] => [
    { type: 'rolled', seat, dice: [1, 2] },
    { type: 'purchaseOffered', seat, space: 1, price: 600_000 },
    { type: 'purchaseDeclined', seat, space: 1 },
    { type: 'auctionStarted', space: 1, in: asked },
    { type: 'bidAsked', seat: asked[0] as SeatId },
  ];
  for (const [whose, missed] of [
    ["a friend's turn", auctionOf(FRIEND, [1, ME, 3, FRIEND])],
    ['the turn the bot began for them', [MY_TURN, ...auctionOf(ME, [3, FRIEND, 1, ME])]],
  ] as const) {
    it(`has it still when the person is back and answers in an auction of ${whose}`, async () => {
      const { room, store, table, events, played, hello } = page();
      table();
      room.socket.drop();
      await vi.advanceTimersByTimeAsync(1000);
      hello();
      events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
      events(...missed);
      table();
      events({ type: 'bidAsked', seat: ME });
      table({ seat: ME, leftMs: 20_000 });
      await played();
      store.act({ type: 'pass' });
      expect(JSON.parse(room.socket.sent.at(-1) ?? '')).toMatchObject({ type: 'act', action: { type: 'pass' } });
      events(
        { type: 'bidPassed', seat: ME, space: 1, reason: 'choice' },
        { type: 'auctionUnsold', space: 1 },
        { type: 'turnStarted', seat: 3, round: 2 },
      );
      table();
      events({ type: 'turnStarted', seat: ME, round: 3 });
      await played();
      expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
    });
  }

  const OFFER: Trade = { from: FRIEND, to: ME, give: { deeds: [], cash: 600_000 }, take: { deeds: [3], cash: 0 } };
  const offered = (state: GameState) => {
    state.deeds[3] = { owner: ME, floors: 0 };
    state.trade = OFFER;
  };

  it('has the offer the bot declined for the person', async () => {
    const { store, table, events, played } = page(FRIEND, offered);
    table({ seat: ME, leftMs: 1000 });
    events({ type: 'tradeDeclined', trade: OFFER });
    table(null, { [ME]: { online: true, away: true } });
    events(MY_TURN);
    await played();
    expect(store.missed).toBe(true);
    expect(store.recap).toMatchObject([{ seat: ME, text: 'Ви відмовляєтеся від обміну' }]);
  });

  it('has nothing of an offer the person declined themselves', async () => {
    const { store, table, events, played } = page(FRIEND, offered);
    table({ seat: ME, leftMs: 45_000 });
    store.act({ type: 'declineTrade' });
    events({ type: 'tradeDeclined', trade: OFFER });
    table();
    events(MY_TURN);
    await played();
    expect(store.missed).toBe(false);
    expect(store.recap).toEqual([]);
  });

  it('has nothing of an offer the person declined when they were back', async () => {
    const { store, table, events, played } = page();
    table({ seat: ME, leftMs: 1000 });
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table(null, { [ME]: { online: true, away: true } });
    table();
    events({ type: 'tradeProposed', trade: OFFER });
    table({ seat: ME, leftMs: 45_000 });
    await played();
    store.act({ type: 'declineTrade' });
    events({ type: 'tradeDeclined', trade: OFFER });
    table();
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
  });

  // Back from the stand-in before their own turn: what they decide now is no news to them.
  async function backAfterStandIn(turn?: SeatId, change?: (state: GameState) => void) {
    const table_ = page(turn, change);
    const { table, events } = table_;
    table({ seat: ME, leftMs: 1000 });
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table(null, { [ME]: { online: true, away: true } });
    table();
    return table_;
  }

  const WON: GameEvent[] = [
    { type: 'bidPassed', seat: 3, space: 1, reason: 'choice' },
    { type: 'auctionWon', seat: ME, space: 1, amount: 100_000 },
    { type: 'turnStarted', seat: 3, round: 2 },
  ];
  const BID: GameEvent = { type: 'bidPlaced', seat: ME, space: 1, amount: 100_000 };

  it.each([
    ['the person', 1],
    ['the stand-in', 2],
  ])('tells of an auction won by a bid of %s only when it was not the person', async (who, rows) => {
    const { store, table, events, played } = await backAfterStandIn();
    events(...auctionOf(FRIEND, [ME, 3]).slice(0, -1), { type: 'bidAsked', seat: ME });
    table({ seat: ME, leftMs: 20_000 });
    await played();
    if (who === 'the person') store.act({ type: 'bid' });
    events(BID);
    events(...WON);
    table();
    events(MY_TURN);
    await played();
    expect(store.recap).toHaveLength(rows);
  });

  it('has nothing of an offer the person accepted when they were back', async () => {
    const { store, table, events, played } = await backAfterStandIn();
    events({ type: 'tradeProposed', trade: OFFER });
    table({ seat: ME, leftMs: 45_000 });
    await played();
    store.act({ type: 'acceptTrade' });
    events({ type: 'tradeAccepted', trade: OFFER });
    table();
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
  });

  it('has nothing of what the person did themselves', async () => {
    const { store, table, events, played } = page();
    table();
    store.act({ type: 'roll' });
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table();
    events(MY_TURN);
    await played();
    expect(store.recap).toEqual([]);
  });

  const rolledTo = (to: number): GameEvent[] => [
    { type: 'rolled', seat: ME, dice: [1, 3] },
    { type: 'moved', seat: ME, from: to - 4, to },
  ];
  it.each<[string, GameEvent[]]>([
    ['a tax', [...rolledTo(4), { type: 'taxPaid', seat: ME, space: 4, amount: 2_000_000 }]],
    [
      'a rent with a forced sale',
      [
        ...rolledTo(6),
        { type: 'deedSold', seat: ME, space: 1, amount: 300_000 },
        { type: 'rentPaid', seat: ME, to: FRIEND, space: 6, amount: 100_000 },
      ],
    ],
    ['the pound', [...rolledTo(30), { type: 'sentToJail', seat: ME }]],
  ])('has the offer the bot declined, and not %s of the roll of the person before it', async (_what, rolled) => {
    const { store, table, events, played } = page(ME, (state) => {
      state.deeds[1] = { owner: ME, floors: 0 };
      state.deeds[3] = { owner: ME, floors: 0 };
      state.deeds[6] = { owner: FRIEND, floors: 0 };
    });
    table({ seat: ME, leftMs: 45_000 });
    store.act({ type: 'roll' });
    events(
      ...rolled,
      { type: 'turnStarted', seat: 3, round: 1 },
      { type: 'rolled', seat: 3, dice: [1, 2] },
      { type: 'rentPaid', seat: 3, to: ME, space: 3, amount: 40_000 },
      { type: 'turnStarted', seat: FRIEND, round: 2 },
    );
    table();
    events({ type: 'tradeProposed', trade: OFFER });
    table({ seat: ME, leftMs: 1000 });
    await played();
    events({ type: 'tradeDeclined', trade: OFFER });
    table(null, { [ME]: { online: true, away: true } });
    events(MY_TURN);
    await played();
    expect(store.missed).toBe(true);
    expect(store.recap).toMatchObject([
      { seat: 3, sum: 40_000 },
      { seat: ME, text: 'Ви відмовляєтеся від обміну' },
    ]);
  });

  it('has what the bot did when the press of the person came too late', async () => {
    const { room, store, table, events, played } = page();
    table({ seat: ME, leftMs: 100 });
    store.act({ type: 'roll' });
    events(...BOUGHT, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table(null, { [ME]: { online: true, away: true } });
    room.socket.receive({ type: 'refused', code: 'conflict', message: '' });
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
  });

  it('has the tax of a roll the bot made just before the press of the person came', async () => {
    const { room, store, table, events, played } = page();
    table({ seat: ME, leftMs: 100 });
    store.act({ type: 'roll' });
    events(
      ...rolledTo(4),
      { type: 'taxPaid', seat: ME, space: 4, amount: 2_000_000 },
      { type: 'turnStarted', seat: FRIEND, round: 1 },
    );
    table(null, { [ME]: { online: true, away: true } });
    room.socket.receive({ type: 'refused', code: 'conflict', message: '' });
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/2\sмлн/) }]);
  });

  it('has the floor the bot built on its own street just before the press of the person came', async () => {
    const { room, store, table, events, played } = page(ME, (state) => {
      state.phase = 'build';
      for (const space of [1, 3]) state.deeds[space] = { owner: ME, floors: 0 };
    });
    table({ seat: ME, leftMs: 100 });
    store.act({ type: 'build', space: 3 });
    expect(JSON.parse(room.socket.sent.at(-1) ?? '')).toMatchObject({
      type: 'act',
      action: { type: 'build', space: 3 },
    });
    events({ type: 'floorBuilt', seat: ME, space: 1, cost: 500_000 }, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table(null, { [ME]: { online: true, away: true } });
    room.socket.receive({ type: 'refused', code: 'conflict', message: '' });
    events(MY_TURN);
    await played();
    expect(store.recap).toMatchObject([
      { seat: ME, text: expect.stringMatching(/^Ви добудовуєте поверх за 500\sтис/) },
    ]);
  });

  // The person presses, the line is lost, and the next hello brings the batch that began where they pressed.
  async function pressedAndLost(pressed: 'roll' | 'buy' | 'decline' | 'endTurn' | Action, ...batch: GameEvent[]) {
    const action = typeof pressed === 'string' ? ({ type: pressed } as Action) : pressed;
    const { room, store, table, events, played, hello } = page(ME, (state) => {
      if (action.type === 'roll') return;
      const builds = action.type === 'build' || action.type === 'endTurn';
      state.phase = builds ? 'build' : 'buy';
      Object.assign(state.seats[ME] as object, { position: 3 });
      if (builds) for (const space of [1, 3]) state.deeds[space] = { owner: ME, floors: 0 };
    });
    table({ seat: ME, leftMs: 45_000 });
    store.act(action);
    expect(JSON.parse(room.socket.sent.at(-1) ?? '')).toMatchObject({ type: 'act', action });
    room.socket.drop();
    await vi.advanceTimersByTimeAsync(1000);
    hello();
    events(...batch, { type: 'turnStarted', seat: FRIEND, round: 1 });
    table();
    events(MY_TURN);
    await played();
    return store.recap;
  }

  it('has what the bot did when the press was lost with the line', async () => {
    const recap = await pressedAndLost('roll', ...BOUGHT);
    expect(recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
  });

  it('has nothing of a press that arrived before the line was lost', async () => {
    const recap = await pressedAndLost(
      'roll',
      { type: 'rolled', seat: ME, dice: [1, 3] },
      { type: 'moved', seat: ME, from: 0, to: 4 },
      { type: 'taxPaid', seat: ME, space: 4, amount: 2_000_000 },
    );
    expect(recap).toEqual([]);
  });

  const DEED: GameEvent = { type: 'deedBought', seat: ME, space: 3, price: 600_000 };

  it('has the place the bot bought when the press that refused it was lost', async () => {
    const recap = await pressedAndLost('decline', DEED);
    expect(recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви купуєте/) }]);
  });

  it('has nothing of a place the person bought before the line was lost', async () => {
    expect(await pressedAndLost('buy', DEED)).toEqual([]);
  });

  const FLOOR: GameEvent = { type: 'floorBuilt', seat: ME, space: 3, cost: 500_000 };

  it('has the floor the bot built when the press that ended the turn was lost', async () => {
    const recap = await pressedAndLost('endTurn', FLOOR);
    expect(recap).toMatchObject([{ seat: ME, text: expect.stringMatching(/^Ви добудовуєте поверх за 500\sтис/) }]);
  });

  it('has nothing of a floor the person built before the line was lost', async () => {
    expect(await pressedAndLost({ type: 'build', space: 3 }, FLOOR)).toEqual([]);
  });

  it('has the floor the bank took back while the bot played', async () => {
    const recap = await pressedAndLost(
      'endTurn',
      FLOOR,
      { type: 'turnStarted', seat: ME, round: 2 },
      { type: 'rolled', seat: ME, dice: [1, 2] },
      { type: 'floorSold', seat: ME, space: 3, amount: 250_000 },
    );
    expect(recap).toMatchObject([
      { seat: ME, text: expect.stringMatching(/^Ви добудовуєте поверх/) },
      { seat: ME, text: expect.stringMatching(/^Ви продаєте банку поверх за 250\sтис/) },
    ]);
  });
});

it('a seat taken at the gathering table is a new hello at once, for a snapshot that names the seat', () => {
  const { room, store, hello } = page();
  // The host has started before this page knew its seat.
  const state = store.shown as GameState;
  room.socket.receive({ type: 'snapshot', yourSeat: null, host: FRIEND, version: 0, state, recent: [] });
  store.sat();
  expect(room.sockets).toHaveLength(2);
  expect(room.sockets[0]?.closed).toBe(true);
  hello();
  expect(JSON.parse(room.socket.sent[0] ?? '')).toMatchObject({ type: 'hello', token: 'secret', after: null });
});
