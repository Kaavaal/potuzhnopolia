# 0004. A player token per seat instead of accounts

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

A game starts with one press and nobody signs in. The room still has to know which seat an action comes from: up to four people
play one game, and the link that invites them can be opened by anybody.

## Options

1. **The game id is the secret.** Whoever has the link can play. The link cannot be shown to anyone, and two
   people in one game could not be told apart.
2. **A session cookie.** Works in one browser without client code, but it needs cookie settings for the
   deployment, protection against cross-site requests, and it makes API tests carry a cookie jar.
3. **A random token returned once when the game is created**, stored by the browser, sent to the room
   when the socket opens. The room stores its hash.

## Decision

Option 3, one token for each person's seat. `POST /api/games` returns the token of the host's seat, `POST
/api/games/{gameId}/seats` that of a friend (32 random bytes, base64url). The room keeps the SHA-256 of each and compares in
constant time.

A browser cannot set a header on a WebSocket, so the token travels in the first message, `hello`, never in the address: addresses end
up in logs and in history. The room then knows the seat of the socket; no later message names a seat.

## Consequences

- no personal data and no login. A name is a word a person typed for one game
- the link lets a friend sit down while the table is gathering, and lets anybody watch after the start. Before the start it is worth
  keeping among friends
- a cleared browser storage loses the seat. Acceptable: a game lasts 10 to 25 minutes, and with friends a stand-in plays it
- a seat cannot be moved to another device: the token would have to travel in a link
- creating games and taking seats is open to anyone, so both routes have a rate limit for each address
  ([architecture.md](../architecture.md) section 15)
