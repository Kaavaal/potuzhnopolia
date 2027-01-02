# Design system

Taken from the approved look, `join/` (source `src/table.html`, `src/table-scene.js`) and `trade/`. It becomes
`apps/web/src/tokens.css` plus the styles inside each Svelte component. The look has one layer of variables; here they are
split in two, palette and roles, and components use roles only.

## Tokens

**Palette** (raw values, never used in a component directly)

| Token | Value | In the look |
| --- | --- | --- |
| `--c-ink`, `--c-ink-soft` | `#14262d`, `#4a5f66` | `--ink`, `--ink2`; on the 3D table ink is `#12323b` |
| `--c-paper`, `--c-cream` | `#fffdf7`, `#f7f1e3` | `--plate`; the ground of every space and picture |
| `--c-white` | `#ffffff` | text on a seat, the ring of the focus |
| `--c-land` | `#a9b985` | `--sea`; the page behind the world "Вся Україна", seen before the scene is ready |
| `--c-red-dark` | `#a92b16` | `--red-d`, a loss |
| `--c-sun`, `--c-sun-light` | `#ffce2e`, `#ffdc65` | `--sun`, the hover of `.buy` |
| `--c-mist`, `--c-mist-line` | `#e8e6dc`, `#dcd8cb` | disabled fill, quiet hover, heads of the list; dividers |
| `--c-tile` | `#efeadb` | the tray of a group, the ground of a piece on the start screen |
| `--c-green` | `#0b6b3a` | `.up` |
| `--c-seat-0..3` | `#dc321a`, `#1747d1`, `#c4148a`, `#14191e` | `--p0..--p3`, `PC` |
| `--c-group-0..7` | `#4f4238`, `#5fd3ee`, `#9d48d2`, `#eb9c4c`, `#821d04`, `#fbe338`, `#377c60`, `#1b2a82` | `GC`, the scene's `BARS`: brown, sky, lilac, orange, brick, yellow, green, navy, for Щодня to Відпочинок |
| `--c-transport`, `--c-connection` | `#c9dbe0`, `#d3d8d4` | the bar of transport and connection in the places window and the card |

The groups are bars, never large fields. The table below was measured on the earlier version of the look with the same
colours. Smallest CIEDE2000 distance (Machado simulation, full strength):

| | Normal | Deuteranopia |
| --- | --- | --- |
| any two groups | 20.7 | 13.2 (orange and yellow, not neighbours) |
| neighbouring groups | | 25.6 |
| a seat and a group | 13.0 (blue and navy) | 12.4 (blue and lilac) |
| two seats | 27.8 | 20.6 |

A colour belongs to a seat and not to a person: every browser at a table shows the same four. A seat and a group never stand in
one place: a bar is a group, a round tag with a silhouette is a seat. White text on a seat has 4.65:1 or more; no text lies
on a group colour (on sky, orange and yellow white would not be read).

**Buildings** have their own company colours in `brands/brands.js` and one shared material, the other spaces too. The
town (`table-town.js`) and the world (`world/`) are
drawn in their own files; nothing there is brighter than the ring. The time of day changes the light, not the tokens.

**Roles** (what components use)

| Role | Palette | Used for |
| --- | --- | --- |
| `--color-page` | land | the page behind the board |
| `--color-surface` | paper | every plate, card and dialog |
| `--color-text`, `--color-text-muted` | ink, ink-soft | text; secondary text |
| `--color-border` | ink | every border and every hard shadow |
| `--color-action`, `--color-action-hover` | sun, sun-light | the main button, "buy", "raise" and the button of the usual game |
| `--color-accent` | sun | the seat in turn, the selected space and row |
| `--color-disabled`, `--color-divider`, `--color-hover` | mist, mist-line, mist | disabled button; list dividers; quiet hover |
| `--color-tile` | tile | a piece to choose; the tray of a group in the places window; mixed with paper, the panel of rents on a card |
| `--color-gain`, `--color-loss` | green, red-dark | a cash counter going up or down |
| `--color-on-seat`, `--color-focus-ring` | white | text on a seat colour; the ring of the focus |
| `--color-seat` (set per element) | seat 0..3 | the sign of a piece, rent tag, tile of an owned place, rent toast, stamp «Продано!» |
| `--color-group` (set per element) | group 0..7, transport, connection | the bar on the board, in the card and in the places window, the square beside a group's name |

