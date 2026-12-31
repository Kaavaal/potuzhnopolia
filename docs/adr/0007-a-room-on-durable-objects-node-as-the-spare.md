# 0007. A game is a room on Durable Objects, with Node as the spare

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

The game is played online with friends and alone against bots. Friends are in other networks, so the game needs a public HTTPS
address; there is no server and no domain. The reviewer must also be able to start everything on a laptop without the internet. A
game is small (2 KB of state, one decision every few seconds), lasts under half an hour and concerns at most four people.

Measured on an M4 Pro, 500 rooms, 2000 sockets, 500 turns a second, each written to SQLite: every candidate answers within 1 to 3
ms at p95. From Kyiv to the nearest region the network takes about 51 ms (published figures of others, not measured by us). So the
speed of the runtime decides nothing.

## Options

1. **One Node process with `ws` and `node:sqlite`.** Simple and known. Needs a server, a domain, TLS and somebody who looks after
   them.
2. **Cloudflare Durable Objects**: one object per game with its own SQLite, its sockets and one alarm; it sleeps while people think.
   Public address on the free plan. A vendor.
3. **A ready game server** (Colyseus) or database (SpacetimeDB, Convex). They synchronise state, we need events in order; they want
   the game built around their tables.
4. **Phoenix, Go, Rust.** Good rooms, but the rules would be written twice or called through a bridge.

## Decision

Option 2, with option 1 kept working as the spare. All the logic of a room is one class, `Room`, that knows neither: it gets a
small SQL interface, a clock, an alarm and a list of sockets. Two thin shells give it those, one for Cloudflare and one for Node.

## Consequences

- one message at a time per game, storage in the same place: the two-actions problem of
  [ADR-0002](0002-store-a-game-as-one-json-row-with-a-version.md) is solved by the shape
- `pnpm start` runs the same code on a laptop in the local engine (`wrangler dev`), without an account and without the internet;
  checked with the outgoing network closed
- the same tests of a full game run against both shells, so the spare cannot rot. We move to it if the address is not reachable
  for the players, or the terms or limits stop fitting
- the object has one alarm. It belongs to the deadline of a decision; the report to the shared counter shares it, because it may
  come late: the alarm rings for whichever is first, and the deadline is checked against the clock
- the free plan: 100 000 written rows a day are the tightest limit. An action writes 2 rows, 3 with a
  deadline, and one more when the room slept before it (counted in the local engine; an alarm that is set is a row). So at least 25
  000 actions or 50 to 80 games a day (300 to 500 actions a game is a guess). Above it the game stops until midnight UTC; no bill
  comes
- a room is asked to live in Eastern Europe (`locationHint: 'eeur'`). It is a wish, not a promise, and a room never moves
- waking up runs the constructor again: everything a room must remember is in its database or attached to its sockets
- publishing needs the owner's Cloudflare account. Development and the laptop do not
- not checked: the real network, the address from Ukrainian providers. Slice 1 does it with a trial publication
