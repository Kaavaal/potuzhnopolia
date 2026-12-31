// The Worker and the Durable Object classes around Room and Counter (ADR-0007). The built page is served by the assets
// of wrangler.
import { DurableObject } from 'cloudflare:workers';
import type { NewGame, Person } from '@game/protocol';
import { failure, handle, type Rooms, socketGame } from '../http.js';
import { chances } from '../room/chance.js';
import type { Seconds } from '../room/deadline.js';
import { incoming } from '../room/incoming.js';
import type { Attachment, Report, Socket, Sql, Value } from '../room/ports.js';
import { Room } from '../room/room.js';
import { Counter } from '../stats/counter.js';

interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  COUNTER: DurableObjectNamespace<CounterObject>;
  LIMIT: RateLimit;
  CHANCE_SEED?: string;
}

// A wish, not a promise (ADR-0007).
const PLACE = { locationHint: 'eeur' } as const;
const counterOf = (env: Env) => env.COUNTER.get(env.COUNTER.idFromName('counter'), PLACE);

function durableSql(storage: DurableObjectStorage): Sql {
  return {
    run: <Row>(query: string, ...values: Value[]) => storage.sql.exec(query, ...values).toArray() as Row[],
    transaction: (work) => storage.transactionSync(work),
  };
}

// One Socket for one WebSocket: a room compares them.
const known = new WeakMap<WebSocket, Socket>();

function socketOf(ws: WebSocket): Socket {
  const found = known.get(ws);
  if (found) return found;
  const socket: Socket = {
    send: (text) => ws.send(text),
    close: (code) => ws.close(code),
    attachment: () => (ws.deserializeAttachment() as Attachment | null) ?? null,
    attach: (value) => ws.serializeAttachment(value),
  };
  known.set(ws, socket);
  return socket;
}

// One for all games.
export class CounterObject extends DurableObject<Env> {
  private readonly counter: Counter;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.counter = new Counter(durableSql(ctx.storage));
  }

  add(report: Report) {
    this.counter.add(report);
  }

  metrics() {
    return this.counter.metrics(Date.now());
  }
}

export class RoomObject extends DurableObject<Env> {
  private readonly room: Room;

  // Runs again every time the room wakes up: what it must remember is in its database or with its sockets. The platform
  // gives no `seconds`, only a test does.
  constructor(ctx: DurableObjectState, env: Env, seconds?: Seconds) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.room = new Room({
      sql: durableSql(ctx.storage),
      clock: { now: Date.now },
      alarm: {
        set(at) {
          // Not awaited, so that it is written together with the transaction of the same call.
          if (at === null) void ctx.storage.deleteAlarm();
          else void ctx.storage.setAlarm(at);
        },
      },
      sockets: {
        open: () =>
          ctx
            .getWebSockets()
            .filter((ws) => ws.readyState === WebSocket.OPEN)
            .map(socketOf),
      },
      chances: chances(env.CHANCE_SEED),
      seconds,
    });
  }

  create(gameId: string, game: NewGame, tokenHash: string) {
    return this.room.create(gameId, game, tokenHash);
  }

  takeSeat(person: Person, tokenHash: string) {
    return this.room.takeSeat(person, tokenHash);
  }

  health() {
    this.room.health();
  }

  exists() {
    return this.room.exists();
  }

  // Nobody waits for it. What fails is owed still: the next call or the alarm of the room sends it again.
  private report() {
    const send = async () => {
      try {
        const owed = this.room.owed();
        if (!owed) return;
        await counterOf(this.env).add(owed);
        this.room.counted(owed);
      } catch (error) {
        console.error(error);
      }
    };
    this.ctx.waitUntil(send());
  }

  // Only the upgrade of a socket comes here.
  override async fetch() {
    if (!this.room.exists()) return failure(404, 'not_found', 'there is no such game');
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    this.room.connected(socketOf(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    try {
      const message = await incoming(data);
      this.room.message(socketOf(ws), message);
      this.report();
    } catch (error) {
      console.error(error);
      ws.close(1011);
    }
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    this.room.closed(socketOf(ws));
    this.report();
    // A line that broke waits for no answer, and its 1006 may not be sent. Neither may 1005: a close without a code.
    if (!wasClean) return;
    if (code === 1005) ws.close();
    else ws.close(code, reason);
  }

  override webSocketError(ws: WebSocket) {
    this.room.closed(socketOf(ws));
    this.report();
  }

  // Nothing may get out: after six failed tries the platform drops the alarm for good. The deadline stays in the
  // database, so the room that is built next sets it again.
  override alarm() {
    try {
      this.room.alarm();
    } catch (error) {
      console.error(error);
    }
    this.report();
  }
}

export default {
  fetch(request: Request, env: Env) {
    const roomOf = (name: string) => env.ROOMS.get(env.ROOMS.idFromName(name), PLACE);
    const gameId = socketGame(new URL(request.url).pathname);
    if (gameId && request.headers.get('upgrade')?.toLowerCase() === 'websocket') return roomOf(gameId).fetch(request);
    return handle(request, {
      rooms: roomOf as Rooms,
      metrics: () => counterOf(env).metrics(),
      allowed: async () => (await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success,
    });
  },
};