**Type.** Display: Unbounded 700 and 800, letter-spacing -0.02 to -0.04em (title, cash, buttons, toasts, dialog titles). Text: Golos
Text 500, 600, 700, body 15px/1.35. Labels over the table: Oswald 600, one size for the names of one
side of the board (17.25 to 19.25px at 1440, 13.25 to 14 at 868), a long word up to 18% narrower, the amount up to 10%
larger. All three are OFL, files and licences in `apps/web/public/fonts/`. Sizes: title 18 to 19, dialog title
25, main button 17, list row 16, amounts in a row 17. Money uses `tabular-nums`, the sign `₴` last and non-breaking spaces.

**Shape.** Border 2px, 3px on dialogs. Radius: 11 tile and card, 14 plate, 20 main button and
dialogs. Shadow is hard, never blurred: `0 4px 0` of the border colour, 7px under the main button, 9 to 10px
under dialogs. A pressed button moves down by its shadow.

**Motion.** Easing `cubic-bezier(.2,.9,.25,1)` as `--ease`. 120ms press, 300 to 350ms hover and turn change,
400ms toast, 700ms card deal, dialog flip and cash counter. With `prefers-reduced-motion` every animation and
transition is off, and the scene finishes its moves at once.

**Space and size.** Screen margin 8. Every control is at least 44px high; the main button 58 to 62. Focus: 3px
outline in the border colour, offset 2px, with a white ring.

**Breakpoints.** Phone up to 760px. Rows above and below the board from 761, a rail of 268px beside it in a landscape window from 961,
of 250px on a phone on its side (from 600 wide, up to 500 high).
From 1600x900 in landscape everything on the page grows evenly, up to 1.35.

**The board.** Its sizes, camera and lanes live in `table-scene.js` and `pieces/route.js` and are not repeated here.

## Components

In the look, to be moved with their styles:

| Component | In the look | States |
| --- | --- | --- |
| Plate | `.plate` | the base surface of everything below |
| Title | `#head` | name, «Коло N з 40» or «з 20», «Останнє коло!», the sound button on and off |
| Main button | `#roll` | default, hover, pressed; skip (dark); «Далі»; a friend's turn with the time left (grey); away while a window asks |
| Hint | `#hint` | over the dice, in a free spot, quiet repeat |
| Menu | `#menu`, `#list` | closed, open; item, item with a reason why it is closed, asking again |
| Window | `#panel` | places, journal, settings, rules; full screen on a phone |
| Settings | `#set` | choice of two or three, slider, switch |
| Standings | `#players`, `#seats` | table; one line; open on a phone; leader, own, in turn with the time left, pound, away, lost, bankrupt; just paid or got |
| Space label | `.lab` | free, owned, whole district, fee, selected; behind a building; from near to afar without a threshold |
| Places | `#all`, `.set`, `.row` | filters; free, owned, own, floors, selected; empty |
| Place card | `#card` | reading; buying with two buttons; five floors; transport, connection, other spaces |
| Camera buttons | `#zoom` | plus, minus, back; at the limit |
| Recap | `#recap` | what changed; nothing changed |
| Speech bubble | `#say`, `#town` | over the piece; at the row in the standings; a line of the town |
| Toast | `#toast` | neutral; rent in the owner's colour; over the dice |
| Journal | `#log` | list; empty |
| Start screen | `#start` | name, four pieces; one length, two lengths, a table for friends; creating, failed |
| Tour | `#tour`, `#step` | five steps, the lit hole, the two-finger gesture |
| Finale | `#party`, `#end` | podium in 3D and flat; the result with facts, the picture saved or not |
| Trade window | `trade/`, `#trade` | two columns, two tabs on a phone; the states of design-spec section 17 |
| Offer window | `trade/`, `#deal` | from a bot, from a friend |
| Sign of a piece | `tokenSvg` | varenyk, melon, mug, corn |
| Still board | `#flat` | the picture with four signs and two flat dice, when WebGL is off or lost |

Not in the look, to be made of the same parts in their slice:

| Component | Slice | Built from |
| --- | --- | --- |
| Auction window | 2 | Place card, the row of a player from Standings, Main button, Quiet button |
| Build bar | 3 | Plate, Quiet button, Main button |
| Sale window | 1 for places, 3 for floors | Plate, rows of the result |
| Card window, choice in the pound | 4 | Place card without rents; Main button and Quiet button |
| Gift window | 5 | Plate, tiles of Places |
| Gathering table | 6 | Plate, rows of Standings, the fields of the Start screen |
| Time left, bar «за вас грав бот» | 6 | Main button; Plate, Quiet button |
| Viewer's bar, bar of a lost connection, loading and error plates | 1 plain, 10 all | Plate, Quiet button |
