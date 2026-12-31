# 0002. A game is one JSON row with a version; an action is one synchronous call

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

A move changes several things that must land together: cash of two seats, a deed, the turn. Two actions for
one game can arrive at once (a double click, two tabs, two people). A game lives in its own room with its own small
SQLite database ([ADR-0007](0007-a-room-on-durable-objects-node-as-the-spare.md)); the room handles one message at a time and
its storage is synchronous. The state of a game is about 2 KB and is always needed whole.

## Options

1. **Normalized tables** (seats, deeds, balances) updated in a transaction. Several tables and a mapping
   layer for a state nobody ever queries by part; every new rule is a migration.
2. **Event sourcing**: store only events, rebuild the state by folding them on every request. Works, but a
   request then costs a fold over hundreds of events, and an old event format must be readable forever.
3. **One row**: the state as JSON, a `version`, and the events appended to a second table in the same transaction.

## Decision

Option 3. `version` is the number of events of the game. An action names the version it was made against;
the room compares, applies, writes, with no `await` in between, and only then sends the events.

## Consequences

- all writes of a move land together because there is one row and one transaction
- two actions at once cannot interleave: the second sees a newer version and is refused with `conflict`. No lock,
  no queue
- the engine's types are the storage format. The room stores `RULES_VERSION` beside the state. A room that wakes up with an
  older one upgrades the state if the code knows how, otherwise the game is closed with a message. There is no migration over all
  games: each room upgrades itself when somebody opens it
- a batch of events is one row, not a row per event: the free plan of the host counts written rows
- nobody can ask one database about all games. The numbers of the adoption metric are sent by each room to one shared counter
  ([data-model.md](../data-model.md))
- an `await` inside the call would break the guarantee
