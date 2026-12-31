# Balance

The check of the numbers of [rules.md](../docs/rules.md): [balance.md](balance.md) has the results, [balance-sim.mjs](balance-sim.mjs) makes them.

Nothing is only proposed any more. Trade and the room by link were decided on 2026-12-31 and are in `docs/`: the rules of trade in
[rules.md](../docs/rules.md) section 14, the room in [protocol.md](../docs/protocol.md). The gift of the short game was taken the same
day ([PRD.md](../docs/PRD.md) section 3).

`trade/src/trade-sim.mjs` of the mock-up reads `balance-sim.mjs` and replaces one line of it, so the line `if (P.trade) propose(p);` stays as it is.
