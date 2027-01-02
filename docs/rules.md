# Rules: the engine contract

The contract of `packages/rules`. Words are from [glossary.md](glossary.md), scope from [PRD.md](PRD.md). This file is
the only place where a rule or a number of the game is decided; the mock-up's numbers and texts give way to it.
The engine is pure: no clock, no randomness, no I/O. Everything random comes from the caller.

## 1. Public API

```ts
createGame(setup: GameSetup): GameState
drawDeal(random: () => number): Deal                           // the gift of a short game; random() is in [0, 1)
actor(state: GameState): SeatId                                // state.trade?.to ?? state.auction?.seat ?? state.turn
legalActions(state: GameState, seat: SeatId): Action[]         // [] when it is not this seat's decision
apply(state: GameState, seat: SeatId, action: Action, chance: Chance): Step   // throws IllegalAction
evolve(state: GameState, event: GameEvent): GameState          // the only place that changes state
botAction(state: GameState, chance: Chance): Action            // for actor(state): a bot, or a person who is away
runBots(state: GameState, nextChance: () => Chance, away: SeatId[]): Step   // until a person who is not away must decide, or the end
rentFor(state: GameState, space: number, diceSum: number): number
holdsDistrict(state: GameState, seat: SeatId, space: number): boolean   // a street of a district the seat owns whole
nextBid(state: GameState): number                              // the only sum that can be bid now
canOffer(state: GameState, seat: SeatId): boolean              // may this seat propose a trade now
canTrade(state: GameState, space: number): boolean             // may this place change hands in a trade
tradeAllowed(state: GameState, trade: Trade): boolean          // does the deal itself pass section 14
tradeAnswer(state: GameState, trade: Trade): TradeAnswer       // what a bot would say, and the cash it misses
netWorth(state: GameState, seat: SeatId): number
standings(state: GameState): Standing[]                        // the order of the standings block and of the result
BOARD, CARDS, GROUPS and the constants of section 9
```

`apply` decides and emits events; every state change goes through `evolve`, one event at a time. So the state after an
action is exactly the fold of its events, and every browser replays the same events with the same `evolve`
([ADR-0001](adr/0001-rules-as-a-pure-package-with-state-folded-from-events.md)). Nothing is mutated.

**No seat is special.** The engine never asks "is this seat 0": it asks `kind`, `turn` and `actor`. A test plays a game whose only
person sits in seat 2 and one with people in seats 1 and 3 (PRD AC-43). **The state is facts only**: ids, numbers and the names
of the seats. No sentence, no «ви», no form of a name; every browser makes its texts from the events for its own person.

## 2. Types

```ts
export type SeatId = 0 | 1 | 2 | 3;
export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export type Mode = 'long' | 'short';
export type Phase = 'roll' | 'buy' | 'auction' | 'build';
export type Piece = 'varenyk' | 'melon' | 'mug' | 'corn';
export type BotProfile = 'cautious' | 'steady' | 'bold';
export type CardId = 'grandma' | 'water-refund' | 'cat-vase' | 'colleague-gift' | 'repairs' | 'to-start' | 'to-post' | 'to-pound';
export type SpaceType = 'start' | 'street' | 'transport' | 'connection' | 'cashback' | 'notice' | 'tax' | 'jail' | 'gojail' | 'rest';

// A row of BOARD. `type` is a code, nobody sees it on the screen. The mock-up's files say ferry, util, mail and bottle for
// transport, connection, cashback and notice; the scene's wrapper translates, the old words go no further.
export interface Space {
  i: number;                   // index 0..39, the key in state and events
  id: string;                  // stable key for names, texts and models
  type: SpaceType;
  g?: number;                  // street only: district 0..7
  price?: number;              // street, transport, connection
  floorCost?: number;          // street only: cost of one floor
  rent?: number[];             // street: by floors 0..5; transport: by places owned 1..4; connection: multiplier by places owned 1..2
  fee?: number;                // tax only
}

// GROUPS: the 8 districts at the index of their `g`, then transport and connection (section 9)
export interface Group { id: string; spaces: number[] }
// CARDS (section 9); `space` is where a moveTo card goes
export type Card =
  | { id: CardId; effect: 'collect' | 'pay' | 'payPerFloor'; amount: number }
  | { id: CardId; effect: 'moveTo'; space: number }
  | { id: CardId; effect: 'jail' };

export interface Seat {
  id: SeatId;                  // also the order of play
  kind: 'human' | 'bot';
  bot: BotProfile | null;      // null for a human
  name: string;                // 1..12 characters, already checked by the room; different at one table
  piece: Piece;                // different at one table
  cash: number;                // whole hryvnias, never negative
  position: number;            // space index 0..39
  inJail: boolean;
  bankrupt: boolean;
  lastOffer: number | null;    // the round of the seat's last trade offer; null = none yet
  place: 1 | 2 | 3 | 4 | null; // set when the seat goes bankrupt or the game finishes
}

export interface Deed { owner: SeatId; floors: number }        // floors 0..5, above 0 only on a street

export interface Auction {
  space: number;
  price: number;               // the standing bid; 0 before the first one
  leader: SeatId | null;       // who holds it
  seat: SeatId;                // who must bid or pass now
  in: SeatId[];                // seats that have not passed, in bidding order
}

export interface TradeSide { deeds: number[]; cash: number }   // space indexes, ascending
export interface Trade { from: SeatId; to: SeatId; give: TradeSide; take: TradeSide }   // give goes from -> to, take to -> from
export interface TradeAnswer { accept: boolean; need: number; short: number; spare: number }   // section 14; sums in cash

export interface Standing { seat: SeatId; place: 1 | 2 | 3 | 4; netWorth: number }
export interface GameResult { reason: 'last_standing' | 'round_limit'; winner: SeatId; standings: Standing[] }

export interface GameState {
  mode: Mode;                  // decides ROUND_LIMIT[mode]
  status: 'active' | 'finished';
  round: number;               // 1..ROUND_LIMIT[mode]
  turn: SeatId;                // whose turn it is; in an auction somebody else may have to decide, see actor()
  phase: Phase;
  dice: [Die, Die] | null;     // the last roll; null before the first one
  seats: Seat[];               // 4 seats, index = SeatId
  deeds: Record<number, Deed>; // key = space index; no key = the bank holds the property
  auction: Auction | null;     // set exactly while phase is 'auction'
  trade: Trade | null;         // an offer that waits for an answer; only in phase 'roll'
  result: GameResult | null;   // set when status is 'finished'
}

export type Action =
  | { type: 'roll' } | { type: 'payFine' } | { type: 'wait' }
  | { type: 'buy' } | { type: 'decline' }
  | { type: 'bid' } | { type: 'pass' }
  | { type: 'build'; space: number } | { type: 'endTurn' }
  | { type: 'proposeTrade'; to: SeatId; give: TradeSide; take: TradeSide } | { type: 'acceptTrade' } | { type: 'declineTrade' };

export type GameEvent = /* one member per row of section 3: { type: 'rolled'; seat: SeatId; dice: [Die, Die] } | ... */;
export type SeatSetup = { kind: 'human'; name: string; piece: Piece } | { kind: 'bot'; bot: BotProfile; name: string; piece: Piece };
export type Deal = [number, number][];                         // 4 pairs of space indexes, index = SeatId
export interface GameSetup { mode: Mode; deal: Deal | null; seats: SeatSetup[] }   // 4 seats; deal: null = nobody gets a gift
export interface Chance { dice: [Die, Die]; card: CardId; nerve: number }          // nerve: whole, 85..100
export interface Step { state: GameState; events: GameEvent[] }
export class IllegalAction extends Error {}
```

