// The game of one room: all the logic of a game on the server (docs/protocol.md, docs/architecture.md section 5).
// Every method is one synchronous call, from the first read to the last write and send (ADR-0002, test/sources.test.ts).
import type { ClientMessage, NewGame, ServerMessage } from '@game/protocol';
import {
  apply,
  createGame,
  type GameState,
  IllegalAction,
  type Mode,
  RULES_VERSION,
  runBots,
  type SeatId,
} from '@game/rules';
import type { Chances } from './chance.js';
import type { Incoming } from './incoming.js';
import type { Alarm, Clock, Socket, Sockets, Sql } from './ports.js';
import { HOST_SEAT, seatTable } from './seating.js';
import { type NewSeat, Store } from './store.js';

const RECENT_EVENTS = 40;
const SOCKET_LIMIT = 20;
const TRY_AGAIN_LATER = 1013;
const CLOSE_NORMAL = 1000;

export interface Ports {
  sql: Sql;
  clock: Clock;
  alarm: Alarm; // set from the deadline of task 6.2
  sockets: Sockets;
  chances: Chances;
}

type Hello = Extract<Incoming, { type: 'hello' }>;
type Act = Extract<ClientMessage, { type: 'act' }>;
type Refusal = Extract<ServerMessage, { type: 'refused' }>['code'];

export class Room {
  private readonly ports: Ports;
  private readonly store: Store;

  constructor(ports: Ports) {
    this.ports = ports;
    this.store = new Store(ports.sql);
    // A new instance has no timer: after a restart of the spare, or when the platform gave up retrying an alarm.
    const deadline = this.store.deadline();
    if (deadline !== null) ports.alarm.set(deadline);
    // A socket can sleep through a publication, and its page does not say `hello` again.
    for (const socket of ports.sockets.open()) {
      const rules = socket.attachment()?.rules;
      if (rules !== undefined && rules !== RULES_VERSION) outdate(socket);
    }
  }

  exists() {
    return this.store.read() !== null;
  }

  // Throws when the database cannot be read.
  health() {
    this.ports.sql.run('SELECT name FROM sqlite_master');
  }

  // The seat of the host, who holds this token. null: not built yet, gathering is task 6.1 and the gift of a short game
  // is slice 5.
  create(gameId: string, { mode, name, piece, friends }: NewGame, tokenHash: string): SeatId | null {
    if (friends || mode !== 'long') return null;
    this.begin(gameId, mode, [{ seat: HOST_SEAT, name, piece, tokenHash }]);
    return HOST_SEAT;
  }

  // A game for these people, the first of them the host. Bots take the other seats.
  begin(gameId: string, mode: Mode, people: NewSeat[]) {
    const chance = this.ports.chances(0);
    const state = createGame({ mode, deal: null, seats: seatTable(people, chance.random) });
    // A bot moves at once when it sits in seat 0.
    const first = runBots(state, chance.next, []);
    this.store.create(gameId, mode, people, first.state, first.events, this.ports.clock.now());
  }

  // Every game has started until tables gather (task 6.1), so there is never a seat to take.
  takeSeat(): 'not_found' | 'started' {
    return this.exists() ? 'started' : 'not_found';
  }

  // The shell has accepted this socket.
  connected(socket: Socket) {
    const all = this.ports.sockets.open();
    if (all.length <= SOCKET_LIMIT) return;
    const silent = all.find((other) => other !== socket && !other.attachment());
    (silent ?? socket).close(TRY_AGAIN_LATER);
  }

  // null: the text was not a message of the protocol.
  message(socket: Socket, message: Incoming | null) {
    const who = socket.attachment();
    if (who && who.rules !== RULES_VERSION) return;
    if (!message) return refuse(socket, 'invalid', 'not a message of the protocol');
    if (message.type === 'hello') return this.hello(socket, message);
    // Nothing is said to a socket before its `hello` is answered.
    if (!who) return;
    if (who.seat === null) return refuse(socket, 'unauthorized', 'a viewer only watches');
    if (message.type === 'act') return this.act(socket, who.seat, message);
    // `start` waits for gathering (task 6.1), `back` for a seat that is away (task 6.2).
    refuse(socket, 'conflict', 'there is nothing to do now');
  }

