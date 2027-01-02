# Protocol: a browser and a room

The contract of the socket. The types and the check of incoming messages live in `packages/protocol`; the HTTP part is
[openapi.yaml](../openapi.yaml), game types are those of [rules.md](rules.md) section 2. Words are from
[glossary.md](glossary.md), the reasons in [ADR-0009](adr/0009-events-go-to-everybody-over-a-websocket.md).

## 1. The way in

| Step | Call | Result |
| --- | --- | --- |
| create | `POST /api/games` with `mode`, `name`, `piece`, `friends` | 201: `gameId`, `seat`, `playerToken`. Without friends the game has started, with friends the table is gathering |
| sit down | `POST /api/games/{gameId}/seats` with `name`, `piece` | 201: `gameId`, `seat`, `playerToken`. Only while gathering |
| connect | `GET /api/games/{gameId}/socket`, a WebSocket | the first message is `hello` (section 2). 404 when there is no such game |

The page stores `playerToken` in `localStorage` under the game id. Where the browser blocks it, the
page keeps it in memory until it is loaded anew. A page without a token connects in the same way and is a viewer.

**Name.** The server takes the string, brings it to NFC, turns every run of control characters, lone surrogates and white space into one space,
trims, and wants 1 to 12 code points. A name another seat of the game has (compared without case) is refused with `name_taken`, a
piece with `piece_taken`. A name is any text, `<b>x</b>` too: it is never put into HTML, SQL or a log line, and the page shows it
as text only.

## 2. From the browser

Every message is a JSON object with `type`, at most 4 KB. An unknown field or type is refused with `invalid`.

| Message | Fields | Who | Meaning |
| --- | --- | --- | --- |
| `hello` | `token: string \| null`, `after: number \| null`, `rules: number` | everybody, first and once | who I am and what I have: `after` is the version at the end of the page's queue, `null` when it has nothing. `rules` is the `RULES_VERSION` the page was built with. A socket that has not said it hears nothing of the game: only a malformed message is answered, with `invalid` |
| `start` | | the host, while gathering | bots take the free seats, the game begins |
| `act` | `version: number`, `action: Action` | a seat | the action was decided at this version |
| `back` | | a seat that is away, else `conflict` | I am here again |

The room takes the seat of a message from the socket, never from the message. The text `ping` is answered with `pong` without
waking the room; the page sends it every 30 s. When the page takes silence for a lost line is in
[architecture.md](architecture.md) section 7.

## 3. From the room

| Message | Fields | When |
| --- | --- | --- |
| `gathering` | `yourSeat`, `host`, `mode`, `seats`: 4 of `{ name, piece, online } \| null` | after `hello` while gathering, and at every change |
| `snapshot` | `yourSeat`, `host`, `version`, `state: GameState`, `recent: GameEvent[]` | after `hello` when `after` is `null`, unknown or not the end of a batch; to everybody when the host starts |
| `events` | `from: number`, `version: number`, `events: GameEvent[]` | one accepted action with the bot decisions after it; after `hello` one for each missed batch |
| `table` | `seats`: 4 of `{ online, away }`, `deadline: { seat, leftMs } \| null` | after every `snapshot`, after the missed batches of a `hello`, and when something in it changes |
| `refused` | `code`, `message` | to the sender only. Codes: `invalid`, `unauthorized`, `conflict`, `outdated` |

- `recent` holds the last 40 events, oldest first, for the journal, the last bids of an open auction and the facts of the
  result. They are not played
- `online` and `away` are `true` and `false` for a bot
- `leftMs` is a duration and not a time of day: the clocks of two devices differ
- a wrong token gets `refused` with `unauthorized` and the socket goes on as a viewer
- a page whose `rules` differ from the room's gets `refused` with `outdated` and the socket is closed with code 1000. The page
  reloads, at most once for one `RULES_VERSION` of its own, and after that shows a message with a button. A publication does not
  close a sleeping socket, so the room also does this to a socket whose `hello` said other `rules` when it wakes up on the new
  version. Whatever such a socket sends, also the message that woke the room, is ignored
