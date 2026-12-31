import { actor, evolve, type GameState, GROUPS, legalActions, type SeatId } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { chances } from '../../src/room/chance.js';
import { batches, view } from '../helpers/client.js';
import { GAME_ID, makeTestRoom, peopleAt, rigged, type TestSocket } from '../helpers/room.js';

const refusals = (socket: TestSocket) =>
  socket.received.flatMap((message) => (message.type === 'refused' ? [message.code] : []));
const person = (state: GameState) => state.seats[actor(state)]?.kind === 'human';
const roll = { type: 'roll' } as const;

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s', (_, rebuild) => {
  async function seated() {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const mine = await t.hello(playerToken);
    return { t, mine, playerToken };
  }

  it('starts a long game against three bots (AC-01)', async () => {
    const t = makeTestRoom({ rebuild });
    const { seat, playerToken } = await t.create();
    const mine = await t.hello(playerToken);
    const [snapshot, table] = mine.received;
    expect(snapshot).toMatchObject({ type: 'snapshot', yourSeat: seat, host: seat, version: 0, recent: [] });
    const { state } = view(mine.received);
    expect(state).toMatchObject({ mode: 'long', round: 1, turn: 0, phase: 'roll', deeds: {} });
    expect(state.seats.map((each) => [each.cash, each.position])).toEqual(Array(4).fill([15_000_000, 0]));
    expect(state.seats.map((each) => each.bot)).toEqual([null, 'cautious', 'steady', 'bold']);
    expect(state.seats[seat]).toMatchObject({ kind: 'human', name: 'Магнат', piece: 'varenyk' });
    expect(new Set(state.seats.map((each) => each.name)).size).toBe(4);
    expect(new Set(state.seats.map((each) => each.piece)).size).toBe(4);
    expect(table).toEqual({ type: 'table', seats: Array(4).fill({ online: true, away: false }), deadline: null });
  });

  it('starts a short game that differs in the mode and the gift only (AC-02)', async () => {
    const t = makeTestRoom({ rebuild });
    await t.create({ mode: 'short' });
    const { deeds, ...state } = t.state();
    const long = makeTestRoom({ rebuild });
    await long.create();
    expect({ ...state, mode: 'long', deeds: {} }).toEqual(long.state());
    expect(t.db.prepare('SELECT mode, version FROM room').get()).toEqual({ mode: 'short', version: 0 });

    const owners = Object.values(deeds).map((deed) => deed?.owner);
    expect(owners.sort()).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(Object.values(deeds).every((deed) => deed?.floors === 0)).toBe(true);
    const districts = ([0, 1, 2, 3] as const).map((seat) => {
      const places = Object.keys(deeds)
        .map(Number)
        .filter((space) => deeds[space]?.owner === seat);
      return GROUPS.findIndex((group) => places.every((space) => group.spaces.includes(space)));
    });
    expect(new Set(districts).size).toBe(4);
    for (const district of districts) expect([2, 3, 4, 5, 6]).toContain(district);
  });

  it('deals another gift with another seed, and the same one with the same', async () => {
    const deeds = async (seed: string) => {
      const t = makeTestRoom({ rebuild, source: chances(seed) });
      await t.create({ mode: 'short' });
      return t.state().deeds;
    };
    expect(await deeds('a')).toEqual(await deeds('a'));
    expect(await deeds('a')).not.toEqual(await deeds('b'));
  });

  it('plays a long game to the end: whole batches, the same for everybody (AC-20, AC-50)', async () => {
    const { t, mine } = await seated();
    const viewer = await t.hello();
    await t.play([mine]);

    const sent = batches(mine.received);
    expect(batches(viewer.received)).toEqual(sent);
    // No batch leaves the game waiting for a bot.
    let state = view(mine.received.slice(0, 1)).state;
    for (const batch of sent) {
      state = batch.events.reduce(evolve, state);
      expect(state.status === 'finished' || person(state)).toBe(true);
    }
    expect(state.status).toBe('finished');
    // What a browser folded is what the room keeps.
    expect(view(mine.received).state).toEqual(t.state());
    expect(view(viewer.received).state).toEqual(t.state());
    expect(t.stored()).toMatchObject({ status: 'finished', version: view(mine.received).version });
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM batches').get()).toEqual({ n: sent.length });
    await t.say(mine, { type: 'act', version: t.stored().version, action: roll });
    expect(refusals(mine)).toEqual(['conflict']);
  });

  it('refuses what is old, illegal or not the seat’s, and changes nothing (AC-21)', async () => {
    const { t, mine } = await seated();
    const viewer = await t.hello();
    const before = t.stored();
    await t.say(mine, { type: 'act', version: 1, action: roll });
    await t.say(mine, { type: 'act', version: 0, action: { type: 'buy' } });
    const offer = { deeds: [], cash: 0 };
    await t.say(mine, { type: 'act', version: 0, action: { type: 'proposeTrade', to: 1, give: offer, take: offer } });
    await t.say(mine, { type: 'start' });
    await t.say(mine, { type: 'back' });
    expect(refusals(mine)).toEqual(['conflict', 'conflict', 'conflict', 'conflict', 'conflict']);
    await t.say(viewer, { type: 'act', version: 0, action: roll });
    expect(refusals(viewer)).toEqual(['unauthorized']);
    await t.say(mine, '{');
    await t.say(mine, { type: 'act', version: 0, action: roll, seat: 1 });
    expect(refusals(mine).slice(5)).toEqual(['invalid', 'invalid']);
    expect(t.stored()).toEqual(before);
    expect(batches(viewer.received)).toEqual([]);
    // And the room lives on.
    await t.say(mine, { type: 'act', version: 0, action: roll });
    expect(view(mine.received).version).toBeGreaterThan(0);
  });

  it('takes one of two actions sent at once at the same version (AC-22)', async () => {
    // A fee: the turn ends, the bots move, and a second `roll` would be legal again. Only the version refuses it.
    const { source, rig } = rigged([1, 3]);
    const t = makeTestRoom({ rebuild, source });
    const { playerToken } = await t.create();
    const [mine, second] = [await t.hello(playerToken), await t.hello(playerToken)];
    rig();
    await Promise.all([mine, second].map((socket) => t.say(socket, { type: 'act', version: 0, action: roll })));
    expect(batches(mine.received)).toHaveLength(1);
    expect(batches(second.received)).toEqual(batches(mine.received));
    expect([...refusals(mine), ...refusals(second)]).toEqual(['conflict']);
    expect(view(mine.received).state).toEqual(t.state());
    expect(legalActions(t.state(), 0)).toEqual([roll]);
  });

  it('plays the game out in the batch that makes the last person bankrupt (AC-18)', async () => {
    const { source, rig } = rigged([1, 2]);
    const t = makeTestRoom({ rebuild, source });
    const { playerToken } = await t.create();
    const state = t.state();
    Object.assign(state.seats[0] as object, { cash: 0 });
    state.deeds = { 3: { owner: 1, floors: 0 } };
    t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    const mine = await t.hello(playerToken);
    rig();
    await t.say(mine, { type: 'act', version: 0, action: roll });
    const [batch] = batches(mine.received);
    expect(batch?.events).toContainEqual({ type: 'wentBankrupt', seat: 0, creditor: 1, place: 4 });
    expect(batch?.events.at(-1)?.type).toBe('gameFinished');
    expect(t.stored().status).toBe('finished');
  });

  it('goes on for the other person when one is bankrupt, and shows it to both (AC-18, AC-43)', async () => {
    const { source, rig } = rigged([1, 2]);
    const t = makeTestRoom({ rebuild, source });
    const tokens = ['a'.repeat(43), 'b'.repeat(43)] as const;
    await seatAt(t, [1, 3], tokens);
    const state = t.state();
    Object.assign(state.seats[1] as object, { cash: 0 });
    state.deeds = { 3: { owner: 0, floors: 0 } };
    t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    const [first, third] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    rig();
    await t.say(first, { type: 'act', version: view(first.received).version, action: roll });
    const after = view(first.received);
    expect(after.state.seats[1]?.bankrupt).toBe(true);
    expect(after.state.status).toBe('active');
    expect(actor(after.state)).toBe(3);
    await t.say(first, { type: 'act', version: after.version, action: roll });
    expect(refusals(first)).toEqual(['conflict']);
    expect(batches(third.received)).toEqual(batches(first.received));
  });

  // Two people, seats 1 and 3, seat 1 in turn: it holds space 1, seat 3 holds space 3 and the bot in seat 0 space 6.
  async function traders() {
    const t = makeTestRoom({ rebuild });
    const tokens = ['a'.repeat(43), 'b'.repeat(43)] as const;
    await seatAt(t, [1, 3], tokens);
    const state = t.state();
    state.deeds = { 1: { owner: 1, floors: 0 }, 3: { owner: 3, floors: 0 }, 6: { owner: 0, floors: 0 } };
    t.db.prepare('UPDATE room SET state = ?').run(JSON.stringify(state));
    const [first, third] = [await t.hello(tokens[0]), await t.hello(tokens[1])];
    return { t, first, third, tokens };
  }
  const offer = (to: number, mine: number, theirs: number, cash = 0) => ({
    type: 'proposeTrade',
    to,
    give: { deeds: [mine], cash },
    take: { deeds: [theirs], cash: 0 },
  });

  it('brings a deal to the other person, who accepts it (AC-22, AC-50)', async () => {
    const { t, first, third, tokens } = await traders();
    const version = view(first.received).version;
    await t.say(first, { type: 'act', version, action: offer(3, 1, 3, 100_000) });
    const offered = view(third.received);
    expect(offered.state.trade).toEqual({
      from: 1,
      to: 3,
      give: { deeds: [1], cash: 100_000 },
      take: { deeds: [3], cash: 0 },
    });
    expect(actor(offered.state)).toBe(3);
    expect(batches(third.received)).toEqual(batches(first.received));
    // It waits in the database: who comes back sees it.
    expect(view((await t.hello(tokens[1])).received).state.trade).toEqual(offered.state.trade);
    // Only the seat that was asked answers it.
    await t.say(first, { type: 'act', version: offered.version, action: { type: 'acceptTrade' } });
    expect(refusals(first)).toEqual(['conflict']);

    await t.say(third, { type: 'act', version: offered.version, action: { type: 'acceptTrade' } });
    const after = view(first.received).state;
    expect(after.trade).toBeNull();
    expect([after.deeds[1]?.owner, after.deeds[3]?.owner]).toEqual([3, 1]);
    expect(after.seats[1]?.cash).toBe((offered.state.seats[1]?.cash ?? 0) - 100_000);
    expect(after.seats[3]?.cash).toBe((offered.state.seats[3]?.cash ?? 0) + 100_000);
    expect(after).toEqual(t.state());
    expect(view(third.received).state).toEqual(after);
  });

  it('brings a deal to a bot, which answers in the same batch (AC-20)', async () => {
    const { t, first } = await traders();
    await t.say(first, { type: 'act', version: view(first.received).version, action: offer(0, 1, 6) });
    const [batch] = batches(first.received);
    expect(batch?.events.map((event) => event.type)).toEqual(['tradeProposed', 'tradeDeclined']);
    expect(actor(view(first.received).state)).toBe(1);
  });

  it('refuses a malformed deal as invalid and a deal that is not allowed as a conflict (AC-21)', async () => {
    const { t, first, third } = await traders();
    const before = t.stored();
    const version = view(first.received).version;
    const whole = offer(3, 1, 3);
    const malformed = [
      { ...whole, to: 4 },
      { ...whole, from: 1 },
      { type: 'proposeTrade', to: 3, give: whole.give },
      { ...whole, give: { deeds: [1] } },
      { ...whole, give: { deeds: ['1'], cash: 0 } },
      { ...whole, give: { deeds: [1], cash: -100_000 } },
      { ...whole, give: { deeds: [1], cash: 0, floors: 1 } },
    ];
    for (const action of malformed) await t.say(first, { type: 'act', version, action });
    expect(refusals(first)).toEqual(malformed.map(() => 'invalid'));
    // Somebody else's place, itself as the other side, and the same place twice.
    for (const action of [offer(3, 3, 1), offer(1, 1, 3), offer(3, 1, 1)]) {
      await t.say(first, { type: 'act', version, action });
    }
    expect(refusals(first).slice(malformed.length)).toEqual(['conflict', 'conflict', 'conflict']);
    expect(t.stored()).toEqual(before);
    expect(batches(third.received)).toEqual([]);
  });

  it.each([[[2]], [[1, 3]]] as const)('seats people at %j and plays to the end (AC-43)', async (seats) => {
    const t = makeTestRoom({ rebuild });
    const tokens = seats.map((seat) => String(seat).repeat(43));
    await seatAt(t, seats, tokens);
    // The bots before the first person have already moved.
    expect(t.stored().version).toBeGreaterThan(0);
    const people: TestSocket[] = [];
    for (const token of tokens) people.push(await t.hello(token));
    expect(people.map((socket) => view(socket.received).seat)).toEqual(seats);
    // Only the actor may act.
    for (const socket of people) {
      const { state, version, seat } = view(socket.received);
      if (seat === actor(state)) continue;
      await t.say(socket, { type: 'act', version, action: roll });
      expect(refusals(socket)).toEqual(['conflict']);
      expect(t.stored().version).toBe(version);
    }
    await t.play(people);
    for (const socket of people) expect(view(socket.received).state).toEqual(t.state());
    expect(t.state().status).toBe('finished');
  });
});

async function seatAt(t: ReturnType<typeof makeTestRoom>, seats: readonly SeatId[], tokens: readonly string[]) {
  t.room.begin(GAME_ID, 'long', await peopleAt(seats, tokens));
}

describe('a seeded game', () => {
  it('plays out the same whether the room slept or not', async () => {
    const events = async (rebuild: boolean) => {
      const t = makeTestRoom({ rebuild });
      const { playerToken } = await t.create();
      const mine = await t.hello(playerToken);
      await t.play([mine]);
      return batches(mine.received);
    };
    expect(await events(true)).toEqual(await events(false));
  });
});
