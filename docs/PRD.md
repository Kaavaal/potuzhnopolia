# PRD

Inputs: [idea-brief.md](idea-brief.md), [glossary.md](glossary.md). The rules in full: [rules.md](rules.md). The screens and
texts: [design/design-spec.md](design/design-spec.md). What a browser and a room say to each other: [protocol.md](protocol.md).

## 1. Goal

A person opens the site, says what to call them, and plays the usual or the short game to a winner: alone against three bots, or with
up to three friends who came by a link. Success is measured by the completion rate of the idea brief.

## 2. Scope

**Start**
- the start screen asks for a name (1 to 12 characters, «Магнат» is filled in) and a piece (one of four), remembers both, and has
  two buttons: "Звичайна гра" (40 rounds) and "Швидка гра" (20 rounds). A press creates a game with bots and opens it at
  `/g/{gameId}`. No account
- "Покликати друзів" opens a gathering table instead: a link to send, four seats, the host starts. Each of the four seats is a
  person or a bot, bots take the free ones
- a short flight over the country before the first turn, skipped by any press
- the first time, a tour of five steps shows the real controls; it can be skipped and repeated from the menu

**A turn**
- before the dice: one offer of a **trade** to another player, places and cash of either side. Bots offer too
- roll two dice, move, get 2 000 000 ₴ for passing or reaching Start
- a bank property the seat can afford: buy it or decline, by the buttons in the card of the place. Declined or not affordable, it
  goes to an
  **auction** of all seats
- a property of another seat: pay rent. Streets, transport and connection each by their own rule
- a whole district doubles the rent of its places without floors and allows floors: built evenly, up to 5 on a place
- two fee spaces, six card spaces drawing from 8 cards
- the tow truck and one card take a seat to the pound: next turn it pays 600 000 ₴ and rolls, or waits one turn
- a seat that cannot pay: its floors, then its deeds are sold to the bank at half price by the game itself; still short
  means bankruptcy
- bots take their turns by themselves and talk; every person watches them at the speed they chose

**With friends**
- everybody sees the same table and every move as it happens
- a person has 45 s for a decision and 20 s for a bid. Then a bot decides for them and goes on doing so until they come back
- a lost connection comes back by itself into the same game; so does a reload and the link
- a person who plays alone against bots is never hurried, and nobody plays for them

**End**
- the last seat standing wins, or the seat with the highest net worth after round 40 (long) or 20 (short)
- when every person at the table is bankrupt the game is played out at once and the result is shown
- the finale: a podium on the square in the evening, fireworks; then the result with places, sums and four facts of this very
  game, a picture to save or share, a new game

**The screen** (the approved look)
- 28 known Ukrainian businesses in 10 groups and 12 other spaces, sums in hryvnias, floors under the buildings
- pieces "Вкусняшки": a varenyk, a watermelon, a coffee cup, a corn cob. The world "Вся Україна" round the board, a living town
  in the middle
- one main button, one block of standings, one menu. In the menu: places, trade, journal, settings, how to play, rules, new game.
  Each opens in one window in the middle
- settings: camera, time of day, world events; bot speed, what happens after a bot's turn, silence of the bots; volume of effects
  and of the city
- the places window with pictures of the buildings by group; the card of a place with its rents for 1 to 5 floors
- names and prices on the board at every distance of the camera, from one building to the whole land
- sound made in code: dice, steps, coins, purchases, the city; one button turns it off
- widths from 360 to 1920 and larger windows, touch and keyboard, reduced motion, a still board when WebGL is not available

**Around the game**
- the link in a browser without a seat shows a started game read-only
- one command starts the whole game on a laptop without the internet
- `/health`, `/metrics` and a dashboard with the completion rate

## 3. Decisions of the owner

All of 2026-12-31. Nothing is open.

| Question | Decision |
| --- | --- |
| Does a short game start with a gift, two places of one district for every seat? | Yes. The numbers: rules.md section 8 |
| Names of real companies | They stay for the time of the course. The owner decides again before the game gets a public address |
| The repository | Public |

## 4. Non-goals

- accounts, avatars, a choice of the bots' number or strength (bots take the seats people leave free)
- a list of open games, search for strangers, chat, kicking, leaving a table, handing over the host's right, moving a seat to
  another device
- a special meaning of equal dice, mortgage, a limited supply of floors, selling floors by choice
- a free sum of a bid, an auction after a forced sale, haggling inside a trade, trades of three
- music, recorded sounds, other languages, history of games, leaderboards
- the other two worlds and the other two sets of pieces that were drawn for the choice

## 5. Acceptance criteria

