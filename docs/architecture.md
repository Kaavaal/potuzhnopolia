# Architecture

Inputs: [PRD.md](PRD.md), [rules.md](rules.md), [glossary.md](glossary.md). Decisions with their reasons are in
[adr/](adr/), the messages between a browser and a room in [protocol.md](protocol.md).

## 1. Shape

One repository, four packages. Every game lives in its own room.

```mermaid
graph LR
  web["apps/web<br/>Svelte page, Three.js scene"] -- "WebSocket: actions, events" --> room["apps/server: Room<br/>one per game"]
  web -- "HTTP: create, sit down" --> room
  web -- "evolve, legalActions" --> rules["packages/rules<br/>pure engine"]
  room -- "apply, runBots" --> rules
  web --> protocol["packages/protocol<br/>message types and checks"]
  room --> protocol
  protocol --> rules
  room --> db[("SQLite of this room")]
```

- `packages/rules` decides everything about the game and knows nothing about the network, storage or the screen
- `packages/protocol` is what the two apps say to each other: message types, the check of an incoming message, the check of a name
- `apps/server` owns games: a room draws the dice, calls the engine, stores the result and tells everybody
- `apps/web` shows a game and sends a person's actions. It never decides a rule; it uses `evolve` to replay
  events, `legalActions` to enable buttons and the queries (`rentFor`, `nextBid`, `tradeAnswer`, `standings`) to show numbers

The server also serves the built web files, so there is one origin and no CORS.

**Stack**, exact versions, as measured in the stack study of 2026-12-31:

| Part | Taken |
| --- | --- |
| Language, packages | TypeScript 7.1, pnpm 12 workspace, Node 24.11 or newer for the tools |
| Page | Svelte 5.64, Vite 8.4. No router, no state library, no CSS framework: two screens, one store, the look's own CSS and the native `<dialog>` |
| Scene | `three` 0.188.0 on WebGL, no Threlte |
| Room | Cloudflare Durable Objects with their SQLite and sleeping WebSockets, `wrangler` 4.177. Spare: Node 26 LTS, `ws`, `node:sqlite`, `sirv` for the files |
| Checks | Vitest 5, Playwright 1.66, Biome 2.6, dependency-cruiser 18, `svelte-check`, Ajv for the contract test |

`typescript-eslint` does not take TypeScript 7 yet, hence Biome. `svelte-check` checks components with TypeScript 7.1 through
the content mapper `@sveltejs/ts-content-mapper`; it calls this support experimental, and `test/arch.test.ts` proves that it still
finds an error.

**Commands**

| Command | What it does |
| --- | --- |
| `pnpm start` | builds the web and starts the game at `http://localhost:8787` in the local engine of Durable Objects. No account, no internet after `pnpm install`. Phones in the same Wi-Fi can open it too |
| `pnpm start:node` | the same game on the spare: one Node process, one SQLite file per game in `data/` |
| `pnpm dev` | Vite with reload, `/api` and its sockets go to a local room |
| `pnpm check` | format, lint, types, tests, `arch:check`: the gate before a commit |
| `pnpm test:coverage` | the aimed tests of the rules, without the whole games of the simulation and the saved game, with their coverage floors; CI runs it as a job beside `check` |
| `pnpm test:game` | builds the page and plays whole games in a real browser (section 16) against both shells, on the still board (`--project still`, a CI job of its own, it needs no graphics card) and on the 3D one (`--project 3d`) |
| `pnpm run release` | publishes the head of `main` from a clean tree, `--dry-run` without an account or an upload; needs the owner's Cloudflare account, started by hand ([release.md](release.md)). Not `pnpm deploy`: that is a command of pnpm itself |

## 2. Packages and folders

