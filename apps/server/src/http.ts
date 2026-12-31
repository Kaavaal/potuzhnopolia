// The routes of openapi.yaml, the same for both shells. What a browser sends is checked here against its schemas.
import {
  cleanName,
  type ErrorCode,
  MAX_MESSAGE,
  MODES,
  type NewGame,
  type Person,
  PIECES,
  type SeatRefusal,
} from '@game/protocol';
import type { SeatId } from '@game/rules';
import { hashToken, newToken } from './room/incoming.js';

export interface RoomApi {
  create(gameId: string, game: NewGame, tokenHash: string): SeatId | Promise<SeatId>;
  takeSeat(person: Person, tokenHash: string): SeatId | SeatRefusal | Promise<SeatId | SeatRefusal>;
  health(): void | Promise<void>;
  exists(): boolean | Promise<boolean>;
}
// The room of this name; `make` when it may not exist yet and will be written to.
export type Rooms = (name: string, make?: boolean) => RoomApi;

// What a shell gives the routes.
export interface Ways {
  rooms: Rooms;
  metrics(): string | Promise<string>; // the text of the shared counter
  allowed(): boolean | Promise<boolean>; // false: too many new games and seats from the address of this request
}

// Lower case only: the same id in capitals is another room, and on some disks the same file.
const GAME = /^\/api\/games\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(seats|socket)$/;
const HEALTH_ROOM = 'health';

export function socketGame(pathname: string): string | null {
  const [, gameId, part] = GAME.exec(pathname) ?? [];
  return part === 'socket' ? (gameId as string) : null;
}

const json = (status: number, body: unknown) => Response.json(body, { status });
export const failure = (status: number, code: ErrorCode, message: string) => json(status, { error: { code, message } });
const invalid = () => failure(400, 'invalid', 'the request does not match the contract');
const tooMany = () => {
  const refused = failure(429, 'too_many_requests', 'too many requests from this address');
  refused.headers.set('retry-after', '60');
  return refused;
};
const notFound = () => failure(404, 'not_found', 'there is nothing at this address');

const NO_SEAT: Record<Exclude<SeatRefusal, 'not_found'>, string> = {
  started: 'the game is on, the link is for watching',
  full: 'four people already sit here',
  name_taken: 'somebody at this table has this name',
  piece_taken: 'somebody at this table has this piece',
};

async function bodyOf(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_MESSAGE) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Exactly these fields.
function hasFields(value: unknown, names: string[]): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

function person({ name, piece }: Record<string, unknown>): Person | null {
  if (typeof name !== 'string' || [...name].length > 48) return null;
  const cleaned = cleanName(name);
  const known = PIECES.find((each) => each === piece);
  return cleaned && known ? { name: cleaned, piece: known } : null;
}

function newGame(body: unknown): NewGame | null {
  if (!hasFields(body, ['mode', 'name', 'piece', 'friends'])) return null;
  const who = person(body);
  const mode = MODES.find((each) => each === body.mode);
  return who && mode && typeof body.friends === 'boolean' ? { ...who, mode, friends: body.friends } : null;
}

async function route(request: Request, { rooms, metrics, allowed }: Ways): Promise<Response> {
  const { pathname } = new URL(request.url);
  const call = `${request.method} ${pathname}`;

  if (call === 'POST /api/games') {
    if (!(await allowed())) return tooMany();
    const game = newGame(await bodyOf(request));
    if (!game) return invalid();
    const gameId = crypto.randomUUID();
    const playerToken = newToken();
    // Hashed before the room is asked for: a shell may close it again while this call waits.
    const tokenHash = await hashToken(playerToken);
    const seat = await rooms(gameId, true).create(gameId, game, tokenHash);
    return json(201, { gameId, seat, playerToken });
  }

  const [, gameId, part] = GAME.exec(pathname) ?? [];
  if (gameId && part === 'seats' && request.method === 'POST') {
    if (!(await allowed())) return tooMany();
    const body = await bodyOf(request);
    const who = hasFields(body, ['name', 'piece']) ? person(body) : null;
    if (!who) return invalid();
    const playerToken = newToken();
    const tokenHash = await hashToken(playerToken);
    const seat = await rooms(gameId).takeSeat(who, tokenHash);
    if (seat === 'not_found') return notFound();
    if (typeof seat === 'string') return failure(409, seat, NO_SEAT[seat]);
    return json(201, { gameId, seat, playerToken });
  }
  // An upgrade never comes here: a shell takes it itself.
  if (gameId && part === 'socket' && request.method === 'GET') {
    // A page whose socket was refused asks here: 404 tells it to stop trying.
    if (!(await rooms(gameId).exists())) return notFound();
    return failure(426, 'upgrade_required', 'this address is for a WebSocket');
  }

  if (call === 'GET /health') {
    try {
      await rooms(HEALTH_ROOM, true).health();
    } catch (error) {
      console.error(error);
      return failure(503, 'unavailable', 'the database cannot be read');
    }
    return json(200, { ok: true });
  }
  if (call === 'GET /metrics') {
    return new Response(await metrics(), { headers: { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' } });
  }
  return notFound();
}

export async function handle(request: Request, ways: Ways): Promise<Response> {
  try {
    return await route(request, ways);
  } catch (error) {
    console.error(error);
    return failure(500, 'internal', 'something went wrong');
  }
}
