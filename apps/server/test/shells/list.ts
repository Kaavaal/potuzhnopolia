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
import { type GameState, RULES_VERSION } from '@game/rules';
import { Ajv } from 'ajv';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { parse } from 'yaml';
import type { NewSeat } from '../../src/room/store.js';
import { batches, choose, view } from '../helpers/client.js';
import { PERSON, peopleAt } from '../helpers/room.js';
import { SHORT } from './short.js';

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
  // Every answer to a hello ends with the table.
  await client.until(() => client.received.slice(before).some((message) => message.type === 'table'));
  return client;
}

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

    async function call(method: 'get' | 'post', path: string, route: string, body?: unknown) {
      const response = await fetch(running.url + route, {
        method: method.toUpperCase(),
        body: body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body),
      });
      const text = await response.text();
      inContract(method, path, response.status, response.headers.get('content-type') ?? '', text);
      return { status: response.status, body: text && JSON.parse(text.startsWith('{') ? text : 'null') };
    }

    async function newGame(change: Partial<NewGame> = {}) {
      const { status, body } = await call('post', '/api/games', '/api/games', { ...PERSON, ...change });
      expect(status).toBe(201);
      return body as SeatTaken;
    }

    const connect = (gameId: string) => connectTo(address(gameId));
    const hello = (gameId: string, ...said: Said) => helloTo(address(gameId), ...said);

    async function play(client: Client, stop: (state: GameState) => boolean) {
      for (;;) {
        const { state, version } = view(client.received);
        if (state.status !== 'active' || stop(state)) return state;
        client.send({ type: 'act', version, action: choose(state) });
        await client.until(() => view(client.received).version > version);
      }
    }

    it('answers as the contract says', async () => {
      expect((await call('get', '/health', '/health')).status).toBe(200);
      expect((await call('get', '/metrics', '/metrics')).status).toBe(200);
      for (const body of [
        '{',
        { ...PERSON, mode: 'endless' },
        { ...PERSON, name: ' ' },
        { ...PERSON, friends: true },
      ]) {
        expect((await call('post', '/api/games', '/api/games', body)).status).toBe(400);
      }
      const { gameId } = await newGame();
      const seats = '/api/games/{gameId}/seats';
      const person = { name: 'Оля', piece: 'mug' };
      const unknown = '00000000-0000-4000-8000-000000000000';
      expect((await call('post', seats, `/api/games/${gameId}/seats`, person)).status).toBe(409);
      expect((await call('post', seats, `/api/games/${gameId}/seats`, {})).status).toBe(400);
      expect((await call('post', seats, `/api/games/${unknown}/seats`, person)).status).toBe(404);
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
        const { gameId, playerToken } = await newGame({ mode });
        const history: ServerMessage[] = [];
        let mine = await hello(gameId, playerToken, null, history);
        const lagging = await hello(gameId, null, null);
        await play(mine, (state) => state.round > early);
        await lagging.until(() => view(lagging.received).version === view(history).version);
        const seen = view(lagging.received).version;
        lagging.socket.close();
        const before = await play(mine, (state) => state.round > later);
        expect(before.status).toBe('active');
        const { version } = view(history);

        const killed = running.url;
        await running.kill();
        await expect(fetch(`${killed}/health`)).rejects.toThrow();
        running = await start(data);

        // Without a version: the state as it was. With one: exactly the batches after it.
        const fresh = await hello(gameId, playerToken, null);
        expect(view(fresh.received)).toEqual({ state: before, version, seat: 0 });
        const missed = await hello(gameId, null, seen);
        const sent = batches(history.filter((message) => message.type !== 'events' || message.from >= seen));
        expect(batches(missed.received)).toEqual(sent);
        expect(sent.length).toBeGreaterThan(0);

        mine = await hello(gameId, playerToken, version, history);
        const end = await play(mine, () => false);
        expect(end).toMatchObject({ status: 'finished', mode });
        const last = await hello(gameId, null, null);
        expect(view(last.received).state).toEqual(view(history).state);
        for (const client of [mine, fresh, missed, last]) client.socket.close();
      },
    );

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

// The alarm of a shell, with the times of short.ts. `begin` writes a game of these people into a running server.
export function alarmSuite(
  name: string,
  start: Start,
  begin: (server: Running, data: string, gameId: string, people: NewSeat[]) => Promise<void>,
) {
  describe(`the alarm of ${name}`, { timeout: 60_000 }, () => {
    const tokens = ['a'.repeat(43), 'b'.repeat(43)] as const;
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

    async function newGame() {
      const gameId = crypto.randomUUID();
      await begin(running, data, gameId, await peopleAt([0, 2], tokens));
      return gameId;
    }
    const tables = (client: Client) => client.received.filter((message) => message.type === 'table');
    const waited = { seat: 0, leftMs: expect.any(Number) };

    // The stand-in has rolled for seat 0, and seat 2 decides without a deadline.
    async function played(client: Client) {
      await client.until(() => tables(client).at(-1)?.seats[0]?.away === true);
      expect(batches(client.received)).toHaveLength(1);
      expect(batches(client.received)[0]?.events[0]).toMatchObject({ type: 'rolled', seat: 0 });
      expect(tables(client).at(-1)?.deadline).toBeNull();
    }

    it('rings when the time is up (AC-52)', async () => {
      const gameId = await newGame();
      const one = await helloTo(addressOf(running, gameId), tokens[0], null);
      expect(tables(one).at(-1)?.deadline).toBeNull();
      const began = Date.now();
      const two = await helloTo(addressOf(running, gameId), tokens[1], null);
      expect(tables(two).at(-1)?.deadline).toEqual(waited);
      await played(two);
      expect(Date.now() - began).toBeGreaterThan(SHORT.decision * 1000 - 100);
      await one.until(() => tables(one).at(-1)?.seats[0]?.away === true);
      expect(batches(one.received)).toEqual(batches(two.received));
      one.socket.close();
      two.socket.close();
    });

    it('rings after a restart with a deadline that has passed, for whoever is there (AC-52, AC-53)', async () => {
      const gameId = await newGame();
      await helloTo(addressOf(running, gameId), tokens[0], null);
      const before = await helloTo(addressOf(running, gameId), tokens[1], null);
      expect(tables(before).at(-1)?.deadline).toEqual(waited);
      await running.kill();
      expect(batches(before.received)).toEqual([]);
      await setTimeout(SHORT.decision * 1000);
      running = await start(data);

      // Nothing was played while nobody was there; now seat 2 waits for seat 0 the whole time.
      const began = Date.now();
      const two = await helloTo(addressOf(running, gameId), tokens[1], null);
      expect(view(two.received).version).toBe(0);
      expect(tables(two).at(-1)).toMatchObject({ seats: { 0: { online: false, away: false } }, deadline: waited });
      await played(two);
      expect(Date.now() - began).toBeGreaterThan(SHORT.decision * 1000 - 100);
      two.socket.close();
    });
  });
}
