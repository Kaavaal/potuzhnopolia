// The game of one room: all the logic of a game on the server (docs/protocol.md, docs/architecture.md section 5).
// Every method does its awaits first, then runs from the first read to the last write and send without one (ADR-0002).
import { type ClientMessage, type NewGame, parseClientMessage, type ServerMessage } from '@game/protocol';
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

type Hello = Extract<ClientMessage, { type: 'hello' }>;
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

  // null: not built yet. Gathering is task 6.1, the gift of a short game is slice 5.
  async create(gameId: string, { mode, name, piece, friends }: NewGame) {
    if (friends || mode !== 'long') return null;
    const playerToken = newToken();
    this.begin(gameId, mode, [{ seat: HOST_SEAT, name, piece, tokenHash: await sha256(playerToken) }]);
    return { seat: HOST_SEAT, playerToken };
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

  // A promise only for `hello`, which has to hash the token.
  message(socket: Socket, data: unknown): void | Promise<void> {
    const message = typeof data === 'string' ? parseClientMessage(data) : null;
    if (!message) return refuse(socket, 'invalid', 'not a message of the protocol');
    if (message.type === 'hello') return this.hello(socket, message);
    const who = socket.attachment();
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

  private async hello(socket: Socket, { token, after, rules }: Hello) {
    if (rules !== RULES_VERSION) return outdate(socket);
    const hash = token === null ? null : await sha256(token);
    // The answer is one picture of the game: no batch can slip past it.
    if (socket.attachment()) return refuse(socket, 'invalid', 'hello comes once');
    const game = this.store.read();
    if (!game?.state) return;
    const seat = hash === null ? null : this.seatFor(hash);
    const came = seat !== null && !online(this.ports.sockets.open()).has(seat);
    socket.attach({ seat, rules });
    if (token !== null && seat === null) refuse(socket, 'unauthorized', 'no seat has this token');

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

  // No `await` in here: a second action reads the new version and is refused (ADR-0002).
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

function send(socket: Socket, message: ServerMessage) {
  socket.send(JSON.stringify(message));
}

// To every socket whose `hello` has been answered.
function broadcast(sockets: Socket[], message: ServerMessage) {
  const text = JSON.stringify(message);
  for (const socket of sockets) if (socket.attachment()) socket.send(text);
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

// 32 random bytes, base64url (ADR-0004).
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// In the same time wherever the two differ.
function equal(a: string, b: string) {
  let differs = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) differs |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differs === 0;
}