```
packages/rules/                 @game/rules
  src/types.ts                  GameState, Seat, Deed, Auction, Trade, Action, GameEvent, Chance, Step
  src/board.ts                  BOARD, GROUPS, CARDS, constants
  src/evolve.ts                 evolve
  src/apply.ts                  createGame; apply: checks the action and runs its handler
  src/turn.ts                   after-landing and the end of a turn
  src/landing.ts                landing by space type, cards
  src/auction.ts                start, next seat to ask, end
  src/trade.ts                  canTrade, tradeAllowed, position, tradeAnswer, the bot's offer
  src/deal.ts                   drawDeal, the gift of a short game
  src/payment.ts                payment, liquidation, bankruptcy, finish
  src/queries.ts                actor, legalActions, canOffer, holdsDistrict, rentFor, nextBid, netWorth, standings
  src/bots.ts                   botAction, runBots
  src/index.ts                  the public API of rules.md section 1, nothing else
  test/                         unit tests, the simulation of 1000 games of each mode, a saved game in fixtures/

packages/protocol/              @game/protocol
  src/messages.ts               types of protocol.md, bodies of openapi.yaml; parseClientMessage(text): ClientMessage | null
  src/name.ts                   cleanName(text): string | null; sameName(a, b), without regard to case

apps/server/                    @game/server
  wrangler.jsonc                the object classes, the rate limit, static files with a fallback to index.html
  src/room/room.ts              Room: hello, start, act, back, alarm. All the logic of a game on the server
  src/room/store.ts             reads and writes the tables of data-model.md through `Sql`
  src/room/schema.ts            the schema steps, applied when a room wakes up
  src/room/seating.ts           who sits where, names and pieces of the bots
  src/room/deadline.ts          until when the room waits, and for whom the stand-in decides: pure functions
  src/room/chance.ts            ChanceSource: crypto, or derived from CHANCE_SEED
  src/room/ports.ts             Sql, Clock, Alarm, Sockets: what a shell must give; Report: what the counter is told
  src/room/incoming.ts          what is waited for before a room is called: the hash of a player token
  src/http.ts                   the routes of openapi.yaml, the same for both shells
  src/limit.ts                  how many games and seats an address may ask for, on the spare
  src/shell/cloudflare.ts       the Worker and the Durable Object classes around Room and Counter; the region wish,
                                passed at get()
  src/shell/node.ts             http, ws, node:sqlite and timers around Room and Counter
  src/shell/sqlite.ts           `Sql` over node:sqlite, for the spare and the tests
  ts-hooks.js                   lets Node run the sources: an import that ends in .js finds the .ts file
  src/stats/counter.ts          the shared counter of all games and the text of /metrics
  test/helpers/room.ts          makeTestRoom(): a Room with a database in memory, fake sockets, a fake clock
  test/fixtures/                a room stored by an older version: it must still open
  test/room/, test/stats/, test/http.test.ts, test/limit.test.ts, test/start.test.ts
  test/shells/                  one list for both shells; it validates every HTTP answer against openapi.yaml. The deadline and
                                a lost report are tried on shortWorker.ts and shortNode.ts, the same shells with the times of short.ts

apps/web/                       @game/web
  index.html
  public/fonts/                 Unbounded, Golos Text, Oswald with their licences
  public/img/                   the still board, the pictures of the 40 spaces and of the pieces in each seat's colour, made from
                                the models
  src/main.ts                   picks the screen by location.pathname, "/" or "/g/{gameId}", and takes down the one before it
  src/openGame.svelte.ts        one open game: the session, the table, the scene, the layer and the sound put together, and
                                everything taken down when the game is left
  src/api/client.ts             createGame, takeSeat; the player token in localStorage, and in the memory of the page
  src/api/connection.ts         the socket: hello, ping, reconnect with growing pauses, send
  src/game/store.svelte.ts      shown state, version, the queue of events, table (presence), until when the room waits
  src/game/view.ts              the typed face of the store: what a component may read and call, what a frame loop reads
  src/game/session.ts           one game: the connection, the store, playback and the subscribers put together
  src/game/deal.ts              what a deal does to the districts of both sides, for the window and the texts
  src/game/playback.ts          takes events from the queue, tells the subscribers, keeps the pace
  src/game/subscribers.ts       the type Subscriber; tells an event to each one in its own try; who came and left, the last seconds
  src/game/settings.svelte.ts   camera, time of day, world events, speed, wait, sound and the two volumes behind localStorage; the silence is kept by listen/talk.ts
  src/table/                    Svelte components: Start, Gathering, GameScreen, Gift, Standings, MainButton, Menu, Window, Panel,
                                Places, Settings, PlaceCard, SaleWindow, Auction, BuildBar, BuildButton, TradeWindow, OfferWindow,
                                CardWindow, Pound, Recap, Journal, Rules, Finale, Result, ConnectionBar, ConnectionPlate;
                                Sum is a short sum that a screen reader gets in full;
                                mainButton, standings, card, build, auction, trade, placesList (.ts) are pure functions; Person is the
                                name and the piece of Start and Gathering, me.ts remembers them; TimeLeft is the time the room still waits;
                                gift.ts reads the gift off the first state and remembers that it was told; Tour lights the real
                                controls one by one, tour.ts has its steps, the place of its card and the memory of it; go.ts moves
                                to another address without a load; CameraButtons and Flight draw what camera.ts describes and openGame does
  src/over/                     the layer over the scene, one imperative module: labels, toasts, bubble, hint, flying coins,
                                the line of the town, the stamp «Продано!»
  src/listen/                   the subscribers: scene.ts, toasts.ts, auction.ts, journal.ts, talk.ts, sound.ts, book.ts,
                                finale.ts; spoken.ts: what the live region says at once;
                                town.ts picks the line of a thing of the town: a pressed one, a floor, the tow truck
  src/talk/                     the look's talk/: when.js decides when, talk.js, places.js and town.js are texts; the rule is in its README.md
  src/sound/                    the sounds made in code, the desk with its volumes, page.ts: first press, hidden page, town
  src/finale/                   the rows of the result and who is first (two or more in a draw), the facts of this game, the line of
                                a bot that has won, the picture to save
  src/scene/look/               the look's scene, models, town, effects, party, pieces and world (section 12)
  src/scene/index.ts            typed wrapper, loadScene() by dynamic import
  src/scene/lookInput.ts        the look's inputs from the board and the state, the map of space types
  src/scene/still.ts            the still board without WebGL; podium.ts is its finale
  dev/                          the scene alone with a fixed state (`pnpm --filter @game/web dev`, /dev/scene.html), the layer
                                over it (/dev/over.html), the sound alone (/dev/sound.html), pictures.mjs
  e2e/                          the scene, the layer, the sound, the table, its windows, the tour and the finale in a browser:
                                `pnpm --filter @game/web test:browser`, not in `pnpm check`. game/ holds the whole games of `pnpm test:game`:
                                both shells, both lengths, friends at one table, two tabs of one person, the windows of the menu, the tour, a reload, a room killed and
                                started again, an auction won, a floor built, trades with a bot and between two people, no internet,
                                no sound, ten games left, a lost graphics card, a game of each length with the keyboard alone (keys.ts);
                                start.spec.ts also weighs what the start screen loads.
                                world.spec.ts holds the camera, the flight, the town, the view settings, the scene that rests and
                                the words over the whole range of the camera; holds.spec.ts a reload, a lost or silent line, a second tab
                                and a viewer in every phase; states.spec.ts the measured lines of design-spec.md section 16. states.walk.ts
                                draws every state into docs/design/screens/states/, by hand: `pnpm --filter @game/web walk`
  src/i18n/uk.ts                every other text; names of spaces and groups by id
  src/i18n/names.ts             the forms of the bots' names; a person's name has one form
  src/i18n/money.ts             the one function that writes a sum, short and in full
  src/i18n/cards.ts             what a drawn card does, in a few words
  src/tokens.css                palette and roles from the look
  src/fonts.css                 the @font-face rules of public/fonts, imported once by the page and by dev/

openapi.yaml, redocly.yaml      the HTTP contract and its lint rules
scripts/release.mjs             `pnpm run release`
.github/workflows/release.yml   the same, started by hand in GitHub, after the jobs of ci.yml
docs/                           these documents
monitoring/                     compose.yaml with Prometheus and Grafana, the dashboard of the adoption metric
```