The whole state is public: there is no hidden deck. A `Chance` is made fresh for every action: `roll` uses `dice`, and
`card` if the roll ends on a card space (uniform over the 8 cards); a bot's decision in an auction uses `nerve`. What an
action does not need is ignored.

A fresh game: `status 'active'`, `round 1`, `turn 0`, `phase 'roll'`, `dice null`, `auction null`, `trade null`, `result null`.
Every seat has `cash 15 000 000`, `position 0`, `inJail false`, `bankrupt false`, `lastOffer null`, `place null`. Seat 0 moves
first, whoever sits there.

**Who sits where** is decided by the room and not by the engine; `createGame` takes any mix of people and bots.

- the person who creates the game takes seat 0, friends take the next free seats in the order they come, bots take the rest
- the first bot is `cautious`, the second `steady`, the third `bold`, by ascending seat. So a game of one person has the
  three bots of section 11, and a game of three people has the cautious one, who gets in the way of everybody
- a person picks a name and a piece (`varenyk`, `melon`, `mug`, `corn`); the default is «Магнат» and `varenyk`. Bots get the
  pieces that are left, in that order
- a bot's name is drawn from the list of its profile, skipping a name a person already has:

| Profile | Names |
| --- | --- |
| `cautious` | Копійка, Гречка, Галушка, Пампушка |
| `steady` | Бублик, Борщик, Сирник |
| `bold` | Перчик, Деруник, Калач |

Examples in this file call the bots Гречка (cautious), Бублик (steady) and Калач (bold).

`deeds` is empty when `deal` is null, else it holds the deal (section 8). The deal is part of the first state and
not an event, so a new game always has version 0 and no events.

**Words for sets.** A **property** is a space of type `street`, `transport` or `connection`: 28 of them, in 10 **groups**. Eight
groups are **districts** (streets of one `g`), the other two are the 4 transport places and the 2 connection places. Floors and
the doubled rent belong to districts only. A **card space** is `cashback` or `notice`: both draw from the same 8 cards. "Jail" is
the code word for the pound, «штрафмайданчик».

## 3. Events

Every event has `type` and the fields below. `evolve` applies exactly the listed effect and nothing else.