`[rules]` is a unit test of `packages/rules`, `[room]` a test of the room with a fake clock through its messages, `[shell]` a test
over a real socket that runs against both shells, `[ui]` a check in a real browser with a screenshot, `[ops]` a command. The slice
that closes each one is in tasks.md. Numbers are never reused.

**Start**
- AC-01 `[shell]` `POST /api/games` with `{ "mode": "long", "name": "Магнат", "piece": "varenyk", "friends": false }` answers 201 with
  `gameId`, `seat`, `playerToken`. `hello` with that token gives a `snapshot`: `yourSeat` equal to `seat`, version 0, 4 seats (one
  person with this name and piece, bots `cautious`, `steady`, `bold` with other names and pieces), each with cash 15 000 000 at
  space 0, round 1, turn 0, phase `roll`. No or an unknown mode or piece answers 400.
- AC-02 `[room]` With `"mode": "short"` the state differs in the mode and in the gift: 8 deeds without floors, two per seat,
  both of one district, four different districts of 2..6; cash is still 15 000 000 for everybody and the version is 0.
- AC-03 `[ui]` One press on either button of the start screen leads to `/g/{gameId}` with the roll button enabled after the
  flight; the round line says "Коло 1 з 40" or "Коло 1 з 20". A short game first shows the person's two places.
- AC-41 `[room]` A name is cleaned as in protocol.md section 1: `"  Оля \n"` becomes `Оля`; empty, only spaces or 13 characters
  answers 400; 12 characters «Щ» pass. The bots never have a person's name or piece.
- AC-42 `[ui]` With the name `<b id=x>` for a person in every seat there is no element `#x` in the page after a full round with a
  purchase, a rent, an auction, the journal, the standings, a bubble and the result window.
- AC-43 `[room]` A game whose only person sits in seat 2 and a game with people in seats 1 and 3 are played to the end; every
  seat's own browser gets its own `yourSeat` and only the actor may act.

**Turn**
- AC-04 `[rules]` A roll of `[a, b]` moves the seat `a + b` spaces forward; passing or reaching space 0 adds 2 000 000;
  otherwise cash is unchanged by the move.
- AC-05 `[rules]` Landing on a bank property with `cash >= price` gives phase `buy`; `buy` lowers cash by the price and creates
  the deed; `decline` starts an auction; with `cash < price` the auction starts without an offer.
- AC-06 `[rules]` Rent equals rules.md section 10 for: a street without floors, the same with the whole district, 1 to 5
  floors, 1 to 4 transport places, 1 and 2 connection places.
- AC-07 `[rules]` `build` is legal only with the whole district, fewer than 5 floors, evenly, and enough cash; each of the four
  refusals is tested.
- AC-08 `[rules]` Each fee space takes its fee; each of the 8 cards has the effect of its row in rules.md.
- AC-09 `[rules]` The `gojail` space and the `to-pound` card put the seat on space 10 in jail without salary. On its next turn
  `payFine` takes 600 000 and allows `roll`; `wait` ends the turn and frees the seat; `roll` is illegal while in jail; with less
  than 600 000 only `wait` is legal, besides a trade.
- AC-10 `[rules]` A seat short of a payment sells floors (most built first), then deeds (cheapest first) at half price until it
  can pay. If it still cannot, the creditor gets all its cash and it is bankrupt with no deeds.

**Auction**
- AC-11 `[rules]` The seat after the one in turn is asked first and the one in turn last; the first bid is half the price, the
  next one a step higher; the example of rules.md section 7 gives exactly its events.
- AC-12 `[rules]` The winner pays the standing bid and gets the deed; when all pass the property stays with the bank; in both
  cases the turn of the seat in turn goes on with after-landing.
- AC-13 `[rules]` A seat with less cash than the next bid is passed with `cash` and never asked; a seat in jail is asked; a
  bankrupt seat is not in the auction; a second `bid` or `pass` of a seat that passed, or of a seat that is not asked, is illegal.
- AC-14 `[rules]` A bot never bids above its limit and never below its reserve except for the last place of its district; a
  cautious, a steady and a bold bot are tested at `nerve` 85 and 100.
- AC-15 `[room]` When a bot's decline or a person's own starts an auction, the batch ends with `bidAsked` for a person or, if every
  person is passed for lack of cash or has passed, goes on to the next decision of a person.

**Trade**
- AC-44 `[rules]` `proposeTrade` is refused for each of: not the seat in turn, after the dice, a second offer in the round, no
  deed in the deal, a deed named twice, a deed of somebody else, a street of a district with a floor on any place, cash that is not a multiple of 100
  000 or above the seat's cash, a bankrupt seat, itself. In the pound it is allowed.
