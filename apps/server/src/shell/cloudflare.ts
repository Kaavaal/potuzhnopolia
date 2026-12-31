// The Worker and the Durable Object class around Room (ADR-0007). The built page is served by the assets of wrangler.
import { DurableObject } from 'cloudflare:workers';
import type { NewGame } from '@game/protocol';
import { failure, handle, type Rooms, socketGame } from '../http.js';
import { chances } from '../room/chance.js';
import type { Attachment, Socket, Sql, Value } from '../room/ports.js';
import { Room } from '../room/room.js';

interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  CHANCE_SEED?: string;
}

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
    send(text) {
      try {
        ws.send(text);
      } catch {
        // Closed under our hands: `webSocketClose` follows.
      }
    },
    close: (code) => ws.close(code),
    attachment: () => (ws.deserializeAttachment() as Attachment | null) ?? null,
    attach: (value) => ws.serializeAttachment(value),
  };
  known.set(ws, socket);
  return socket;
}

export class RoomObject extends DurableObject<Env> {
  private readonly room: Room;

  // Runs again every time the room wakes up: what it must remember is in its database or with its sockets.
  constructor(ctx: DurableObjectState, env: Env) {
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
    });
  }

  create(gameId: string, game: NewGame) {
    return this.room.create(gameId, game);
  }

  takeSeat() {
    return this.room.takeSeat();
  }

  health() {
    this.room.health();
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
      await this.room.message(socketOf(ws), data);
    } catch (error) {
      console.error(error);
      ws.close(1011);
    }
  }

  override webSocketClose(ws: WebSocket) {
    this.room.closed(socketOf(ws));
  }

  override webSocketError(ws: WebSocket) {
    this.room.closed(socketOf(ws));
  }

  override alarm() {
    this.room.alarm();
  }
}

export default {
  fetch(request: Request, env: Env) {
    // A wish, not a promise (ADR-0007).
    const roomOf = (name: string) => env.ROOMS.get(env.ROOMS.idFromName(name), { locationHint: 'eeur' });
    const gameId = socketGame(new URL(request.url).pathname);
    if (gameId && request.headers.get('upgrade')?.toLowerCase() === 'websocket') return roomOf(gameId).fetch(request);
    return handle(request, roomOf as Rooms);
  },
};
