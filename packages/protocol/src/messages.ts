// The messages of docs/protocol.md and the bodies of openapi.yaml.
import type { Action, GameEvent, GameState, Mode, Piece, SeatId } from '@game/rules';

export const PIECES: readonly Piece[] = ['varenyk', 'melon', 'mug', 'corn'];
export const MODES: readonly Mode[] = ['long', 'short'];
export const MAX_MESSAGE = 4096;

export type ClientMessage =
  // `rules` is the RULES_VERSION the page was built with.
  | { type: 'hello'; token: string | null; after: number | null; rules: number }
  | { type: 'start' }
  | { type: 'act'; version: number; action: Action }
  | { type: 'back' };

export interface GatheringSeat {
  name: string;
  piece: Piece;
  online: boolean;
}
export interface TableSeat {
  online: boolean;
  away: boolean;
}
export interface Deadline {
  seat: SeatId;
  leftMs: number;
}
export type RefusalCode = 'invalid' | 'unauthorized' | 'conflict' | 'outdated';

export type ServerMessage =
  | { type: 'gathering'; yourSeat: SeatId | null; host: SeatId; mode: Mode; seats: (GatheringSeat | null)[] }
  | { type: 'snapshot'; yourSeat: SeatId | null; host: SeatId; version: number; state: GameState; recent: GameEvent[] }
  | { type: 'events'; from: number; version: number; events: GameEvent[] }
  | { type: 'table'; seats: TableSeat[]; deadline: Deadline | null }
  | { type: 'refused'; code: RefusalCode; message: string };

export interface Person {
  name: string;
  piece: Piece;
}
export interface NewGame extends Person {
  mode: Mode;
  friends: boolean;
}
export interface SeatTaken {
  gameId: string;
  seat: SeatId;
  playerToken: string;
}
export type ErrorCode =
  | 'invalid'
  | 'not_found'
  | 'name_taken'
  | 'piece_taken'
  | 'full'
  | 'started'
  | 'upgrade_required'
  | 'unavailable'
  | 'too_many_requests'
  | 'internal';
// Why nobody sits down.
export type SeatRefusal = Extract<ErrorCode, 'not_found' | 'started' | 'full' | 'name_taken' | 'piece_taken'>;
export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

type Check = (value: unknown) => boolean;

const whole =
  (min: number, max: number): Check =>
  (value) =>
    Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const count = whole(0, Number.MAX_SAFE_INTEGER);
const space = whole(0, 39);

// Exactly these fields, each of them right.
function fields(checks: Record<string, Check>): Check {
  const names = Object.keys(checks);
  return (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name) && checks[name]?.((value as Record<string, unknown>)[name]));
}

// An object whose `type` names one of these shapes.
function oneOf(shapes: Record<string, Check>): Check {
  return (value) => {
    const type = (value as { type?: unknown } | null)?.type;
    return typeof type === 'string' && Object.hasOwn(shapes, type) && (shapes[type] as Check)(value);
  };
}

const type: Check = () => true;
const bare = fields({ type });
const side = fields({
  deeds: (value) => Array.isArray(value) && value.length <= 40 && value.every(space),
  cash: count,
});

const action = oneOf({
  roll: bare,
  payFine: bare,
  wait: bare,
  buy: bare,
  decline: bare,
  bid: bare,
  pass: bare,
  build: fields({ type, space }),
  endTurn: bare,
  proposeTrade: fields({ type, to: whole(0, 3), give: side, take: side }),
  acceptTrade: bare,
  declineTrade: bare,
} satisfies Record<Action['type'], Check>);

const message = oneOf({
  hello: fields({
    type,
    token: (value) => value === null || typeof value === 'string',
    after: (value) => value === null || count(value),
    rules: count,
  }),
  start: bare,
  act: fields({ type, version: count, action }),
  back: bare,
} satisfies Record<ClientMessage['type'], Check>);

export function parseClientMessage(text: string): ClientMessage | null {
  // Every valid message is ASCII, so its characters are its bytes. The shells bound the raw frame.
  if (text.length > MAX_MESSAGE) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  return message(value) ? (value as ClientMessage) : null;
}
