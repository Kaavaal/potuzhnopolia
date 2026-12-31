// The spare (ADR-0007): http, ws, node:sqlite and timers around Room and Counter. One file of data per game, one for the
// counter.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import { WebSocket, WebSocketServer } from 'ws';
import { failure, handle, type Rooms, socketGame } from '../http.js';
import { limiter } from '../limit.js';
import { chances } from '../room/chance.js';
import { SECONDS, type Seconds } from '../room/deadline.js';
import { incoming } from '../room/incoming.js';
import type { Alarm, Attachment, Socket } from '../room/ports.js';
import { Room } from '../room/room.js';
import { Counter } from '../stats/counter.js';
import { nodeSql } from './sqlite.js';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
const page = join(root, 'apps/web/dist');
const nextChances = chances(process.env.CHANCE_SEED);
let seconds: Seconds | undefined;

mkdirSync(dataDir, { recursive: true });

// A game is open while it has sockets; a call over HTTP opens its file and closes it again.
interface Table {
  room: Room;
  sockets: Map<Socket, WebSocket>;
  close(): void;
}
const tables = new Map<string, Table>();

function timer(ring: () => void): Alarm {
  let running: NodeJS.Timeout | undefined;
  return {
    set(at) {
      clearTimeout(running);
      if (at === null) return;
      running = setTimeout(
        () => {
          // Thrown out of a timer it would end the process; the next room sets the alarm again.
          try {
            ring();
          } catch (error) {
            console.error(error);
          }
        },
        Math.max(0, at - Date.now()),
      );
    },
  };
}

function open(name: string, make = false): Table {
  const file = join(dataDir, `${name}.db`);
  // A guessed address leaves no file behind.
  const db = new DatabaseSync(make || existsSync(file) ? file : ':memory:');
  const sockets = new Map<Socket, WebSocket>();
  const alarm = timer(() => {
    room.alarm();
    report(name, room);
  });
  const close = () => {
    alarm.set(null);
    db.close();
  };
  let room: Room;
  try {
    room = new Room({
      sql: nodeSql(db),
      clock: { now: Date.now },
      alarm,
      sockets: {
        open: () => [...sockets].filter(([, ws]) => ws.readyState === WebSocket.OPEN).map(([socket]) => socket),
      },
      chances: nextChances,
      seconds,
    });
  } catch (error) {
    close();
    throw error;
  }
  return { room, sockets, close };
}

// The room of the sockets, or one opened for this call alone.
function visit<T>(name: string, make: boolean | undefined, use: (room: Room) => T): T {
  const seated = tables.get(name);
  if (seated) return use(seated.room);
  const table = open(name, make);
  try {
    return use(table.room);
  } finally {
    table.close();
  }
}

const rooms: Rooms = (name, make) => ({
  create: (...args) => visit(name, make, (room) => room.create(...args)),
  takeSeat: (...args) => visit(name, make, (room) => room.takeSeat(...args)),
  health: () => visit(name, make, (room) => room.health()),
  exists: () => visit(name, make, (room) => room.exists()),
});

function counter<T>(use: (counter: Counter) => T): T {
  const db = new DatabaseSync(join(dataDir, 'counter.db'));
  try {
    return use(new Counter(nodeSql(db)));
  } finally {
    db.close();
  }
}

// The games whose report may not have arrived. A closed game has no alarm here, so the process remembers them.
const owing = new Set<string>();

function report(name: string, room: Room) {
  try {
    const owed = room.owed();
    if (owed) {
      owing.add(name);
      counter((all) => all.add(owed));
      room.counted(owed);
    }
    owing.delete(name);
  } catch (error) {
    console.error(error);
  }
}

function reportAgain() {
  for (const name of owing) {
    try {
      visit(name, false, (room) => report(name, room));
    } catch (error) {
      console.error(error);
    }
  }
}

