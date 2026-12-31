// One list of tests for both shells: a real server, real sockets, and a kill in the middle of a game.
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { NewGame, SeatTaken, ServerMessage } from '@game/protocol';
import { actor, type GameState, RULES_VERSION } from '@game/rules';
import { Ajv } from 'ajv';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { parse } from 'yaml';
import { REQUESTS_A_MINUTE } from '../../src/limit.js';
import { batches, choose, view } from '../helpers/client.js';
import { PERSON } from '../helpers/room.js';
import { ASLEEP, SHORT } from './short.js';

export const server = fileURLToPath(new URL('../..', import.meta.url));
export const SEED = 'shells';

export interface Running {
  url: string;
  pid: number;
  kill(): Promise<void>;
}
// Starts a server that keeps its games in `data`.
export type Start = (data: string) => Promise<Running>;

// A started server process: waits for its line and kills it with whatever it has started.
export async function started(
  args: string[],
  env: Record<string, string>,
  ready: RegExp,
): Promise<{ line: RegExpMatchArray; pid: number; kill: () => Promise<void> }> {
  const child: ChildProcess = spawn(process.execPath, args, {
    cwd: server,
    env: { ...process.env, ...env },
    detached: true,
  });
  let output = '';
  const kill = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const gone = once(child, 'exit');
    // Its own process group, so that the children of wrangler go too.
    process.kill(-(child.pid as number), 'SIGKILL');
    await gone;
  };
  const line = await new Promise<RegExpMatchArray>((resolve, reject) => {
    const read = (chunk: Buffer) => {
      output += chunk;
      const found = output.match(ready);
      if (found) resolve(found);
    };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    child.on('exit', () => reject(new Error(`the server stopped:\n${output}`)));
  });
  return { line, pid: child.pid as number, kill };
}

type Contract = {
  paths: Record<string, Record<string, { responses: Record<string, Response> }>>;
  components: { responses: Record<string, Response> };
};
type Response = { $ref?: string; content?: Record<string, { schema: { $ref?: string } }> };

const contract = parse(readFileSync(join(server, '../../openapi.yaml'), 'utf8')) as Contract;
const ajv = new Ajv({
  strict: false,
  formats: { uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/ },
});
ajv.addSchema(contract, 'api');

// The answer is one the contract has, and its body fits the schema.
function inContract(method: string, path: string, status: number, type: string, body: string) {
  const answer = contract.paths[path]?.[method]?.responses[status];
  expect(answer, `${method} ${path} ${status} is in openapi.yaml`).toBeDefined();
  const named = answer?.$ref?.split('/').at(-1);
  const { content } = named ? (contract.components.responses[named] as Response) : (answer as Response);
  if (content?.['text/plain']) return expect(type).toContain('text/plain');
  const ref = content?.['application/json']?.schema.$ref;
  expect(ajv.validate({ $ref: `api${ref}` }, JSON.parse(body)), ajv.errorsText()).toBe(true);
}

// Each call comes from an address of its own, as if through a proxy, so that the limit is met only on purpose.
let calls = 0;
const elsewhere = () => `10.0.${++calls >> 8}.${calls & 255}`;

