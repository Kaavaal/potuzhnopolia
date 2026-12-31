// The game of one room: all the logic of a game on the server (docs/protocol.md, docs/architecture.md section 5).
// Every method is one synchronous call, from the first read to the last write and send (ADR-0002, test/sources.test.ts).
import type { ClientMessage, NewGame, ServerMessage } from '@game/protocol';
import {
  actor,
  apply,
  createGame,
  drawDeal,
  IllegalAction,
  type Mode,
  RULES_VERSION,
  runBots,
  type SeatId,
  type Step,
} from '@game/rules';
import type { ChanceSource, Chances } from './chance.js';
import { botTurns, deadline, type Seconds, standIns } from './deadline.js';
import type { Incoming } from './incoming.js';
import type { Alarm, Clock, Socket, Sockets, Sql } from './ports.js';
import { HOST_SEAT, seatTable } from './seating.js';
import { type NewSeat, type Playing, Store } from './store.js';

// The gift of a short game is on (docs/rules.md section 8).
const SHORT_GAME_GIFT = true;
const RECENT_EVENTS = 40;
const SOCKET_LIMIT = 20;
const TRY_AGAIN_LATER = 1013;
const CLOSE_NORMAL = 1000;

export interface Ports {
  sql: Sql;
  clock: Clock;
  alarm: Alarm;
  sockets: Sockets;
  chances: Chances;
  seconds?: Seconds | undefined; // a test waits less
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
    const until = this.store.deadline();
    if (until !== null) ports.alarm.set(until);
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

  // The seat of the host, who holds this token. null: not built yet, gathering is task 6.1.
  create(gameId: string, { mode, name, piece, friends }: NewGame, tokenHash: string): SeatId | null {
    if (friends) return null;
    this.begin(gameId, mode, [{ seat: HOST_SEAT, name, piece, tokenHash }]);
    return HOST_SEAT;
  }

  // A game for these people, the first of them the host. Bots take the other seats.
  begin(gameId: string, mode: Mode, people: NewSeat[]) {
    const chance = this.ports.chances(0);
    const seats = seatTable(people, chance.random);
    const deal = mode === 'short' && SHORT_GAME_GIFT ? drawDeal(chance.random) : null;
    const state = createGame({ mode, deal, seats });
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
    if (message.type === 'back' && this.back(who.seat)) return;
    // `start` waits for gathering (task 6.1), and only a seat that is away comes back.
    refuse(socket, 'conflict', 'there is nothing to do now');
  }

  closed(socket: Socket) {
    const seat = socket.attachment()?.seat ?? null;
    if (seat === null) return;
    const others = this.ports.sockets.open().filter((other) => other !== socket);
    const game = this.playing();
    const online = onlineOf(others);
    if (!game || online.has(seat)) return;
    this.go(game, { away: game.away, was: new Set([...online, seat]), online, to: others });
  }

  // The time is up: the stand-in decides for the actor. It may ring twice, late, or a moment too early.
  alarm() {
    const game = this.playing();
    if (!game || game.deadline === null) return;
    const now = this.ports.clock.now();
    if (now < game.deadline) return this.ports.alarm.set(game.deadline);
    const to = this.ports.sockets.open();
    const online = onlineOf(to);
    // A restart closes every socket without a word. Then nobody is hurried any more, and `go` drops the deadline.
    const due = this.waits(game, online) !== null;
    this.go(game, { away: due ? [...game.away, actor(game.state)] : game.away, was: online, online, to });
  }

  private playing(): Playing | null {
    const game = this.store.read();
    return game?.state ? { ...game, state: game.state } : null;
  }

  private hello(socket: Socket, { tokenHash, after, rules }: Hello) {
    if (rules !== RULES_VERSION) return outdate(socket);
    if (socket.attachment()) return refuse(socket, 'invalid', 'hello comes once');
    const found = this.playing();
    if (!found) return;
    const seat = tokenHash === null ? null : this.seatFor(tokenHash);
    // Before this socket hears anything: it is answered with what its coming back has changed.
    const game = seat === null ? found : this.cameBack(found, seat);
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
    send(socket, table(game, onlineOf(this.ports.sockets.open()), this.ports.clock.now()));
  }

