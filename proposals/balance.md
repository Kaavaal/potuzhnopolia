# Balance of the long and the short game

[balance-sim.mjs](balance-sim.mjs): the rules of [rules.md](../docs/rules.md) written again by hand, trade included, four bots,
seat 0 stands in for the person, plays the `steady` rule and trades like a bot. All numbers are of 2026-12-31. 5000 seeded games
in every row. The script stops if money appears from nowhere, cash goes below zero or a bid breaks its limits.

```
node proposals/balance-sim.mjs                      # all blocks, about two minutes; the blocks can run side by side
ONLY=main node proposals/balance-sim.mjs 2000       # one block: main, human, tempo, deal, tune
```

## What was out of balance and what changed

The first set of rules was: sums of the look, floors only on a whole district, an auction, no trade. Put together with the bots of the
first draft, which buy everything they can pay for, they give an empty game:

| Variant | Minutes, median (p10 to p90) | Games with a bankruptcy (first, round) | Person bankrupt | Person wins | Whole district: games (first, round), a game | Floors: games (first, round), a game | Auctions a game (with the person) | Trades a game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| long, first draft | 22.7 (22.4 to 23.3) | 9% (34) | 3% | 30% | 54% (16), 0.8 | 54% (18), 3 | 2.2 (1.9) |  |
| short, first draft | 11.6 (11.4 to 12.0) | 0% (19) | 0% | 31% | 38% (13), 0.5 | 32% (14), 0 | 1.4 (1.3) |  |

Every bot takes a place in every district, so nobody completes one. Three changes, none against a decision:

1. **Bots collect districts.** A bot does not buy a place in a district where a rival already stands, it lets it go to the
   auction, and there it pays up to twice the price for the last place of its own district and 0.7 for a place in somebody else's.
   Only the cautious bot still buys everything.
2. **The short game starts with a gift**: two places of one district for every seat. Taken on 2026-12-31; both ways are counted below.
3. **Floor costs rise smoothly** (500, 600, 1 000, 1 400, 1 400, 1 500, 1 600, 2 000 thousand) instead of the look's four steps.

| Variant | Minutes, median (p10 to p90) | Games with a bankruptcy (first, round) | Person bankrupt | Person wins | Whole district: games (first, round), a game | Floors: games (first, round), a game | Auctions a game (with the person) | Trades a game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **long** | 24.1 (18.1 to 25.4) | 67% (30) | 27% | 30% | 100% (7), 5.4 | 100% (8), 41 | 15.8 (12.8) | 0.4 |
| **short, with the gift** | 12.5 (10.4 to 13.4) | 55% (16) | 17% | 25% | 100% (3), 4.6 | 100% (3), 37 | 9.4 (7.5) | 0.1 |
| **short, without the gift** | 12.9 (12.3 to 13.6) | 5% (18) | 2% | 32% | 100% (7), 3.6 | 99% (8), 18 | 9.9 (8.9) | 0.2 |
| long, nobody trades | 24.0 (18.4 to 25.3) | 65% (31) | 26% | 30% | 100% (7), 4.9 | 100% (8), 39 | 15.5 (12.7) |  |
| short with the gift, nobody trades | 12.5 (10.3 to 13.4) | 54% (16) | 17% | 25% | 100% (3), 4.4 | 100% (3), 37 | 9.4 (7.5) |  |
| short without the gift, nobody trades | 12.8 (12.3 to 13.5) | 5% (18) | 1% | 32% | 99% (7), 3.4 | 99% (8), 17 | 9.8 (8.9) |  |
| long without the auction, nobody trades | 22.9 (22.2 to 23.5) | 20% (35) | 6% | 31% | 90% (19), 1.8 | 90% (20), 15 |  |  |

- the auction matters: without it floors come around round 20 and a bankruptcy in every fifth game
- without the gift the short game is calm to the end: a bankruptcy in 5% of games, the first whole district in round 7 of 20, and
  the seat that moves first wins 32% instead of 25%
- trade between bots hardly moves anything: 0.4 deals in a long game, 0.1 in a short one. It is there for the person

## Is the gift fair

The share of wins of seat 0 when its pair is of the given district. 25% is even.

