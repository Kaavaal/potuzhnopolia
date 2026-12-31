// A Room with a database in memory, fake sockets and a fake clock.
import { DatabaseSync } from 'node:sqlite';
import type { NewGame, ServerMessage } from '@game/protocol';
import { actor, type Die, type GameState, type Piece, RULES_VERSION, type SeatId } from '@game/rules';
import { type Chances, chances } from '../../src/room/chance.js';
import { hashToken, incoming, newToken } from '../../src/room/incoming.js';
import type { Attachment, Report, Socket } from '../../src/room/ports.js';
import { Room } from '../../src/room/room.js';
import type { NewSeat } from '../../src/room/store.js';
import { nodeSql } from '../../src/shell/sqlite.js';
import { Counter } from '../../src/stats/counter.js';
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

// The people of a game, with the tokens they come with.
export function peopleAt(seats: readonly SeatId[], tokens: readonly string[]): Promise<NewSeat[]> {
  const pieces = ['varenyk', 'melon', 'mug'] as const;
  return Promise.all(
    seats.map(async (seat, i) => {
      const tokenHash = await hashToken(tokens[i] as string);
      return { seat, name: `Особа ${i}`, piece: pieces[i] ?? 'corn', tokenHash };
    }),
  );
}

// Seeded chance, but the next decision after `rig` rolls these dice.
export function rigged(thrown: [Die, Die]) {
  let dice: [Die, Die] | null = null;
  const source: Chances = (version) => {
    const seeded = chances('test')(version);
    return {
      random: seeded.random,
      next() {
        const next = seeded.next();
        const rolled = dice ? { ...next, dice } : next;
        dice = null;
        return rolled;
      },
    };
  };
  const rig = () => {
    dice = thrown;
  };
  return { source, rig };
}

// `rebuild`: every message meets a room that has just woken up and remembers nothing.
export function makeTestRoom({
  rebuild = false,
  source = chances('test'),
  db = new DatabaseSync(':memory:'),
}: {
  rebuild?: boolean;
  source?: Chances;
  db?: DatabaseSync;
} = {}) {
  const counter = new Counter(nodeSql(new DatabaseSync(':memory:')));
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

  // As a shell does after every call.
  const report = () => {
    const owed = t.crashes ? null : built.owed();
    if (!owed) return;
    try {
      t.count(owed);
      built.counted(owed);
    } catch {
      // Owed still.
    }
  };

  const t = {
    db,
    counter,
    count: (owed: Report) => counter.add(owed),
    crashes: false, // the process ends after a call, before its report
    clock,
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
      report();
    },
    async hello(token: string | null = null, after: number | null = null) {
      const socket = t.connect();
      await t.say(socket, { type: 'hello', token, after, rules: RULES_VERSION });
      return socket;
    },
    drop(socket: TestSocket) {
      socket.closedWith = 1000;
      t.room.closed(socket);
      report();
    },
    // The process ends: the sockets are gone and the room has not heard of it.
    restart() {
      for (const socket of sockets) socket.closedWith ??= 1006;
      built = build();
    },
    // Time goes by, and the alarm rings when it is due.
    pass(ms: number) {
      const end = clock.time + ms;
      for (let at = alarms.at(-1) ?? null; at !== null && at <= end; at = alarms.at(-1) ?? null) {
        clock.time = Math.max(clock.time, at);
        alarms.push(null);
        t.room.alarm();
        report();
        if (alarms.at(-1) === at) throw new Error('the alarm has changed nothing');
      }
      clock.time = end;
    },
    async create(game: Partial<NewGame> = {}) {
      const playerToken = newToken();
      const tokenHash = await hashToken(playerToken);
      const seat = t.room.create(GAME_ID, { ...PERSON, ...game }, tokenHash);
      return { seat, playerToken };
    },
    // A friend sits down.
    async sit(name: string, piece: Piece) {
      const playerToken = newToken();
      const seat = t.room.takeSeat({ name, piece }, await hashToken(playerToken));
      return { seat, playerToken };
    },
    // Every person acts from their own socket until the game ends or `stop` says so. Who has none is waited for.
    async play(people: TestSocket[], stop: (state: GameState) => boolean = () => false) {
      for (;;) {
        const { state, version } = view((people[0] as TestSocket).received);
        if (state.status !== 'active' || stop(state)) return;
        const socket = people.find((each) => view(each.received).seat === actor(state));
        if (!socket) {
          t.pass(70_000);
          if (t.stored().version === version) throw new Error('nobody decides');
          continue;
        }
        await t.say(socket, { type: 'act', version, action: choose(state) });
        if (view(socket.received).version === version) throw new Error('the action was refused');
      }
    },
  };
  return t;
}