async function callTo(
  { url }: Running,
  method: 'get' | 'post',
  path: string,
  route: string,
  body?: unknown,
  from = elsewhere(),
) {
  const response = await fetch(url + route, {
    method: method.toUpperCase(),
    headers: { 'cf-connecting-ip': from, 'x-forwarded-for': `198.51.100.7, ${from}` },
    body: body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  inContract(method, path, response.status, response.headers.get('content-type') ?? '', text);
  const retryAfter = response.headers.get('retry-after');
  return { status: response.status, retryAfter, body: text && JSON.parse(text.startsWith('{') ? text : 'null') };
}

async function createIn(running: Running, change: Partial<NewGame> = {}) {
  const { status, body } = await callTo(running, 'post', '/api/games', '/api/games', { ...PERSON, ...change });
  expect(status).toBe(201);
  return body as SeatTaken;
}

const SEATS = '/api/games/{gameId}/seats';
const FRIEND = { name: 'Оля', piece: 'mug' } as const;
const sitAt = (running: Running, gameId: string, person: unknown = FRIEND) =>
  callTo(running, 'post', SEATS, `/api/games/${gameId}/seats`, person);

interface Client {
  socket: WebSocket;
  received: ServerMessage[];
  send(message: unknown): void;
  until(done: () => boolean): Promise<void>;
}

// `received` is shared by the sockets of one browser, over a restart too.
async function connectTo(address: string, received: ServerMessage[] = []): Promise<Client> {
  const socket = new WebSocket(address);
  socket.on('message', (message) => {
    const text = String(message);
    if (text !== 'pong') received.push(JSON.parse(text) as ServerMessage);
  });
  socket.on('error', () => {});
  await once(socket, 'open');
  return {
    socket,
    received,
    send: (message) => socket.send(JSON.stringify(message)),
    async until(done) {
      while (!done()) await once(socket, 'message');
    },
  };
}

type Said = [token: string | null, after: number | null, received?: ServerMessage[]];
async function helloTo(address: string, ...[token, after, received]: Said) {
  const client = await connectTo(address, received);
  const before = client.received.length;
  client.send({ type: 'hello', token, after, rules: RULES_VERSION });
  // Every answer to a hello ends with the table, before the start with who gathers.
  await client.until(() => client.received.slice(before).some(({ type }) => type === 'table' || type === 'gathering'));
  return client;
}

// The value of every line of /metrics, by its name and labels.
async function metricsOf(running: Running): Promise<Record<string, number>> {
  const response = await fetch(`${running.url}/metrics`);
  const text = await response.text();
  inContract('get', '/metrics', response.status, response.headers.get('content-type') ?? '', text);
  const lines = text.split('\n').filter((line) => line && !line.startsWith('#'));
  return Object.fromEntries(lines.map((line) => [line.split(' ')[0], Number(line.split(' ')[1])]));
}
const games = (mode: string, friends: string, state: string) =>
  `game_games{mode="${mode}",friends="${friends}",state="${state}"}`;

const addressOf = ({ url }: Running, gameId: string) => `${url.replace('http', 'ws')}/api/games/${gameId}/socket`;

export function shellSuite(name: string, start: Start) {
  describe(name, { timeout: 60_000 }, () => {
    let data: string;
    let running: Running;

    beforeAll(async () => {
      data = mkdtempSync(join(tmpdir(), 'shell-'));
      running = await start(data);
    }, 60_000);

    afterAll(async () => {
      await running?.kill();
      rmSync(data, { recursive: true, force: true });
    });

    const address = (gameId: string) => addressOf(running, gameId);

    const call = (method: 'get' | 'post', path: string, route: string, body?: unknown, from?: string) =>
      callTo(running, method, path, route, body, from);
    const newGame = (change?: Partial<NewGame>) => createIn(running, change);
    const sit = (gameId: string, person?: unknown) => sitAt(running, gameId, person);
    const connect = (gameId: string) => connectTo(address(gameId));
    const hello = (gameId: string, ...said: Said) => helloTo(address(gameId), ...said);

    // Whoever must decide does, and everybody hears it.
    async function play(people: Client[], stop: (state: GameState) => boolean = () => false) {
      for (;;) {
        const { state, version } = view((people[0] as Client).received);
        if (state.status !== 'active' || stop(state)) return state;
        const client = people.find((each) => view(each.received).seat === actor(state));
        client?.send({ type: 'act', version, action: choose(state) });
        for (const each of people) await each.until(() => view(each.received).version > version);
      }
    }

    async function restart() {
      const { url } = running;
      await running.kill();
      await expect(fetch(`${url}/health`)).rejects.toThrow();
      running = await start(data);
    }

    it('answers as the contract says', async () => {
      expect((await call('get', '/health', '/health')).status).toBe(200);
      expect((await call('get', '/metrics', '/metrics')).status).toBe(200);
      for (const body of ['{', { ...PERSON, mode: 'endless' }, { ...PERSON, name: ' ' }]) {
        expect((await call('post', '/api/games', '/api/games', body)).status).toBe(400);
      }
      const { gameId } = await newGame();
      const unknown = '00000000-0000-4000-8000-000000000000';
      expect(await sit(gameId)).toMatchObject({ status: 409, body: { error: { code: 'started' } } });
      expect((await sit(gameId, {})).status).toBe(400);
      expect((await sit(unknown)).status).toBe(404);
      const socket = '/api/games/{gameId}/socket';
      expect((await call('get', socket, `/api/games/${gameId}/socket`)).status).toBe(426);
      expect((await call('get', socket, `/api/games/${unknown}/socket`)).status).toBe(404);

      const refused = new WebSocket(address(unknown));
      refused.on('error', () => {});
      const [, response] = (await once(refused, 'unexpected-response')) as [unknown, IncomingMessage];
      let body = '';
      for await (const chunk of response) body += chunk;
      inContract('get', socket, response.statusCode as number, 'application/json', body);
      expect(response.statusCode).toBe(404);
      refused.terminate();
    });

    it('refuses the request after the last allowed one of a minute, to one address alone', async () => {
      // Both shells count from the start of a minute of the clock.
      const left = 60_000 - (Date.now() % 60_000);
      if (left < 5000) await setTimeout(left);
      const from = '192.0.2.1';
      const create = (address?: string) => call('post', '/api/games', '/api/games', {}, address);
      for (let i = 0; i < REQUESTS_A_MINUTE; i++) expect((await create(from)).status).toBe(400);
      const refused = { status: 429, retryAfter: '60', body: { error: { code: 'too_many_requests' } } };
      expect(await create(from)).toMatchObject(refused);
      const { gameId } = await newGame({ friends: true });
      expect(await call('post', SEATS, `/api/games/${gameId}/seats`, FRIEND, from)).toMatchObject(refused);
      expect((await create()).status).toBe(400);
      expect((await sit(gameId)).status).toBe(201);
    });

    it('answers ping, and refuses a message that is too long or not text', async () => {
      const { gameId } = await newGame();
      const client = await connect(gameId);
      client.socket.send('ping');
      const [pong] = await once(client.socket, 'message');
      expect(String(pong)).toBe('pong');
      client.send({ type: 'hello', token: 'a'.repeat(5000), after: null, rules: RULES_VERSION });
      client.socket.send(Buffer.from('{}'));
      await vi.waitFor(() => expect(client.received).toHaveLength(2));
      expect(client.received).toEqual(Array(2).fill({ type: 'refused', code: 'invalid', message: expect.any(String) }));
      client.socket.close();
    });

    it('says who is at the table, and no longer counts a socket that closed', async () => {
      const { gameId, playerToken } = await newGame();
      const viewer = await hello(gameId, null, null);
      const online = () => {
        const table = viewer.received.findLast((message) => message.type === 'table');
        return table?.type === 'table' && table.seats.map((seat) => seat.online);
      };
      const mine = await hello(gameId, playerToken, null);
      await vi.waitFor(() => expect(online()).toEqual([true, true, true, true]));
      mine.socket.close();
      await vi.waitFor(() => expect(online()).toEqual([false, true, true, true]));
      viewer.socket.close();
    });

    // 1005: the answer to a close without a code has none either (RFC 6455, 7.1.5). A cut line would give 1006.
    it.each([
      [undefined, 1005],
      [1000, 1000],
      [3001, 3001],
    ])('answers the close of a browser, code %s', async (code, answered) => {
      const { gameId, playerToken } = await newGame();
      const { socket } = await hello(gameId, playerToken, null);
      const closed = once(socket, 'close');
      socket.close(code);
      expect((await closed)[0]).toBe(answered);
    });

    // Somebody drops out early in the game, the server is killed later.
    it.each([
      ['long', 4, 12],
      ['short', 2, 5],
    ] as const)(
      'plays a %s game to its end, killed and started again in the middle (AC-22, AC-23)',
      async (mode, early, later) => {
        const known = await metricsOf(running);
        const { gameId, playerToken } = await newGame({ mode });
        const history: ServerMessage[] = [];
        let mine = await hello(gameId, playerToken, null, history);
        const lagging = await hello(gameId, null, null);
        await play([mine], (state) => state.round > early);
        await lagging.until(() => view(lagging.received).version === view(history).version);
        const seen = view(lagging.received).version;
        lagging.socket.close();
        const before = await play([mine], (state) => state.round > later);
        expect(before.status).toBe('active');
        const { version } = view(history);

        await restart();

        // Without a version: the state as it was. With one: exactly the batches after it.
        const fresh = await hello(gameId, playerToken, null);
        expect(view(fresh.received)).toEqual({ state: before, version, seat: 0 });
        const missed = await hello(gameId, null, seen);
        const sent = batches(history.filter((message) => message.type !== 'events' || message.from >= seen));
        expect(batches(missed.received)).toEqual(sent);
        expect(sent.length).toBeGreaterThan(0);

        mine = await hello(gameId, playerToken, version, history);
        const end = await play([mine]);
        expect(end).toMatchObject({ status: 'finished', mode });
        const last = await hello(gameId, null, null);
        expect(view(last.received).state).toEqual(view(history).state);
        for (const client of [mine, fresh, missed, last]) client.socket.close();

        // One game more in the counter, however often it was opened and the server killed (AC-38).
        const counted = async () => {
          const now = await metricsOf(running);
          for (const state of ['started', 'finished']) {
            expect(now[games(mode, 'no', state)]).toBe((known[games(mode, 'no', state)] ?? 0) + 1);
          }
          expect(now[`game_length_median_seconds{mode="${mode}",friends="no"}`]).toBeGreaterThan(0);
        };
        await vi.waitFor(counted);
        await restart();
        (await hello(gameId, playerToken, null)).socket.close();
        await counted();
      },
    );

    it('gives the last seat, a piece and a name to one of two who ask at once (AC-51)', async () => {
      const { gameId } = await newGame({ friends: true });
      const race = async (...people: { name: string; piece: string }[]) => {
        const answers = await Promise.all(people.map((person) => sit(gameId, person)));
        return answers.map(({ status, body }) => (status === 201 ? body.seat : body.error.code)).sort();
      };
      expect(await race({ name: 'Оля', piece: 'mug' }, { name: 'Іван', piece: 'mug' })).toEqual([1, 'piece_taken']);
      expect(await race({ name: 'Леся', piece: 'corn' }, { name: 'ЛЕСЯ', piece: 'melon' })).toEqual([2, 'name_taken']);
      const last = ['corn', 'melon'].map((piece, i) => ({ name: `Гість ${i}`, piece }));
      // The piece of one of them is taken already, and the last seat may be gone before it is asked about.
      expect((await race(...last)).filter((answer) => answer === 3)).toHaveLength(1);
      expect(await race({ name: 'Ще один', piece: 'mug' })).toEqual(['full']);
    });

    it('gathers two people and plays their short game to its end, killed twice on the way (AC-23, AC-51)', async () => {
      const { gameId, playerToken } = await newGame({ mode: 'short', friends: true });
      await hello(gameId, playerToken, null);
      const { status, body } = await sit(gameId);
      expect([status, body.seat]).toEqual([201, 1]);
      await restart();

      // The same table, with nobody at it yet.
      const tokens = [playerToken, body.playerToken as string];
      const come = (after: number | null, histories: ServerMessage[][]) =>
        Promise.all(tokens.map((token, i) => hello(gameId, token, after, histories[i])));
      const histories: ServerMessage[][] = [[], []];
      let people = await come(null, histories);
      const all = [{ name: PERSON.name, piece: PERSON.piece, online: true }, { ...FRIEND, online: true }, null, null];
      await vi.waitFor(() => {
        for (const each of people) expect(each.received.at(-1)).toMatchObject({ type: 'gathering', seats: all });
      });
      people[1]?.send({ type: 'start' });
      await people[1]?.until(() => people[1]?.received.at(-1)?.type === 'refused');
      people[0]?.send({ type: 'start' });
      for (const each of people) await each.until(() => each.received.at(-1)?.type === 'table');
      expect(people.map((each) => view(each.received).seat)).toEqual([0, 1]);
      expect(Object.keys(view(histories[0] ?? []).state.deeds)).toHaveLength(8);

      const before = await play(people, (state) => state.round > 5);
      expect(before.status).toBe('active');
      await restart();
      people = await come(view(histories[0] ?? []).version, histories);
      const end = await play(people);
      expect(end).toMatchObject({ status: 'finished', mode: 'short' });
      const last = await hello(gameId, null, null);
      for (const history of histories) expect(view(history).state).toEqual(view(last.received).state);
      expect(batches(histories[1] ?? [])).toEqual(batches(histories[0] ?? []));
      expect(await sit(gameId, { name: 'Іван', piece: 'corn' })).toMatchObject({
        body: { error: { code: 'started' } },
      });
      for (const client of [...people, last]) client.socket.close();
    });

    it('applies one of two actions sent at once, and both sockets hear it (AC-22, AC-50)', async () => {
      const { gameId, playerToken } = await newGame();
      const one = await hello(gameId, playerToken, null);
      const two = await hello(gameId, playerToken, null);
      const act = { type: 'act', version: 0, action: { type: 'roll' } };
      one.send(act);
      two.send(act);
      const refusals = () =>
        [one, two].flatMap((each) => each.received.filter((message) => message.type === 'refused'));
      await vi.waitFor(() => {
        expect(refusals()).toHaveLength(1);
        expect([batches(one.received).length, batches(two.received).length]).toEqual([1, 1]);
      });
      expect(refusals()).toEqual([{ type: 'refused', code: 'conflict', message: expect.any(String) }]);
      expect(batches(one.received)).toHaveLength(1);
      expect(batches(two.received)).toEqual(batches(one.received));
      one.socket.close();
      two.socket.close();
    });
  });
}

// The room is out of memory when its alarm rings.
export function asleepTest(name: string, start: Start) {
  it.concurrent(`${name} counts a game whose report was lost and that nobody opens again (AC-38)`, async () => {
    const data = mkdtempSync(join(tmpdir(), 'asleep-'));
    const running = await start(data);
    try {
      const { gameId, playerToken } = await createIn(running);
      const mine = await helloTo(addressOf(running, gameId), playerToken, null);
      mine.send({ type: 'act', version: 0, action: { type: 'roll' } });
      await mine.until(() => batches(mine.received).length > 0);
      mine.socket.close();
      await once(mine.socket, 'close');
      const started = async () => (await metricsOf(running))[games('long', 'no', 'started')];
      expect(await started()).toBe(0);
      await vi.waitFor(async () => expect(await started()).toBe(1), { timeout: ASLEEP * 2000, interval: 200 });
    } finally {
      await running.kill();
      rmSync(data, { recursive: true, force: true });
    }
  }, 60_000);
}

// The alarm of a shell, with the times of short.ts.
export function alarmSuite(name: string, start: Start) {
  describe(`the alarm of ${name}`, { timeout: 60_000 }, () => {
    let data: string;
    let running: Running;

    beforeAll(async () => {
      data = mkdtempSync(join(tmpdir(), 'alarm-'));
      running = await start(data);
    }, 60_000);

    afterAll(async () => {
      await running?.kill();
      rmSync(data, { recursive: true, force: true });
    });

    // A game of two people, begun by the first while the second is not there. Its socket is still open.
    async function begun() {
      const { gameId, playerToken } = await createIn(running, { friends: true });
      const { body } = await sitAt(running, gameId);
      const one = await helloTo(addressOf(running, gameId), playerToken, null);
      one.send({ type: 'start' });
      await one.until(() => tables(one).length > 0);
      return { gameId, one, token: (body as SeatTaken).playerToken };
    }
    const tables = (client: Client) => client.received.filter((message) => message.type === 'table');
    const waited = { seat: 0, leftMs: expect.any(Number) };

    // The stand-in has rolled for seat 0, and seat 1 decides without a deadline.
    async function played(client: Client) {
      await client.until(() => tables(client).at(-1)?.seats[0]?.away === true);
      expect(batches(client.received)).toHaveLength(1);
      expect(batches(client.received)[0]?.events[0]).toMatchObject({ type: 'rolled', seat: 0 });
      expect(tables(client).at(-1)?.deadline).toBeNull();
    }

    // Two reports are lost, the server is killed, two more are lost, and nobody opens the game again.
    it('counts a game once when its report was lost with the server (AC-38)', async () => {
      const { gameId, playerToken } = await createIn(running);
      const mine = await helloTo(addressOf(running, gameId), playerToken, null);
      mine.send({ type: 'act', version: 0, action: { type: 'roll' } });
      await mine.until(() => batches(mine.received).length > 0);
      expect((await metricsOf(running))[games('long', 'no', 'started')]).toBe(0);
      await running.kill();
      running = await start(data);
      const started = async () => (await metricsOf(running))[games('long', 'no', 'started')];
      expect(await started()).toBe(0);
      await vi.waitFor(async () => expect(await started()).toBe(1), { timeout: 15_000, interval: 200 });
      await setTimeout(SHORT.report * 1500);
      expect(await started()).toBe(1);
    });

    it('rings when the time is up (AC-52)', async () => {
      const { gameId, one, token } = await begun();
      expect(tables(one).at(-1)?.deadline).toBeNull();
      const began = Date.now();
      const two = await helloTo(addressOf(running, gameId), token, null);
      expect(tables(two).at(-1)?.deadline).toEqual(waited);
      await played(two);
      expect(Date.now() - began).toBeGreaterThan(SHORT.decision * 1000 - 100);
      await one.until(() => tables(one).at(-1)?.seats[0]?.away === true);
      expect(batches(one.received)).toEqual(batches(two.received));
      one.socket.close();
      two.socket.close();
    });

    it('rings after a restart with a deadline that has passed, for whoever is there (AC-52, AC-53)', async () => {
      const { gameId, token } = await begun();
      const before = await helloTo(addressOf(running, gameId), token, null);
      expect(tables(before).at(-1)?.deadline).toEqual(waited);
      await running.kill();
      expect(batches(before.received)).toEqual([]);
      await setTimeout(SHORT.decision * 1000);
      running = await start(data);

      // Nothing was played while nobody was there; now seat 1 waits for seat 0 the whole time.
      const began = Date.now();
      const two = await helloTo(addressOf(running, gameId), token, null);
      expect(view(two.received).version).toBe(0);
      expect(tables(two).at(-1)).toMatchObject({ seats: { 0: { online: false, away: false } }, deadline: waited });
      await played(two);
      expect(Date.now() - began).toBeGreaterThan(SHORT.decision * 1000 - 100);
      two.socket.close();
    });
  });
}
