# Data model

Each game has its own SQLite database inside its room; on the spare it is the file `data/<gameId>.db`. Besides them there is one
database for all games, the counter, and an empty one that `/health` reads, on the spare `data/health.db`. The reasons are in
[ADR-0002](adr/0002-store-a-game-as-one-json-row-with-a-version.md) and
[ADR-0007](adr/0007-a-room-on-durable-objects-node-as-the-spare.md).

```mermaid
erDiagram
  room ||--o{ seats : "people at the table"
  room ||--o{ batches : "what happened"
  room {
    integer id PK
    text game_id
    text mode
    text status
    integer version
    integer rules_version
    text state
    integer deadline_at
    integer acted
    integer reported
  }
  seats {
    integer seat PK
    text token_hash
    text name
    text piece
    integer away
  }
  batches {
    integer version PK
    text events
  }
```

## Schema of a room

```sql
CREATE TABLE room (
  id            INTEGER PRIMARY KEY CHECK (id = 1),    -- one row
  game_id       TEXT NOT NULL,                         -- UUID, in the address
  mode          TEXT NOT NULL CHECK (mode IN ('long', 'short')),
  status        TEXT NOT NULL CHECK (status IN ('gathering', 'active', 'finished')),
  host          INTEGER NOT NULL CHECK (host BETWEEN 0 AND 3),
  version       INTEGER NOT NULL CHECK (version >= 0), -- number of events so far
  rules_version INTEGER NOT NULL,                      -- RULES_VERSION of the code that wrote `state`
  state         TEXT,                                  -- GameState as JSON; NULL while gathering
  deadline_at   INTEGER,                               -- ms since 1970; NULL when nobody is hurried
  created_at    TEXT NOT NULL,                         -- ISO 8601 UTC
  started_at    TEXT,
  finished_at   TEXT,
  acted         INTEGER NOT NULL DEFAULT 0 CHECK (acted IN (0, 1)),          -- step 1: a person's action was accepted
  reported      INTEGER NOT NULL DEFAULT 0 CHECK (reported IN (0, 1, 2)),    -- step 1: the counter has the start, the end
  CHECK ((status = 'gathering') = (state IS NULL)),
  CHECK ((status = 'gathering') = (started_at IS NULL)),
  CHECK ((status = 'finished') = (finished_at IS NOT NULL)),
  CHECK (deadline_at IS NULL OR status = 'active')
);

CREATE TABLE seats (                                   -- people only; bots are in `state`
  seat       INTEGER PRIMARY KEY CHECK (seat BETWEEN 0 AND 3),
  token_hash TEXT NOT NULL,                            -- SHA-256 of the player token, hex
  name       TEXT NOT NULL,                            -- as cleanName() returned it
  piece      TEXT NOT NULL UNIQUE CHECK (piece IN ('varenyk', 'melon', 'mug', 'corn')),
  away       INTEGER NOT NULL DEFAULT 0 CHECK (away IN (0, 1))
);

CREATE TABLE batches (
  version INTEGER PRIMARY KEY CHECK (version >= 1),    -- the version after this batch
  events  TEXT NOT NULL                                -- GameEvent[] as JSON
);

CREATE TABLE schema_steps (step INTEGER PRIMARY KEY);  -- which steps of schema.ts this room has
```

`schema.ts` is a list of steps. A room that wakes up applies the steps it does not have, in one transaction, before it reads
anything. An applied step is never edited: a change is a new step. (`PRAGMA user_version` does not work in Durable Objects.) A
room nobody created has no tables and writes nothing: a guessed address leaves no trace.

## Where each thing lives

| Thing | Place |
| --- | --- |
| mode, seats with names and pieces, cash, positions, deeds, floors, turn, phase, an open auction or trade, round, dice, result | `room.state`, exactly the `GameState` of rules.md section 2 |
| the version a browser must send | `room.version`; not inside `state`, the engine does not know it |
| who gathers | `seats`, until the start copies names and pieces into the first state |
| the right to act | `seats.token_hash` |
| who is away, until when the room waits | `seats.away`, `room.deadline_at` and the alarm; not in `state`: they are not rules |
| who is connected, the seat of a socket, the rules version of its page | the sockets themselves, with the attachment that survives sleep |
| what the shared counter has not heard yet | `room.acted`, `room.reported` and the status; the alarm |
| the gift of a short game | the first `state`; there is no event for it, so a new game has `version 0` in both modes |
| what happened, in order | `batches` |
| bot speed, waiting, silence, sound, camera, time of day, world events, tour seen, the gift of a game seen, last name and piece, player tokens | the browser's `localStorage`; the room does not know them |
| that the flight of this tab was shown | the browser's `sessionStorage` |
| names of spaces and groups; lines of places, cards and fees; prices and rents | not stored: `i18n/uk.ts`, `talk/places.js` and `BOARD` in code |

