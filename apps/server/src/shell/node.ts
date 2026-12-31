// The spare (ADR-0007): http, ws, node:sqlite and timers around Room. One file of data per game.
import { existsSync, mkdirSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import { WebSocket, WebSocketServer } from 'ws';
import { failure, handle, type Rooms, socketGame } from '../http.js';
import { chances } from '../room/chance.js';
import type { Alarm, Attachment, Socket } from '../room/ports.js';
import { Room } from '../room/room.js';
import { nodeSql } from './sqlite.js';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
const page = join(root, 'apps/web/dist');
const nextChances = chances(process.env.CHANCE_SEED);

mkdirSync(dataDir, { recursive: true });

interface Table {
  room: Room;
  sockets: Map<Socket, WebSocket>;
  alarm: Alarm;
}
// shortcut: a game nobody connected to stays open until the process stops; close idle ones if the spare gets traffic.
const tables = new Map<string, Table>();

function timer(ring: () => void): Alarm {
  let running: NodeJS.Timeout | undefined;
  return {
    set(at) {
      clearTimeout(running);
      if (at !== null) running = setTimeout(ring, Math.max(0, at - Date.now()));
    },
  };
}

function tableOf(name: string, make = false): Table {
  const found = tables.get(name);
  if (found) return found;
  const file = join(dataDir, `${name}.db`);
  // A guessed address leaves no file behind.
  const kept = make || existsSync(file);
  const sockets = new Map<Socket, WebSocket>();
  const alarm = timer(() => room.alarm());
  const room: Room = new Room({
    sql: nodeSql(new DatabaseSync(kept ? file : ':memory:')),
    clock: { now: Date.now },
    alarm,
    sockets: {
      open: () => [...sockets].filter(([, ws]) => ws.readyState === WebSocket.OPEN).map(([socket]) => socket),
    },
    chances: nextChances,
  });
  const table = { room, sockets, alarm };
  if (kept) tables.set(name, table);
  return table;
}

const rooms: Rooms = (name, make) => tableOf(name, make).room;

function accept(ws: WebSocket, name: string, { room, sockets, alarm }: Table) {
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
  sockets.set(socket, ws);
  // A line that breaks is followed by `close`.
  ws.on('error', () => {});
  ws.on('message', async (data, isBinary) => {
    const text = isBinary ? null : String(data);
    if (text === 'ping') return ws.send('pong');
    try {
      await room.message(socket, text);
    } catch (error) {
      broken(error);
    }
  });
  ws.on('close', () => {
    sockets.delete(socket);
    try {
      room.closed(socket);
    } catch (error) {
      console.error(error);
    }
    // The next connection opens the file again, and a new room sets its alarm again.
    if (sockets.size === 0) {
      alarm.set(null);
      tables.delete(name);
    }
  });
  room.connected(socket);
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
    rooms,
  );
  response.writeHead(reply.status, Object.fromEntries(reply.headers));
  response.end(Buffer.from(await reply.arrayBuffer()));
}

// The built page, with index.html for every address of the game.
const files = existsSync(page) ? sirv(page, { single: true }) : null;
const address = (request: IncomingMessage) => new URL(request.url ?? '/', 'http://localhost');

const server = createServer((request, response) => {
  const bad = (error: unknown) => {
    console.error(error);
    response.writeHead(400).end();
  };
  try {
    const url = address(request);
    if (/^\/(api\/|health$|metrics$)/.test(url.pathname)) answer(request, response, url).catch(bad);
    else if (files) files(request, response);
    else response.writeHead(404).end();
  } catch (error) {
    bad(error);
  }
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on('upgrade', async (request, stream, head) => {
  stream.on('error', () => {});
  try {
    const name = socketGame(address(request).pathname);
    const table = name ? tableOf(name) : null;
    if (name && table?.room.exists()) {
      sockets.handleUpgrade(request, stream, head, (ws) => accept(ws, name, table));
      return;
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

// Every interface, so that a phone in the same Wi-Fi can play.
server.listen(Number(process.env.PORT ?? 8787), '0.0.0.0', () => {
  console.log(`listening on http://localhost:${(server.address() as AddressInfo).port}`);
});
