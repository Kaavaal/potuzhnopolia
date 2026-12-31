// Reads and writes the tables of docs/data-model.md.
import { type GameEvent, type GameState, type Mode, RULES_VERSION, type SeatId, type Step } from '@game/rules';
import type { Report, Sql } from './ports.js';
import { hasSchema, migrate } from './schema.js';
import type { Person } from './seating.js';

export interface Game {
  host: SeatId;
  version: number;
  state: GameState | null; // null while the table gathers
  deadline: number | null; // until when the room waits for a decision, ms since 1970
  away: SeatId[];
}
// A game that has started.
export type Playing = Game & { state: GameState };
// A table before its start.
export interface Gathering {
  host: SeatId;
  mode: Mode;
  people: Person[];
}
export interface NewSeat extends Person {
  tokenHash: string;
}
export interface Batch {
  version: number; // the version after the batch
  events: GameEvent[];
}

export class Store {
  private readonly sql: Sql;
  private created: boolean;

  constructor(sql: Sql) {
    this.sql = sql;
    this.created = hasSchema(sql);
    if (this.created) sql.transaction(() => migrate(sql));
  }

  read(): Game | null {
    if (!this.created) return null;
    const [row] = this.sql.run<{ host: SeatId; version: number; state: string | null; deadline: number | null }>(
      'SELECT host, version, state, deadline_at AS deadline FROM room',
    );
    if (!row) return null;
    const away = this.sql.run<{ seat: SeatId }>('SELECT seat FROM seats WHERE away = 1').map(({ seat }) => seat);
    return { ...row, state: row.state === null ? null : (JSON.parse(row.state) as GameState), away };
  }

  // null: there is no such table, or its game has started.
  gathering(): Gathering | null {
    if (!this.created) return null;
    const [row] = this.sql.run<{ host: SeatId; mode: Mode }>("SELECT host, mode FROM room WHERE status = 'gathering'");
    return row ? { ...row, people: this.sql.run<Person>('SELECT seat, name, piece FROM seats ORDER BY seat') } : null;
  }

  deadline(): number | null {
    if (!this.created) return null;
    const [row] = this.sql.run<{ deadline_at: number | null }>('SELECT deadline_at FROM room');
    return row?.deadline_at ?? null;
  }

  // What the counter has not confirmed yet; null: nothing. A game counts from the first accepted action of a person.
  owed(): Report | null {
    if (!this.created) return null;
    const [row] = this.sql.run<Report>(
      `SELECT game_id AS gameId, mode, (SELECT COUNT(*) FROM seats) AS people, started_at AS startedAt,
         finished_at AS finishedAt
       FROM room WHERE acted = 1 AND reported < CASE status WHEN 'finished' THEN 2 ELSE 1 END`,
    );
    return row ?? null;
  }

  // The counter has this report. A late answer about the start does not undo that about the end.
  counted({ finishedAt }: Report) {
    const reported = finishedAt === null ? 1 : 2;
    this.sql.run('UPDATE room SET reported = ? WHERE reported < ?', reported, reported);
  }

  // In one transaction: the tables, the row, the people and the first step of the game; null: the table gathers.
  create(gameId: string, mode: Mode, people: NewSeat[], first: Step | null, now: number) {
    const at = new Date(now).toISOString();
    this.sql.transaction(() => {
      migrate(this.sql);
      this.sql.run(
        `INSERT INTO room (id, game_id, mode, status, host, version, rules_version, state, created_at, started_at)
         VALUES (1, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        gameId,
        mode,
        first ? 'active' : 'gathering',
        (people[0] as NewSeat).seat,
        RULES_VERSION,
        first && JSON.stringify(first.state),
        at,
        first && at,
      );
      for (const person of people) this.sit(person);
      if (first && first.events.length > 0) this.write(first.events.length, first.state, null, first.events, now);
    });
    this.created = true;
  }

  sit({ seat, tokenHash, name, piece }: NewSeat) {
    this.sql.run('INSERT INTO seats (seat, token_hash, name, piece) VALUES (?, ?, ?, ?)', seat, tokenHash, name, piece);
  }

  // The gathering table becomes a game.
  start({ state, events }: Step, deadline: number | null, now: number) {
    this.sql.transaction(() => {
      this.sql.run(
        "UPDATE room SET status = 'active', rules_version = ?, state = ?, deadline_at = ?, started_at = ?",
        RULES_VERSION,
        JSON.stringify(state),
        deadline,
        new Date(now).toISOString(),
      );
      if (events.length > 0) this.write(events.length, state, deadline, events, now);
    });
  }

  // Only what a call has changed: the host counts written rows. `acted`: an action of a person was accepted.
  save(was: Playing, is: Playing, events: GameEvent[], now: number, acted: boolean) {
    const moved = is.deadline !== was.deadline;
    const turned = [...is.away, ...was.away].filter((seat) => is.away.includes(seat) !== was.away.includes(seat));
    this.sql.transaction(() => {
      if (events.length > 0) this.write(is.version, is.state, is.deadline, events, now, acted);
      else if (moved) this.sql.run('UPDATE room SET deadline_at = ?', is.deadline);
      for (const seat of turned) this.sql.run('UPDATE seats SET away = 1 - away WHERE seat = ?', seat);
    });
  }

  private write(
    version: number,
    state: GameState,
    deadline: number | null,
    events: GameEvent[],
    now: number,
    acted = false,
  ) {
    this.sql.run(
      `UPDATE room SET version = ?, rules_version = ?, state = ?, deadline_at = ?, status = ?, finished_at = ?,
         acted = max(acted, ?)`,
      version,
      RULES_VERSION,
      JSON.stringify(state),
      deadline,
      state.status,
      state.status === 'finished' ? new Date(now).toISOString() : null,
      acted ? 1 : 0,
    );
    this.sql.run('INSERT INTO batches (version, events) VALUES (?, ?)', version, JSON.stringify(events));
  }

  tokenHashes() {
    return this.sql.run<{ seat: SeatId; token_hash: string }>('SELECT seat, token_hash FROM seats');
  }

  endsBatch(version: number) {
    return version === 0 || this.sql.run('SELECT 1 FROM batches WHERE version = ?', version).length > 0;
  }

  batchesAfter(version: number): Batch[] {
    return this.sql
      .run<{ version: number; events: string }>(
        'SELECT version, events FROM batches WHERE version > ? ORDER BY version',
        version,
      )
      .map((row) => ({ version: row.version, events: JSON.parse(row.events) as GameEvent[] }));
  }

  // The last `limit` events, oldest first. A batch holds at least one, so `limit` batches are enough.
  recent(limit: number): GameEvent[] {
    return this.sql
      .run<{ events: string }>('SELECT events FROM batches ORDER BY version DESC LIMIT ?', limit)
      .reverse()
      .flatMap((row) => JSON.parse(row.events) as GameEvent[])
      .slice(-limit);
  }
}
