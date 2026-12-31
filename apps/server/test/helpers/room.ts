// A Room with a database in memory, fake sockets and a fake clock.
import { DatabaseSync } from 'node:sqlite';
import type { NewGame, ServerMessage } from '@game/protocol';
import { actor, type GameState, RULES_VERSION } from '@game/rules';
import { type Chances, chances } from '../../src/room/chance.js';
import { hashToken, incoming, newToken } from '../../src/room/incoming.js';
import type { Attachment, Socket } from '../../src/room/ports.js';
import { Room } from '../../src/room/room.js';
import { nodeSql } from '../../src/shell/sqlite.js';
import { choose, view } from './client.js';

export interface TestSocket extends Socket {
  received: ServerMessage[];
  closedWith: number | null;
}

function testSocket(): TestSocket {
  let attached: Attachment | null = null;
  const socket: TestSocket = {
    received: [],
    closedWith: null,
    send(text) {
      if (socket.closedWith === null) socket.received.push(JSON.parse(text) as ServerMessage);
    },
    close(code) {
      socket.closedWith = code;
    },
    attachment: () => attached,
    // A copy, as the platform keeps one.
    attach(value) {
      attached = structuredClone(value);
    },
  };
  return socket;
}

export const PERSON = { mode: 'long', name: 'Магнат', piece: 'varenyk', friends: false } as const satisfies NewGame;
export const GAME_ID = '11111111-2222-4333-8444-555555555555';

// `rebuild`: every message meets a room that has just woken up and remembers nothing.
export function makeTestRoom({
  rebuild = false,
  source = chances('test'),
}: {
  rebuild?: boolean;
  source?: Chances;
} = {}) {
  const db = new DatabaseSync(':memory:');
  const clock = { time: Date.UTC(2027, 0, 1), now: () => clock.time };
  const alarms: (number | null)[] = [];
  const sockets: TestSocket[] = [];
  const build = () =>
    new Room({
      sql: nodeSql(db),
      clock,
      alarm: { set: (at) => void alarms.push(at) },
      sockets: { open: () => sockets.filter((socket) => socket.closedWith === null) },
      chances: source,
    });
  let built = build();

  const t = {
    db,
    alarms,
    get room() {
      if (rebuild) built = build();
      return built;
    },
    stored: () => db.prepare('SELECT version, status, state FROM room').get() as Record<string, unknown>,
    state: () => JSON.parse(t.stored().state as string) as GameState,
    connect() {
      const socket = testSocket();
      sockets.push(socket);
      t.room.connected(socket);
      return socket;
    },
    // As a shell does: what must be waited for, then the room, which may have slept meanwhile.
    async say(socket: TestSocket, message: unknown) {
      const read = await incoming(typeof message === 'string' ? message : JSON.stringify(message));
      t.room.message(socket, read);
    },
    async hello(token: string | null = null, after: number | null = null) {
      const socket = t.connect();
      await t.say(socket, { type: 'hello', token, after, rules: RULES_VERSION });
      return socket;
    },
    drop(socket: TestSocket) {
      socket.closedWith = 1000;
      t.room.closed(socket);
    },
    async create(game: Partial<NewGame> = {}) {
      const playerToken = newToken();
      const tokenHash = await hashToken(playerToken);
      const seat = t.room.create(GAME_ID, { ...PERSON, ...game }, tokenHash);
      if (seat === null) throw new Error('not created');
      return { seat, playerToken };
    },
    // Every person acts from their own socket until the game ends or `stop` says so.
    async play(people: TestSocket[], stop: (state: GameState) => boolean = () => false) {
      for (;;) {
        const { state, version } = view((people[0] as TestSocket).received);
        if (state.status !== 'active' || stop(state)) return;
        const socket = people.find((each) => view(each.received).seat === actor(state)) as TestSocket;
        await t.say(socket, { type: 'act', version, action: choose(state) });
        if (view(socket.received).version === version) throw new Error('the action was refused');
      }
    },
  };
  return t;
}