function accept(ws: WebSocket, name: string, table: Table) {
  const { room, sockets } = table;
  let attached: Attachment | null = null;
  const socket: Socket = {
    send(text) {
      if (ws.readyState === WebSocket.OPEN) ws.send(text);
    },
    close: (code) => ws.close(code),
    attachment: () => attached,
    attach(value) {
      attached = value;
    },
  };
  const broken = (error: unknown) => {
    console.error(error);
    ws.close(1011);
  };
  tables.set(name, table);
  sockets.set(socket, ws);
  // A line that breaks is followed by `close`.
  ws.on('error', () => {});
  ws.on('message', async (data, isBinary) => {
    const text = isBinary ? null : String(data);
    if (text === 'ping') return ws.send('pong');
    try {
      const message = await incoming(text);
      // It may have closed while its token was hashed, and the database with it.
      if (ws.readyState === WebSocket.OPEN) {
        room.message(socket, message);
        report(name, room);
      }
    } catch (error) {
      broken(error);
    }
  });
  ws.on('close', () => {
    sockets.delete(socket);
    try {
      room.closed(socket);
      report(name, room);
    } catch (error) {
      console.error(error);
    }
    // The next connection opens the file again, and its room sets the alarm again.
    if (sockets.size === 0) {
      tables.delete(name);
      table.close();
    }
  });
  room.connected(socket);
}

const allowed = limiter(Date.now);

// A proxy on this machine adds the address it was called from at the end; anybody else could write what they like.
function addressOf({ socket, headers }: IncomingMessage) {
  const from = socket.remoteAddress ?? '';
  const proxied = /^(::1|(::ffff:)?127\..*)$/.test(from) && String(headers['x-forwarded-for'] ?? '');
  return proxied ? (proxied.split(',').at(-1) as string).trim() : from;
}

async function answer(request: IncomingMessage, response: ServerResponse, url: URL) {
  // Enough for http.ts to refuse what is too long, the rest is drained.
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    if (size <= 8192) chunks.push(chunk);
    size += chunk.length;
  }
  const bare = request.method === 'GET' || request.method === 'HEAD';
  const reply = await handle(
    new Request(url, { method: request.method ?? 'GET', body: bare ? null : Buffer.concat(chunks) }),
    { rooms, metrics: () => counter((all) => all.metrics(Date.now())), allowed: () => allowed(addressOf(request)) },
  );
  response.writeHead(reply.status, Object.fromEntries(reply.headers));
  response.end(Buffer.from(await reply.arrayBuffer()));
}

// The built page: a file by its name or 404, and index.html for every address of the game. sirv's own `ignores` is off:
// its pattern takes minutes on a long address full of dots.
const files = sirv(page, { dev: true, etag: true });
const addresses = sirv(page, { dev: true, etag: true, single: true, ignores: false });
const address = (request: IncomingMessage) => new URL(request.url ?? '/', 'http://localhost');

// TCP probes find a line that broke without a word; without them its seat would stay online.
const server = createServer({ keepAlive: true, keepAliveInitialDelay: 30_000 }, (request, response) => {
  const bad = (error: unknown) => {
    console.error(error);
    if (response.headersSent) response.destroy();
    else response.writeHead(400).end();
  };
  response.on('pipe', (file) => {
    file.on('error', bad);
    request.on('close', () => file.destroy());
  });
  delete request.headers.range;
  try {
    const url = address(request);
    if (/^\/(api\/|health$|metrics$)/.test(url.pathname)) answer(request, response, url).catch(bad);
    else if (/\.\w+$/.test(url.pathname)) files(request, response);
    else addresses(request, response);
  } catch (error) {
    bad(error);
  }
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on('upgrade', async (request, stream, head) => {
  stream.on('error', () => {});
  try {
    const name = socketGame(address(request).pathname);
    if (name) {
      const table = tables.get(name) ?? open(name);
      const exists = table.room.exists();
      // It takes the socket, or refuses the handshake, before it returns.
      if (exists) sockets.handleUpgrade(request, stream, head, (ws) => accept(ws, name, table));
      if (table.sockets.size === 0) table.close();
      if (exists) return;
    }
    const reply = failure(404, 'not_found', 'there is no such game');
    const body = await reply.text();
    stream.end(
      `HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`,
    );
  } catch (error) {
    console.error(error);
    stream.destroy();
  }
});

// A test starts the server itself, to wait less for a person.
export function listen(shorter?: Seconds) {
  seconds = shorter;
  // The process before this one may have ended between the end of a game and its report.
  // shortcut: opens the file of every game, under 1 ms each; keep a list of the owing ones when a start takes seconds.
  for (const file of readdirSync(dataDir)) if (/^[0-9a-f-]{36}\.db$/.test(file)) owing.add(file.slice(0, -3));
  reportAgain();
  setInterval(reportAgain, (seconds ?? SECONDS).report * 1000);
  // Every interface, so that a phone in the same Wi-Fi can play.
  server.listen(Number(process.env.PORT ?? 8787), '0.0.0.0', () => {
    console.log(`listening on http://localhost:${(server.address() as AddressInfo).port}`);
  });
}
if (import.meta.main) listen();
