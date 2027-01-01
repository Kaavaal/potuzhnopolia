import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createGame, takeSeat, tokenFor } from '../src/api/client.js';
import { connect } from '../src/api/connection.js';
import { FakeRoom } from './helpers/room.js';

function browser(status: number, body: unknown) {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  const calls: [string, RequestInit][] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push([path, init]);
    return new Response(JSON.stringify(body), { status });
  });
  return { calls, stored };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('client', () => {
  it('creates a game and keeps the token under its id only', async () => {
    const taken = { gameId: 'one', seat: 0, playerToken: 'secret' };
    const { calls, stored } = browser(201, taken);
    const game = { mode: 'long', name: 'Оля', piece: 'mug', friends: false } as const;
    await expect(createGame(game)).resolves.toEqual(taken);
    expect(calls).toEqual([
      ['/api/games', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(game) }],
    ]);
    expect([...stored]).toEqual([['token:one', 'secret']]);
    expect([tokenFor('one'), tokenFor('two')]).toEqual(['secret', null]);
  });

  it('sits down at a table', async () => {
    const { calls } = browser(201, { gameId: 'one', seat: 2, playerToken: 'secret' });
    await takeSeat('one', { name: 'Оля', piece: 'mug' });
    expect(calls[0]?.[0]).toBe('/api/games/one/seats');
  });

  it('tells why it was refused', async () => {
    const { stored } = browser(429, { error: { code: 'too_many_requests', message: 'slow down' } });
    const refused = await createGame({ mode: 'long', name: 'Оля', piece: 'mug', friends: false }).catch((e) => e);
    expect(refused).toBeInstanceOf(ApiError);
    expect([refused.code, refused.status]).toEqual(['too_many_requests', 429]);
    expect(stored.size).toBe(0);
  });

  describe('when the browser blocks the storage', () => {
    const blocked = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };

    it('says hello without a token to a game of somebody else, as a viewer', () => {
      vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
      const room = new FakeRoom();
      const connection = connect({
        url: 'ws://host/api/games/one/socket',
        hello: () => ({ token: tokenFor('another'), after: null }),
        message: () => {},
        state: () => {},
        open: room.open,
      });
      room.socket.open();
      expect(room.socket.sent.map((text) => JSON.parse(text))).toEqual([
        { type: 'hello', token: null, after: null, rules: 1 },
      ]);
      connection.close();
    });

    it('keeps the seat of a new game and of a table in the memory of the page', async () => {
      const me = { name: 'Оля', piece: 'mug' } as const;
      browser(201, { gameId: 'own', seat: 0, playerToken: 'first' });
      vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
      await createGame({ ...me, mode: 'long', friends: false });
      browser(201, { gameId: 'table', seat: 1, playerToken: 'second' });
      vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
      await takeSeat('table', me);
      expect([tokenFor('own'), tokenFor('table')]).toEqual(['first', 'second']);
    });
  });
});
