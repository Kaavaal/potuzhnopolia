# Idea brief

Working title: **Потужнополія**. A property-trading board game in the browser, played against bots or with friends by a link. The
board is a 3D table with 28 known Ukrainian businesses, in the middle of a small model of the country. Interface in Ukrainian,
documents in English. A course project, not a commercial product.

## Problem

A person who wants a quick game of this kind has two options today. The well-known sites ask for an account, a lobby and
other people who must stay until the end. The open-source clones start at once but look like a spreadsheet, and on a
phone the 11 by 11 board cannot be read. Either way the game rarely ends: a classic session runs for an hour or more,
and a browser tab does not live that long.

So the product is one decision: **press one button and finish a whole game**, on a desktop or a phone, with a board
that looks like a table game. Alone it needs nobody; with friends it needs one link, and a friend who drops out does not spoil it:
a bot takes over until they are back. The usual game takes 20 to 25 minutes, the short one about 12.

## Audience

- a person who knows the genre and has a break of 10 or 25 minutes; Ukrainian-speaking, no account, desktop or phone
- two to four friends who are not in one room and want to do something together for half an hour
- the reviewer of the course final: opens the link or starts it on a laptop without the internet, must reach a winner without reading
  instructions

## Adoption metric

**Completion rate: the share of started games that were played to a winner**, for both modes together and for each one,
alone and with friends apart: a table of friends is left more easily.

| | Definition |
| --- | --- |
| Started | a game with at least one accepted action of a person. What only bots or a stand-in have played is not started, nor is a table that gathers. A table that only a stand-in has played is therefore left out, which makes the rate slightly higher |
| Played to a winner | `status = 'finished'`. A game where every person went bankrupt counts: the bots play it out at once and people see the winner |
| Window | games started more than 1 hour ago, so a game still in play does not count against the rate |
| Source | the shared counter, to which every room reports the first action of a person and its end; read when `/metrics` is scraped |
| Target | 50% or more over the first 50 started games. A guess: there is no baseline yet |

Counter-metric: the median time from `started_at` to `finished_at` of finished games stays between 15 and 25 minutes for a
long game and between 8 and 15 for a short one. A high completion rate reached by games that last 3 minutes would mean the
rules are broken. The person chooses the speed of the bots, so a lower median is first checked against that.

How to count by hand: [data-model.md](data-model.md), "The counter".

## What decides whether this works

- the game must end. The round limit guarantees it; the numbers are in [rules.md](rules.md), section 13
- something must happen: districts get completed and floors get built. The auction and the way bots buy do that
- a first move within seconds: the name and the piece are filled in already, so it is still one press
- the phone: the scene has to run on it at all, which is tried in the first slice; the camera stands near the person's piece,
  the main button and the menu stay at the bottom

## Out of the brief

The comparison with other projects and the choice of the look are in the research report; they are not repeated here.