| District | 2 Краса | 3 Продукти | 4 Дім | 5 Техніка | 6 Банки |
| --- | --- | --- | --- | --- | --- |
| wins | 26% | 29% | 27% | 26% | 22% |

Tried and dropped: a pair paid at the list price with the look's floor costs, from districts 1 to 6. The cheapest pair won 37% of
games and the dearest 11%, because the dear pair left no cash for floors.

## How a person may play

| Variant | Minutes, median (p10 to p90) | Games with a bankruptcy (first, round) | Person bankrupt | Person wins | Whole district: games (first, round), a game | Floors: games (first, round), a game | Auctions a game (with the person) | Trades a game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| long, buyer | 24.0 (19.0 to 25.3) | 58% (32) | 22% | 33% | 100% (8), 4.9 | 100% (9), 36 | 13.4 (10.3) | 0.7 |
| long, greedy | 23.9 (19.0 to 25.1) | 54% (32) | 22% | 32% | 100% (8), 4.8 | 100% (10), 35 | 12.4 (8.7) | 0.8 |
| long, passer | 23.7 (18.7 to 24.8) | 48% (32) | 27% | 12% | 100% (10), 4.0 | 100% (11), 31 | 11.6 (9.8) | 0.9 |
| long, decliner | 24.6 (19.3 to 26.0) | 69% (30) | 26% | 25% | 100% (7), 5.5 | 100% (8), 41 | 21.3 (19.3) | 0.4 |
| long, shill | 24.1 (20.4 to 25.3) | 47% (33) | 18% | 35% | 100% (9), 4.5 | 100% (11), 32 | 12.8 (9.6) | 0.9 |
| short, buyer | 12.4 (11.2 to 13.4) | 41% (16) | 12% | 32% | 100% (3), 4.2 | 100% (4), 32 | 7.6 (6.0) | 0.3 |
| short, greedy | 12.3 (11.0 to 13.2) | 40% (16) | 12% | 31% | 100% (3), 4.1 | 100% (4), 32 | 7.1 (5.2) | 0.4 |
| short, passer | 12.3 (10.8 to 13.1) | 39% (16) | 15% | 19% | 100% (4), 3.7 | 99% (4), 31 | 7.0 (5.9) | 0.6 |
| short, decliner | 13.0 (11.2 to 14.0) | 54% (15) | 14% | 31% | 100% (3), 4.6 | 100% (3), 37 | 12.6 (11.1) | 0.1 |
| short, shill | 12.4 (11.3 to 13.3) | 35% (16) | 12% | 33% | 100% (4), 3.9 | 99% (4), 29 | 7.3 (5.5) | 0.5 |

`buyer` buys all it can and bids a little over the price; `greedy` does it to the last hryvnia; `passer` never bids; `decliner`
refuses every purchase to buy at the auction; `shill` pushes the bots' bids up.

- a person who buys everything does as well as a bot, 33% of wins in a long game and 32% in a short one
- **never bidding loses**: 12% and 19% of wins. The auction window has to make clear what is at stake
- refusing on purpose does not pay in a long game (25%) and is as good as buying in a short one (31%)
- pushing the bots up is worth 5 points in a long game (35%) and none against the buyer in a short one. Acceptable: it carries the
  risk of holding the bid

## Bot speed

| Variant | Minutes, median (p10 to p90) | Games with a bankruptcy (first, round) | Person bankrupt | Person wins | Whole district: games (first, round), a game | Floors: games (first, round), a game | Auctions a game (with the person) | Trades a game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| long, calm | 31.9 (23.8 to 33.3) | 67% (30) | 27% | 30% | 100% (7), 5.4 | 100% (8), 41 | 15.8 (12.8) | 0.4 |
| long, usual | 24.1 (18.1 to 25.4) | 67% (30) | 27% | 30% | 100% (7), 5.4 | 100% (8), 41 | 15.8 (12.8) | 0.4 |
| long, fast | 16.4 (12.5 to 17.6) | 67% (30) | 27% | 30% | 100% (7), 5.4 | 100% (8), 41 | 15.8 (12.8) | 0.4 |
| long, instant | 11.1 (8.6 to 12.6) | 67% (30) | 27% | 30% | 100% (7), 5.4 | 100% (8), 41 | 15.8 (12.8) | 0.4 |
| short, calm | 16.5 (13.5 to 17.4) | 55% (16) | 17% | 25% | 100% (3), 4.6 | 100% (3), 37 | 9.4 (7.5) | 0.1 |
| short, usual | 12.5 (10.4 to 13.4) | 55% (16) | 17% | 25% | 100% (3), 4.6 | 100% (3), 37 | 9.4 (7.5) | 0.1 |
| short, fast | 8.6 (7.2 to 9.5) | 55% (16) | 17% | 25% | 100% (3), 4.6 | 100% (3), 37 | 9.4 (7.5) | 0.1 |
| short, instant | 6.0 (5.0 to 6.9) | 55% (16) | 17% | 25% | 100% (3), 4.6 | 100% (3), 37 | 9.4 (7.5) | 0.1 |

