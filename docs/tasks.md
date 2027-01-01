# Tasks

Thin vertical slices in order. Each one ends with a game a person can play in the browser and a check a machine can run.
AC numbers are from [PRD.md](PRD.md); the rules are [rules.md](rules.md), the structure [architecture.md](architecture.md), the
messages [protocol.md](protocol.md), the screens [design/design-spec.md](design/design-spec.md) with
[design/design-system.md](design/design-system.md).

Every task: branch `<type>/<short-name>`, `pnpm check` green before the commit, a test in the commit of the code it covers, a
draft pull request with screenshots at 1440x900 and 390x844 when a screen changed.

| Slice | A person can | Depends on |
| --- | --- | --- |
| 1 Playable table | choose a name and a piece and play a long game against bots to a winner, on the approved board, also on a phone | |
| 2 Auction | fight for a place nobody bought | 1 |
| 3 Floors | build up a whole district | 2 |
| 4 Cards and the pound | draw all 8 cards, get towed and get out | 1 |
| 5 Two lengths | choose the usual or the short game | 3 |
| 6 Friends by link | play one game with up to three friends from other places | 4, 5 |
| 7 The whole look | use the menu, the places window, settings, bot speed, talk, world and camera | 1 |
| 8 Trade | swap places and money with bots and friends | 6, task 7.1 |
| 9 Sound, tour, finale | hear the game, be shown around, celebrate and keep a picture | 5, 7 |
| 10 Holds everywhere | reload, use a phone, a keyboard, Safari, Firefox | 2 to 9 |
| 11 Production | open a public address and see the metric | 6; the last check after 10 |

**Next to each other.** 4 and 7 can run next to 2 and 3. The engine slices meet in `apply.ts` and are merged in the order 2, 3, 4;
7 takes what is in `main`. The subscribers of slice 1 keep the rest apart: a new event is a new line in each module, not in one file.

**Complete from slice 1:** all types, events and actions of rules.md (trade too), all messages of protocol.md, `openapi.yaml`, the
tables of a room. Later slices add behaviour, not fields.

## Slice 1. Playable table

**Result:** a person types a name, picks a piece, presses a button and plays a long game against three bots, on the look's board,
to the result. The game already lives in a room and talks over a WebSocket.

In: turns and rounds, roll, move, salary, buy or decline, rent (the whole district doubles it), transport, connection, fees,
payment with the sale of deeds, bankruptcy, both endings. Not yet: a declined place stays with the bank, `build` never opens,
card spaces and the tow truck do nothing. The start screen has one button; the end is a plain result window; bots have one speed.

| Task | What | Can start | Check |
| --- | --- | --- | --- |
| 1.1 Workspace | a new repository: pnpm workspace with four packages, the files of architecture.md section 13, the rules of section 4, CI, `openapi.yaml`, `docs/` and the simulation in place; the tools of the stack tried together (TypeScript 7.1 with `svelte-check`, else 6) | first, alone | `pnpm check` green on empty packages; a forbidden import fails `arch:check`; the contract lint is clean |
| 1.2 Engine | all types and `BOARD`; `evolve`, `apply` for the rules above, `actor`, `legalActions`, `rentFor`, `netWorth`, `standings`, `botAction`, `runBots` with `away` | after 1.1 | AC-04, AC-05 (without the auction), AC-06 (without floors), the fees of AC-08, AC-10 (deeds), AC-16 (long); 1000 seeded long games finish with the invariants |
| 1.3 Room | `Room` with its store, schema, seating, names; `hello`, `act`, snapshots and missed batches; both shells; the HTTP routes; `pnpm start`, `pnpm start:node` | after 1.2 | AC-01, AC-18, AC-20, AC-21, AC-22, AC-23 (long), AC-37, AC-39, AC-41, AC-43, AC-50 |
| 1.4 Scene | the look's files of architecture.md section 12, the wrapper with `me` and the map of space types, lazy loading, the still board as an image file; the gaps marked slice 1, the leak first | after 1.1, next to 1.2 and 1.3 | a page that mounts the scene with `BOARD` and a fixed state equals the mock-up's picture at 1440, 868 and 390; a bankrupt piece and a returned place disappear; AC-60 |
| 1.5 Table | connection, store, playback at one speed, the subscribers for scene, toasts and journal lines, the layer `over/` with names and toasts, start screen, main button with the hint, standings, place card with its buttons, sale window, recap, result window; `tokens.css`, `i18n/`, `money.ts` | after 1.2, next to 1.3 with a recorded batch | AC-19 (one length), AC-26, AC-42 (without the auction and the bubble), AC-56 (buttons), AC-59; a browser run plays a seeded game to the result |
| 1.6 A real phone | `pnpm start` on the laptop, one iPhone and one Android phone in the same Wi-Fi: a full round, frame time, memory, ten minutes | after 1.4 and 1.5 | AC-61. Too slow: the steps of architecture.md section 14, measured one by one; the ones that change the look are shown first |
| 1.7 Trial publication | `pnpm run release` once, the game opened from a phone on mobile internet; time from press to event, reachability from two providers | after 1.3; needs the owner's Cloudflare account and their decision on the company names (PRD section 3) | the numbers in the pull request; not reachable: the spare, ADR-0007 |

