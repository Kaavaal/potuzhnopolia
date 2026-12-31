// The tables of docs/data-model.md as a list of steps. An applied step is never edited: a change is a new step.
import type { Sql } from './ports.js';

const STEPS: readonly (readonly string[])[] = [
  [
    `CREATE TABLE room (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      game_id       TEXT NOT NULL,
      mode          TEXT NOT NULL CHECK (mode IN ('long', 'short')),
      status        TEXT NOT NULL CHECK (status IN ('gathering', 'active', 'finished')),
      host          INTEGER NOT NULL CHECK (host BETWEEN 0 AND 3),
      version       INTEGER NOT NULL CHECK (version >= 0),
      rules_version INTEGER NOT NULL,
      state         TEXT,
      deadline_at   INTEGER,
      created_at    TEXT NOT NULL,
      started_at    TEXT,
      finished_at   TEXT,
      CHECK ((status = 'gathering') = (state IS NULL)),
      CHECK ((status = 'gathering') = (started_at IS NULL)),
      CHECK ((status = 'finished') = (finished_at IS NOT NULL)),
      CHECK (deadline_at IS NULL OR status = 'active')
    )`,
    `CREATE TABLE seats (
      seat       INTEGER PRIMARY KEY CHECK (seat BETWEEN 0 AND 3),
      token_hash TEXT NOT NULL,
      name       TEXT NOT NULL,
      piece      TEXT NOT NULL UNIQUE CHECK (piece IN ('varenyk', 'melon', 'mug', 'corn')),
      away       INTEGER NOT NULL DEFAULT 0 CHECK (away IN (0, 1))
    )`,
    `CREATE TABLE batches (
      version INTEGER PRIMARY KEY CHECK (version >= 1),
      events  TEXT NOT NULL
    )`,
  ],
  [
    'ALTER TABLE room ADD COLUMN acted INTEGER NOT NULL DEFAULT 0 CHECK (acted IN (0, 1))',
    'ALTER TABLE room ADD COLUMN reported INTEGER NOT NULL DEFAULT 0 CHECK (reported IN (0, 1, 2))',
    // Before this step nobody noted who had acted. The first decision of a game is a person's.
    'UPDATE room SET acted = 1 WHERE version > 0',
  ],
];

// A room nobody created has no tables and writes nothing: a guessed address leaves no trace.
export const hasSchema = (sql: Sql) => sql.run("SELECT 1 FROM sqlite_master WHERE name = 'schema_steps'").length > 0;

// Call inside a transaction.
export function migrate(sql: Sql) {
  sql.run('CREATE TABLE IF NOT EXISTS schema_steps (step INTEGER PRIMARY KEY)');
  const applied = new Set(sql.run<{ step: number }>('SELECT step FROM schema_steps').map((row) => row.step));
  STEPS.forEach((statements, step) => {
    if (applied.has(step)) return;
    for (const statement of statements) sql.run(statement);
    sql.run('INSERT INTO schema_steps (step) VALUES (?)', step);
  });
}
