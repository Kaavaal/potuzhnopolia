// The game of one room: all the logic of a game on the server (docs/protocol.md, docs/architecture.md section 5).
// Every method is one synchronous call, from the first read to the last write and send (ADR-0002, test/sources.test.ts).
import {
  type ClientMessage,
  type NewGame,
  type Person,
  type SeatRefusal,
  type ServerMessage,
  sameName,
} from '@game/protocol';
import {
  actor,
  apply,
  createGame,
  drawDeal,
  type GameEvent,
  IllegalAction,
  type Mode,
  RULES_VERSION,
  runBots,
  type SeatId,
  type Step,
} from '@game/rules';
import type { ChanceSource, Chances } from './chance.js';
import { botTurns, deadline, SECONDS, type Seconds, standIns } from './deadline.js';
import type { Incoming } from './incoming.js';
import type { Alarm, Clock, Report, Socket, Sockets, Sql } from './ports.js';
import { freeSeat, HOST_SEAT, SEATS, seatTable } from './seating.js';
import { type Gathering, type NewSeat, type Playing, Store } from './store.js';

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
    const until = this.rings(this.store.deadline());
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

  // What the shell is to tell the counter after a call, until `counted` says that it arrived. A game waits for neither.
  owed(): Report | null {
    return this.store.owed();
  }

  counted(report: Report) {
    this.store.counted(report);
  }

  // The one alarm serves the deadline and a report the counter does not have: it rings for whichever is first.
  private rings(until: number | null): number | null {
    if (!this.store.owed()) return until;
    const again = this.ports.clock.now() + (this.ports.seconds ?? SECONDS).report * 1000;
    return until === null ? again : Math.min(until, again);
  }

  // The seat of the host, who holds this token. With friends the table gathers, else the game begins.
  create(gameId: string, { mode, name, piece, friends }: NewGame, tokenHash: string): SeatId {
    const host = { seat: HOST_SEAT, name, piece, tokenHash };
    if (friends) this.store.create(gameId, mode, [host], null, this.ports.clock.now());
    else this.begin(gameId, mode, [host]);
    return HOST_SEAT;
  }

  // A game for these people, the first of them the host.
  begin(gameId: string, mode: Mode, people: NewSeat[]) {
    this.store.create(gameId, mode, people, this.first(mode, people), this.ports.clock.now());
  }

  // The first state, with bots in the free seats, and what they do before the first person decides.
  private first(mode: Mode, people: Gathering['people']): Step {
    const chance = this.ports.chances(0);
    const seats = seatTable(people, chance.random);
    const deal = mode === 'short' && SHORT_GAME_GIFT ? drawDeal(chance.random) : null;
    const state = createGame({ mode, deal, seats });
    // A bot moves at once when it sits in seat 0.
    return runBots(state, chance.next, []);
  }

  // The seat of a friend, who holds this token, or why there is none.
  takeSeat({ name, piece }: Person, tokenHash: string): SeatId | SeatRefusal {
    const table = this.store.gathering();
    if (!table) return this.exists() ? 'started' : 'not_found';
    const seat = freeSeat(table.people);
    if (seat === undefined) return 'full';
    if (table.people.some((other) => sameName(other.name, name))) return 'name_taken';
    if (table.people.some((other) => other.piece === piece)) return 'piece_taken';
    this.store.sit({ seat, name, piece, tokenHash });
    const to = this.ports.sockets.open();
    this.gathers(to, onlineOf(to));
    return seat;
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
    if (message.type === 'start' && this.start(who.seat)) return;
    // Only the host of a gathering table starts, and only a seat that is away comes back.
    if (message.type === 'back' && this.back(who.seat)) return;
    refuse(socket, 'conflict', 'there is nothing to do now');
  }

  closed(socket: Socket) {
    const seat = socket.attachment()?.seat ?? null;
    if (seat === null) return;
    const others = this.ports.sockets.open().filter((other) => other !== socket);
    const online = onlineOf(others);
    if (online.has(seat)) return;
    const game = this.playing();
    if (!game) return this.gathers(others, online);
    this.go(game, { away: game.away, was: new Set([...online, seat]), online, to: others });
  }

  // The time is up: the stand-in decides for the actor. It may ring twice, late, a moment too early, or for a report,
  // which the shell sends after every call.
  alarm() {
    const game = this.playing();
    if (!game) return;
    if (game.deadline === null || this.ports.clock.now() < game.deadline) {
      const until = this.rings(game.deadline);
      if (until !== null) this.ports.alarm.set(until);
      return;
    }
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
    if (!found && !this.store.gathering()) return;
    const seat = tokenHash === null ? null : this.seatFor(tokenHash);
    // Before this socket hears anything: it is answered with what its coming back has changed.
    const game = found && seat !== null ? this.cameBack(found, seat) : found;
    const was = onlineOf(this.ports.sockets.open());
    socket.attach({ seat, rules });
    if (tokenHash !== null && seat === null) refuse(socket, 'unauthorized', 'no seat has this token');
    const to = this.ports.sockets.open();
    // The others hear only of a person who was not here.
    if (!game) return this.gathers(seat === null || was.has(seat) ? [socket] : to, onlineOf(to));

    if (after !== null && this.store.endsBatch(after)) {
      let from = after;
      for (const batch of this.store.batchesAfter(after)) {
        send(socket, { type: 'events', from, version: batch.version, events: batch.events });
        from = batch.version;
      }
    } else {
      send(socket, snapshot(game, this.store.recent(RECENT_EVENTS), seat));
    }
    send(socket, table(game, onlineOf(to), this.ports.clock.now()));
  }

  // Tells who sits at a table that has not started.
  private gathers(to: Socket[], online: Set<SeatId>) {
    const found = this.store.gathering();
    if (found) tell(to, (seat) => gathering(found, online, seat));
  }

  // false: this is not the host of a gathering table.
  private start(seat: SeatId) {
    const found = this.store.gathering();
    if (found?.host !== seat) return false;
    const first = this.first(found.mode, found.people);
    const { state, events } = first;
    const to = this.ports.sockets.open();
    const online = onlineOf(to);
    const now = this.ports.clock.now();
    const turns = botTurns(state, events);
    const until = deadline(state, { online, away: [] }, { now, turns, running: null }, this.ports.seconds);
    this.store.start(first, until, now);
    if (until !== null) this.ports.alarm.set(until);

    const game: Playing = { host: found.host, version: events.length, state, away: [], deadline: until };
    tell(to, (yourSeat) => snapshot(game, events.slice(-RECENT_EVENTS), yourSeat));
    broadcast(to, table(game, online, now));
    return true;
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
    this.store.save(game, next, events, now, step.events.length > 0);
    const until = this.rings(next.deadline);
    if (until !== next.deadline || next.deadline !== game.deadline) this.ports.alarm.set(until);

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

// The same, each with what its own seat is to hear.
function tell(sockets: Socket[], message: (seat: SeatId | null) => ServerMessage) {
  for (const socket of sockets) {
    const who = socket.attachment();
    if (who) send(socket, message(who.seat));
  }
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

function snapshot({ host, version, state }: Playing, recent: GameEvent[], yourSeat: SeatId | null): ServerMessage {
  return { type: 'snapshot', yourSeat, host, version, state, recent };
}

function gathering({ host, mode, people }: Gathering, online: Set<SeatId>, yourSeat: SeatId | null): ServerMessage {
  const seats = SEATS.map((seat) => {
    const person = people.find((each) => each.seat === seat);
    return person ? { name: person.name, piece: person.piece, online: online.has(seat) } : null;
  });
  return { type: 'gathering', yourSeat, host, mode, seats };
}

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
