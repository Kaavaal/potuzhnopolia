import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { RULES_VERSION } from '@game/rules';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handle, socketGame, type Ways } from '../src/http.js';
import { nodeSql } from '../src/shell/sqlite.js';
import { Counter } from '../src/stats/counter.js';
import { view } from './helpers/client.js';
import { makeTestRoom, PERSON } from './helpers/room.js';

// The routes over test rooms, one for each name.
function server() {
  const made = new Map<string, ReturnType<typeof makeTestRoom>>();
  const room = (name: string) => {
    const found = made.get(name) ?? makeTestRoom();
    made.set(name, found);
    return found;
  };
  const counter = new Counter(nodeSql(new DatabaseSync(':memory:')));
  const ways: Ways = {
    rooms: (name) => room(name).room,
    metrics: () => counter.metrics(Date.now()),
    allowed: () => t.allowed,
  };
  const call = async (method: string, path: string, body?: unknown) => {
    const text = typeof body === 'string' ? body : body === undefined ? null : JSON.stringify(body);
    const response = await handle(new Request(`http://game${path}`, { method, body: text }), ways);
    return { status: response.status, body: (await response.text()) || null };
  };
  const post = async (path: string, body: unknown) => {
    const { status, body: text } = await call('POST', path, body);
    return { status, body: JSON.parse(text as string) };
  };
  const t = { made, room, call, post, allowed: true };
  return t;
}

const UNKNOWN = '/api/games/00000000-0000-4000-8000-000000000000';

afterEach(() => vi.restoreAllMocks());

describe('POST /api/games', () => {
  it.each([
    ['  Оля \n', 'Оля'],
    ['Щ'.repeat(12), 'Щ'.repeat(12)],
    ['<b>x</b>', '<b>x</b>'],
  ])('cleans the name %j (AC-41)', async (name, clean) => {
    const { room, post } = server();
    const { status, body } = await post('/api/games', { ...PERSON, name });
    expect(status).toBe(201);
    expect(room(body.gameId).state().seats[0]?.name).toBe(clean);
  });

  it.each(['', '   ', 'Щ'.repeat(13), ' '.repeat(48).concat('a')])('refuses the name %j (AC-41)', async (name) => {
    const { made, post } = server();
    expect((await post('/api/games', { ...PERSON, name })).body.error.code).toBe('invalid');
    expect(made.size).toBe(0);
  });

  it('gives the bots another name and piece than the person’s (AC-41)', async () => {
    for (const name of ['Бублик', 'борщик', 'СИРНИК']) {
      const { room, post } = server();
      const { body } = await post('/api/games', { ...PERSON, name, piece: 'melon' });
      const [mine, ...bots] = room(body.gameId).state().seats;
      expect(bots.map((bot) => bot.name.toLocaleLowerCase('uk'))).not.toContain(name.toLocaleLowerCase('uk'));
      expect(bots.map((bot) => bot.piece)).not.toContain(mine?.piece);
    }
  });

  it.each([
    '{',
    'null',
    [],
    { name: 'Оля', piece: 'mug', friends: false },
    { ...PERSON, mode: 'endless' },
    { ...PERSON, piece: 'hat' },
    { ...PERSON, friends: 'no' },
    { ...PERSON, seat: 2 },
    { ...PERSON, name: 7 },
    { ...PERSON, name: 'a'.repeat(5000) },
  ])('answers 400 to %j (AC-01)', async (body) => {
    const { made, post } = server();
    const answer = await post('/api/games', body);
    expect([answer.status, answer.body.error.code]).toEqual([400, 'invalid']);
    expect(made.size).toBe(0);
  });

  it('keeps only the hash of a token and logs, shows or sends neither it nor its hash', async () => {
    const logged: unknown[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...line) => void logged.push(line));
    }
    const { room, post } = server();
    const { body } = await post('/api/games', { ...PERSON, name: 'Таємниця', friends: true });
    const t = room(body.gameId);
    const viewer = await t.hello();
    const { body: friend } = await post(`/api/games/${body.gameId}/seats`, { name: 'Оля', piece: 'mug' });
    const mine = await t.hello(body.playerToken);
    const other = await t.hello(friend.playerToken);
    await t.say(mine, { type: 'start' });
    expect([mine, other].map((socket) => view(socket.received).seat)).toEqual([body.seat, friend.seat]);
    await t.say(mine, { type: 'act', version: 0, action: { type: 'roll' } });

    const seats = t.db.prepare('SELECT * FROM seats ORDER BY seat').all();
    const sent = JSON.stringify([mine.received, other.received, viewer.received]);
    for (const [i, { playerToken }] of [body, friend].entries()) {
      expect(playerToken).toMatch(/^[\w-]{43}$/);
      const hash = createHash('sha256').update(playerToken).digest('hex');
      expect(seats[i]?.token_hash).toBe(hash);
      expect(JSON.stringify([seats, t.stored(), sent])).not.toContain(playerToken);
      expect(sent).not.toContain(hash);
    }
    expect(logged).toEqual([]);
  });

  it('gives no seat for the token of another game', async () => {
    const { room, post } = server();
    const one = (await post('/api/games', PERSON)).body;
    const two = (await post('/api/games', PERSON)).body;
    const socket = room(two.gameId).connect();
    await room(two.gameId).say(socket, { type: 'hello', token: one.playerToken, after: null, rules: RULES_VERSION });
    expect(socket.received[0]).toMatchObject({ type: 'refused', code: 'unauthorized' });
    expect(view(socket.received).seat).toBeNull();
  });
});