  // false: this seat is not away.
  private back(seat: SeatId) {
    const game = this.playing();
    if (!game?.away.includes(seat)) return false;
    this.cameBack(game, seat);
    return true;
  }

  // The person of this seat is here again. Whoever is still away and was waited for is played at once.
  private cameBack(game: Playing, seat: SeatId): Playing {
    const to = this.ports.sockets.open();
    const was = onlineOf(to);
    const away = game.away.filter((other) => other !== seat);
    return this.go(game, { away, was, online: new Set([...was, seat]), to });
  }

  private seatFor(hash: string): SeatId | null {
    return this.store.tokenHashes().find((row) => equal(row.token_hash, hash))?.seat ?? null;
  }

  // A second action at the same version reads the new one and is refused (ADR-0002).
  private act(socket: Socket, seat: SeatId, { version, action }: Act) {
    const game = this.playing();
    if (!game || version !== game.version) return refuse(socket, 'conflict', 'the game has moved on');
    const chance = this.ports.chances(version);
    let step: Step;
    try {
      step = apply(game.state, seat, action, chance.next());
    } catch (error) {
      if (error instanceof IllegalAction) return refuse(socket, 'conflict', error.message);
      throw error;
    }
    const to = this.ports.sockets.open();
    const online = onlineOf(to);
    const away = game.away.filter((other) => other !== seat);
    this.go(game, { away, was: online, online, to }, step, chance);
  }

  // The deadline of the decision this game stands at, as if it began now.
  private waits(game: Playing, online: Set<SeatId>) {
    const now = this.ports.clock.now();
    return deadline(game.state, { online, away: game.away }, { now, turns: 0, running: null }, this.ports.seconds);
  }

  // The rest of every call that changes something: the decisions of bots and stand-ins, the new deadline, one
  // transaction with the alarm, then the messages. `was` and `online` are the people online before and now.
  private go(
    game: Playing,
    { away, was, online, to }: { away: SeatId[]; was: Set<SeatId>; online: Set<SeatId>; to: Socket[] },
    step: Step = { state: game.state, events: [] },
    chance: ChanceSource = this.ports.chances(game.version),
  ): Playing {
    const rest = runBots(step.state, chance.next, standIns(step.state, { online, away }));
    const { state } = rest;
    const events = [...step.events, ...rest.events];
    const now = this.ports.clock.now();
    // The same decision keeps its deadline, unless a restart has left it behind and nobody was waiting any more.
    const running = events.length === 0 && this.waits(game, was) !== null ? game.deadline : null;
    const turns = botTurns(state, events);
    const next: Playing = {
      host: game.host,
      version: game.version + events.length,
      state,
      // Nobody is played for in a finished game, and it is never written again.
      away: state.status === 'finished' ? [] : away,
      deadline: deadline(state, { online, away }, { now, turns, running }, this.ports.seconds),
    };
    this.store.save(game, next, events, now);
    if (next.deadline !== game.deadline) this.ports.alarm.set(next.deadline);

    if (events.length > 0) broadcast(to, { type: 'events', from: game.version, version: next.version, events });
    const told = table(next, online, now);
    if (JSON.stringify(told) !== JSON.stringify(table(game, was, now))) broadcast(to, told);
    return next;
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

// The people with an open socket.
const onlineOf = (sockets: Socket[]) => new Set(sockets.flatMap((socket) => socket.attachment()?.seat ?? []));

function table({ state, away, deadline: until }: Playing, online: Set<SeatId>, now: number): ServerMessage {
  const seats = state.seats.map(({ id, kind }) => ({
    online: kind === 'bot' || online.has(id),
    away: away.includes(id),
  }));
  return {
    type: 'table',
    seats,
    deadline: until === null ? null : { seat: actor(state), leftMs: Math.max(0, until - now) },
  };
}

// In the same time wherever the two differ.
function equal(a: string, b: string) {
  let differs = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) differs |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differs === 0;
}