| Event | Fields | Effect on state |
| --- | --- | --- |
| `rolled` | `seat`, `dice` | `dice = dice` |
| `moved` | `seat`, `from`, `to` | `position = to`. Always forward; the path is `from+1 .. to` modulo 40 |
| `salaryPaid` | `seat`, `amount` | `cash += amount` |
| `purchaseOffered` | `seat`, `space`, `price` | `phase = 'buy'` |
| `cannotAfford` | `seat`, `space`, `price` | none |
| `deedBought` | `seat`, `space`, `price` | `cash -= price`, `deeds[space] = { owner: seat, floors: 0 }`. At the list price only |
| `purchaseDeclined` | `seat`, `space` | none |
| `auctionStarted` | `space`, `in` | `phase = 'auction'`, `auction = { space, price: 0, leader: null, seat: in[0], in }` |
| `bidAsked` | `seat` | `auction.seat = seat` |
| `bidPlaced` | `seat`, `space`, `amount` | `auction.price = amount`, `auction.leader = seat` |
| `bidPassed` | `seat`, `space`, `reason` (`choice` or `cash`) | `seat` leaves `auction.in` |
| `auctionWon` | `seat`, `space`, `amount` | `cash -= amount`, `deeds[space] = { owner: seat, floors: 0 }`, `auction = null`, `phase = 'roll'` |
| `auctionUnsold` | `space` | `auction = null`, `phase = 'roll'` |
| `rentPaid` | `seat`, `to`, `space`, `amount` | `seat` cash `-= amount`, `to` cash `+= amount` |
| `taxPaid` | `seat`, `space`, `amount` | `cash -= amount` |
| `cardDrawn` | `seat`, `space`, `card` | none |
| `cardCollected` | `seat`, `card`, `amount` | `cash += amount` |
| `cardPaid` | `seat`, `card`, `amount` | `cash -= amount` |
| `sentToJail` | `seat` | `position = 10`, `inJail = true` |
| `finePaid` | `seat`, `amount` | `cash -= amount`, `inJail = false` |
| `jailWaited` | `seat` | `inJail = false` |
| `buildStarted` | `seat` | `phase = 'build'` |
| `floorBuilt` | `seat`, `space`, `cost` | `cash -= cost`, `deeds[space].floors += 1` |
| `floorSold` | `seat`, `space`, `amount` | `deeds[space].floors -= 1`, `cash += amount` |
| `deedSold` | `seat`, `space`, `amount` | `delete deeds[space]`, `cash += amount` |
| `wentBankrupt` | `seat`, `creditor` (`SeatId` or `null` for the bank), `place` | `bankrupt = true`, `place = place` |
| `tradeProposed` | `trade` | `trade = trade`, the `from` seat's `lastOffer = round` |
| `tradeAccepted` | `trade` | every deed of `give` goes to `to`, of `take` to `from`, floors stay 0; the cash of both sides changes hands; `trade = null` |
| `tradeDeclined` | `trade` | `trade = null` |
| `turnStarted` | `seat`, `round` | `turn = seat`, `round = round`, `phase = 'roll'` |
| `gameFinished` | `reason`, `winner`, `standings` | `status = 'finished'`, `result = { reason, winner, standings }`, every seat gets its `place` |

`amount` in `rentPaid`, `taxPaid` and `cardPaid` is what was really paid. It is below the sum due only when the payer
goes bankrupt in the same step.

## 4. Phases

```mermaid
stateDiagram-v2
  state after <<choice>>
  state next <<choice>>
  [*] --> roll: createGame
  roll --> roll: payFine, or a trade offered and answered
  roll --> buy: roll, a bank property the seat can afford
  roll --> auction: roll, a bank property it cannot afford
  roll --> after: roll, anything else
  roll --> next: wait
  buy --> after: buy
  buy --> auction: decline
  auction --> auction: bid or pass, somebody else must decide
  auction --> after: won or unsold
  after --> build: the seat in turn can build a floor
  after --> next: nothing to build, or the seat went bankrupt
  build --> build: build, another floor is possible
  build --> next: endTurn, or build with nothing left to build
  next --> roll: turnStarted for the next active seat
  next --> [*]: gameFinished
```

`after` and `next` are decisions inside one `apply` call, not stored phases. The engine never stops where the seat has
nothing to choose. A finished game keeps its last `turn` and `phase`; nothing is legal.

## 5. Actions

Only `actor(state)` may act, and only while `status` is `active`. Anything else throws `IllegalAction`. While `trade` is set
only `acceptTrade` and `declineTrade` are legal.

| Action | Legal when | Events, in order |
| --- | --- | --- |
| `roll` | phase `roll`, not in jail | `rolled`, then the roll procedure of section 6 |
| `payFine` | phase `roll`, in jail, `cash >= 600 000` | `finePaid`. The phase stays `roll`, the seat rolls next |
| `wait` | phase `roll`, in jail | `jailWaited`, then end of turn |
| `buy` | phase `buy` | `deedBought`, then after-landing |
| `decline` | phase `buy` | `purchaseDeclined`, then the auction |
| `bid` | phase `auction`; cash covers `nextBid` (always so for the seat that is asked) | `bidPlaced` with `nextBid`, then the auction goes on |
| `pass` | phase `auction` | `bidPassed` with `choice`, then the auction goes on |
| `build { space }` | phase `build` and the build rule holds for `space` | `floorBuilt`. If no further floor is possible: end of turn |
| `endTurn` | phase `build` | end of turn |
| `proposeTrade` | phase `roll`, no open trade, no offer of this seat in this round, the deal passes section 14 | `tradeProposed`. A bot answers with the next decision, a person when they like |
| `acceptTrade` | the seat is `trade.to` | `tradeAccepted`. The phase stays `roll`, the seat in turn goes on |
| `declineTrade` | the seat is `trade.to` | `tradeDeclined`, the same |

**Build rule.** `space` is a street, the seat owns **every** street of its district, the street has fewer than 5 floors, no
other street of the district has fewer floors (build evenly), and cash covers the district's floor cost. A seat builds only
at the end of its own turn, as many floors as it can pay for.

