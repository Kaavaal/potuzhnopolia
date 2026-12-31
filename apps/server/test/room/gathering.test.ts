// A table of friends before its start, and the start (docs/protocol.md section 6).
import { actor } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { batches, choose, view } from '../helpers/client.js';
import { makeTestRoom, type TestSocket } from '../helpers/room.js';

const FRIENDS = [
  ['Оля', 'mug'],
  ['Іван', 'corn'],
  ['Леся', 'melon'],
] as const;
const HOST = { name: 'Магнат', piece: 'varenyk' };
const start = { type: 'start' };

const types = (socket: TestSocket) => socket.received.map((message) => message.type);
const refusals = (socket: TestSocket) =>
  socket.received.flatMap((message) => (message.type === 'refused' ? [message.code] : []));
const table = (socket: TestSocket) => {
  const last = socket.received.at(-1);
  if (last?.type !== 'table') throw new Error('the last message is not the table');
  return last;
};
const onlineIn = (socket: TestSocket) => {
  const last = socket.received.at(-1);
  if (last?.type !== 'gathering') throw new Error('the last message is not the gathering');
  return last.seats.map((seat) => seat?.online ?? null);
};

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s', (_, rebuild) => {
  // The host at the table and so many friends, who have not opened a socket.
  async function gathered(friends: number, mode: 'long' | 'short' = 'long') {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create({ friends: true, mode });
    const host = await t.hello(playerToken);
    const tokens: string[] = [];
    for (const [name, piece] of FRIENDS.slice(0, friends)) tokens.push((await t.sit(name, piece)).playerToken);
    const rows = () => t.db.prepare('SELECT * FROM room, seats').all();
    return { t, host, hostToken: playerToken, tokens, rows };
  }

  it('opens a table without a game (AC-51)', async () => {
    const { t, host } = await gathered(0, 'short');
    expect(host.received).toEqual([
      {
        type: 'gathering',
        yourSeat: 0,
        host: 0,
        mode: 'short',
        seats: [{ ...HOST, online: true }, null, null, null],
      },
    ]);
    expect(t.stored()).toEqual({ version: 0, status: 'gathering', state: null });
    expect(t.room.exists()).toBe(true);
  });

  it('gives friends seats 1 to 3, and everybody hears it (AC-51)', async () => {
    const { t, host } = await gathered(0);
    const viewer = await t.hello();
    const silent = t.connect();
    const seats: unknown[] = [{ ...HOST, online: true }, null, null, null];
    for (const [i, [name, piece]] of FRIENDS.entries()) {
      expect((await t.sit(name, piece)).seat).toBe(i + 1);
      seats[i + 1] = { name, piece, online: false };
      expect(host.received.at(-1)).toEqual({ type: 'gathering', yourSeat: 0, host: 0, mode: 'long', seats });
      expect(viewer.received.at(-1)).toEqual({ type: 'gathering', yourSeat: null, host: 0, mode: 'long', seats });
    }
    expect(silent.received).toEqual([]);
  });

  it('says who comes and goes, once for each person', async () => {
    const { t, host, tokens } = await gathered(1);
    expect(onlineIn(host)).toEqual([true, false, null, null]);
    const tab = await t.hello(tokens[0]);
    expect(tab.received).toHaveLength(1);
    expect(tab.received[0]).toMatchObject({ yourSeat: 1 });
    expect(onlineIn(host)).toEqual([true, true, null, null]);

    const told = host.received.length;
    const second = await t.hello(tokens[0]);
    const viewer = await t.hello();
    expect([onlineIn(second), onlineIn(viewer)]).toEqual(Array(2).fill([true, true, null, null]));
    t.drop(tab);
    t.drop(viewer);
    expect(host.received).toHaveLength(told);
    // The seat stays taken.
    t.drop(second);
    expect(host.received).toHaveLength(told + 1);
    expect(onlineIn(host)).toEqual([true, false, null, null]);
  });

  it('refuses a fifth person, a taken name and a taken piece, each with its code (AC-51)', async () => {
    const { t, host, rows } = await gathered(1);
    const before = rows();
    const told = host.received.length;
    const code = async (name: string, piece: 'mug' | 'corn' | 'melon' | 'varenyk') => (await t.sit(name, piece)).seat;
    expect(await code('МАГНАТ', 'corn')).toBe('name_taken');
    expect(await code('оля', 'corn')).toBe('name_taken');
    expect(await code('Іван', 'varenyk')).toBe('piece_taken');
    expect(await code('Іван', 'mug')).toBe('piece_taken');
    expect(rows()).toEqual(before);
    expect(host.received).toHaveLength(told);
    await t.sit('Іван', 'corn');
    await t.sit('Леся', 'melon');
    expect(await code('Тарас', 'melon')).toBe('full');
  });

  it.each([
    ['the last seat', 2, ['Леся', 'melon'], ['Тарас', 'melon'], 'full'],
    ['a piece', 0, ['Леся', 'melon'], ['Тарас', 'melon'], 'piece_taken'],
    ['a name', 0, ['Леся', 'melon'], ['леся', 'corn'], 'name_taken'],
  ] as const)('gives %s to one of two who ask at once', async (_what, friends, one, two, code) => {
    const { t } = await gathered(friends);
    const answers = await Promise.all([one, two].map(([name, piece]) => t.sit(name, piece)));
    const seats = answers.map(({ seat }) => seat);
    expect(seats).toHaveLength(2);
    expect(seats).toContain(friends + 1);
    expect(seats).toContain(code);
  });

  it.each([0, 1, 2, 3])('starts with %i friends and bots in the free seats (AC-51)', async (friends) => {
    const { t, host, tokens } = await gathered(friends, 'short');
    const people = [host];
    for (const token of tokens) people.push(await t.hello(token));
    const viewer = await t.hello();
    const silent = t.connect();
    const before = host.received.length;
    await t.say(host, start);

    expect(types(host).slice(before)).toEqual(['snapshot', 'table']);
    for (const [seat, socket] of [...people, viewer].entries()) {
      expect(types(socket).slice(-2)).toEqual(['snapshot', 'table']);
      const yourSeat = socket === viewer ? null : seat;
      expect(socket.received.at(-2)).toMatchObject({ yourSeat, host: 0, version: 0, recent: [] });
      expect(view(socket.received).state).toEqual(t.state());
    }
    expect(silent.received).toEqual([]);
    const { seats, deeds, mode } = t.state();
    expect(mode).toBe('short');
    expect(Object.keys(deeds)).toHaveLength(8);
    expect(seats.map((seat) => seat.bot)).toEqual([
      ...Array(friends + 1).fill(null),
      ...['cautious', 'steady', 'bold'].slice(0, 3 - friends),
    ]);
    const sat = [HOST, ...FRIENDS.map(([name, piece]) => ({ name, piece }))].slice(0, friends + 1);
    expect(seats.slice(0, friends + 1)).toMatchObject(sat);
    expect(new Set(seats.map(({ piece }) => piece)).size).toBe(4);
    // A person alone is never hurried, friends are from the first decision on (AC-52, AC-53).
    const deadline = friends === 0 ? null : { seat: 0, leftMs: 45_000 };
    expect(table(viewer).deadline).toEqual(deadline);
    expect(t.alarms.at(-1) ?? null).toBe(friends === 0 ? null : t.clock.time + 45_000);
  });

  it('starts for the host only, and once (AC-51)', async () => {
    const { t, host, tokens, rows } = await gathered(1);
    const guest = await t.hello(tokens[0]);
    const viewer = await t.hello();
    const before = rows();
    await t.say(guest, start);
    await t.say(viewer, start);
    await t.say(host, { type: 'act', version: 0, action: { type: 'roll' } });
    await t.say(host, { type: 'back' });
    expect([refusals(guest), refusals(viewer), refusals(host)]).toEqual([
      ['conflict'],
      ['unauthorized'],
      ['conflict', 'conflict'],
    ]);
    expect(rows()).toEqual(before);

    await Promise.all([t.say(host, start), t.say(host, start)]);
    expect(refusals(host)).toEqual(['conflict', 'conflict', 'conflict']);
    expect(types(guest).filter((type) => type === 'snapshot')).toHaveLength(1);
    const started = t.stored();
    await t.say(host, start);
    expect(t.stored()).toEqual(started);
  });

  it('has no seat after the start (AC-51)', async () => {
    const { t, host, tokens } = await gathered(1);
    await t.say(host, start);
    const before = host.received.length;
    expect((await t.sit('Іван', 'corn')).seat).toBe('started');
    expect((await t.sit('Оля', 'mug')).seat).toBe('started');
    expect(host.received).toHaveLength(before);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM seats').get()).toEqual({ n: 2 });
    expect(view((await t.hello(tokens[0])).received).seat).toBe(1);
  });

  it('waits by the deadline for a person who left before the start (AC-52)', async () => {
    const { t, host, tokens } = await gathered(1);
    t.drop(await t.hello(tokens[0]));
    await t.say(host, start);
    expect(table(host)).toMatchObject({ seats: { 1: { online: false, away: false } }, deadline: null });
    while (actor(view(host.received).state) === 0) {
      const { state, version } = view(host.received);
      await t.say(host, { type: 'act', version, action: choose(state) });
    }
    expect(actor(view(host.received).state)).toBe(1);
    expect(table(host).deadline).toEqual({ seat: 1, leftMs: 45_000 });
    const played = batches(host.received).length;
    t.pass(44_999);
    expect(batches(host.received)).toHaveLength(played);
    t.pass(1);
    expect(batches(host.received).length).toBeGreaterThan(played);
    expect(table(host).seats[1]).toEqual({ online: false, away: true });
    // And the seat is still theirs.
    const back = await t.hello(tokens[0]);
    expect(table(back).seats[1]).toEqual({ online: true, away: false });
  });

  it('comes back to the same table after a restart and a reload (AC-51)', async () => {
    const { t, host, hostToken, tokens } = await gathered(1);
    const { seats } = host.received.at(-1) as { seats: unknown };
    t.restart();
    const again = await t.hello(hostToken);
    expect(again.received).toEqual([{ type: 'gathering', yourSeat: 0, host: 0, mode: 'long', seats }]);
    expect((await t.sit('Іван', 'corn')).seat).toBe(2);
    const wrong = await t.hello('x'.repeat(43));
    expect(types(wrong)).toEqual(['refused', 'gathering']);
    const guest = await t.hello(tokens[0]);
    await t.say(again, start);
    await t.play([again, guest]);
    expect(t.stored().status).toBe('finished');
  });

  it('starts nothing and tells nobody when the write fails', async () => {
    const { t, host } = await gathered(1);
    const told = host.received.length;
    t.db.exec("CREATE TRIGGER full BEFORE UPDATE ON room BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    await expect(t.say(host, start)).rejects.toThrow('disk full');
    expect(host.received).toHaveLength(told);
    expect(t.stored().status).toBe('gathering');
    t.db.exec('DROP TRIGGER full');
    await t.say(host, start);
    expect(t.stored().status).toBe('active');
  });
});