- AC-45 `[rules]` `acceptTrade` moves the deeds and the cash and nothing else, the sum of money at the table stays; `declineTrade`
  changes only `trade`; the seat in turn then rolls.
- AC-46 `[rules]` `tradeAnswer` gives the examples of rules.md section 14; over 20 000 random tables no deal cut into two, there
  and back or round two bots earns the person anything.
- AC-47 `[rules]` A bot offers at most once in 4 rounds and never a deal its own rule would lose by; a stand-in neither offers nor
  accepts.
- AC-48 `[ui]` From the card of a place that a bot holds the price is seen in two presses; one press adds what is missing, one
  more sends the offer. A bot's offer shows what is given and got and the effect for both; Esc means no; an Enter held from before
  accepts nothing.

**End**
- AC-16 `[rules]` The game finishes with `last_standing` when one seat is left, and with `round_limit` after the last turn of
  round 40 (long) or 20 (short), ranked by net worth, then cash, then seat id.
- AC-17 `[rules]` Over 1000 seeded games of 4 bots in each mode every game finishes, the invariants of rules.md section 12 hold
  after every event, and the shares stay inside the bounds of section 13.
- AC-18 `[room]` When the last person who is not bankrupt goes bankrupt the same batch ends with `gameFinished`. While another
  person still plays, the bankrupt one goes on watching.
- AC-19 `[ui]` The result window shows the winner, four places with net worth and its parts, and starts a new game of either length.
- AC-49 `[ui]` After `gameFinished` the podium shows the first three in their places and the fourth beside it; any press or key
  goes on to the result. The four facts agree with the journal. The picture is a PNG of 1080x1350 with the name, the place, the
  net worth and the facts, made without sending anything anywhere. The same without WebGL and with reduced motion, where nothing
  moves.

**Room**
- AC-20 `[room]` A batch holds the events of the action and of every bot decision that follows; after it either the actor is a
  person or the game is finished. No stored game waits for a bot.
- AC-21 `[room]` An `act` with an old `version`, one that is illegal now, or one of a seat that is not the actor is refused with
  `conflict` and changes nothing; a viewer's with `unauthorized`; a malformed message with `invalid`, and the room lives on. An
  unknown game answers 404.
- AC-22 `[shell]` After the server is killed and started again on the same data `hello` with the last known version gives exactly
  the missed batches, and `hello` without one the same state as before; also in the middle of an auction and of an open trade.
- AC-23 `[shell]` In a full game of each mode over a real socket a client that only folds the events of the batches ends with the
  state of a fresh `snapshot`; every HTTP answer validates against `openapi.yaml`. Both shells pass the same list.
- AC-50 `[room]` Every socket of a game gets the same batches in the same order, the actor and the viewers too.

**Friends**
- AC-51 `[room]` With `"friends": true` the table gathers: up to three `POST .../seats` take seats 1 to 3 and everybody hears it;
  the fifth person gets 409 `full`, a taken name or piece its own code; `start` works for the host only and fills the free seats
  with bots; after it `POST .../seats` answers 409 `started`.
- AC-52 `[room]` With two people present the actor has 45 s (a bid 20 s) plus 8 s for each bot turn before it, at most 24 s. When
  it runs out the stand-in decides, the seat is away and is played at once from then on; `hello`, `back` or an accepted `act`
  gives it back from the next decision.
- AC-53 `[room]` In a game of one person there is never a deadline. When nobody else is present the deadline is dropped and
  nothing is played, however long it takes. A bankrupt person who watches does not count: the game waits for the last person still
  in it as a game of one does.
- AC-54 `[ui]` Two browsers play one short game to the result: each sees its own «ви», the other's name, the countdown of the one
  who must decide. One of them goes offline for a minute in the middle and comes back into the same game.

**Interface**
- AC-24 `[ui]` The auction window shows the place, the standing bid and who holds it, who is still in, the next bid and the
  cash left after it. Bots bid at the chosen speed; nothing skips the person's decision.
- AC-25 `[ui]` Each of the 4 speeds changes the length of a bot's turn at once and is remembered after a reload. With "Чекати
  на мене" the next bot does not start until the main button, Enter, Space or a press on the board. At "Миттєво" bots do not wait.
- AC-26 `[ui]` The standings are always in the order of `standings()`, with the leader, the seat in turn and everybody's cash;
  the same order is in the result.