`legalActions` returns every legal action of the table, with one `build` per street that passes the build rule. It does not list
deals: there are too many. Whether the seat may offer at all is `canOffer`, whether a deal passes is `tradeAllowed`.

## 6. Order of effects

**Roll procedure** for seat `p` with `chance`:

1. `rolled`.
2. `moved` from the current position to `(position + dice sum) % 40`.
3. If `position + dice sum >= 40` (passed or reached Start): `salaryPaid` 2 000 000.
4. Landing, by the type of the space:
   - property held by the bank: `cash >= price` gives `purchaseOffered` and the call returns, waiting for `buy` or
     `decline`. Otherwise `cannotAfford`, then the auction
   - property of another seat: **payment** of `rentFor` to that seat (`rentPaid`). The owner collects rent in jail too
   - own property, `start`, `rest`, `jail` (just passing): nothing
   - `tax`: **payment** of the fee to the bank (`taxPaid`)
   - `gojail`: `sentToJail`. No salary
   - `cashback` or `notice`: `cardDrawn` with `chance.card`, then the effect of the card:
     - `collect`: `cardCollected`
     - `pay`: **payment** to the bank (`cardPaid`)
     - `payPerFloor`: **payment** to the bank of `amount x floors the seat owns`; nothing when that is 0
     - `moveTo`: `moved` forward to the target, `salaryPaid` when the target index is not above the current one, then
       landing on the target (never a card space, so no second card)
     - `jail`: `sentToJail`
5. **After-landing** of the seat in `turn`: if it is bankrupt, end of turn. Else if it can build: `buildStarted`. Else end of
   turn.

Equal dice have no special meaning.

**Payment** of `amount` by seat `p` to `creditor` (a seat or the bank):

1. While `cash < amount` and `p` has a floor: `floorSold` on the street with the most floors (tie: the higher space index)
   for half the floor cost.
2. While `cash < amount` and `p` has a deed: `deedSold`, the cheapest deed first (tie: the lower space index), for half its
   price. The property returns to the bank and can be bought again. No auction is held at that moment.
3. Pay `min(cash, amount)` with the event of the cause (`rentPaid`, `taxPaid`, `cardPaid`).
4. If that was less than `amount`: `wentBankrupt` with `place` = the number of seats still not bankrupt before this event
   (4, then 3, then 2). The seat now has cash 0 and no deeds.
5. If one seat is left: `gameFinished` with `last_standing`, and the call returns.

Liquidation is automatic: the seat is never asked what to sell. Every price and floor cost is a multiple of 100 000, so a
half is whole. The fine is not a payment: `payFine` is legal only with the cash at hand, and `wait` is always free.

**End of turn**: take the next seat by id that is not bankrupt, wrapping after 3. If its id is not above the current one,
`round + 1`. If that exceeds `ROUND_LIMIT[mode]`: `gameFinished` with `round_limit`. Otherwise `turnStarted`.

**Finish.** `netWorth = cash + list prices of the seat's deeds + floors x floor cost`. `standings`: seats that are not bankrupt
by net worth, then cash, then lower seat id; bankrupt seats keep the place they got. `winner` is place 1.

## 7. Auction

A property that the seat in turn did not buy goes under the hammer at once. The auction is a chain of single decisions, so
the engine needs no clock ([ADR-0005](adr/0005-an-auction-is-a-chain-of-decisions-without-a-clock.md)).

| Question | Answer |
| --- | --- |
| When | after `purchaseDeclined` and after `cannotAfford`. Never after a forced sale |
| Who | every seat that is not bankrupt: the seat that declined too, a seat in jail too |
| Order | the seat after the one in `turn` is asked first, the seat in `turn` last, then round again without those who passed |
| Minimum | the first bid is half the list price. That is what the bank pays in a forced sale, so nothing is sold below it |
| Step | `ceil(price / 1 000 000) x 100 000`: 100 000 for the cheapest places, 500 000 for the dearest. A bid is always exactly `nextBid`; there is no free sum |
| Time | none in the rules. The engine waits for a decision; how long a bot "thinks" on the screen is the browser's bot speed. The room may set a deadline when several people play ([protocol.md](protocol.md) section 5) and then sends the stand-in's decision |
| Pass | final for this auction |
| No cash | a seat whose cash is below `nextBid` when its turn to decide comes is passed by the engine (`reason: 'cash'`) and is not asked |
| Credit | none: nothing is sold to pay for a bid, so a bid cannot make a seat bankrupt |
| End | the leader is the only one left: `auctionWon` at the standing bid. Nobody is left: `auctionUnsold`, the property stays with the bank until somebody lands there again |
| Cancel | impossible, and not needed: every decision raises the price or removes a seat |
| Bankrupt seat | is not in `in`. Nobody can go bankrupt during an auction: no payment except the winner's happens in it |
| Every person bankrupt | the bots hold auctions among themselves while the game is played out |
| Afterwards | after-landing of the seat in `turn`, whoever won |

**Going on.** After `auctionStarted`, `bidPlaced` or `bidPassed`:

1. If `in` is empty: `auctionUnsold`. If `in` holds only the leader: `auctionWon`.
2. Take the next seat of `in` after the one that decided last (after `auctionStarted`: `in[0]`).
3. If its cash is below `nextBid`: `bidPassed` with `cash`, back to 1.
4. `bidAsked` for it, and the call returns.

