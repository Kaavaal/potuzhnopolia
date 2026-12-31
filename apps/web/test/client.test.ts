import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createGame, takeSeat, tokenFor } from '../src/api/client.js';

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
});
