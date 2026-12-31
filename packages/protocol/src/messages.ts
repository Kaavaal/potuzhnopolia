// The messages of docs/protocol.md sections 2 and 3.
import type { Action, GameEvent, GameState, Mode, Piece, SeatId } from '@game/rules';

export type ClientMessage =
  | { type: 'hello'; token: string | null; after: number | null }
  | { type: 'start' }
  | { type: 'act'; version: number; action: Action }
  | { type: 'back' };

export type ServerMessage =
  | {
      type: 'gathering';
      yourSeat: SeatId | null;
      host: SeatId;
      mode: Mode;
      seats: [GatheringSeat, GatheringSeat, GatheringSeat, GatheringSeat];
    }
  | {
      type: 'snapshot';
      yourSeat: SeatId | null;
      host: SeatId;
      version: number;
      state: GameState;
      recent: GameEvent[];
    }
  | { type: 'events'; from: number; version: number; events: GameEvent[] }
  | {
      type: 'table';
      seats: [TableSeat, TableSeat, TableSeat, TableSeat];
      deadline: { seat: SeatId; leftMs: number } | null;
    }
  | { type: 'refused'; code: RefusedCode; message: string };

export type GatheringSeat = { name: string; piece: Piece; online: boolean } | null;
export type TableSeat = { online: boolean; away: boolean };
export type RefusedCode = 'invalid' | 'unauthorized' | 'conflict';