`nextBid` is `price / 2` while `auction.price` is 0, then `auction.price + step`; outside an auction it is 0. The leader is never
asked against its own bid: when everybody else has passed, step 1 ends the auction first.

*Example.* Фора, 1 900 000, step 200 000. Бублик (turn) declines. Калач is asked first: 950 000. The person: 1 150 000.
Гречка passes. Бублик passes. Калач: 1 350 000. The person passes. `auctionWon` by Калач for 1 350 000, then Бублик's turn goes on.

## 8. The short game

| | Long (`long`) | Short (`short`) |
| --- | --- | --- |
| Name | Звичайна гра | Швидка гра |
| Round limit | 40 | 20 |
| Start | no places | a gift of two places for every seat |
| Start cash, salary, prices, rents, fees, floors, auction, trade, bots | the same | the same |
| End | the last seat standing, or the largest net worth after round 40 | the same after round 20 |

**The gift.** `drawDeal` picks four different districts out of 2..6 (Краса і здоров’я, Продукти, Дім і ремонт, Техніка,
Банки), one for each seat, and leaves out one random place of its three. The two places are free: cash stays 15 000 000.
The third place stays with the bank. Districts 0 and 7 are out because two places would be the whole of them; district 1 is
out because its pair is worth too little.

**The owner took the gift** on 2026-12-31. `GameSetup.deal` is a deal or `null`, and nothing else in the rules asks about it.
The room reads one constant, `SHORT_GAME_GIFT`, which is on.

| The short game | |
| --- | --- |
| Games with a bankruptcy | 55% |
| First whole district, round | 3 |
| Floors a game | 37 |
| Wins of seat 0 / 1 / 2 / 3 | 25 / 25 / 25 / 25% |
| Minutes at «Звичайно», median | 12.5 |

Without the gift only 5% of games had a bankruptcy ([balance.md](../proposals/balance.md)).

The count at the end is the same in both games: net worth, section 6.

## 9. Numbers

All money in code, state and API is whole hryvnias.

| Constant | Value, ₴ |
| --- | --- |
| `START_CASH` | 15 000 000 |
| `SALARY` | 2 000 000 |
| `JAIL_FINE` | 600 000 |
| `TRADE_STEP`, `TRADE_MARGIN` | 100 000, 200 000 |
| `BOT_RESERVE` | cautious 2 500 000, steady 1 500 000, bold 500 000 |

| Constant | Value |
| --- | --- |
| `JAIL_SPACE` | 10 |
| `ROUND_LIMIT` | long 40, short 20 |
| `MAX_FLOORS` | 5 |
| `TRADE_CEILING` | 2 list prices |
| `BOT_OFFER_EVERY` | 4 rounds |
| `RULES_VERSION` | 1; goes up when the state or an event changes its shape or meaning ([ADR-0002](adr/0002-store-a-game-as-one-json-row-with-a-version.md)) |

How a sum is written on the screen (`600 тис ₴`, `2,1 млн ₴`) is in [design-spec.md](design/design-spec.md), "Money".

### Board

Sums in this table are in **thousands of hryvnias**: `2 100` is 2 100 000 ₴, on the screen `2,1 млн ₴`.

