# 0001. The rules are a pure package, and state is the fold of events

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

The rules are the part of the product where a mistake costs a seat its money, and they are needed in three
places: the room decides a move, the tests check thousands of games, the browser shows what happened step by
step. The 3D scene plays a turn as a sequence (dice, move, rent), and the cash counters must change in step
with it, not jump to the final numbers when the news arrives.

## Options

1. **Rules inside the server**, the client gets the final state and animates from a diff. The diff does not
   say in which order things happened, and the client would guess.
2. **A pure package returning `{ state, events }`**, events being a description for the screen only. The
   client still needs the state after each event and would keep its own small copy of the rules to get it.
3. **A pure package where events are the only way state changes**: `apply` decides and emits events, `evolve`
   applies one event to a state. Server and browser import the same `evolve`.

## Decision

Option 3. `packages/rules` has no I/O, no clock and no randomness; the dice, the card and
the bots' nerve arrive as `Chance`, the gift of a short game as `Deal`.
`apply(state, seat, action, chance)` returns the events and the state they fold to.

## Consequences

- a test passes the dice it wants and reads the events; no mocks
- every browser at the table replays a batch event by event with the same code the room used, so what is shown after
  the last event is the room's state by construction. The room sends events only, not the state after them
- events are complete by construction: a change that no event carries cannot happen
- every rule is written as "read the state, emit an event", which is a habit to keep. The test "state equals
  the fold of events" catches a change made any other way
- the first state is given, not folded: it comes from `createGame`, with the gift of a short game in it
- the stored events are a readable history of a game, although the game is not rebuilt from them
  ([ADR-0002](0002-store-a-game-as-one-json-row-with-a-version.md))
- the state holds facts and no sentence: with several people at one table «ви» means somebody else in every browser
- the package knows no runtime, so moving the room from one to another
  ([ADR-0007](0007-a-room-on-durable-objects-node-as-the-spare.md)) does not touch a rule
- the whole state is public. A hidden deck would need a second, filtered state type; drawing the card as part
  of `Chance` avoids it