- a viewer gets everything a seat gets, with `yourSeat: null`. A game holds at most 20 sockets; when a new one comes the room
  first closes one that never said `hello`, else the new one, with code 1013

## 4. What a room promises

1. **Written, then sent.** A batch reaches a browser only after its transaction.
2. **One order.** Every socket gets the batches of a game in the order of their versions, each at most once per connection.
3. **`from` is the version before the batch.** A browser whose version differs from `from` has missed something: it closes the
   socket and says `hello` again.
4. **`conflict` changes nothing.** The version was old, the action is illegal now, or it is not this seat's decision. The missing
   batch is already on its way or here.
5. **An action is not repeated by the page.** When the line breaks after `act`, the next `hello` shows by its batches whether it
   was accepted; if not, the buttons are simply there again.
6. **A stored game waits for a person or is finished.** Bot decisions are part of the batch before them; a crash loses at most an
   action that was not answered.

## 5. Presence and the deadline

A person is **present** while at least one socket of their seat is open and the seat is neither away nor bankrupt. A bankrupt person
who watches gets every message and stays `online: true`, but nobody is hurried or played for because of them.

| Question | Answer |
| --- | --- |
| When is there a deadline | the actor is a person, not away, and **another** person is present. So never in a game of one person: it waits for days |
| How long | 45 s for a decision, 20 s for a bid, plus 8 s for each `turnStarted` of a bot in the batch before it (at most 24 s): that is what the page needs to show those turns |
| Who counts | the room, with its alarm. The page only shows `leftMs`, counted from when the message came |
| The time is up | the seat becomes away and the stand-in decides ([rules.md](rules.md) section 11). While the seat is away and another person is present its decisions are made at once |
| The line is lost | nothing at once: the seat is `online: false` and the deadline runs as usual |
| Coming back | `hello` with the seat's token, `back`, or an accepted `act`. The seat is present from the next decision on; a refused `act` changes nothing |
| Nobody else is present | the deadline is dropped and the game stands where it is, away or not, also while bankrupt people watch. The first person still in the game who comes back goes on from there; when a second one is back the deadline is set anew, in full |
| Every person is bankrupt | the bots play the game out in the batch that made it so |
| The room restarts | every socket is closed, so nobody is present: a deadline from before is dropped, and set anew by the rule above |
| The game is finished | no deadline, and nobody is away |

The numbers are proposals: nobody has timed people. They are the constants `DECISION_SECONDS`, `BID_SECONDS`, `WATCH_SECONDS`.

`online`, `away` and the deadline are not part of `GameState` and do not change the version.

## 6. Gathering

- the host is in seat 0 and is the only one who can `start`, with 0 to 3 friends at the table. The `start` of a guest, or a second
  one, is refused with `conflict`, that of a viewer with `unauthorized`
- a friend who has just sat down is `online: false` until the `hello` with their token. `hello` comes once, so a page that was
  watching the table opens a new socket for it
- when several things are wrong the answer of `POST .../seats` names the first of `started`, `full`, `name_taken`, `piece_taken`
- a seat once taken stays taken; closing the page only makes it `online: false`. There is no leaving and no kicking in the first
  version
- the length was chosen by the host and is shown to everybody
- after the start the link is for watching: `POST .../seats` answers 409 `started`
- the gift of a short game is dealt at the start
- a friend who is not there at the start is not away: the deadline waits for them as for anybody (section 5)

## 7. One turn, for example

A is in seat 0, a bot in seat 1, B in seat 2.

```
A: act { version: 41, action: { type: 'roll' } }
room -> all: events { from: 41, version: 49, events: [rolled, moved, rentPaid, turnStarted 1, rolled, moved, taxPaid, turnStarted 2] }
room -> all: table { seats: [...], deadline: { seat: 2, leftMs: 53000 } }
B: act { version: 49, action: { type: 'roll' } }
```