| i | id | type | g | price | floor | rent with 0 / 1 / 2 / 3 / 4 / 5 floors | Name (uk) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `start` | start | |  |  |  | Старт |
| 1 | `kulynychi` | street | 0 | 600 | 500 | 20 / 100 / 280 / 640 / 800 / 1 000 | Кулиничі |
| 2 | `cashback-1` | cashback | |  |  |  | Кешбек |
| 3 | `avrora` | street | 0 | 800 | 500 | 40 / 200 / 560 / 1 280 / 1 600 / 2 000 | Аврора |
| 4 | `komunalka` | tax | |  |  | fee 1 500 | Комуналка |
| 5 | `ukrposhta` | transport | | 2 000 |  | 250 / 500 / 1 000 / 2 000 by transport places owned | Укрпошта |
| 6 | `aroma` | street | 1 | 1 000 | 600 | 60 / 300 / 840 / 1 920 / 2 400 / 3 000 | Aroma Kava |
| 7 | `notice-1` | notice | |  |  |  | Сповіщення |
| 8 | `lviv` | street | 1 | 1 100 | 600 | 70 / 350 / 980 / 2 240 / 2 800 / 3 500 | Львівські круасани |
| 9 | `puzata` | street | 1 | 1 300 | 600 | 90 / 450 / 1 260 / 2 880 / 3 600 / 4 500 | Пузата Хата |
| 10 | `pound` | jail | |  |  |  | Штрафмайданчик |
| 11 | `prostor` | street | 2 | 1 500 | 1 000 | 110 / 550 / 1 540 / 3 520 / 4 400 / 5 500 | PROSTOR |
| 12 | `kyivstar` | connection | | 1 500 |  | 40 / 100 x dice sum, by connection places owned | Київстар |
| 13 | `podorozhnyk` | street | 2 | 1 500 | 1 000 | 110 / 550 / 1 540 / 3 520 / 4 400 / 5 500 | Подорожник |
| 14 | `eva` | street | 2 | 1 700 | 1 000 | 130 / 650 / 1 820 / 4 160 / 5 200 / 6 500 | EVA |
| 15 | `nova` | transport | | 2 000 |  | 250 / 500 / 1 000 / 2 000 by transport places owned | Нова пошта |
| 16 | `fora` | street | 3 | 1 900 | 1 400 | 150 / 750 / 2 100 / 4 800 / 6 000 / 7 500 | Фора |
| 17 | `cashback-2` | cashback | |  |  |  | Кешбек |
| 18 | `silpo` | street | 3 | 1 900 | 1 400 | 150 / 750 / 2 100 / 4 800 / 6 000 / 7 500 | Сільпо |
| 19 | `atb` | street | 3 | 2 100 | 1 400 | 170 / 850 / 2 380 / 5 440 / 6 800 / 8 500 | АТБ |
| 20 | `parking` | rest | |  |  |  | Парковка |
| 21 | `budmen` | street | 4 | 2 300 | 1 400 | 190 / 950 / 2 660 / 6 080 / 7 600 / 9 500 | Будмен |
| 22 | `notice-2` | notice | |  |  |  | Сповіщення |
| 23 | `jysk` | street | 4 | 2 300 | 1 400 | 190 / 950 / 2 660 / 6 080 / 7 600 / 9 500 | JYSK |
| 24 | `epicentr` | street | 4 | 2 500 | 1 400 | 210 / 1 050 / 2 940 / 6 720 / 8 400 / 10 500 | Епіцентр |
| 25 | `uz` | transport | | 2 000 |  | 250 / 500 / 1 000 / 2 000 by transport places owned | Укрзалізниця |
| 26 | `foxtrot` | street | 5 | 2 700 | 1 500 | 230 / 1 150 / 3 220 / 7 360 / 9 200 / 11 500 | Фокстрот |
| 27 | `comfy` | street | 5 | 2 700 | 1 500 | 230 / 1 150 / 3 220 / 7 360 / 9 200 / 11 500 | Comfy |
| 28 | `yasno` | connection | | 1 500 |  | 40 / 100 x dice sum, by connection places owned | YASNO |
| 29 | `rozetka` | street | 5 | 2 900 | 1 500 | 250 / 1 250 / 3 500 / 8 000 / 10 000 / 12 500 | Rozetka |
| 30 | `tow` | gojail | |  |  |  | Евакуатор |
| 31 | `oschad` | street | 6 | 3 100 | 1 600 | 270 / 1 350 / 3 780 / 8 640 / 10 800 / 13 500 | Ощадбанк |
| 32 | `mono` | street | 6 | 3 200 | 1 600 | 280 / 1 400 / 3 920 / 8 960 / 11 200 / 14 000 | monobank |
| 33 | `cashback-3` | cashback | |  |  |  | Кешбек |
| 34 | `privat` | street | 6 | 3 400 | 1 600 | 300 / 1 500 / 4 200 / 9 600 / 12 000 / 15 000 | ПриватБанк |
| 35 | `okko` | transport | | 2 000 |  | 250 / 500 / 1 000 / 2 000 by transport places owned | ОККО |
| 36 | `notice-3` | notice | |  |  |  | Сповіщення |
| 37 | `smartass` | street | 7 | 3 800 | 2 000 | 340 / 1 700 / 4 760 / 10 880 / 13 600 / 17 000 | Smartass |
| 38 | `subs` | tax | |  |  | fee 1 000 | Забуті підписки |
| 39 | `bukovel` | street | 7 | 4 200 | 2 000 | 380 / 1 900 / 5 320 / 12 160 / 15 200 / 19 000 | Буковель |

The rent of a street is `b x [1, 5, 14, 32, 40, 50]` with `b = max(20 000, price / 10 - 40 000)`, which is how the look
counts it. Prices, base rents, transport, connection and fees are the look's. The floor cost is not: the look's four steps
(500, 1 000, 1 500, 2 000) made two districts clearly better than their neighbours, see section 13.

### Groups

| g | id | Spaces | Name (uk) |
| --- | --- | --- | --- |
| 0 | `daily` | 1, 3 | Щодня |
| 1 | `food` | 6, 8, 9 | Кава і їжа |
| 2 | `beauty` | 11, 13, 14 | Краса і здоров’я |
| 3 | `grocery` | 16, 18, 19 | Продукти |
| 4 | `home` | 21, 23, 24 | Дім і ремонт |
| 5 | `tech` | 26, 27, 29 | Техніка |
| 6 | `banks` | 31, 32, 34 | Банки |
| 7 | `leisure` | 37, 39 | Відпочинок |
| | `transport` | 5, 15, 25, 35 | Транспорт і доставка |
| | `connection` | 12, 28 | Зв’язок і світло |

### Cards

| id | effect | value, ₴ | Text (uk) |
| --- | --- | --- | --- |
| `grandma` | collect | 1 000 000 | Бабуся передала пиріжки. На дні пакета конверт. |
| `water-refund` | collect | 800 000 | Перерахунок за воду на вашу користь. Квитанцію в рамку! |
| `cat-vase` | pay | 600 000 | Кіт скинув вазу. Дивився вам просто в очі. |
| `colleague-gift` | pay | 400 000 | Скинулися на подарунок колезі. Якому, ніхто не знає. |
| `repairs` | payPerFloor | 250 000 per floor | Сезон ремонту. Кожен поверх просить фарби. * |
| `to-start` | moveTo | space 0, salary on arrival | Навігатор каже повертати додому. Ви знову на Старті. * |
| `to-post` | moveTo | space 5, salary when Start is passed | Прийшла посилка. Паспорт узяли, номер забули. Ідемо на пошту. * |
| `to-pound` | jail | | Аварійка блимала чесно. Не допомогло. * |

