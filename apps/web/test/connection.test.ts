import type { ServerMessage } from '@game/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ConnectionState, connect } from '../src/api/connection.js';
import { FakeRoom } from './helpers/room.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function page({ token = 'secret' as string | null, status = 426 } = {}) {
  const room = new FakeRoom();
  const states: ConnectionState[] = [];
  const messages: ServerMessage[] = [];
  let after: number | null = null;
  const connection = connect({
    url: 'ws://host/api/games/one/socket',
    hello: () => ({ token, after }),
    message: (message) => {
      messages.push(message);
      if (message.type === 'snapshot' || message.type === 'events') after = message.version;
    },
    state: (state) => states.push(state),
    open: room.open,
    status: async () => status,
  });
  return { room, states, messages, connection };
}

describe('connection', () => {
  it('says hello first and is live at the first answer', () => {
    const { room, states, messages } = page();
    room.accept();
    expect(room.socket.sent).toEqual(['{"type":"hello","token":"secret","after":null,"rules":1}']);
    expect(states).toEqual(['live']);
    expect(messages.map((message) => message.type)).toEqual(['snapshot', 'table']);
  });

  it('sends only over a live line', () => {
    const { room, connection } = page();
    expect(connection.send({ type: 'back' })).toBe(false);
    room.accept();
    expect(connection.send({ type: 'act', version: 0, action: { type: 'roll' } })).toBe(true);
    expect(room.socket.sent.at(-1)).toBe('{"type":"act","version":0,"action":{"type":"roll"}}');
    room.socket.drop();
    expect(connection.send({ type: 'back' })).toBe(false);
  });

  it('comes back with the version it has and gets the missed batches', async () => {
    const { room, states, messages } = page();
    room.head = 2;
    room.accept();
    room.publish();
    room.socket.drop();
    room.head = 5;
    await vi.advanceTimersByTimeAsync(500);
    room.accept();
    expect(JSON.parse(room.socket.sent[0] ?? '')).toEqual({
      type: 'hello',
      token: 'secret',
      after: room.version(3),
      rules: 1,
    });
    expect(states).toEqual(['live', 'lost', 'live']);
    expect(messages.slice(3).map((message) => message.type)).toEqual(['events', 'events', 'table']);
  });

  it('pauses 0.5, 1, 2, 4 and then every 8 seconds, from the start again after an answer', async () => {
    const { room } = page();
    for (const pause of [500, 1000, 2000, 4000, 8000, 8000]) {
      const before = room.sockets.length;
      room.socket.drop();
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(room.sockets).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(room.sockets).toHaveLength(before + 1);
    }
    room.accept();
    room.socket.drop();
    await vi.advanceTimersByTimeAsync(500);
    expect(room.sockets).toHaveLength(8);
  });

  it('pings every 30 seconds and leaves a line that does not answer in 10', async () => {
    const { room, states } = page();
    room.accept();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(room.socket.sent.at(-1)).toBe('ping');
    room.socket.silent = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(states).toEqual(['live']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual(['live', 'lost']);
    expect(room.sockets[0]?.closed).toBe(true);
  });

  it('leaves a socket whose hello gets no answer', async () => {
    const { room, states } = page();
    room.socket.open();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual(['lost']);
    await vi.advanceTimersByTimeAsync(500);
    expect(room.sockets).toHaveLength(2);
  });

  it('leaves a line on which an action gets no answer, without waiting for the next ping', async () => {
    const { room, states, connection } = page();
    room.accept();
    connection.send({ type: 'act', version: 0, action: { type: 'roll' } });
    await vi.advanceTimersByTimeAsync(9999);
    room.publish();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual(['live']);
    connection.send({ type: 'act', version: room.version(), action: { type: 'roll' } });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states).toEqual(['live', 'lost']);
  });

  it('ignores a socket it has left', async () => {
    const { room, messages, states } = page();
    room.accept();
    const old = room.socket;
    old.drop();
    await vi.advanceTimersByTimeAsync(500);
    old.receive({ type: 'refused', code: 'conflict', message: 'late' });
    old.onclose?.();
    expect(messages).toHaveLength(2);
    expect(states).toEqual(['live', 'lost']);
  });

  it('connects at once when the browser is online again', () => {
    const { room, connection } = page();
    room.socket.drop();
    connection.wake();
    expect(room.sockets).toHaveLength(2);
    room.accept();
    connection.wake();
    expect(room.socket.sent.at(-1)).toBe('ping');
    expect(room.sockets).toHaveLength(2);
  });

  it('is gone when there is no such game, and stays so', async () => {
    const { room, states, connection } = page({ status: 404 });
    room.socket.drop();
    await vi.advanceTimersByTimeAsync(60_000);
    connection.wake();
    connection.reconnect();
    expect(states).toEqual(['lost', 'gone']);
    expect(room.sockets).toHaveLength(1);
  });

  it('stops at rules newer than its own', async () => {
    const { room, states, messages, connection } = page();
    room.socket.open();
    room.socket.receive({ type: 'refused', code: 'outdated', message: 'reload' });
    room.socket.drop();
    connection.wake();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states).toEqual(['outdated']);
    expect(messages).toEqual([]);
    expect(room.sockets).toHaveLength(1);
  });

  it('closes for good', async () => {
    const { room, connection } = page();
    room.accept();
    connection.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(room.socket.closed).toBe(true);
    expect(room.sockets).toHaveLength(1);
  });
});
