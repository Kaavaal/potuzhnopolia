# Talking bots: when they speak

| File | What |
| --- | --- |
| `talk.js` | the lines: `TALK[bot][event]`, answers `REPLIES[bot][event]`, the line in the window of a bot's offer `OFFER_LINE[bot]`, jokes about the piece a bot got `PIECE_TALK` |
| `when.js` | the rule below as `createTalk()`, no DOM, no timers, no clock and no randomness of its own; all numbers are in `WHEN` |
| `places.js` | one line for each space, the 8 cards, 4 tax lines, keyed by the ids of `@game/rules` |
| `town.js` | what the town says when clicked and, unasked, at a floor, the tow truck and the end; keyed by the things in the middle of the board |

## The rule

1. **Not on every move.** An event is spoken about with a chance from `WHEN.chance` (a purchase 0.4, a bankruptcy 1). After a
   bubble there are 6 seconds of silence. In a rough model that is one bubble in about 3 to 4 bot turns.
2. **Never two bubbles.** What happens during a bubble or the silence is dropped, not queued. A completed group, a
   bankruptcy and the answer to a trade do not wait: they replace the bubble on the table. The end of the game removes it.
3. **An answer.** In 3 cases of 10 another bot still in the game answers, 0.4 s after the first bubble is gone.
4. **No repeats.** A list is shuffled and used up before any line comes back, and never the same line twice in a row.
5. **How long.** 1 s plus 0.05 s a character, from 1.8 to 3.5 s.
6. **Never delays a move.** `hear()` returns at once and nothing awaits it. On "skip to my turn", and on a press that
   hurries a turn, `listen/talk.ts` removes the bubble and its timers.
7. **Silent switch.** «Тиша» removes the bubble, stops the talk and is remembered in `localStorage`.
8. **Screen reader.** The bubble is `aria-hidden`; its `sr` text (name, line, full sum) goes to its own
   `aria-live="polite"` element, apart from the game news, so that the two do not overwrite each other. «Тиша» silences it too.
9. **Look.** At most 25 characters wide, two lines, no clicks caught, stays with its piece, no animation with reduced motion.
   It never lies on a price, a button or a card: where only that finds room it is narrower and in more lines, its tail
   is drawn only where it reaches the piece or the row, and with no place at all the line is only said to the
   screen reader.
10. **Under a modal window** a line is neither shown nor announced: the page behind the window is inert. That is accepted
    for a window the person has opened, and for the windows of a forced sale and of an offer, which open by themselves and
    may cut a line short. The line of a winner has no bubble: it stands in the result window (`finale/line.ts`,
    design-spec.md section 12).

## Events and who speaks

`createTalk({ money, now, random, names, pieces, own })` once a game, then `hear({ bot, event, place, sum, others })`.
`bot` and `others` are bot profiles, `names` their name and vocative in this game, `pieces` the pieces they got and `own`
the piece of the person at this screen. `place` comes with `buy`; `sum`, a whole number of hryvnias, with `payYou`,
`rentYou`, `start`, `cardPlus` and `cardMinus`.

| Event | When | Speaks |
| --- | --- | --- |
| `buy`, `refuse`, `build`, `start` | `deedBought`, `purchaseDeclined`, `floorBuilt`, `salaryPaid` | the bot itself |
| `group` | the purchase completes a district of streets, sent instead of `buy` | the bot itself |
| `payYou` / `rentYou` | `rentPaid` to the person / by the person | the payer / the owner |
| `tow`, `park` | `sentToJail`; stops on Парковка | the bot itself |
| `cardPlus`, `cardMinus` | `cardCollected`, `cardPaid` | the bot itself |
| `low` | cash falls below 1 млн ₴, again only after it was above 3 млн ₴ | the bot itself |
| `bankrupt` | `wentBankrupt` | the bot itself |
| `win` | `gameFinished`, in the result window | the bot itself |
| `deal`, `noDeal` | `tradeAccepted`, `tradeDeclined`: always, and it replaces the bubble | the bot that was asked; when a person said yes, the bot that offered |
| `turnedDown` | a person declines a bot's offer: always, and it replaces the bubble | the bot that offered |
| `youThink` | the purchase window is open for 15 s, once a turn | any bot in the game |
| `youBold` | the person buys or builds and keeps less than 1 млн ₴ | any bot in the game |

If one move gives several events, send them in the order of the game: the first one that is spoken about silences the rest.
A bot that is out of the game is not in `others` and is never asked again.
