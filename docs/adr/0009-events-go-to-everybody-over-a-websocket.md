# 0009. Events go to everybody over a WebSocket, once and in order

- **Status:** Accepted
- **Date:** 2026-12-31. Replaces [ADR-0003](0003-updates-come-in-the-response-no-push-channel.md)

## Context

With friends at the table things happen in a game that this browser did not cause: another person's move, a missed deadline,
somebody coming back. ADR-0003 answered the person's own request and said that a room by link would replace it. The scene needs
events in order, not a new state.

## Options

1. **POST for actions, server-sent events for news.** Two channels; the actor gets the same event twice.
2. **A WebSocket for both.** One channel, one order for everybody.
3. **Polling.** Seconds of delay and most requests for nothing.

And for the way in: a game with bots only could keep the simple request and response, and the socket could come with the friends
slice.

## Decision

Option 2, **from the first slice and also for a game with bots**. Otherwise the client, the store and the tests of slice 1 would
be written again in slice 6. HTTP is left for what must answer before a socket exists: create a game, take a seat, health.

An accepted action produces one batch of events. The room writes it, then sends it to every socket of the game, the actor's too. A
browser that comes back names its version and gets the batches after it, or the whole state if it has none.

## Consequences

- all browsers of a table see the same events in the same order; the state after them is the same by ADR-0001
- a broken connection is ordinary: connect again, say `hello` with the version, play what was missed. A sent action is never
  repeated by the client itself: the batches that come back say whether it was accepted
- the bots' turns still come in the batch of the action before them, so their speed on the screen stays a matter of each browser
- messages are not in `openapi.yaml`: they are types in `packages/protocol`, described in [protocol.md](../protocol.md) and
  checked where they come in
- the socket sleeps with the room: thinking for ten minutes costs nothing
