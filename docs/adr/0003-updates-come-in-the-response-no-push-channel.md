# 0003. Updates come in the response to the person's request; no push channel yet

- **Status:** Superseded by [ADR-0009](0009-events-go-to-everybody-over-a-websocket.md) on 2026-12-31. No code was written against it
- **Date:** 2026-12-30

## Context

The final has one person per game and three bots. The research sketch proposed actions by POST and news over
SSE. A push channel earns its place when something happens in a game that its client did not cause: another
person's move, a timer.

## Options

1. **SSE** for events, POST for actions. The same event would reach the client twice (in the response and on
   the stream) or the response would have to be empty and the client wait for the stream; a reverse proxy has
   to be told not to buffer; reconnection needs a cursor.
2. **WebSocket.** The same, plus a second protocol for actions.
3. **The response carries everything.** The server runs the bot turns inside the person's request and returns
   their events with the person's own.
4. **Bots on a server timer**, the client polls. Bot turns would arrive at the pace of the poll, and a stored
   game could be left waiting for a bot after a crash.

## Decision

Option 3. One request, one response with `{ version, state, events }`. The client plays the events at its own
pace and reads the game with `GET` after a reload or a conflict.

## Consequences

- no long-lived connection, nothing to reconnect, nothing special in a proxy
- a stored game is always waiting for the person or finished
- the pace of the bots is a matter of the client alone: the 4 speeds, "wait for me", a hidden tab and the
  play-out after the person's bankruptcy need nothing from the server
- a bot's turn can stop in the middle: an auction asks the person. The response then ends with `bidAsked` for
  seat 0, and the next request carries the bid and brings the rest of that turn
- two tabs on one game do not see each other's moves until they act or reload. The stale tab gets a 409 and
  reads the game again
- a room by link, if it is taken, will need push. `game_events` with `seq` equal to the version is the cursor for it: a stream of
  events after a given version is an addition, not a rewrite