\* A proposal of this file; the first four are the look's. Names and texts are not part of `packages/rules`: names live in
`apps/web/src/i18n/uk.ts`, the lines of places, cards and fees in `apps/web/src/talk/places.js`, all keyed by `id`. Never by
the Ukrainian name: a renamed place must not lose its line.

## 10. Rent

| Property | Rent |
| --- | --- |
| street, no floors | `rent[0]`, doubled when the owner holds the whole district |
| street, 1..5 floors | `rent[floors]`, not doubled |
| transport | 250 000, 500 000, 1 000 000, 2 000 000 for 1, 2, 3, 4 places of the owner |
| connection | dice sum x 40 000 with one place, x 100 000 with both |

A connection place is reached only by a roll, so the dice sum is the roll of this turn. `rentFor` is 0 while
the bank holds the space.

## 11. Bots

One strategy, three reserves (`BOT_RESERVE`) and one habit of the cautious bot. `botAction` decides by the first line that fits its
situation:

- **an open trade** asks this seat: `acceptTrade` when `tradeAnswer` accepts, else `declineTrade`
- **own turn, before the roll**: `proposeTrade` when `canOffer`, at least 4 rounds have passed since its last offer (or there was
  none) and section 14 finds a deal worth offering

- **in jail**: `payFine` when the bank still holds a property and `cash - 600 000 >= reserve`, else `wait`
- **`buy`**, the first line that fits:
  1. the place completes the bot's district: `buy`
  2. `cash - price < reserve`: `decline`
  3. a transport or connection place: `buy`
  4. another seat already holds a place of this district and the bot is not `cautious`: `decline`
  5. `buy`
- **`auction`**: `bid` while `nextBid <= limit x nerve / 100`, else `pass`. `limit = min(cash - reserve, value)`; the reserve is not
  kept when the place completes the bot's district. `value` is the list price times

  | Place | Times |
  | --- | --- |
  | a street, another seat holds a place of the district | 0.7 |
  | a street, the bot's first in a district nobody else holds | 1 |
  | the bot's second there, the third is not held by others | 1.3 |
  | completes the bot's district | 2 |
  | transport or connection | 1 + 0.2 for each place of that group the bot owns |

- **`build`**: among the legal builds with `cash - floor cost >= reserve` the one in the latest district in board order, then the
  lowest space index; none left: `endTurn`
- otherwise `roll`

**Why bots leave a broken district.** Floors need the whole district. Bots that buy everything they can afford split every district
between them, and floors then appear in 54% of games. Trade alone does not repair that: bots agree on 0.4 deals in a long game.
Bots that pass on a district where a rival already stands send the place to the auction, where the one who collects it pays the
most. The person gets the same chance: a place they need comes up for sale in a bot's turn. Гречка, the cautious one, buys such
places anyway, so somebody does stand in the way.

**Why `nerve`.** The bot's limit is shaken by up to 15% at every decision, so the person cannot learn the exact point where it
drops and push it there safely.

**The stand-in.** For a person who is away `botAction` plays the `steady` profile with two limits: it never offers a trade and it
declines every offer. Nobody can empty the pockets of a friend whose train went into a tunnel.

`runBots` applies `botAction` while the game is active and `actor(state)` is a bot or is in `away`. When every human seat is
bankrupt it therefore plays the game out to `gameFinished`.

## 12. Invariants

A test checks each one after every event of a played game; those marked * hold after every `apply`.

1. Every `cash` is a whole number and never negative.
2. Money moves between two seats only in `rentPaid` and `tradeAccepted`. Every other money event moves its sum between one seat
   and the bank.
3. A deed has one owner. `floors` is 0..5 and above 0 only on a street whose owner holds the whole district; the floors of one
   district differ by at most 1.
4. A bankrupt seat has cash 0, no deeds, is in no auction, gets no trade offer and never becomes `turn` or `actor` again.
5. * The state returned by `apply` equals `events.reduce(evolve, state)`.
6. * Every accepted action emits at least one event.
7. `round` never exceeds `ROUND_LIMIT[mode]`, so every game finishes.
8. * `auction` is set exactly when `phase` is `auction`; the leader's cash covers the standing bid; the seat that is asked is in
   `in`, is not the leader and its cash covers `nextBid`.
9. A property is sold in an auction for at least half its list price.
10. * `trade` is set only in phase `roll`; the deal still passes section 14; `from` is the seat in turn.
11. A trade never moves a street of a district that has a floor, and never adds or removes money.

## 13. Balance

[balance-sim.mjs](../proposals/balance-sim.mjs) plays these rules with four bots, 5000 seeded games a row; seat 0 stands in for
the person with the `steady` rule and trades like a bot. The short game is counted with the gift. All rows and the variants that
lost are in [balance.md](../proposals/balance.md).

