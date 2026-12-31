// What a shell gives a room (docs/architecture.md section 5). All of it is synchronous: an action is one call.
import type { Mode, SeatId } from '@game/rules';

export type Value = string | number | null;

export interface Sql {
  // One statement; a write returns no rows.
  run<Row = Record<string, Value>>(query: string, ...values: Value[]): Row[];
  // All the writes of `work` or none of them.
  transaction<T>(work: () => T): T;
}

export interface Clock {
  now(): number; // ms since 1970
}

export interface Alarm {
  set(at: number | null): void; // null: no alarm
}

// What the shared counter is told of a game (docs/data-model.md, "The counter").
export interface Report {
  gameId: string;
  mode: Mode;
  people: number;
  startedAt: string; // ISO 8601 UTC
  finishedAt: string | null;
}

// What is kept with a socket while the room sleeps.
export interface Attachment {
  seat: SeatId | null;
  rules: number; // RULES_VERSION of the page, as its `hello` said
}

export interface Socket {
  send(text: string): void; // may throw when the socket is closing
  close(code: number): void;
  attachment(): Attachment | null; // null: it never said `hello`
  attach(value: Attachment): void;
}

export interface Sockets {
  open(): Socket[]; // without the closing ones: they are nobody's presence
}