describe('the other routes', () => {
  const person = { name: 'Оля', piece: 'mug' };

  it('gives a friend a seat, or says why not (AC-51)', async () => {
    const { room, post } = server();
    const { gameId } = (await post('/api/games', { ...PERSON, friends: true })).body;
    const sit = async (name: string, piece: string) => {
      const { status, body } = await post(`/api/games/${gameId}/seats`, { name, piece });
      return [status, body.error?.code ?? body.seat];
    };
    expect(await sit('  Оля \n', 'mug')).toEqual([201, 1]);
    expect(await sit('оля', 'corn')).toEqual([409, 'name_taken']);
    expect(await sit('Іван', 'mug')).toEqual([409, 'piece_taken']);
    for (const name of ['', '  ', 'Щ'.repeat(13)]) expect(await sit(name, 'corn')).toEqual([400, 'invalid']);
    expect(await sit('Іван', 'corn')).toEqual([201, 2]);
    expect(await sit('Леся', 'melon')).toEqual([201, 3]);
    expect(await sit('Пʼятий', 'melon')).toEqual([409, 'full']);
    expect(room(gameId).db.prepare('SELECT name FROM seats WHERE seat = 1').get()).toEqual({ name: 'Оля' });
  });

  it('has no seat to give: an unknown game is 404, a game is on already', async () => {
    const { post } = server();
    const unknown = await post(`${UNKNOWN}/seats`, person);
    expect([unknown.status, unknown.body.error.code]).toEqual([404, 'not_found']);
    const { gameId } = (await post('/api/games', PERSON)).body;
    const started = await post(`/api/games/${gameId}/seats`, person);
    expect([started.status, started.body.error.code]).toEqual([409, 'started']);
    expect((await post(`/api/games/${gameId}/seats`, { name: 'Оля' })).status).toBe(400);
  });

  it.each([
    ['GET', '/api/games/not-a-game/socket', 404],
    // Another case is another address: on some disks the two would open one file.
    ['GET', '/api/games/AAAAAAAA-0000-4000-8000-000000000000/socket', 404],
    // The page asks this to learn that its game is gone (apps/web/src/api/connection.ts).
    ['GET', `${UNKNOWN}/socket`, 404],
    ['POST', `${UNKNOWN}/socket`, 404],
    ['GET', '/api/games', 404],
    ['GET', '/api/nothing', 404],
    ['GET', '/metrics', 200],
    ['GET', '/health', 200],
  ])('answers %s %s with %i', async (method, path, status) => {
    expect((await server().call(method, path)).status).toBe(status);
  });

  it('answers 429 to a new game and a new seat above the limit, and to nothing else', async () => {
    const t = server();
    const { gameId } = (await t.post('/api/games', { ...PERSON, friends: true })).body;
    t.allowed = false;
    const { size } = t.made;
    for (const path of ['/api/games', `/api/games/${gameId}/seats`]) {
      const { status, body } = await t.post(path, person);
      expect([status, body.error.code]).toEqual([429, 'too_many_requests']);
    }
    expect(t.made.size).toBe(size);
    for (const path of ['/health', '/metrics']) expect((await t.call('GET', path)).status).toBe(200);
    expect((await t.call('GET', `/api/games/${gameId}/socket`)).status).toBe(426);
  });

  it('asks for an upgrade at the socket of a game that exists', async () => {
    const { call, post } = server();
    const { gameId } = (await post('/api/games', PERSON)).body;
    expect((await call('GET', `/api/games/${gameId}/socket`)).status).toBe(426);
  });

  it('knows the address of a socket', () => {
    expect(socketGame(`${UNKNOWN}/socket`)).toBe(UNKNOWN.split('/').at(-1));
    expect(socketGame(`${UNKNOWN}/seats`)).toBeNull();
    expect(socketGame('/api/games/../socket')).toBeNull();
  });

  it('answers 503 when the database cannot be read and 500 without details (AC-37)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = () => {
      throw new Error('/secret/path: file is not a database');
    };
    const ask = async (path: string, init?: RequestInit) => {
      const response = await handle(new Request(`http://game${path}`, init), {
        rooms: broken,
        metrics: broken,
        allowed: () => true,
      });
      return [response.status, await response.json()];
    };
    expect(await ask('/health')).toEqual([503, { error: { code: 'unavailable', message: expect.any(String) } }]);
    expect(await ask('/api/games', { method: 'POST', body: JSON.stringify(PERSON) })).toEqual([
      500,
      { error: { code: 'internal', message: 'something went wrong' } },
    ]);
    expect((await ask('/metrics'))[0]).toBe(500);
  });
});
