// hello, coming back, presence and the limits of a socket.
import { RULES_VERSION } from '@game/rules';
import { describe, expect, it, vi } from 'vitest';
import { batches, view } from '../helpers/client.js';
import { makeTestRoom, type TestSocket } from '../helpers/room.js';

const types = (socket: TestSocket) => socket.received.map((message) => message.type);
const lastTable = (socket: TestSocket) => socket.received.findLast((message) => message.type === 'table');

describe.each([
  ['one room', false],
  ['a room built anew for every message', true],
])('%s', (_, rebuild) => {
  // A game some turns in, with the versions its batches ended at.
  async function played() {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const mine = await t.hello(playerToken);
    await t.play([mine], (state) => state.round > 8);
    return { t, mine, playerToken, sent: batches(mine.received) };
  }

  it('sends the missed batches to a browser that names its version (AC-22)', async () => {
    const { t, playerToken, sent } = await played();
    const from = sent[2]?.version as number;
    const back = await t.hello(playerToken, from);
    expect(batches(back.received)).toEqual(sent.slice(3));
    expect(types(back).at(-1)).toBe('table');
    expect(types(await t.hello(playerToken, sent.at(-1)?.version ?? 0))).toEqual(['table']);
    expect(batches((await t.hello(playerToken, 0)).received)).toEqual(sent);
  });

  it('sends a snapshot without a version, or with one that is not the end of a batch', async () => {
    const { t, playerToken, sent } = await played();
    const version = sent.at(-1)?.version as number;
    for (const after of [null, (sent[2]?.version as number) - 1, version + 1]) {
      const socket = await t.hello(playerToken, after);
      expect(types(socket)).toEqual(['snapshot', 'table']);
      expect(view(socket.received)).toEqual({ state: t.state(), version, seat: 0 });
      const [snapshot] = socket.received;
      const all = sent.flatMap((batch) => batch.events);
      expect(all.length).toBeGreaterThan(40);
      expect(snapshot?.type === 'snapshot' && snapshot.recent).toEqual(all.slice(-40));
    }
  });

  it('keeps a socket with a wrong token as a viewer', async () => {
    const { t } = await played();
    const socket = await t.hello('x'.repeat(43));
    expect(socket.received[0]).toMatchObject({ type: 'refused', code: 'unauthorized' });
    expect(view(socket.received).seat).toBeNull();
    expect(socket.closedWith).toBeNull();
  });

  it('answers hello once, also when two are sent at once', async () => {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const socket = t.connect();
    const hello = { type: 'hello', token: playerToken, after: null, rules: RULES_VERSION };
    await Promise.all([t.say(socket, hello), t.say(socket, hello)]);
    expect(types(socket)).toEqual(['snapshot', 'table', 'refused']);
  });

  it('says nothing to a socket that has not said hello', async () => {
    const { t, mine } = await played();
    const silent = t.connect();
    await t.say(silent, { type: 'act', version: view(mine.received).version, action: { type: 'roll' } });
    await t.say(silent, { type: 'back' });
    await t.play([mine], (state) => state.round > 9);
    expect(silent.received).toEqual([]);
  });

  it('tells a page built with other rules to reload', async () => {
    const t = makeTestRoom({ rebuild });
    await t.create();
    const socket = t.connect();
    await t.say(socket, { type: 'hello', token: null, after: null, rules: RULES_VERSION + 1 });
    expect(socket.received).toEqual([{ type: 'refused', code: 'outdated', message: expect.any(String) }]);
    expect(socket.closedWith).toBe(1000);
  });

  it('says who is at the table and tells everybody when it changes', async () => {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const viewer = await t.hello();
    const online = () => {
      const table = lastTable(viewer);
      return table?.type === 'table' && table.seats.map((seat) => seat.online);
    };
    expect(online()).toEqual([false, true, true, true]);
    const tab = await t.hello(playerToken);
    expect(online()).toEqual([true, true, true, true]);
    const second = await t.hello(playerToken);
    const told = viewer.received.length;
    t.drop(tab);
    expect(viewer.received).toHaveLength(told);
    t.drop(second);
    expect(online()).toEqual([false, true, true, true]);
  });

  it('does not count a closing socket that is still listed', async () => {
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const tab = await t.hello(playerToken);
    const viewer = await t.hello();
    t.room.closed(tab);
    const table = lastTable(viewer);
    expect(table?.type === 'table' && table.seats[0]?.online).toBe(false);
  });

  it('sends a batch to the others when one socket refuses to take it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const t = makeTestRoom({ rebuild });
    const { playerToken } = await t.create();
    const closing = await t.hello();
    const mine = await t.hello(playerToken);
    closing.send = () => {
      throw new Error('the socket is closing');
    };
    await t.say(mine, { type: 'act', version: 0, action: { type: 'roll' } });
    expect(batches(mine.received)).toHaveLength(1);
    expect(t.stored().version).toBe(view(mine.received).version);
  });

  it('holds 20 sockets: the silent one goes first, else the new one', async () => {
    const t = makeTestRoom({ rebuild });
    await t.create();
    const silent = t.connect();
    for (let i = 0; i < 19; i++) await t.hello();
    const next = await t.hello();
    expect(silent.closedWith).toBe(1013);
    expect(next.closedWith).toBeNull();
    const over = t.connect();
    expect(over.closedWith).toBe(1013);
  });
});

describe('a socket that slept through a publication', () => {
  it('is told to reload when its room wakes up on other rules', async () => {
    const t = makeTestRoom({ rebuild: true });
    const { playerToken } = await t.create();
    const socket = await t.hello(playerToken);
    socket.attach({ seat: 0, rules: RULES_VERSION - 1 });
    t.connect();
    expect(socket.received.at(-1)).toMatchObject({ type: 'refused', code: 'outdated' });
    expect(socket.closedWith).toBe(1000);
  });

  it.each([
    ['its own action', { type: 'act', version: 0, action: { type: 'roll' } }],
    ['another hello', { type: 'hello', token: null, after: null, rules: RULES_VERSION }],
    ['a text that is not a message', '{'],
  ])('changes nothing when %s wakes the room', async (_, message) => {
    const t = makeTestRoom({ rebuild: true });
    const { playerToken } = await t.create();
    const other = await t.hello();
    const socket = await t.hello(playerToken);
    const stored = t.stored();
    const heard = [...other.received];
    const before = socket.received.length;
    socket.attach({ seat: 0, rules: RULES_VERSION - 1 });
    const send = vi.spyOn(socket, 'send');
    await t.say(socket, message);
    expect(t.stored()).toEqual(stored);
    expect(other.received).toEqual(heard);
    expect(send).toHaveBeenCalledTimes(1);
    expect(socket.received.slice(before)).toEqual([{ type: 'refused', code: 'outdated', message: expect.any(String) }]);
    expect(socket.closedWith).toBe(1000);
  });
});