## Writes

| Use case | Rows | In one transaction |
| --- | --- | --- |
| create | insert `room` and the host's `seats`; without friends the first state too, `status 'active'` | yes |
| sit down | insert `seats` | yes |
| start | update `room`: the first state, `status 'active'`, `started_at`, the first deadline | yes, together with setting the alarm |
| an accepted action, a missed deadline | update `room` (state, version, deadline, on finish the status), insert one `batches` row; `seats.away` when it changes | yes, together with setting the alarm |
| the counter has a report | `room.reported` | one statement, after the answer of the counter |
| a person comes, comes back or goes | `room.deadline_at` and `seats.away`, each only when it changes | yes, together with setting the alarm |

One batch is one row on purpose: the host counts written rows, and a batch has about 11 events. The batch
that finishes a game also sets every `away` back to 0: after it only `reported` changes, and the application deletes nothing.

**Written rows**, an alarm that is set counted as one:

| Moment | Before the counter | With it |
| --- | --- | --- |
| an action | 2, or 3 with a deadline | the same |
| the first action of a person | the same 2 or 3 | 2 more: `reported` and the row in the counter; a third, the alarm, when no deadline sets one |
| the end | 2 | 3 more: the alarm, `reported`, `finished_at` in the counter |

So the counter costs a game at most 6 rows; a short game of 59 actions wrote 118 without it (measured in the local engine). Creating
a game writes 16 rows with its tables, 13 before schema step 1. A counter that is away costs a waiting room one row every 10 minutes.

## Queries

Missed batches for `hello { after }`; before it the room checks that `after` is 0 or a `version` of this table:

```sql
SELECT version, events FROM batches WHERE version > ? ORDER BY version;
```

The journal after a reload takes the last batches until 40 events are collected:

```sql
SELECT events FROM batches ORDER BY version DESC LIMIT 40;
```

## The counter

One room of another class, the same for all games; on the spare the file `data/counter.db`. A room reports two moments: the first
accepted action of a person and the end. A decision of a bot or a stand-in is not an action of a person, so a table that gathers and
a game in which nobody has decided anything are not counted.

- a report is the row below as the room knows it, so the report of the end alone is enough, and a repeated or late one changes
  nothing
- after every call the shell asks the room what it owes (`owed`), sends it and tells the room that it arrived (`counted`). The game
  does not wait for that and does not fail with it
- in the call that makes a report due the room also sets its alarm, 10 minutes ahead at most (`REPORT_SECONDS`): a report that was
  lost, with the process too, is sent again when it rings, also when nobody opens the game any more. The deadline keeps its time: the
  alarm rings for whichever is first. The spare has no alarm for a closed game: its process keeps the names of the games that owe,
  and looks through all files when it starts
- a room of an older version gets both columns in schema step 1. When it has a move it counts as started

```sql
CREATE TABLE games (
  game_id     TEXT PRIMARY KEY,
  mode        TEXT NOT NULL CHECK (mode IN ('long', 'short')),
  people      INTEGER NOT NULL CHECK (people BETWEEN 1 AND 4),
  started_at  TEXT NOT NULL,                           -- of the game; the row appears with the first report
  finished_at TEXT
) WITHOUT ROWID;                                       -- one written row for a game instead of two
```

`/metrics` reads this table once for each request and counts in code (`src/stats/counter.ts`): the host counts read rows as well. At
one request a minute the free 5 million a day last for about 3 400 games. The same by hand, first the completion rate of the idea
brief: `:cutoff` is the ISO time one hour ago; `friends` is 1 for a game of two or more people.

```sql
SELECT mode, people > 1 AS friends, COUNT(*) AS started, COUNT(finished_at) AS finished
FROM games
WHERE started_at < :cutoff
GROUP BY mode, friends;
```

The length of finished games in minutes, for the counter-metric:

```sql
SELECT mode, people > 1 AS friends, (julianday(finished_at) - julianday(started_at)) * 1440 AS minutes
FROM games
WHERE finished_at IS NOT NULL;
```

## Not in the model

- users, sessions, a list of open games: there are none
- a table per seat's cash or per deed: the state is read and written whole
- cleaning up old games: a long game takes roughly 150 KB with its events (an estimate), so 10 000 games are 1.5 GB. A room can
  delete itself by its alarm; it is worth writing when the space gets near the limit of the plan, not before