- AC-27 `[ui]` The menu holds the items of section 2, opens and closes by mouse, touch and keyboard, and gives the focus back.
- AC-28 `[ui]` The places window shows all 28 places in 10 groups with picture, owner, floors and price or rent, and filters
  "Усі", "Вільні", "Мої" and one player; a press opens the card of the place.
- AC-29 `[ui]` The camera goes from one building to the whole land by wheel, pinch, buttons and keys; only the person moves it,
  except that "За фішкою" goes with the person's own piece.
- AC-30 `[ui]` "Час доби" and "Події світу" work at once and are remembered; "За грою" goes from morning in round 1 to evening in
  the last round of either length.
- AC-31 `[ui]` Bots say at most one line at a time, never over a price, a button or a window of the person's decision; "Тиша
  ботів" ends it and is remembered.
- AC-32 `[ui]` Reloading `/g/{gameId}` shows the same state without replaying events, in an open auction and an open trade too.
  The same link in a browser without the player token shows a started game with no action buttons.
- AC-33 `[ui]` At widths 390 and 360 the board, the standings line, the main button and the menu are visible with no horizontal
  scroll; the place card with its buttons, the auction and the trade window are fully usable, and the first two do not cover the
  piece.
- AC-34 `[ui]` A game of each mode is played to the result with the keyboard only, with reduced motion, and without WebGL.
- AC-35 `[ui]` A short game is played to the end in current Chrome, Safari and Firefox on a desktop, in Safari on an iPhone and
  in Chrome on an Android phone, with no error in the console.
- AC-36 `[ui]` Every text on the screens is Ukrainian; the names of the businesses are as they write themselves.
- AC-55 `[ui]` Over the whole range of the camera, straight and turned, every space shows its name and its price, no name lies on
  another, at 390, 868, 1440 and 2560.
- AC-56 `[ui]` The card of a street shows the rents of 1 to 5 floors in five columns without a cut number; while a purchase waits,
  its two buttons are in the card, with the focus on «Купити», and there is no other main button.
- AC-57 `[ui]` The tour starts by itself once per browser in a game with bots, lights the board, the standings, the zoom, the menu
  and the main button, can be left at any step, and ends with the person's real throw. The bots stand still meanwhile.
- AC-58 `[ui]` Nothing sounds before the first press. The button and the two volumes work at once and are remembered; a hidden
  page is silent; without audio the game goes on.
- AC-59 `[ui]` A scene call that throws and one that never ends do not stop the game: the next event is played and the state is right.
- AC-60 `[ui]` Three times in a row a game is opened and left without a reload: the heap after garbage collection does not grow
  from the second to the third.

**Operations**
- AC-37 `[ops]` `/health` answers 200 after a query to a room's database and 503 when it cannot be read.
- AC-38 `[ops]` `/metrics` shows the number of started and finished games and the completion rate for each mode, alone and with
  friends.
- AC-39 `[ops]` With the network off, after one `pnpm install` made before, `pnpm start` builds and serves the game, and a game
  against bots is played to its end; after the process is killed and started again an unfinished game goes on. The same with `pnpm
  start:node`.
- AC-40 `[ops]` The budgets of section 6 are measured and written into the pull request of slice 10.
- AC-61 `[ops]` The frame time, the memory and ten minutes without a reload are measured on one real iPhone and one real Android
  phone in slice 1, by the table of architecture.md section 14.

## 6. Quality bars

| What | Budget | The mock-up today |
| --- | --- | --- |
| from a press to the event on every screen of the table, without the network | 50 ms at p95 on a laptop | 1 to 3 ms in the stack study with 500 rooms |
| start screen, all files compressed | 700 KB, no 3D script | |
| game screen, all files compressed | 2 MB, of it the 3D script 300 KB | 1.25 MB: 0.97 of it the still picture inside the page, the 3D script 0.22 |
| frame while something moves, 1440x900 at 2x | 16.7 ms at p95 | 7.2 ms median, 8.1 ms p95 on an M4 Pro |
| frame while something moves, 390 on a real phone of the middle class | 33 ms at p95 | not measured on a phone; 5.7 ms p95 on an M4 Pro |
| ten minutes on a real phone | the tab is not reloaded by the system | not measured; one scene takes 180 to 225 MB of script memory |
| nothing moves and nobody touches a phone for 30 s | the scene stops drawing | so; with reduced motion at once; on a computer the town and the world stay alive |

- the 3D script loads only on the game screen and only when WebGL works
- a name is the only thing a person types. It lives in the room of that game; no address, no account. `/metrics` and logs carry no
  names and no ids
- the names of real companies are used for a course project (section 3). Taxes, penalties and bad cards never name a company,
  and no line jokes about a company
