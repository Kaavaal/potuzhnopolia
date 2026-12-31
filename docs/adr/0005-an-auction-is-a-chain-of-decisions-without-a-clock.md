# 0005. An auction is a chain of single decisions, without a clock

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

A property nobody bought goes to an auction in which up to four people and bots bid. The engine has no clock
([ADR-0001](0001-rules-as-a-pure-package-with-state-folded-from-events.md)), and every person chooses how fast bots play on their
own screen.

## Options

1. **An open auction with a countdown**: anybody bids at any moment, the hammer falls after some seconds. It needs a timer in
   every game, it punishes a slow reader, a keyboard and a screen reader, and two bids can race.
2. **One sealed bid each.** One decision, no waiting. The person sees no fight and cannot answer a bot, and the right sum is a
   guess.
3. **Seats are asked one after another**: take the next step or pass for good.

## Decision

Option 3. The state holds who is asked (`auction.seat`), and `actor(state)` replaces "the seat in turn" wherever somebody must
decide. The only bid is the next step, so an action carries no sum.

## Consequences

- no timer in the rules; the version check of ADR-0002 covers a double press in an auction as in any other phase
- the pace is the browser's: bids of bots are events played at the bot speed. A person who plays alone has all the time they want
- one auction may take several batches. In the simulation the person decides about 17 times in the auctions of a long game
- the person cannot jump the price. It keeps the window to two buttons
- with friends the room sets a deadline in every phase, 20 s for a bid ([protocol.md](../protocol.md) section 5). The rules do not
  know: a missed deadline is a decision of the stand-in like any other