`Room` has no layers inside: a class of a few hundred lines over a store and the engine. The seam that earns its place is `ports.ts`,
because two shells and the tests stand behind it.

## 3. Naming

- words come from the glossary. Never `player` for a seat, `tile` or `cell` for a space, `property` for a deed, `house` for a
  floor, `token` for a piece. The look's own files keep their words (`tiles`, `houses`, `token`); the wrapper translates
- space types say what a space is: `transport`, `connection`, `cashback`, `notice`. The look's `ferry`, `util`, `mail` and
  `bottle` come from an old theme of a port; they are translated by one map in `scene/lookInput.ts` and occur nowhere else. Renamed
  before the first stored game, later it would be an upgrade of every room
- a bot profile is `cautious`, `steady` or `bold` everywhere, in `talk/` too; the look's `careful` is `cautious`
- actions are verbs in the imperative (`roll`, `buy`), events are facts in the past (`rolled`, `deedBought`)
- a space is referred to by its index `i` in state, events and messages; `id` is for texts and art. No text is looked up by a
  Ukrainian name
- the working title appears in `apps/web/src/i18n/uk.ts` and in the documents only. Package names, the
  Worker and metric names use `game`, so a rename touches one line
- files: `camelCase.ts`, Svelte components `PascalCase.svelte`, tests `<subject>.test.ts`; relative imports end
  in `.js`, type-only imports use `import type`
- database: `snake_case` tables and columns; JSON: `camelCase`

## 4. Dependency rule

```
apps/web  ->  packages/protocol  <-  apps/server
    \_________  packages/rules  _________/          protocol -> rules (types only)
inside the server:   shell  ->  http, limit, room, stats;   http  ->  room/incoming;   stats  ->  room/ports;   room  ->  ports, @game/rules, @game/protocol
inside the web:      table, listen  ->  game, over, scene, talk, sound, finale;   game  ->  api;   table/newGame, table/Gathering  ->  api/client;   finale  ->  scene, talk, listen/board (the names of places);   i18n is open to all but scene and sound
```

| Rule | Enforced by |
| --- | --- |
| `packages/rules` imports nothing outside itself | dependency-cruiser `rules-pure`; its tsconfig has `lib: ["ES2023"]` and `types: []`, so `document` or `process` do not compile |
| the apps never import each other; a package never imports an app | dependency-cruiser `no-app-to-app` |
| a package is imported only through its `index.ts` | `exports` in its `package.json` |
| `room/` imports nothing of Cloudflare, Node, `ws` or `shell/` | dependency-cruiser `room-knows-no-shell` |
| `three` is imported only under `apps/web/src/scene/` | dependency-cruiser `three-only-in-scene` |
| `scene/look`, `talk/` and `sound/` import nothing from the rest of the web app nor Svelte; every other file of `scene/` only types of `@game/rules` | dependency-cruiser `scene-standalone` |
| `game/` imports neither `listen/` nor `table/`: playback does not know who listens | dependency-cruiser `playback-knows-no-listener` |
| no cycles | dependency-cruiser `no-circular` |
| no `{@html`, `innerHTML`, `outerHTML` or `insertAdjacentHTML` outside `scene/look` | a test that searches the sources |
| nothing compares a seat with a literal 0 in `apps/web` and `room/`, except `seating.ts` | the same test (`seat === 0`, `seats[0]`, `yourSeat === 0`), and AC-43 with a person in seat 2 |
| no `Math.random`, `Date` or `performance` in the code of `packages/rules/src`: chance and time are arguments | the same test |
| no Cyrillic in the code of `apps/web/src` outside `i18n/`, `talk/` and `scene/`; comments do not count | the same test |
| no colour literal in the code of `apps/web/src` outside `tokens.css` and `scene/` | the same test, for a hex, a colour function, and a common colour name written directly after a property that takes a colour. Review: other names, conditional or multi-line values, a hex of letters only (`#abcdef`) held in a variable |
| no sum written by hand in the code of `apps/web/src` outside `i18n/money.ts` and `scene/` | the same test, for a number formatted by the browser, and «₴», «тис» or «млн» written after a digit or joined to a value |
| no promise is left unhandled in the TypeScript of `apps/` and `packages/`, `scene/look/` aside | Biome `noFloatingPromises` in `pnpm check`. It reads the types of our own code and `fetch`, not the promises of the DOM or Node APIs (`play()`, `readFile`), nor a handler written in the markup of a component: review |
| a rule is decided only in `packages/rules` | review: no price, rent or phase check in `apps/` |
| state changes only in `evolve` | the invariant test "state equals the fold of events" (rules.md section 12) |

What `pnpm check` runs is in section 1.

## 5. One action, one synchronous call

`room.act(socket, { version, action })`:

1. the seat of the socket, set by `hello`; a viewer: `unauthorized`
2. compare `version` with the stored one; different: `conflict`
3. `apply(state, seat, action, chance.next())`; `IllegalAction` (not this seat's decision, not legal now) becomes `conflict`
4. `runBots(state, chance.next, away)`: every decision of a bot or a stand-in up to the next one of a present person or the end
5. in one transaction: the new state, `version + events.length`, the status columns, the batch, the new deadline
6. send `events` to every socket, then `table` if presence or the deadline changed

No method of a room is async: the one thing to wait for, the hash of a player token, is done by the caller, which passes the
hash in (`incoming.ts`, `http.ts`), and `test/sources.test.ts` refuses `await` in `room.ts` and `store.ts`. So there is no
`await` between step 1 and step 5, and a room handles one message at a time, so **two actions at once** cannot mix:
the second arrives with an old `version` and gets `conflict`. The same path covers a double click, a second tab and two people.

A missed deadline is the same call: the alarm marks the seat away, and step 4 begins with `botAction` for it. The alarm may fire
twice, so it first compares the stored deadline with the clock and does nothing if it has moved. An alarm that fires a moment too
early is set again. One that finds nobody else present, after a restart that closed every socket, only drops the deadline.

A `hello` of a seat, `back` and the close of a seat's last socket are steps 4 to 6 without an action: they write and tell only
what has changed.

After a call the shell sends what the room owes to the shared counter ([data-model.md](data-model.md), "The counter"). The same alarm
sends a lost report again.

Which seats are passed as `away` follows protocol.md section 5: the away seats while another person is present, none otherwise.
When every person is bankrupt the actor is always a bot, and the call ends with `gameFinished`. A start runs step 4 as well: when
a bot sits in seat 0, which only tests do, the first batch follows the first state at once.

`chance` is a `ChanceSource`: `next()` returns the next `Chance` (dice, card, nerve), `random()` a number in [0, 1) for the gift
and the names of the bots. A room asks for a new source in every call, naming the version it starts at. By default it uses
`crypto`. With `CHANCE_SEED` set a decision is derived from the seed, that version and its place in the batch, never from
anything a room keeps in memory: an object sleeps after about 10 s without events. So a test or a browser run plays the same
game every time; `makeTestRoom()` can also take a scripted one.

HTTP errors have one shape, `{ error: { code, message } }`: `invalid` 400, `not_found` 404, `name_taken`, `piece_taken`, `full`
and `started` 409, `upgrade_required` 426, `too_many_requests` 429, `internal` 500, `unavailable` 503.

## 6. Storage

Each room has its own small SQLite database: one row with the game, one row per person's seat, one row per batch. The schema
is in [data-model.md](data-model.md); the reason for JSON in one row is
[ADR-0002](adr/0002-store-a-game-as-one-json-row-with-a-version.md).

A room may be put to sleep at any moment and is built again by the next message or alarm. So nothing lives in its memory only: the
state is read from the row, the seat of a socket and the rules version of its page are attached to the socket. Each time it is
built a room sets its alarm again from `deadline_at`: that covers a restart of the Node spare and an alarm the platform gave up
retrying.

## 7. How a browser gets updates

One socket per page ([ADR-0009](adr/0009-events-go-to-everybody-over-a-websocket.md)). `connection.ts` is a small machine with
five states:

| State | What happens | What the page shows |
| --- | --- | --- |
| connecting | open the socket, say `hello { token, after, rules }` | the first time «Завантажуємо гру…», else nothing for 2 s |
| live | batches go to the queue, `act` is allowed | the game |
| lost | the socket closed, or `pong` or the answer to a message did not come in 10 s: again after 0.5, 1, 2, 4, then every 8 s, at once when the browser is `online` or the tab is seen again | after 2 s the bar «З’єднання втрачено, відновлюємо…» in place of the main button, but not while the queue is played nor after the end; the buttons that act are off |
| gone | 404 | «Такої гри немає» |
| outdated | `refused` with `outdated`: the room has newer rules. Nothing is retried; the page reloads once | «Гра оновилася. Перезавантажте сторінку.» with «Оновити», when one reload was not enough |

`act` returns nothing. The page disables the buttons until its batch, a `refused` or a new `hello` comes.

## 8. How the screen plays events

The store keeps `shown` (the state on the screen) and a queue of batches not yet played.

1. A batch arrives and goes to the queue. When its `from` is not the version at the end of the queue, the page reconnects.
2. Playback takes one event, computes `after = evolve(shown, event)` and tells every subscriber `(event, shown, after)`. It waits
   for the scene and for the reading time of the event, then sets `shown = after`. Standings, labels, windows and the turn mark
   are drawn from `shown`, so they change as the event is seen.
3. A person's buttons come from `legalActions(shown, yourSeat)` and work only while the queue is empty. Deals are too many to
   list: `act` asks `canOffer` and `tradeAllowed` of the engine for `proposeTrade`, and nothing else passes outside the list.
4. **An event is applied even if showing it failed.** Each subscriber is called in its own `try`; a scene promise that throws or
   takes longer than 10 s is dropped with a line in the console. One broken animation froze the whole mock-up for good.
   A window that waits for a person is not a subscriber: it holds the playback between events, outside this limit.
5. An event `evolve` does not know (the tab is older than the room) cannot be applied: the page logs it, forgets its version and
   says `hello` again, so a snapshot brings the state.

**Subscribers.** Nobody knows the others, and playback knows only the list. Two kinds of sound are not events, the assembly hands
them to `listen/sound.ts`: the footsteps, from the scene's `onStep`, so they keep the time of the walk, and what the podium tells
(a landing, the win, a rocket), from `listen/finale.ts`.

| Subscriber | Does | Waited for |
| --- | --- | --- |
| `listen/scene.ts` | the scene calls of the table below | yes |
| `listen/toasts.ts` | the toast over the board, gone when it is read (the sum over the dice, when the piece has come; with «Чекати на мене» a message of a bot's turn, when the next one comes, an auction opens or the person goes on; what an auction came to moves there from its window), the live region, which at such a stop says the message that stays if it was not said; what the windows of the own card and of a forced sale show | only its reading time |
| `listen/auction.ts` | the last answer of each seat for the auction window, the live region: collected until the next seat is asked or the auction ends, so that it is said in one piece. It comes after `toasts.ts` | no |
| `listen/journal.ts` | one line in the journal, the recap; the live region gets the lines of it that were not said before | no |
| `listen/talk.ts` | asks `talk/when.js`, shows a bubble | no |
| `listen/sound.ts` | a sound, the person's own ones full, others softer | no |
| `listen/book.ts` | remembers the events of this game for the facts of the result; none when the page has missed a part | no |
| `over/` | the coins and sums of a payment, the stamp «Продано!»; the rest of it is drawn from `shown` and the toast | no |
| `listen/finale.ts` | the podium after the last event, which then stays beside the result; tells the sounds when the winner stands | until everybody stands, a press, or the tab is hidden; a message of the room does not end it |

Every text is made here from ids, for the person of this browser: «Ви платите Бублику» in one, «Магнат платить Бублику» in the
other. Windows (purchase, auction, trade, pound, building) are not subscribers: they are drawn from `shown`, so they are right
after a reload too. The windows of the own card and of a forced sale tell of an event, so a snapshot closes them; with
friends the end of the person's time does too ([design-spec.md](design/design-spec.md) section 18).

**Pace.** `playback.ts` holds the look's `Pace`: the four steps with their factors, the reading time of a toast, the walking
speed of a piece. Every pause goes through its `sleep()` or `read()`, every movement gets its factor; a long walk gets a higher
one, so that it ends within the 10 s of a subscriber. A person's turn, the own one or a friend's, has one pace. In an auction a
bot answers at the bots' pace in every turn: playback waits before it tells its `bidPlaced` or `bidPassed`, so the sound, the
window and the live region come together.

| Control | Effect |
| --- | --- |
| «Спокійно», «Звичайно», «Швидко» | factors for pauses, reading and walking in the bots' decisions, their bids in a person's turn too; at once, also for the pause that runs; a walk that has begun keeps its speed |
| «Миттєво» | the bots' events are applied without animation, but `auctionWon` and `auctionUnsold` are shown: a person was asked in that auction; so is a person's answer to a bot's offer, which is the person's decision in the bot's turn; the recap says what happened |
| «Чекати на мене» | playback stops after each bot's turn until «Далі», with its last message on the screen. Chosen in a window, it is decided when the window closes, for the turn that has just ended too; a message that had already gone by then does not come back. No effect at «Миттєво»; not offered when several people play |
| the main button «До мого ходу» | the queue is played to its end without pauses. An auction is never skipped over: the queue ends at a decision |
| a press on the board, Enter, Space | hurries the bot's turn that is being played, or goes on when playback waits. In a person's turn only what moves ends at once, its news are read whole; the bids of bots go without pauses there too, the result of the auction is read |
| an open window, the tour, the flight | playback waits before its next event until it is over (`Pace.hold`). A window that asks holds every turn, the flight too, and the tour in a game with one person, while with friends the tour holds nothing; a window that is only read holds the bots, up to the end of the last one's turn, and only in a game with one person |
| a new batch while an older one is still played | the older one is finished at once, so nobody falls behind the table. It happens only with friends |
| 15 s are left to the person | the queue is played to its end, so that they see what they decide. `session.ts` counts four times a second from the `leftMs` of `table`, by the clock of this page |

A `snapshot` is shown at once without playback; so is everything that came while the page was hidden, and the play-out after the
last person's bankruptcy. The finale is still shown after that play-out, at «Миттєво» and after «До мого ходу». Reduced motion
does not skip: movements end at once, and a result stays long enough to be read.

**What the subscribers do with each event.** Scene calls are the look's; `me` is the own seat.

| Event | Scene | Toast, window, standings | Sound |
| --- | --- | --- | --- |
| `rolled` | `roll(dice, quick)` | the sum, over the dice, once they lie | dice |
| `moved` | `move(seat, path, speed)` | for me the live region: the throw and the place it led to | steps of the piece |
| `salaryPaid`, `cardCollected` | | toast | coins; a good card |
| `purchaseOffered` | | the place card with two buttons, for me only | open |
| `cannotAfford`, `purchaseDeclined` | | toast | |
| `auctionStarted` | | the auction window | open |
| `bidAsked` | | the seat is marked; for me the two buttons wake up | for me: your turn |
| `bidPlaced`, `bidPassed` | | the state of the seat in the window | tap |
| `auctionWon` | `raiseFlag` | stamp «Продано!», the result in the auction window, label, recap | purchase; a whole district |
| `auctionUnsold` | | «Ніхто не взяв» in the auction window | |
| `deedBought` | `raiseFlag` | stamp for me, toast, label | purchase; a whole district |
| `rentPaid` | `pay(seat, to)` | toast in the owner's colour | coins out, coins in, or softer |
| `taxPaid`, `cardPaid`, `finePaid` | `pay(seat, null)` | toast | coins out |
| `cardDrawn` | | the card with its text: a window for me, a toast for others | |
| `sentToJail` | `tow(seat, speed)`, from space 30 and from a card space | toast | the tow truck |
| `jailWaited` | | toast for others | |
| `buildStarted` | | the build bar and the live region for me; the floors of others have their own toasts | |
| `floorBuilt` | `sync` | toast, label | purchase |
| `floorSold`, `deedSold` | `sync` | collected into one toast: a window for me, a recap line for others | coins in |
| `tradeProposed` | | the offer window for `trade.to`; for who does not trade a toast; journal | a proposal |
| `tradeAccepted` | `sync`, `pay` between the two | toast, labels, journal, recap | a handshake with coins; a whole district |
| `tradeDeclined` | | toast, journal | a refusal |
| `wentBankrupt` | the piece leaves the board | the row in the standings turns grey | a bad card |
| `turnStarted` | `turn(seat)`; in a new round `day()` at «За грою» and, in the last one, `worldEvent('last')` | turn mark, round line; recap and hint when it is my turn | my turn; the bell when the last round begins |
| `gameFinished` | `turn(-1)`, `party.start(order, places)` | the finale, then the result window | the win when the winner stands, fireworks |

The space of the open card, of a purchase and of an auction is marked and brought into sight (`highlight`, `reveal`,
`leave`) from the state on the screen, as the windows are, so it is right after a reload too. Before the scene has loaded
nothing is asked of it; when it comes it is `reset` to the end of the event being shown, and so it is after a call that
threw or never ended.

**The layer over the scene.** Names and prices lie in the plane of their spaces and follow the camera every frame; toasts, the
bubble and the hint look for room between them, and an open card moves the camera. This is one imperative module,
`over/`, that reads `shown` and the camera. It is not built from components and keeps nothing in the store. Its measured cost in
the mock-up is 0.4 ms a call. The coins of a payment and the sums at the rows of the standings fly here: the scene's `pay` is only
the gesture of the paying piece. The forced sales of one payment are one sum and one flight, before the payment's own.

**The scene wrapper** builds the look's inputs from `BOARD` and `GameState`: `tiles`, `owner` and `houses` maps from `deeds`, players
with their piece and position, and `me`, the seat the camera follows, `null` for a viewer. Its commands are the whole list the
mock-up's page uses and `reset`, which shows a snapshot at once:

| Group | Calls |
| --- | --- |
| a turn | `roll`, `move`, `jump`, `hop`, `tow`, `pay`, `raiseFlag`, `sync`, `reset`, `highlight`, `turn`, `armed`, `showDice`, `setFast` |
| camera | `setMode`, `usualView`, `zoomBy`, `holdZoom`, `pan`, `camera`, `setPad`, `reveal`, `leave`, `intro`, `skipIntro` |
| light and world | `day`, `worldEvent`, `rare`, `recast` |
| finale | `party.start`, `party.fire`, `party.skip`, `party.stop`, `party.pad`. After a lost context the still board stands the same podium |
| for the layer above | `space`, `tileOf`, `boxes`, `head`, `diceBox`, `dicePoint`, `show` (the picture in a card) |
| life | `loadScene`, `dispose`, `stats` |

`three` and the scene load by dynamic import when the game screen opens and WebGL is available. Without WebGL, or when the context
is lost, `scene/index.ts` returns the same interface drawn on the still board, so no subscriber branches. Until the scene has come
the still picture lies in its place; then it moves under what the camera sees while the scene fades in over it, so nothing jumps.

**Opening and leaving.** `openGame` is the only place that knows the session, the table, the scene, the layer and the sound; each
of them gets the others as functions. It alone arms the dice (`scene.armed`) and gives the scene its room (`setPad`). The address
changes by `history.pushState`, so «Нова гра» and «Back» do not load the page anew: `leave()` closes the socket, stops the
effects, the sounds, the talk and the layer, unmounts the table and disposes the scene, each in its own try.

## 9. Coming back

- **reload or return by the link**: `hello { token, after: null, rules }` gives a `snapshot`: the state is shown without playback, the
  journal, the last answers in an open auction and the book of the game are filled from `recent`. An open purchase, auction, trade, build or pound choice opens its window again
- **the line broke for a moment**: `hello { token, after: version, rules }` gives the missed batches; they are played, the older ones at once
- **no token** (another browser, cleared storage): `yourSeat` is `null`. While gathering the page offers a seat, after the start
  it is a viewer with a button to the start screen
- **away**: a stand-in played meanwhile. The page says so and shows in the recap what happened
- **the room restarted**: sockets close, the same path; the game is in the room's database
- **a new version was published**: a sleeping socket stays open and its room wakes up on the new code. A page built with other
  rules is `outdated` (section 7)

## 10. Who may act without accounts

Taking a seat returns a `playerToken` (32 random bytes, base64url) once. The room keeps only its SHA-256. The browser keeps it
([protocol.md](protocol.md) section 1) and sends it in `hello` ([ADR-0004](adr/0004-a-player-token-per-seat-instead-of-accounts.md)).

- the `gameId` is a random UUID in the address: before the start it lets a friend sit down, after it anyone may watch, nobody act
- the token never appears in an address or a log
- everything another person can type is one name. It is checked by the server, stored with parameters and shown as text

## 11. The contract and the types

- `openapi.yaml` is the HTTP contract, written before code. A test sends a valid and an invalid request to every route and
  validates the answers against its schemas, which forbid unknown fields
- the messages are types in `packages/protocol`, so both sides compile against one source. `parseClientMessage` checks what comes
  in by hand: known type, exact fields, whole numbers in range, at most 4 KB. The room never casts JSON
- what a browser receives comes from its own server and is not checked again
- the proof that both sides agree is AC-23: a full game of each mode through a real socket in both shells, where a client that
  only folds events ends with the room's state
- the schemas of `openapi.yaml` stay in the part of JSON Schema that OpenAPI 3.1 and Ajv's default draft both read

## 12. What the mock-up gives

The mock-up is one page that plays a scripted end of a game, not part of this repository. The trade windows are in its `trade/`,
the phone fixes in its `mobile/`; both were still being joined on 2026-12-31. The source is what lies in its `join/` when slice 1 starts,
so the list is checked against the folder first.

**Moves as it is**, into `apps/web/src/scene/look/`, `src/talk/` and `src/sound/`:

| File of the mock-up | What it is |
| --- | --- |
| `src/table-scene.js`, `src/table-models.js`, `src/table-card.js` | board, camera, dice, moves; the picture in a place's card |
| `src/table-town.js`, `src/table-fx.js` | the town in the middle; dice and coins, reactions of the scene |
| `src/table-finale-scene.js` | the party on the square: podium, fireworks, the camera. Moved with the scene |
| `brands/brands.js` | the models of 28 businesses and 12 other spaces, floors 1 to 5 |
| `pieces/` | the four pieces, their walk, gestures and the tow truck |
| `world/` | the world "Вся Україна", its light and events |
| `talk/when.js`, `talk/talk.js`, `talk/places.js`, `talk/town.js` | when bots speak and what; lines of places, cards, fees and the town. Changed on the way: they are modules, the caller gives the clock and the randomness, `careful` is `cautious`, the lines of places and cards are keyed by the ids of the engine; the town has no lines for the end of the game, nothing is said over the finale |
| `soundKit` and `soundDesk` of `src/table-sound.js` | the sounds, made in code without files, and the volumes |
| `icons/`, `src/table-poster.json` | `icons.js`, and the result saved as **separate compressed image files**: inside the page they were 0.97 of 1.25 MB. `build.mjs` and `poster.mjs` need the mock-up's page: `apps/web/dev/pictures.mjs` draws the pictures in their place |
| `vendor/fonts/` | Unbounded, Golos Text and Oswald only; the other families are not used by the look |

**Moves with changes:**

| Part | What changes |
| --- | --- |
| the CSS of `src/table.html` | colours become the two layers of `tokens.css`, the rest goes into the components |
| `TOKEN_PATH` | to `scene/still.ts`: the still board draws the pieces with it, and `scene/` imports nothing of `table/` |
| `money`, `plural`, accusative forms, group names, rules and toast texts | to `i18n/` and `table/`; every number in a text comes from `packages/rules`, every text is keyed by id |
| `Pace`, `sleep`, `gate` of `src/table-core.js`, `table-fx-ui.js` | to `game/playback.ts`, typed |
| placing of labels, toasts, the bubble and its tail, the hint, room for a card | to `over/` as functions with their numbers |
| placing of the tour's card | to `table/tour.ts` as a function with its numbers |
| the listening half of `src/table-sound.js`, the facts and the picture of `src/table-finale.js` | to `listen/` and `finale/`; they hear events instead of wrapping functions of the page |
| `trade/src/table-trade-core.js` | the valuation becomes `packages/rules/src/trade.ts`; the windows and texts of `table-trade.js` become components |

**Is written again:** the page's markup and event handling as Svelte components; its state (global objects) as the store.
**Is thrown away:** the fake game (`TILES`, `S`, `Game`, `SCRIPT`, `playTurn`), its round 7 of 9 and its start positions; the
layers that replace each other's functions (`FX`, `Talk`, `Sound` around `view`), subscribers take their place; the dead code
under them: the throw and the coins of `table-scene.js`, the materials of the first dice, `garland` and `lawn`. The rules engine,
the room, storage, the auction, building, bankruptcy, cards with movement, the short game, gathering and every test of a rule do
not exist in the mock-up at all.

**Gaps of the scene**, closed in the slice that needs them; these are the only edits of the look's files:

| Gap | Slice |
| --- | --- |
| a scene is freed after `dispose()` only because the troupe disposes the one material that all pieces share (`pieces/rig.js`): without that line five scenes in a row take 1.1 GB. Closed in the mock-up before the move; `apps/web/e2e` holds it (AC-60) | 1 |
| the camera follows seat 0: the scene takes `me`. The pace and the dice that may be pressed are the caller's (`roll(dice, quick)`, `move(..., speed)`, `armed`), the scene ties neither to a seat | 1 |
| a piece of a bankrupt seat cannot leave the board: `leaveBoard`, which the wrapper calls from `sync` | 1 |
| after a snapshot pieces must be put on new spaces without a ride: the wrapper's `reset` does `setFast`, `jump` and `setFast` once more, which turns them as they stand; a ride it cuts short leaves the camera and the light alone; checked for the pound | 1 |
| `tow` and `worldEvent` played in full under `setFast`: now a tow ends at once and a world event is skipped | 1 |
| a move, jump or tow of the own piece ended a visit (`reveal`) but left the camera there in «Усе поле» and «Здалеку»: it comes back as on `leave` | 1 |
| a property that goes back to the bank: owner, floors and the thick bar disappear on `sync`; `apps/web/e2e` holds it | 1 |
| what the phone needs after the try-out of slice 1 (section 14) | 1, 10 |
| `tow` knew only the road from space 30: now it starts from any card space too, and the town hears of it from `tow`, not from `jump`; `apps/web/test/towRoute.test.ts` holds the road | 4 |
| the picture of a card was cut off when it was larger than the board's canvas, as on a phone with a low pixel density: now it is drawn smaller and stretched | 4 |
| floor 5 on every place at once: labels, neighbours and the far row were measured with 4. The fifth floor is the fourth with a gold edge, so nothing of the scene changes | 3 |
| the scene never rested, the hop of the dice under the hint kept it awake: now a phone stops 30 s after the last touch or move, reduced motion at once, a hidden tab draws nothing. While it draws it still renews the shadows each frame, step 1 of section 14 | 7 |
| the wrapper's `reset` jumped a piece that stood where the snapshot has it, which took the camera off the lot of an auction: only a piece that stands elsewhere jumps | 7 |
| a bankrupt piece was missing at the party: it comes back for it and leaves the board again after it | 9 |
| the camera of the party stopped half way when the window or its free room changed: it goes on while the party is on | 9 |
| the pictures of the pieces were drawn on the red stand of seat 0 only: `faces` of `icons/icons.js` takes the colour of the seat | 9 |

## 13. Carried over from `monopoly-online`

| File | Fate |
| --- | --- |
| `src/shared/*`, `src/app.ts`, `src/index.ts`, `test/helpers/app.ts`, `scripts/migrate.ts`, `migrations/` | not carried: no Fastify, no shared database |
| `.dependency-cruiser.cjs` | the pattern; the rules are those of section 4 |
| `tsconfig.json`, `vitest.config.ts`, `.nvmrc`, `.gitignore`, `.worktreeinclude`, `LICENSE` | as they are, split per package where needed |
| `scripts/worktree-env.sh` | the port only; there is no database file to separate |
| `package.json`, `pnpm-workspace.yaml` | scripts of section 1 at the root over four packages; exact versions |
| `.github/workflows/ci.yml`, `.github/pull_request_template.md` | as they are |
| `.claude/settings.json`, `.claude/hooks/block-main-push.sh`, `.claude/hooks/agent-limits.sh` with their tests | as they are |
| `.claude/agents/reviewer.md`, `bug-hunter.md`, `.claude/commands/security-review.md` | as they are; the examples of rules in their text are updated to this game |
| `CLAUDE.md`, `AGENTS.md`, `ARCHITECTURE.md` | `AGENTS.md` written anew, `CLAUDE.md` points to it; this document is the architecture, there is no second one |
| `src/lobby`, `src/board`, `src/bank`, `src/turns`, their tests | not carried: a room with one state replaces all four contexts |
| `migration-writer`, `mcp/`, `.mcp.json`, `evals/`, `rules-guide`, `issue-worker` and its workflow, the release workflows, `LOG.md`, `CAPSTONE_LOG.md`, `docs/features/` | not carried; the old repository stays as the record of that work |

## 14. The scene on a phone

The largest risk of the product. Nothing here was measured on a phone yet; the numbers are from an M4 Pro.

| | Desktop, 1440x900 at 2x | 390 wide at 2x |
| --- | --- | --- |
| a frame, median and p95 | 7.2 and 8.1 ms | 4.5 and 5.7 ms |
| triangles drawn a frame | 1.9 million, 1.62 of them the world | 1.3 million; 0.75 with the scene's own `phone` flag |
| draw calls | 125 to 129 | 55 with the flag |
| memory of the page's script for one scene | 225 MB | 180 MB with the flag |

Slice 1 ends with a try-out on one real iPhone and one Android phone of the middle class: a full round, `stats()` on the screen,
ten minutes without a reload of the tab. The budget is PRD section 6: 33 ms at p95. When it does not fit, simplify in this order
and measure after each step:

1. renew the shadow map only while something moves on the board, not every frame
2. pixel ratio at most 1.5 instead of 2
3. fewer things in the world: the far land and the trees first, the board and its buildings last
4. free the copies of the vertices in memory after they are on the graphics card, except those a press is tested against
5. the chain of effects after the picture (glow, colour) off on phones
6. 30 frames a second on purpose
7. the still board as the default on that phone, with «Показати 3D» in the settings

Steps 1 to 4 do not change the look and may be done in slice 1; 5 to 7 are seen, so they are shown to the owner first.

## 15. Production shape

- `pnpm run release` publishes the Worker, the object classes and the built web files; the address is a free `workers.dev` name
  until there is a domain. How, and how to go back: [release.md](release.md)
- Cloudflare compresses static files and a browser revalidates each by its ETag, the default: no long cache. With the fallback
  to `index.html` a long cache on `/assets/*` would also keep the page that is given for a file that is gone
- a new version does not necessarily close sockets; games stay, and a page with other rules than the room's is told to reload
  ([protocol.md](protocol.md) section 3)
- `/health` asks a room's database; `/metrics` reads the shared counter
- `POST /api/games` and `POST .../seats` take 30 requests a minute from one address, both routes together, then answer 429. Four
  friends behind one router are one address. At their worst minute each opens a table (4), then three sit down at one of them (3) and
  each meets a taken name twice and a taken piece twice (12): 19, and a third is left to spare. An evening of games asks for 4 in 8 minutes or more. The limit slows one
  careless script, it does not guard the day's quota: 30 games a minute, 16 rows each, use up the free 100 000 rows in about 3.5 hours
- on Cloudflare the binding `LIMIT` counts, in each of its locations and not exactly; the spare counts in memory. The address of a
  person is the key of that count and nothing else: it is not stored in a database and not logged. Behind a proxy the spare believes
  `X-Forwarded-For` only from a proxy on the same machine; behind another one all people would be one address
- Prometheus and Grafana run from `monitoring/` on the laptop and read `/metrics` of the published or the local game
- configuration: `CHANCE_SEED` for tests and demos. `SHORT_GAME_GIFT` (rules.md section 8) is a constant in `room.ts`, not a
  setting. The game has no secrets; publishing takes two, kept in GitHub
- the spare: `pnpm start:node` behind any proxy with TLS, `PORT` and `DATA_DIR`. It reads the built page from the disk on every
  request and sends it uncompressed with `no-cache`: compression and a long cache are the proxy's part

## 16. Tests

| Level | Tool | What it proves |
| --- | --- | --- |
| rules | Vitest in `packages/rules` | every row of the action, event and effect tables; the auction and trade examples; invariants over 1000 games of each mode. `pnpm test:coverage` counts the coverage of `packages/rules/src` by the aimed tests, without the whole games of the simulation and the saved game: at least 97% of lines and 90% of branches, no floor for `apps/`. A committed game saved mid-auction is finished by today's engine: a change that breaks it needs a new `RULES_VERSION` and an upgrade of that state |
| room | Vitest with `makeTestRoom()` | hello, versions, tokens, names, gathering, the deadline and the stand-in with a fake clock, waking up from the database |
| shells | Vitest against `wrangler dev` and against `shell/node.ts`, a file each, and one for a room that sleeps until its alarm, run together | the same list for both: create, sit down, a full game of each mode over a real socket, kill and start again, the HTTP contract |
| playback | Vitest with fake subscribers and a fake clock | each speed, wait, skip and hurry end in the right state; an auction is never skipped; a failing subscriber stops nothing |
| size | Vitest over a build in memory; the start screen in a browser of `pnpm test:game` | the page begins without `three`; the start screen, the game screen and the scene that comes later are within the budgets of PRD section 6 |
| browser | Playwright: Chromium, WebKit, Firefox | a seeded game of each mode to the result, the pauses shortened by the clock of the test and by no setting of the page; two browsers at one table; keyboard, reduced motion, no WebGL; screenshots of the states |
| look | the mock-up's own overlap scripts, pointed at the app | labels and pieces do not cover each other |
| by hand | a real iPhone and an Android phone, VoiceOver | touch, frame rate, reading order, sound |

`BROWSER=webkit` or `BROWSER=firefox` before either command of the browser tests runs them in that engine; without it, and in CI,
it is Chromium. `e2e/engine.ts` keeps what differs: how WebGL is turned off, the key that goes from control to control, and what
only Chromium can be asked.

Playwright's WebKit is not Safari: the last check of slice 10 is in Safari itself.
