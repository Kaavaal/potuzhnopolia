// The shared counter of all games: the adoption metric of docs/idea-brief.md. Synchronous, like a room.
import { MODES } from '@game/protocol';
import type { Mode } from '@game/rules';
import type { Report, Sql } from '../room/ports.js';

const HOUR = 3_600_000;

interface Row {
  mode: Mode;
  friends: number;
  startedAt: string;
  finishedAt: string | null;
}

export class Counter {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
    // Without a rowid a game is one written row, not two.
    sql.run(`CREATE TABLE IF NOT EXISTS games (
      game_id     TEXT PRIMARY KEY,
      mode        TEXT NOT NULL CHECK (mode IN ('long', 'short')),
      people      INTEGER NOT NULL CHECK (people BETWEEN 1 AND 4),
      started_at  TEXT NOT NULL,
      finished_at TEXT
    ) WITHOUT ROWID`);
  }

  // A repeated or late report changes nothing.
  add({ gameId, mode, people, startedAt, finishedAt }: Report) {
    this.sql.run(
      `INSERT INTO games (game_id, mode, people, started_at, finished_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (game_id) DO UPDATE SET finished_at = excluded.finished_at
         WHERE games.finished_at IS NULL AND excluded.finished_at IS NOT NULL`,
      gameId,
      mode,
      people,
      startedAt,
      finishedAt,
    );
  }

  // The text of `GET /metrics`. The table is read once: the host counts read rows too.
  metrics(now: number): string {
    const rows = this.sql.run<Row>(
      'SELECT mode, people > 1 AS friends, started_at AS startedAt, finished_at AS finishedAt FROM games',
    );
    // ISO times of one form: their order is the order of the texts.
    const cutoff = new Date(now - HOUR).toISOString();
    const games: string[] = [];
    const hourOld: string[] = [];
    const ratios: string[] = [];
    const lengths: string[] = [];
    for (const mode of MODES) {
      for (const friends of [0, 1]) {
        const labels = `mode="${mode}",friends="${friends ? 'yes' : 'no'}"`;
        const started = rows.filter((row) => row.mode === mode && row.friends === friends);
        const finished = started.filter((row) => row.finishedAt !== null);
        games.push(`game_games{${labels},state="started"} ${started.length}`);
        games.push(`game_games{${labels},state="finished"} ${finished.length}`);
        const ripe = started.filter((row) => row.startedAt < cutoff);
        const won = ripe.filter((row) => row.finishedAt !== null);
        hourOld.push(`game_hour_old_games{${labels},state="started"} ${ripe.length}`);
        hourOld.push(`game_hour_old_games{${labels},state="finished"} ${won.length}`);
        if (ripe.length > 0) ratios.push(`game_completion_ratio{${labels}} ${won.length / ripe.length}`);
        const seconds = finished.map(
          (row) => (Date.parse(row.finishedAt as string) - Date.parse(row.startedAt)) / 1000,
        );
        if (seconds.length > 0) lengths.push(`game_length_median_seconds{${labels}} ${median(seconds)}`);
      }
    }
    return [
      '# HELP game_games Games in which a person has acted, and those of them played to a winner.',
      '# TYPE game_games gauge',
      ...games,
      '# HELP game_hour_old_games Games started more than an hour ago, and those of them played to a winner.',
      '# TYPE game_hour_old_games gauge',
      ...hourOld,
      '# HELP game_completion_ratio Share played to a winner of the games started more than an hour ago.',
      '# TYPE game_completion_ratio gauge',
      ...ratios,
      '# HELP game_length_median_seconds Median time from the start to the end of finished games.',
      '# TYPE game_length_median_seconds gauge',
      ...lengths,
      '',
    ].join('\n');
  }
}

function median(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const upper = sorted[middle] as number;
  return sorted.length % 2 ? upper : ((sorted[middle - 1] as number) + upper) / 2;
}