| Measure | Long | Short, with the gift |
| --- | --- | --- |
| Minutes for the person at «Звичайно», p10 / median / p90 (a model) | 18.1 / 24.1 / 25.4 | 10.4 / 12.5 / 13.4 |
| Games with a bankruptcy; the first one, round | 67%; 30 | 55%; 16 |
| Seat 0 goes bankrupt | 27% | 17% |
| Wins by seat 0 / 1 / 2 / 3 | 30 / 24 / 24 / 22% | 25 / 25 / 25 / 25% |
| End by last seat standing | 13% | 3% |
| Games with a whole district; the first one, round | 100%; 7 | 100%; 3 |
| Floors a game; the first one, round | 41; 8 | 37; 3 |
| Auctions a game; the person is asked in | 15.8; 12.8 | 9.4; 7.5 |
| Mean price at an auction, share of the list price | 0.64 | 0.65 |
| Trades a game | 0.4 | 0.1 |

The time is a model: 12 s for an own turn, 7 s to watch a bot turn at «Звичайно», 4 s for a purchase, 3 s for a floor, 8 s for an
auction with the person and 3 s to watch one, 15 s to make an offer. The bot speed moves it more than any rule: the median long
game is 32, 24, 16 or 11 minutes on the four steps, the short one 16.5, 12.5, 9 or 6. A game with friends was not modelled: nobody
knows how long people think, the deadline is the only bound.

The same model is a test of the real engine, 1000 seeded games of each mode with 4 bots. It grows with the slices of
[tasks.md](tasks.md): from slice 1 all games finish and the invariants hold; from slice 3 a floor in at least 95% of long games and a
bankruptcy in 55 to 75% of them; from slice 5 the short game too, 44 to 64%; slice 8 adds
trade and keeps the same bounds.

## 14. Trade

The seat in turn offers a deal to one other seat before it rolls. The other seat says yes or no. There is no haggling inside an
offer: a better one is a new offer in the next round.

| Question | Answer |
| --- | --- |
| Who | the seat in turn, to one other seat that is not bankrupt; person to bot, bot to person, bot to bot, person to person |
| When | phase `roll` of its own turn, before the dice, in the pound too |
| How often | one offer a round. A refused offer uses it up like an accepted one. A bot offers at most once in 4 rounds |
| What | deeds and cash of either side, at least one deed in the deal, no deed named twice: a repeated one would count twice in the bot's ceiling. Cash on both sides at once is allowed and pointless |
| Which deeds | any the giving seat holds, except a street of a district with a floor on **any** of its places |
| Cash | a multiple of 100 000, never above what that seat has |
| Answer | a bot at once; a person when they like, or by the deadline when several people play. Leaving the window by Esc means no |
| Cancel | impossible: the offer stands until the answer |

**What a position is worth.** For a seat, the sum over its deeds of `price x (1 + (m - 1) x fade)`:

| Place | m |
| --- | --- |
| a street: one of its district / two of three / the whole district | 1 / 1.25 / 3 |
| transport, by places held 1 to 4 | 1 / 1.3 / 1.6 / 2 |
| connection, by places held 1 or 2 | 1 / 1.3 |

`fade = clamp((limit - round) / (limit / 4), 0, 1)` with `limit = ROUND_LIMIT[mode]`: 1 until round 30 of 40 (15 of 20), 0 in the last
round. This is the **first limit** of a bot: a whole district is worth more than its list price only while there is time to earn
with it, at the final count a place counts at its list price.

**The price a bot asks.** Let `mine` and `theirs` be what the deal adds to the position of the answering seat and of the other one,
`up` and `down` rounding to 100 000. Then `need`, the net cash the answering seat must get (below zero: what it would pay), is the
largest of

1. `up(max(200 000 - mine, (theirs - mine) / 2))`: it gains at least 200 000 and at least as much as the other side
2. `-max(0, down(cash - reserve))`: when it pays, its reserve stays. A person has no reserve
3. `-ceiling`, with `ceiling = down((1 + fade) x list prices it gets - list prices it gives)`: the **second limit**, it never
   parts with more than two list prices of what it gets, as in an auction; at the final count with one

`tradeAnswer`: with `net = give.cash - take.cash`, `accept = net >= need`, `short = max(0, need - net)`, `spare = max(0, net -
need)`. The function is public, so the window shows the answer before the offer is sent. It says nothing about a person: they
decide themselves.

**What a bot offers.** It looks for a street of another seat that is the one missing place of its own district and that `canTrade`. For
each such street it offers cash; if that deal does not pass, one own place that does not belong to that district, plus or minus cash.
The net cash is the `need` of the other seat; for a person it is the smaller of that and the bot's own ceiling. A deal does not pass
when the net is above the bot's ceiling or above `cash - reserve`, or when the bot gains less than 200 000. Of several that pass the
one with the largest gain.

*Examples* (they are test cases). Round 10 of 40, the person holds Фокстрот and Comfy, Бублик (steady, cash 10 000 000) holds Rozetka,
list price 2 900 000:

- the person offers 5 000 000: refused, `short` 5 600 000. The place costs 10 600 000, in the last round 3 100 000
- the other way round, Бублик (cash 30 000 000) holds the two and the person sells Rozetka: the bot pays at most 5 800 000, in the
  last round 2 700 000; with cash 5 000 000 at most 3 500 000, because of its reserve
- the person gives АТБ, the last place of Бублик's district, for Rozetka: Бублик wants 3 000 000 on top

**Can the bots be milked.** Not by tricks: over 19 853 random tables one deal cut into two, there and back, and round two bots and
back never earn a hryvnia. A person who searches all deals for the best one every turn wins 49% of long games instead of 30%, 34%
of short ones instead of 25%. That is skill and stays (`trade/src/trade-sim.mjs`, 2000 games a row).