  closed(socket: Socket) {
    const seat = socket.attachment()?.seat ?? null;
    if (seat === null) return;
    const others = this.ports.sockets.open().filter((other) => other !== socket);
    const state = this.store.read()?.state;
    if (state && !online(others).has(seat)) broadcast(others, table(state, others));
  }

  // The deadline of a decision is task 6.2.
  alarm() {}

  private hello(socket: Socket, { tokenHash, after, rules }: Hello) {
    if (rules !== RULES_VERSION) return outdate(socket);
    if (socket.attachment()) return refuse(socket, 'invalid', 'hello comes once');
    const game = this.store.read();
    if (!game?.state) return;
    const seat = tokenHash === null ? null : this.seatFor(tokenHash);
    const came = seat !== null && !online(this.ports.sockets.open()).has(seat);
    socket.attach({ seat, rules });
    if (tokenHash !== null && seat === null) refuse(socket, 'unauthorized', 'no seat has this token');

    const { host, version, state } = game;
    if (after !== null && this.store.endsBatch(after)) {
      let from = after;
      for (const batch of this.store.batchesAfter(after)) {
        send(socket, { type: 'events', from, version: batch.version, events: batch.events });
        from = batch.version;
      }
    } else {
      const recent = this.store.recent(RECENT_EVENTS);
      send(socket, { type: 'snapshot', yourSeat: seat, host, version, state, recent });
    }
    const all = this.ports.sockets.open();
    if (came) broadcast(all, table(state, all));
    else send(socket, table(state, all));
  }

  private seatFor(hash: string): SeatId | null {
    return this.store.tokenHashes().find((row) => equal(row.token_hash, hash))?.seat ?? null;
  }

  // A second action at the same version reads the new one and is refused (ADR-0002).
  private act(socket: Socket, seat: SeatId, { version, action }: Act) {
    const game = this.store.read();
    if (!game?.state || version !== game.version) return refuse(socket, 'conflict', 'the game has moved on');
    const chance = this.ports.chances(version);
    let step: ReturnType<typeof apply>;
    try {
      step = apply(game.state, seat, action, chance.next());
    } catch (error) {
      if (error instanceof IllegalAction) return refuse(socket, 'conflict', error.message);
      throw error;
    }
    // Nobody is away until there is a deadline (task 6.2).
    const rest = runBots(step.state, chance.next, []);
    const events = [...step.events, ...rest.events];
    this.store.commit(version + events.length, rest.state, events, this.ports.clock.now());
    broadcast(this.ports.sockets.open(), { type: 'events', from: version, version: version + events.length, events });
  }
}

// A closing socket may still be listed and refuse to take it: that must not keep the others waiting.
function post(socket: Socket, text: string) {
  try {
    socket.send(text);
  } catch (error) {
    console.error(error);
  }
}

function send(socket: Socket, message: ServerMessage) {
  post(socket, JSON.stringify(message));
}

// To every socket whose `hello` has been answered.
function broadcast(sockets: Socket[], message: ServerMessage) {
  const text = JSON.stringify(message);
  for (const socket of sockets) if (socket.attachment()) post(socket, text);
}

function refuse(socket: Socket, code: Refusal, message: string) {
  send(socket, { type: 'refused', code, message });
}

// The page is older or newer than the room: it reloads.
function outdate(socket: Socket) {
  refuse(socket, 'outdated', 'reload the page');
  socket.close(CLOSE_NORMAL);
}

const online = (sockets: Socket[]) => new Set(sockets.map((socket) => socket.attachment()?.seat));

function table(state: GameState, sockets: Socket[]): ServerMessage {
  const here = online(sockets);
  const seats = state.seats.map((seat) => ({ online: seat.kind === 'bot' || here.has(seat.id), away: false }));
  return { type: 'table', seats, deadline: null };
}

// In the same time wherever the two differ.
function equal(a: string, b: string) {
  let differs = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) differs |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differs === 0;
}
