// Reads and writes the tables of docs/data-model.md.
import { type GameEvent, type GameState, type Mode, type Piece, RULES_VERSION, type SeatId } from '@game/rules';
import type { Sql } from './ports.js';
import { hasSchema, migrate } from './schema.js';

export interface Game {
  host: SeatId;
  version: number;
  state: GameState | null; // null while the table gathers
  deadline: number | null; // until when the room waits for a decision, ms since 1970
  away: SeatId[];
}
// A game that has started.
export type Playing = Game & { state: GameState };
export interface NewSeat {
  seat: SeatId;
  name: string;
  piece: Piece;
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

  deadline(): number | null {
    if (!this.created) return null;
    const [row] = this.sql.run<{ deadline_at: number | null }>('SELECT deadline_at FROM room');
    return row?.deadline_at ?? null;
  }

  // A new game in one transaction: the tables, the row, the people and, when a bot moved first, its batch.
  create(gameId: string, mode: Mode, people: NewSeat[], first: GameState, events: GameEvent[], now: number) {
    const at = new Date(now).toISOString();
    this.sql.transaction(() => {
      migrate(this.sql);
      this.sql.run(
        `INSERT INTO room (id, game_id, mode, status, host, version, rules_version, state, created_at, started_at)
         VALUES (1, ?, ?, 'active', ?, 0, ?, ?, ?, ?)`,
        gameId,
        mode,
        (people[0] as NewSeat).seat,
        RULES_VERSION,
        JSON.stringify(first),
        at,
        at,
      );
      for (const { seat, tokenHash, name, piece } of people) {
        this.sql.run(
          'INSERT INTO seats (seat, token_hash, name, piece) VALUES (?, ?, ?, ?)',
          seat,
          tokenHash,
          name,
          piece,
        );
      }
      if (events.length > 0) this.write(events.length, first, null, events, now);
    });
    this.created = true;
  }

  // Only what a call has changed: the host counts written rows.
  save(was: Playing, is: Playing, events: GameEvent[], now: number) {
    const moved = is.deadline !== was.deadline;
    const turned = [...is.away, ...was.away].filter((seat) => is.away.includes(seat) !== was.away.includes(seat));
    this.sql.transaction(() => {
      if (events.length > 0) this.write(is.version, is.state, is.deadline, events, now);
      else if (moved) this.sql.run('UPDATE room SET deadline_at = ?', is.deadline);
      for (const seat of turned) this.sql.run('UPDATE seats SET away = 1 - away WHERE seat = ?', seat);
    });
  }

  private write(version: number, state: GameState, deadline: number | null, events: GameEvent[], now: number) {
    this.sql.run(
      'UPDATE room SET version = ?, rules_version = ?, state = ?, deadline_at = ?, status = ?, finished_at = ?',
      version,
      RULES_VERSION,
      JSON.stringify(state),
      deadline,
      state.status,
      state.status === 'finished' ? new Date(now).toISOString() : null,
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