Only the time changes. The seconds of a bot turn (11, 7, 3, 0.3) follow the measurement of the mock-up before the new pieces were
joined; the rest of the model is a guess: 12 s for an own turn, 4 s for a purchase, 3 s for a floor, 8 s for an auction with the
person, and 5, 3, 1.5 or 0 s to watch one. `instant` was measured at 0.1 s, the model rounds it up.

## Other knobs

| Variant | Minutes, median (p10 to p90) | Games with a bankruptcy (first, round) | Person bankrupt | Person wins | Whole district: games (first, round), a game | Floors: games (first, round), a game | Auctions a game (with the person) | Trades a game |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| long, no seat blocks | 24.1 (17.2 to 25.6) | 77% (29) | 31% | 33% | 100% (6), 6.0 | 100% (7), 45 | 18.5 (14.4) | 0.2 |
| long, every bot blocks | 23.3 (21.6 to 24.3) | 35% (33) | 13% | 21% | 99% (12), 3.5 | 99% (13), 26 | 7.2 (6.4) | 1.0 |
| long, start 20 mln | 23.3 (16.1 to 25.2) | 82% (28) | 36% | 30% | 100% (7), 5.7 | 100% (8), 51 | 14.5 (12.0) | 0.5 |
| short, the pair is paid at the list price | 12.7 (11.8 to 13.4) | 29% (17) | 9% | 26% | 100% (3), 4.5 | 100% (3), 25 | 10.5 (8.3) | 0.1 |
| long, floor cost in four steps of the mock-up | 23.9 (17.7 to 25.4) | 70% (30) | 29% | 31% | 100% (7), 5.4 | 100% (8), 42 | 15.6 (12.7) | 0.4 |

One bot that stands in the way is the middle between a game that is too sharp and one where nothing happens. More cash at the
start makes the game sharper, not softer: it turns into floors.

## Trade: what a person can get out of it

Decided on 2026-12-31. The valuation is rules.md section 14. Another script, `trade/src/trade-sim.mjs` of the mock-up, puts a
person with a plan into the same game, 2000 games a row (its numbers, not run again here):

| Valuation of the bots | Game | Never trades | Trades like a bot | The best deal every turn | Only in the last 4 rounds |
| --- | --- | --- | --- | --- | --- |
| first proposal, no limits | long | 26% | 28% | 48% | 36% |
| first proposal, no limits | short | 23% | 23% | 33% | 26% |
| **with the two limits** | long | 30% | 34% | 49% | 34% |
| **with the two limits** | short | 25% | 26% | 34% | 27% |

Shares of wins of the person. The limits took away the late trick: a bot paid up to three list prices for a place just before the
count. What is left, 49%, is a search over every possible deal, 4.5 deals a game. A cheaper whole district (2 or 1.6 instead of
3), a ceiling of 1.5 and a pause of 4 or 8 rounds between deals with one bot did not close it (43 to 49%).

In our own rows bots trade by the same rule and seat 0 answers like a bot, so they differ a little from that table.

## What the model does not know

- a real person is not a bot, and nobody has timed a real game
- whether these bots are fun to play against
- a game with friends: nobody modelled two or more people, neither its length nor its balance
- the numbers come from a hand-written copy of the rules. Slices 1 to 8 replace it by tests of the real engine with the same bounds