1.6 needs two phones and 1.7 an account, both from the owner. Neither stops slices 2 to 5.

**Look at:** `pnpm start`, one press, one game. The pull request shows the board, the purchase and the result next to the
mock-up's.

## Slice 2. Auction

**Result:** a place that was declined or too dear goes to an auction; the person bids against bots, in their own turn and in a
bot's.

- engine: `auction.ts`, `bid`, `pass`, passing for lack of cash, the bot's limit with `nerve`, `runBots` stopping in the middle of a
  bot's turn
- web: the auction window with all its states, focus, the live region, the new events in the subscribers; bids at the bot's pace
- **Check:** AC-11, AC-12, AC-13, AC-14, AC-15, AC-24, AC-42 with the auction; AC-22 in the middle of an auction; the simulation
  runs with auctions and invariants 8 and 9 hold
- **Look at:** decline a place and win it back for less; pass and watch two bots go on; let a bot's turn stop for your bid

## Slice 3. Floors

**Result:** a whole district can be built up to 5 floors; buildings grow on the board and the rent with them; bots build too.

- engine: the `build` phase, `build`, `endTurn`, rent by floors, floors in liquidation and in net worth, bot building
- web: the build bar, the button on the place card, the rents of 1 to 5 floors in the card, the sale window, the gap marked slice 3
- **Check:** AC-06 and AC-07 whole, AC-10 (floors first), AC-56 whole; the simulation asserts the bounds of rules.md section 13
  for the long game; the overlap script with floor 5 on every place at 1440, 868 and 390
- **Look at:** collect a district through an auction, build two floors, see a bot pay the higher rent

## Slice 4. Cards and the pound

**Result:** «Кешбек» and «Сповіщення» draw one of 8 cards; the tow truck and one card take a piece to the pound.

- engine: the card effects, `sentToJail`, `payFine`, `wait`, the bot's choice
- web: the card window, the choice in the pound, the ride of the tow truck
- **Check:** AC-08, AC-09
- **Look at:** a card that moves you to Start; a ride to the pound and both ways out

## Slice 5. Two lengths

**Result:** the start screen offers «Звичайна гра» and «Швидка гра»; the short one ends after 20 rounds.

- engine: the limit by mode; server: `mode` in the request; web: the second button, "Коло N з 20", the result with both new-game
  buttons
- the gift: `drawDeal`, `SHORT_GAME_GIFT` on, the window with the gift, rule 8 of the rules window, the line about the gift on
  the start screen
- **Check:** AC-01, AC-02, AC-03, AC-16 and AC-17 for both modes, AC-19 whole, AC-23 for a short game; a test draws 1000 deals
  and finds four different districts of 2..6 and no place twice
- **Look at:** a short game from the start to its end, with a clock beside it: about 12 minutes at «Звичайно»

## Slice 6. Friends by link

**Result:** a person opens a table, sends the link, friends sit down with their own names and pieces, bots take the free seats.
Everybody sees every move at once. Who drops out comes back into the same game; a bot plays for them meanwhile.

| Task | What | Check | Look at |
| --- | --- | --- | --- |
| 6.1 Gathering | `friends: true`, `POST .../seats`, `gathering`, `start`; the gathering window for the host and for a guest | AC-51 | two windows, one invites the other |
| 6.2 Deadline and stand-in | the alarm in both shells, `table`, `away`, `back`; the engine's `runBots` with `away` is there since 1.2 | AC-52, AC-53 | close one window and play on |
| 6.3 Playing together | the turn of a friend, the countdown, «грає бот», the older batch finished at once, bankrupt people who watch, «Чекати на мене» off | AC-54, AC-18 with two people | a whole short game with a friend |

Everything is shown on one machine with two browsers. From two networks it needs the address of task 1.7.

## Slice 7. The whole look

**Result:** everything the approved mock-up shows works in the real game. Four parts, each its own pull request:

| Task | What | Check | Look at |
| --- | --- | --- | --- |
| 7.1 Menu and windows | the menu with its items; the one window in the middle: places with filters and a player's places, journal, the real rules | AC-27, AC-28 | find who holds Rozetka on a phone |
| 7.2 Pace | the settings window with the switch «Тиша ботів» and the two volumes, the sound button in the head; the 4 speeds, «Чекати на мене», «До мого ходу», hurrying, bots that wait behind an open window; unit tests with a fake clock | AC-25, AC-31 (the switch, on the real page) | one round at each speed, an auction at «Миттєво» |
| 7.3 Talk | bubbles, silence, live region; ten names of bots with their forms; the lines about building say поверх, not дім | AC-31, AC-42 whole | a bold bot after it bought a district |
| 7.4 World and camera | the flight, camera buttons, keys and gestures, names and prices at every zoom, time of day by the round of either length, world events, the group «Вигляд» of the settings window (camera, time of day, world events), the town, the scene that rests | AC-29, AC-30, AC-55 | round 1 in the morning, the last round in the evening |

7.3 is modules only: the assembly of the page in task 1.5 mounts `over/` and connects `talk`, the switch «Тиша ботів» comes with the settings window of 7.2.

## Slice 8. Trade

**Result:** before the dice a person offers a deal to a bot or a friend and sees at once what the bot will say; bots come with
offers of their own.

- engine: `trade.ts` from `trade/src/table-trade-core.js` of the mock-up, `proposeTrade`, `acceptTrade`, `declineTrade`, the bots'
  offers, the two limits of a bot's valuation, the stand-in that says no
- web: the trade window, the offer window, three ways in (menu, standings, the card of a place), texts for a friend instead of the
  bot's answer
- **Check:** AC-44, AC-45, AC-46, AC-47, AC-48; AC-17 again: the bounds of rules.md section 13 hold with trade; AC-22 with an open
  offer; AC-54 with one trade between the two people
- **Look at:** "I want Rozetka, what does it cost me" in three presses; a bot's offer; a deal with a friend

## Slice 9. Sound, tour, finale

| Task | What | Check | Look at |
| --- | --- | --- | --- |
| 9.1 Sound | the sounds of the mock-up as a subscriber, start with the first press; the button and the volumes come with 7.2 | AC-58 | a round with the eyes closed |
| 9.2 Tour | five steps over the real controls, once per browser and from the menu «Як грати» | AC-57 | the first start in a clean browser |
| 9.3 Finale | the podium and the fireworks, the result with the winner's own line and four facts of this game, the picture to save or share | AC-49 | win a short game and keep the picture |

9.2 comes after 9.1: its step about the menu speaks of the volume.

## Slice 10. Holds everywhere

**Result:** the game survives a reload, a second tab, a slow network, a small phone, a keyboard, a screen reader, another browser
and a machine without WebGL.

- reload and return by link in every phase, read-only view, a conflict and a lost connection (AC-32)
- widths from 360 to 1920 and a window of 2560 (AC-33); keyboard, reduced motion, no WebGL (AC-34); Safari and Firefox, a real
  iPhone and an Android phone (AC-35); texts read by a native speaker (AC-36); the budgets measured (AC-40)
- **Check:** every line of the Definition of done in design-spec.md: a browser script walks the states table and saves a
  screenshot of each cell; contrast and control sizes are measured; the by-hand checks are written into the pull request with
  device and version
- **Look at:** play a short game on your own phone

## Slice 11. Production

**Result:** the game has its public address, and a dashboard shows the adoption metric.

- `pnpm run release` from CI, started by hand; the rollback is `wrangler rollback`
- `src/stats`: the shared counter, the report of a room, `/metrics` by mode, alone and with friends; `monitoring/`: `compose.yaml`
  with Prometheus and a Grafana dashboard with three panels (games started, completion rate, median length). The game itself needs
  no Docker
- a rate limit on `POST /api/games` and `POST .../seats` (429); `docs/user/`: how to play, on one page, in Ukrainian
- **Check:** AC-38; AC-39 once more on a clean clone; the rows an action writes counted against the free plan
- **Look at:** the dashboard after three games

Publishing for people waits for the owner's word: the account and the address are theirs.

## Kept from the course, and left out

Kept, in the course's order: idea brief with a metric, glossary, PRD with testable criteria, architecture with ADRs, data model,
the contract before code (OpenAPI for HTTP, protocol.md for the socket), tasks as vertical slices, the done gate `pnpm check`, the
reviewer agent, a design spec with a checkable definition of done and a design system of tokens and components, screenshots as
proof of a screen, user documentation, deployment and monitoring with the adoption metric.

Left out, as ceremony a lab does not need:

- a brief with competitors and scoring: the research compared the alternatives
- a separate SAD: `architecture.md` is the one document
- one file per task and a tracker file: this file is the plan, GitHub issues are the tracker
- a test plan document: the acceptance criteria name their test level
- a separate `first-screen/` folder: the playable mock-up is the first screen, and slice 10 saves a screenshot of every state
- agent evals, the MCP server and the issue worker of `monopoly-online`: they checked that repository's agents, not this game
