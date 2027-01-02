# Design spec

The look is the playable mock-up, the trade windows are in its `trade/` (state of 2026-12-31): a cream
board with 40 spaces round a small living town, standing in a model of Ukraine, seen from three quarters. Tokens and
components are in [design-system.md](design-system.md), behaviour in [../PRD.md](../PRD.md), numbers in [../rules.md](../rules.md).
Reference pictures are `join/shots/`. Pictures of the page are in `docs/design/screens/`: `states/` has every state of sections 8
and 13 at three sizes as `<screen>-<state>-<size>.webp`, with the longest names and the largest sums. `pnpm --filter @game/web walk`
draws and measures them again. `table/` has the mock-up at the left and the page at the right, `small-ends/` the closed standings
and the trade before and after a fix, `keyboard/` the windows of a short game played by the keyboard alone, with the focus where
each one puts it, the other folders one screen each.

The mock-up starts in round 7 of 9 with prepared owners. Numbers and texts that depend on rules come from `packages/rules`, every
text from `i18n/uk.ts`, the lines of bots, places, cards, fees and the town from `talk/`. Sections 8 to 11 and 18 describe screens
the mock-up does not have; only sections 8 and 11 have pictures, of the page itself. Their Ukrainian texts are proposals to be
read by a native speaker.

## 1. Words

- a property is **місце** (1 місце, 2 місця, 5 місць); a level of a building is **поверх** (1 поверх, 2 поверхи, 5 поверхів). Never
  вулиця, never дім
- names stay as the businesses write themselves; only those in the accusative list change («за Аврору», «за Нову пошту»)
- a verb about another player is in the present tense, so it has no gender. The person of this browser is «ви», every other person is
  called by their name
- a bot's name has its four forms (Гречка, Гречки, Гречці, Гречко) in `i18n/names.ts`. **A person's name is never changed**: where the
  sentence wants a case, a noun takes it, «платить гравцеві Оля», «місце гравця Оля»
- names are shown as text, cut with an ellipsis when too long, never put into HTML
- `{n}`, `{round}` are numbers, `{place}` a name, `{sum}` money
- a tax, a penalty or a bad card never names a company; a joke is about the player, never about the business

## 2. Money

Whole hryvnias in two forms, made by one function:

- **short** on the board, in tags, standings, places, toasts, bubbles, buttons and the row of rents: `600 тис ₴`, `2,1 млн ₴`,
  `1,26 млн ₴`. Under a million always `тис`, from a million always `млн`; a comma, at most two digits after it, no trailing zeros,
  non-breaking spaces
- **full** in the two large numbers and notes of a card, in the journal and for a screen reader: `2 100 000 ₴`
- where a tag is too narrow the sign ₴ goes, the word stays; one rule for all tags of one size

## 3. The game screen

| Window | Where things stand |
| --- | --- |
| landscape from 961 | a rail on the left: title, round and the sound button, menu, standings; the camera buttons under them; the main button at the bottom in the middle; the board takes the rest |
| 761 and up, portrait | title and round, standings in one row above the board; main button and menu below, camera buttons beside |
| up to 760 | the same rows; standings are one line that opens by a press; main button and menu at the bottom under the thumb; the camera moves by two fingers, one button brings it back |
| a phone on its side: from 600 wide, up to 500 high | the rail on the left with the main button at its bottom; the place card and the recap at the right edge |

Windows larger than 1600x900 in landscape: everything on the page grows evenly, up to 1.35 times.

**The main button** stands at the bottom in the middle, on a phone over the width the menu leaves. It names the one next thing: «Кинути
кубики», «Сплатити 600 тис ₴ і кинути», «Завершити хід», «Далі» (playback waits), «Зіграти ще раз». In the bots' turns it is dark,
«До мого ходу»; in a friend's turn grey, «Ходить {Name}»: a long name is cut, the time after it (section 18) never. The dice can also be thrown by a press on them, by Space or by Enter. For 0.45 s
after the button has changed a press does nothing, so a double click buys nothing. For as long after a window has opened Esc and a
press beside it do not close it, and the buttons of the result do nothing: a double press past the podium neither closes the
result nor saves the picture.
**While a window asks the person its two buttons are in that window and the main button is not there.** One yellow button on the
screen at a time.

**Hint.** «{Name}, ваш хід!» stands over the dice, or in a free spot when they are out of sight, never on the open menu or the
standings opened on a phone. It goes with the throw and comes back quietly after 9 s; the dice hop.

**Toast.** It stands over the dice, or on the nearest place without words and pieces. An open card counts as taken: the
message stays readable beside it. On a phone narrower than 390 a long toast or the hint may cover another piece for a
moment, never a name or a price.

**Standings.** Four rows of one height in the order of net worth: place (a crown instead of 1), the sign of the piece, the name
and net worth, below them «4 місця» and cash; a ★ for every whole district. Marks: «хід» for the seat in turn, «штраф» in the
pound, «грає бот» for a person who is away, «не на зв’язку» for a lost friend, «банкрут» on a grey row; of several one is shown:
«банкрут», «хід», «грає бот», «не на зв’язку», «штраф». In an auction «хід» stays with the seat in turn; who is asked
is shown in the auction window. The person's row has a pale ground and a stripe at the left, wherever it stands; for 6 seconds it
shows what they have just got or paid. Hovering tells «до лідера 7,5 млн» and the names of the places. A press on a row opens the
places of that player.

**Menu.** «Місця», «Обмін» (with the reason when it is closed, section 17), «Журнал», «Налаштування», «Як грати», «Правила»; below
a line «Нова гра», which asks again in place: «Точно почати нову? Ця лишиться за посиланням» and leads to the start screen. Next
to the title a button turns the sound off and on.

**The window.** Places, journal, settings and rules open in one window in the middle of the screen, on a phone over all of it. It
closes by the cross, Esc and a press beside it, and the focus goes back. In a game with one person the bots wait while it is open.

**Settings.** «Вигляд»: «Камера» (Усе поле, За фішкою, Здалеку), «Час доби» (За грою, День, Вечір), «Події світу» (Часто, Рідко,
Вимкнено). «Боти»: «Швидкість ботів» (a slider: Спокійно, Звичайно, Швидко, Миттєво), «Після ходу бота» (Самі далі, Чекати на
мене), «Тиша ботів». «Звук»: «Ефекти» and «Місто», two sliders. Default: Усе поле (on a phone За фішкою), За грою, Часто,
Звичайно, Самі далі, talk on, both volumes 50%. With friends «Чекати на мене» is grey: «Разом із друзями гра не чекає». A switch that would do
nothing is not shown: «Вигляд» and the camera buttons without the 3D board, «Події світу» with reduced motion, «За фішкою»
without an own piece in the game.

**Places.** Pictures of the 28 buildings in 10 groups, all without scrolling from 868x1070 up. Under a picture: the name and one
number, «ціна 2,7 млн» while free, «оренда 250 тис» when owned, without the sign ₴, which has no room in a tile (section 2). The
owner is the colour of the tile and the sign of the piece; the person's own have a thick frame. Floors are a mark on the picture. A
group says «у вас 1 з 3», «★ усі ваші», «★ усі у Бублика» or «★ усі у гравця {Name}». Filters: «Усі 28», «Вільні 11», «Мої 5» and,
from the standings, one player, whose share the groups then say; a viewer has no «Мої». Beside them «у вас 12,4 млн ₴». An empty
filter says «Поки нічого немає». A press opens the card of the place; closed, the card leads back to the same filter and place.

**Place card.** 500 wide at 1440. The name at the left, the building in its small street at the right; the group, one light line,
who holds the district; «Ціна» and «Оренда» in two columns; «Оренда з поверхами, ₴» as five even columns with a little house that
grows and the sum under it (transport and connection: by the number of places held). What is paid now is marked. Works in other
players' turns too. **Buying**: the same card with «Купити» (the price in the second line of the button) and «Не сьогодні» at its
bottom, focus on «Купити»; Esc does not refuse. While a purchase or an auction is open its window stays and another space is only
marked.

**Recap.** When the turn comes back: who paid the person, what the others bought, built, swapped, won or lost. After a bot has
played for the person (section 18) also what it did for them: places and floors bought and sold, rent, taxes, cards and the fine
paid, the way to the pound, the offer of a deal it declined for them; not the salary or a turn waited there, they cost
nothing. Never what the person decided themselves: a place bought or won at auction by their own bid, a floor, the fine, an offer
made, accepted or declined; nor what their own roll brought them: rent, a tax, a card, a forced sale, the way to the pound. It
stays until the next roll, a waited turn in the pound or until it is closed. «Останнє коло!» in the last round, also in the round
line.

**Journal.** Every event in one line, newest first, sums in full.

## 4. The board

- the camera looks from about 46 degrees. Buildings stand upright, words lie flat on cream, never turned and never behind a
  building. Where the turned camera looks at a space from behind its building, the words lie over the building with a light edge
- a space: the building, the bar of the district between building and words, the name, the amount. Transport and connection have a
  thin grey line, other spaces nothing. When one seat holds the whole district the bar is twice as thick
- free: the price in ink. Owned: a filled tag with the rent paid now, in the colour and the shape of the owner (round, square,
  hexagon, slanted) with the sign of the piece. A connection place shows its rule, `40 тис ×` and a die
- floors 1 to 5 stand under the building, its size and roof stay; the fifth has a gold edge
- the pieces walk their own lane inside the ring and never stand under a price
- **every space shows its name and price at every distance.** They lie in the plane of the space and change size with it, there is no
  threshold at which they vanish. From afar the sign ₴ and the owner's sign fade so that the number is larger. On a phone from
  afar they are there but too small to read (about 3.5 px): the card, the places window and the zoom are for reading

**The town** in the middle answers a press with a line and reacts to a purchase, a floor, the tow truck and the end. **The world**
"Вся Україна" lies round the board; its rare events come every 20 to 40 s at «Часто» and about every 2 minutes at «Рідко». Neither is
needed to play, so neither is reachable by a screen reader. The town's line stands over the thing that said it, or under it, in up to
three widths, and never on a word, a note or a button: where nothing is free, on a phone often, it is not shown.

**Rest.** On a computer the town and the world go on. On a phone the scene stops drawing 30 seconds after the last touch and the last
move on the board, with reduced motion as soon as nothing changes, and a hidden tab draws nothing.

**Time of day.** «За грою» goes from morning in round 1 to evening in the last round, by `(round - 1) / (limit - 1)`.

## 5. Camera

- three quick views and any distance between one building and the whole land: wheel, pinch, buttons + and −, keys + − 0; arrows
  and the right button or two fingers move it, the left button (with Space it moves it) or one finger turns it. The keys are the
  camera's only while no window is open
- only the person moves it. «За фішкою» goes with the person's own piece, never with a bot's. A viewer has no piece and begins
  with «Усе поле», on a phone too. When the person goes bankrupt in «За фішкою», the camera stays where it is: the chosen view
  reads as «Усе поле», and the button back to the usual view and 0 lead there. The saved choice stays for the next game
- a chosen space, a purchase and an auction bring their space into sight if it is out of it, and the board makes room for the window
- on a phone the buttons are not shown, two fingers do it; the button back to the usual view appears when the view was changed.
  It and 0 lead to the chosen quick view as it was, from «Здалеку» to «Усе поле»
- the flight over the country opens a game once per tab, after the gift of a short game and before the first turn, and waits
  until an open window of the menu is closed; any press or key ends it («Пропустити») and does nothing else. None with reduced
  motion, in a hidden tab, for a viewer and in a game that has begun. With friends it takes none of the person's time: while
  their own clock runs there is no flight, and one that goes ends

## 6. The bots' turns

What a step means in seconds of one bot turn, measured for a walk of seven spaces and a purchase: Спокійно about 11, Звичайно
about 7, Швидко about 4, Миттєво 0.1. The lengths of the pauses come from the mock-up. A long walk goes faster, so no walk takes
more than about 9 s. The time a toast stays depends on its length. At «Миттєво» only what an auction came to and the
person's answer to a bot's offer are still told, and the finale is still shown.
A bubble with a bot's line stands over its piece, or at its row in the standings when the piece is out of sight or a price would
be covered; one at a time, never over a button or a window that asks the person.

«Чекати на мене»: after each bot's turn the main button is «Далі», Enter, Space and a press on the board do the same. The
last message of the turn stays on the screen until then. Not at «Миттєво», not with friends. A hidden page does not wait.

## 7. Start screen

Over the still picture of the board. From top to bottom:

1. title «Потужнополія»
2. «Купуйте місця, збирайте райони, перемагайте сусідів.»
3. «Ваше ім’я», a field for 12 characters with «Магнат» or the last name in it
4. «Ваша фішка», four pictures of the real models: вареник, кавун, кава, кукурудза; the last one is chosen
5. two equal buttons, side by side from 761 and on a phone on its side, one under the other on an upright phone:

| Button | Under the name |
| --- | --- |
| **Звичайна гра** (yellow) | «40 кіл, 20–25 хвилин» |
| **Швидка гра** (white) | «20 кіл, близько 12 хвилин», «Два місця одного району на старті в подарунок» |

6. two quiet buttons: «Покликати друзів» (section 18) and «Правила»

| State | What the person sees |
| --- | --- |
| default | both buttons work; focus is on the first one, so one press is enough |
| no name | the field is empty or has only spaces: under it «Напишіть, як вас звати», the buttons wait |
| creating | the pressed button says «Створюємо гру…», all are disabled |
| failed | a plate «Не вдалося створити гру. Спробуйте ще раз.», all work again |
| too many games (429) | a plate «Забагато нових ігор поспіль. Спробуйте за хвилину.» |

The minutes are a model until real games are timed (rules.md section 13).

**The gift.** In a short game, before the flight and so before the first roll, one window: title
«Ваш подарунок: район «{group}»», the pictures and names of the two places, «Третє місце, {place}, ще вільне.
Зберіть район, і зможете добудовувати поверхи.», a line for each other player «{Name}: {place}, {place}», the button «До гри».
After a reload it does not come again.

## 8. Auction (new)

The place card with another lower half, at the same spot: beside the board on a wide window, a low sheet above the main button on a
phone. On a tablet it stands a little lower and closer set than the card, off the pieces on the near rows. The space is marked on the
board during the whole auction.

What it holds, top to bottom:

1. «Аукціон», the picture, the group with «у вас 1 з 3», the name, «ціна в банку 1 900 000 ₴»
2. **the standing bid**, the largest thing: «Ставка 1 150 000 ₴» and the sign and name of who holds it; before the first bid
   «Ставок ще немає, початок від 950 000 ₴»
3. the four players in bidding order, each with one state in words: «чекає» before they were asked, «думає», for the person «ваша
   черга», «ставка 950 тис» with their last bid, «пас», «бракує грошей», «банкрут»
4. «Оренда 150 тис ₴, з цілим районом 300 тис ₴» (transport and connection: «з усіма місцями»), on a phone in the place of the line
   under the title after a press on the name
5. two buttons and what is left: **«Підняти до 1,35 млн ₴»** (yellow; the first bid: «Поставити 950 тис ₴»), «Пас» (quiet),
   «Залишиться у вас 9 700 000 ₴»

| State | What the person sees |
| --- | --- |
| opens after their own refusal | «Ви відмовились. Тепер торгуються всі, ви теж.» in the line under the title |
| opens after another player's refusal | «{Name} не бере. Хто дасть більше?» |
| opens for lack of cash | «Вам бракує {sum} до ціни банку. Може, вдасться дешевше.» or «{Name} не має стільки грошей.» |
| a bot is asked | its state is «думає» for the pause of the bot speed; the buttons are visible and disabled |
| the person is asked | the buttons wake up. Alone there is no countdown; with friends the seconds stand on the yellow button |
| a friend is asked | their state is «думає, 0:14» |
| the person holds the bid | «Ваша ставка найвища», the buttons are disabled |
| the person has passed | «Ви спасували»; the rest is played on at the bot speed |
| the person has too little cash | «На наступну ставку бракує {sum}»; no buttons. Before they are asked it stands in place of «Залишиться у вас», the buttons are disabled |
| the person wins | stamp «Продано!» in their colour, «{place} ваше за {sum}» in the place of the line and the bid, on the same colour |
| a bot wins | the stamp in its colour, «{Name} забирає {place} за {sum}» |
| nobody bids | «Ніхто не взяв. {place} лишається в банку» in the same place |
| read-only or a reload | the window as the state says; without the token no buttons |

- **bot speed**: a bot's bid takes about 1.5 s at Спокійно, 0.9 at Звичайно, 0.5 at Швидко, nothing at Миттєво (then only the
  person's decision and the result are seen). These numbers are proposals. The result stays as long as any toast of its length
- **«Чекати на мене»** does not stop after each bid. It stops once, after the bot's turn, with the result still on the screen
- **«До мого ходу»** plays the bids at once, up to the person's own decision
- **keyboard**: each time the person is asked focus goes to the title of the window, Tab to «Підняти», then «Пас», and stays inside. Esc does not pass. A press
  in the first 0.3 s after the buttons wake up does nothing, so a key held from the turn before cannot bid
- **screen reader**: a dialog named «Аукціон, {place}»; the live region says «{Name} ставить 1 150 000 гривень», «{Name} пасує», «Ваша
  черга: підняти до 1 350 000 гривень або пас», before the first bid «Ваша черга: поставити 950 000 гривень або пас». What
  happens at one moment is one message: «Пампушка пасує. Ваша черга: …»
- the journal gets one line for the result; the recap too when the person was not in at the end

## 9. Building (new)

After the person's own landing, when a floor can be built, a bar opens in place of the hint, over the main button: «Можна
добудувати: {n} місця», with a button for each place that can take a floor now, «{place}, поверх {k}, {floorCost}», and the main
button «Завершити хід». The same button is on the place card. Built: the building grows, «{place}: {k} поверхи, оренда тепер
{rent}».

| Where | State | Line |
| --- | --- | --- |
| place card, the person holds a part of the district | | «Для поверхів потрібен увесь район: ще {place}» |
| place card, whole district, not the build phase | | «Добудувати можна після свого кидка» |
| place card, neighbours are lower | disabled button | «Спершу поверх на іншому місці району: {place}» |
| place card, no cash | disabled button | «На поверх бракує {sum}» |
| place card, 5 floors | | «Тут уже 5 поверхів, вище не можна» |

The bar stays, its buttons off, while a floor is shown. Two rows of buttons are in sight, more of them scroll. While a card
is open the bar stands aside, the card has the button of its place. Beside a rail the bar is wider than the main button, on a
phone on its side it stands at the right edge; the board makes room for it. On the card the button takes the place of «Один
поверх коштує {sum}», the line of the table stands over it. A screen reader is told the title of the bar when it opens.

A bot's floor is the same toast, in its colour, with its name under it. The recap has one line a place, «{Name} добудовує
{place}: {k} поверхи»; the journal «{Name} добудовує поверх за {sum}: {place}» and «{Name} продає банку поверх за {sum}:
{place}», for the person «Ви добудовуєте…» and «Ви продаєте…».

The first time a district becomes whole: «Район «{group}» ваш! Оренда подвоюється, можна добудовувати.» Of another seat it is
«Район «{group}» зібрано, оренда подвоюється. Потужно!»

## 10. Sale and bankruptcy (new)

**The person pays with a forced sale**: a window that waits for a press. Title «Банк викупив частину майна», «Бракувало {sum}.
Продано за пів ціни:», a row for each floor, «{place}, поверх {k}», and after them for each place, with its sum, «Сплачено {paid}. Залишилось {cash}.», the button «Зрозуміло».

**The person is bankrupt**: the same window with the title «Ви збанкрутували на колі {round}», «Банк викупив усе, але цього не
вистачило.», the button «Показати підсумок», which goes on to the podium and the result (section 12). While a friend
still plays it says «Дивитися далі» instead.

**Another player**: no window. «{Name} продає банку майно на {sum}»; «{Name} вибуває з гри», the piece leaves the board, the row
turns grey.

## 11. The pound (new)

| State | Main button | Quiet button | Line |
| --- | --- | --- | --- |
| cash 600 000 ₴ or more | «Сплатити 600 тис ₴ і кинути» | «Перечекати хід» | «Перечекати безкоштовно, але без кидка. Наступного ходу ви вільні» |
| less | «Перечекати хід» | none | «Щоб кинути зараз, потрібно 600 тис ₴, а у вас {cash}» |

A card for the person is a window with its picture, its text, what it does («+1 млн ₴», «Ідемо на Старт») and «Зрозуміло». Card,
tow and fine of another player are toasts: «{Name}: евакуатор! Без зарплати».

The window is named by the card space («Кешбек», «Сповіщення») and shows its building. What a card does: «+{sum}», «−{sum}»,
«−{sum} за кожен поверх», «Ідемо на {place}», «На штрафмайданчик, без зарплати». Nothing happens until the press; a forced sale
that pays the card comes after it. A press outside and Esc do not close it.

Beside a rail the line and the two buttons stand in one row, the main button in the middle: stacked they would lie on the prices.
On a phone on its side the two buttons share a row of the rail under the line. Elsewhere: the line, the quiet button, the main one.

The tow truck comes to the space «Евакуатор» or to the card space and drives along the inner walk of the ring, in the near row
straight ahead into the pound.

## 12. End of a game

**The finale.** After the last event the camera rises over the board and comes down to the square: evening, a podium for three,
the fourth claps beside it, fireworks in the colours of the players. Any press or key goes on, «Пропустити» says so. With reduced
motion the picture stands still for a moment; without WebGL the podium is flat. Not longer than about 10 s. A player who went
bankrupt comes back for it. In a hidden tab and in a game opened after its end there is no finale, the result is shown at once.
The podium stays beside the result until that is closed; then the camera and the time of day go back to what they were. When the
person's last payment took a forced sale, its window comes after the podium and before the result; the one of a bankruptcy comes
before the podium.

**The result**, one window for both lengths, beside the podium on a wide window and below it on a phone:

- title: «{Name}, місто ваше!», «Перемагає {Name}» or, with equal places, «Нічия! Місто ділять …»; under it the winner's own line
  when a bot has won, the same after a reload
- one line for the person: «Попереду на {sum}. Сусіди плескають стоячи.» or «Ви другі, бракувало {sum}. Гарно зіграли, реванш
  чекає.»; after a bankruptcy «Ви збанкрутували на колі {round}», or «Ви збанкрутували» when the page did not see the round
  (opened or reloaded after it). A draw: «Рівно до гривні. Таке ще треба зуміти.»; equal net worth and less cash: «Статки рівні,
  вирішили гроші.»
- why it ended: «Минуло 40 кіл, рахуємо статки», «Минуло 20 кіл, рахуємо статки», «Усі інші збанкрутували»
- the person's piece in the colour of its seat, name, place and net worth, large; a viewer sees the winner's
- four rows: place, piece, name, net worth, «гроші + місця + поверхи» with the three sums; a bankrupt row says «банкрут»: the
  state does not keep the round of a bankruptcy
- up to four facts of this very game: «Найбагатше місце», «Найбільша оренда», «Найневдаліша мить», «Найкращий улов»; when one is
  missing, «Ваш шлях». They are the person's moments, for a viewer the winner's. A page that has missed a part of the game tells
  only «Найбагатше місце», which the last state proves: the largest of a part may be wrong. The events a page gets with the
  state (the last 40) count as seen
- buttons: the length just played is yellow, «Ще одна швидка гра» or «Ще одна звичайна гра»; the other length is quiet, «Звичайна
  гра, 40 кіл» or «Швидка гра, 20 кіл»; «Зберегти картку»; «Поділитися» where the browser can share a file. With friends a new
  game opens a new gathering table
- Esc closes the window to look at the board; the main button then says «Зіграти ще раз» and repeats the same length

When net worth and cash are both equal the rules still name a winner, the lower seat. Only then the screen says «Нічия» and shows
equal places; the journal says it too, and everybody who shares the first place hears the full tune of a win.

**The card** is a picture of 1080x1350 made in the browser: the title of the game, the square in the evening, the person's piece
in the colour of its seat on its step, place, name, net worth, the facts; for a viewer it is the winner's. Under the name:
«місто викуплено», «перемога навпіл» or «перемагає {name}». It has names instead of «ви», because other people
will look at it. Nothing is sent anywhere by the page itself. The button says «Готуємо картку…», «Збережено» or «Не вийшло».

In the last five rounds of a short game nothing is different from a long one: the round line says «Коло 16 з 20», the last one
«Останнє коло!».

**The rules window** has one text for both lengths; the round number is the one of the game, on the start screen that of the usual
game:

1. «Після {limit} кіл перемагають найбільші статки: гроші, ціни місць і поверхи разом. Якщо лишився один гравець, він перемагає
   одразу.»
2. «Вільне місце можна купити. Відмовились або бракує грошей: його продають на аукціоні, від половини ціни.»
3. «На чужому місці платите власнику оренду.»
4. «Проходите Старт: зарплата +2 млн ₴.»
5. «Увесь район ваш: оренда подвоюється і можна добудовувати поверхи, порівну на кожному місці, до 5.»
6. «Зі штрафмайданчика: заплатіть 600 тис ₴ і киньте кубики або перечекайте хід.»
7. «Бракує на оплату: банк викуповує поверхи, потім місця за пів ціни. Якщо й цього мало, це банкрутство.»
8. a short game only: «У швидкій грі кожен починає з двома місцями одного району.»
9. «У свій хід до кидка можна запропонувати один обмін: місця, гроші або все разом. Місця з району, де є поверхи, не міняють.»

## 13. States

| Screen | Default | Loading | Empty | Error | Success |
| --- | --- | --- | --- | --- | --- |
| Start | section 7 | «Створюємо гру…» | | plates of section 7 | the game opens |
| Gathering | section 18 | as Game | «вільно, сяде бот» in a free seat | plates of section 18; a lost connection is said in the window | the game starts for everybody |
| Game | the person's turn | the still board with «Завантажуємо гру…», no action buttons | «Мої» says «Поки нічого немає», the journal «Тут буде все, що сталося» | the bar of a lost connection: «З’єднання втрачено, відновлюємо…»; after a minute also the button «Оновити». A page older than the game: «Гра оновилася. Перезавантажте сторінку.» with «Оновити» | a toast for each event, «Продано!» on a purchase |
| Game, conflict | | | | the board catches up, toast «Хід уже зроблено, можливо в іншій вкладці» | |
| Game, viewer | board, standings, places, card, journal; bar «Ви тут глядач.» with «Почати свою гру» | as above | | «Такої гри немає», «Перевірте посилання», button «На головну» | |
| Game, away | bar «Поки вас не було, за вас грав бот.» with «Я тут» | | | | the seat is back from its next decision |
| Auction | section 8 | | nobody has bid yet | as Game | «Продано!» or «Ніхто не взяв» |
| Trade | section 17 | | nothing to swap | as Game | «По руках!» or a refusal |
| Finale and result | section 12 | the picture is being made: «Зберегти картку» waits | | «Не вийшло» on the button | «Збережено»; a new game |

The only thing to type is a name: its states are in sections 7 and 18.
Pictures of a lost line, of loading and of what stands instead of a game are in `screens/line/`.

## 14. Accessibility

- every control is a `button`, a slider or a menu item, reachable by Tab in reading order; focus is always visible and comes back
  when a window closes. M opens the menu, arrows walk in it. When the button that has the focus goes, the focus goes to the one
  beside it in the window, never to a text field, which would open the keyboard of a phone, else to the title of the window,
  without a window to the main button, which keeps it, dimmed, while the bots play. Outside a window only a person who has used
  Tab gets it so: for the others Space and Enter press the main button from anywhere
- what gets the focus so in a window takes no key for 0.45 s, nor one that is still held: a double or a held Enter was meant for
  the button that went
- the board is a picture for assistive technology (`role="img"`, «Ігрове поле навколо міста»); everything it shows is also in the standings, the
  places window, the card and the journal. Labels over the board are hidden from it
- news go to one polite live region, bot talk to its own; both in full sums. Where the screen has a short sum a screen reader gets
  the full one. What happens at one moment is said in one piece, because a region that changes twice at once is read twice or not
  at all: the throw with the place it led to, what the seats did in an auction with the next question or the result
- at «Швидко» the live region says only what concerns the person, how an auction ended and who went bankrupt. Of the rest the
  recap tells what it has a line for (section 3); the taxes, cards and salary of others are in the journal alone. With «Чекати на
  мене» the message that stays after a bot's turn is said too, however fast the turn went. The recap repeats nothing that was
  already said
- a window that asks takes focus and keeps Tab inside. What it is about is its description, so it is heard when it opens and not
  once more in the live region. When a lost line is back, a purchase gives the focus to the button that had it and an auction to
  its title, but neither takes it from what the person has opened meanwhile
- colour never carries meaning alone: an owner has a shape and a sign, a gain a plus, a district a name
- alone no decision has a time limit, in an auction either. With friends it has (section 18); the live region says when 15 seconds
  are left
- sound never carries meaning alone: everything heard is also seen
- with `prefers-reduced-motion` nothing moves: no flight, no walk, no town, no world events, no fireworks; a result stays at least
  0.9 s

## 15. Browsers and devices

| | Supported | Checked by |
| --- | --- | --- |
| desktop | the current and the previous version of Chrome, Edge, Firefox, Safari | Playwright: Chromium on each pull request, WebKit and Firefox by `BROWSER` before a release; Safari by hand in slice 10 |
| phone | Safari on iOS, Chrome on Android, current versions | by hand on one iPhone and one Android phone, in slices 1 and 10 |
| no WebGL 2 or a lost context | the still board, fully playable | `?nowebgl` and a lost context in a browser run |

To look at first on a phone: the viewport height with moving browser bars (`dvh`), two fingers on the board against the page's own
zoom, the safe area under the main button, memory after ten minutes, the pixel ratio (at most 2).

## 16. Definition of done

A screen is done when each line is shown, not claimed.

- [x] screenshots at 1440x900, 868x1070 and 390x844 of every non-empty cell of section 13 and every state of section 8, in
      `docs/design/screens/states/`
- [x] at 390 and 360 `document.scrollingElement.scrollWidth <= innerWidth`; the purchase, auction and card windows lie inside the
  viewport
- [x] the auction window covers neither the person's piece nor the space that is sold at 1440, 868 and 390
- [x] measured contrast: 4.5:1 or more for text, 3:1 or more for text of 24px or bold 19px and larger, morning and evening;
  the words of a disabled control are exempt, as in WCAG 1.4.3
- [x] every control measures at least 44x44px on a phone
- [x] over three rounds the camera in «Усе поле» does not move, and in «За фішкою» moves only in the person's turn
- [x] nothing covers a letter of a name or a price at 1440, 868 and 390 with four pieces on one space and five floors on every
  place; the known rest of the mock-up is one overlap of 2x8 px at 390
- [x] neighbouring districts differ by 20 or more (CIEDE2000), also in simulated deuteranopia
- [x] over the whole range of the camera at 390, 868, 1440 and 2560: no space without its name, no name over another
- [x] the tour's card stays on the screen and never covers what it lights, at the same sizes
- [x] with 5, 12 and 20 deeds nothing in the places window or the standings is cut; the standings hold a name of 12 «Щ» and
  `112,34 млн ₴` at 360, 390, 768, 1024, 1280, 1440 and 1920
- [x] a game of each length is played to the result with the keyboard only
- [x] with reduced motion `document.getAnimations()` is empty during a turn
- [x] with WebGL off the still board shows the four pieces in the right places and the game is playable
- [x] colour values and Cyrillic literals are only where [architecture.md](../architecture.md) section 4 allows them
- [x] money goes through the one function
- [x] «дім» and «вулиця» do not occur in `i18n/` and `talk/` as words for a floor or a property

## 17. Trade

The windows are those of `trade/table.html`, pictures in `trade/shots/`; how the page looks is in `screens/trade/`.

**Ways in:** «Обмін» in the menu; a press on a player in the standings, then «Запропонувати обмін» in their places; the card of
somebody else's place. When it is closed the reason stands there: «у свій хід, до кидка», «наступний у новому колі», «У районі є
поверхи, такі місця не міняють», after the last round «гру завершено». In the menu it is the second line of a pale item, in the
places and on the card a line in place of the button. On the card the button stands in the lower bar, beside what is said of
floors. Who watches has no «Обмін» at all. The window opens with the player whose places or card led to it, from the menu with
who holds a place that completes a district of the person, else with who has the most to trade.

**The person's window.** At the top the other three players with their cash. Two columns, «Я хочу» and «Я даю»: pictures by
district, the place that completes a district first, «★ збере район», the one a bot lacks «бракує Бублику». Cash by − and + (hold
to run) or a slider, in steps of 100 000 ₴. Under them the answer in one line and two buttons: the left one is the next step that
helps, the right one sends. On a phone the columns are two tabs that say what is chosen on each side; the answer and the buttons
are always at the thumb. A phone on its side has both columns. A person whose name does not fit on a picture is shown there by
their sign: «бракує» and the sign. A press beside the window, Esc and the cross close it; nothing is sent.

| State | Answer | Left button | Right button |
| --- | --- | --- | --- |
| nothing chosen | «Оберіть місце, яке хочете»; «Оберіть місце, яке продасте» when the other one has none to trade, «Міняти поки нічого» when neither has | off | off |
| only money | «Додайте хоча б одне місце» | off | off |
| too little | «Бублику замало, бракує 9,7 млн ₴» | **«Додати 9,7 млн ₴»** | «Усе одно запропонувати» |
| too little and the cash is not enough | «Бублику замало, треба 9,7 млн ₴» | **«Додати ПриватБанк»**, an own place that helps; off when none does | the same |
| the bot was asked for too much | «Бублик дасть не більше ніж 5,8 млн ₴» | **«Просити 5,8 млн ₴»** | the same |
| enough | «Бублик погодиться», «… вистачить і 9,7 млн ₴» | «Дати лише 9,7 млн ₴» | **«Запропонувати»** |
| the other one is a friend | «{Name} побачить пропозицію й відповість» | off | **«Запропонувати»** |
| the other one is away | «Гравця {Name} немає за столом, обмін зачекає» | off | off |

The second line of the answer says what comes out: «Ви зберете «Техніка». У вас лишиться 2,3 млн ₴». Sent to a friend, the window
closes and the main button says «Чекаємо на відповідь · 0:32».

The left button is also «Додати {place}» for an own place that closes the gap, with the sum when cash has to go with it; «Дати …»
in place of «Додати …» when the press also lowers the cash the person asks for; «Не просити грошей» when the bot gives none. When
the bot would take less than the offer, it is «Попросити …» for the cash the bot would add or «Прибрати гроші» when none is needed,
and «Очистити» when the bot takes the offer just as it is. What helps is always the engine's answer, the page counts no price.

**An offer to the person.** «{Name} пропонує обмін» with the bot's line, «Ви даєте» and «Ви отримуєте», one line of effect for
each side, **«Погодитись»** and «Ні, дякую». Esc is «Ні, дякую». The focus starts on the title, so an Enter meant for the game
accepts nothing; a press beside the window is no answer. After a reload the offer is there again. An offer of a friend has no line
under the title, and the seconds that are left stand on the yellow button. A gift window that is still open comes before it.
While a lost connection, a game that is gone or an outdated page is being said, the window is not shown, so that the bar or the
plate can be pressed; it comes back with the line.

**After a deal:** colours, flags and rents on the board, coins between the players, a journal row, a line in the recap (when, see
section 3), a remark in the bot's voice. The toast is «{Name}: по руках!» with the district that became whole, «Ви зібрали
«Техніка». Потужно!», or with what the person got. Of two others it is «{A} і {B} помінялися». A refusal:
«{Name} відмовляється», «Нова пропозиція в наступному колі»; of the person's own «Ви відмовляєтеся від обміну». The answer
to an offer with the person in it is shown at «Миттєво» too.

## 18. Friends (new)

**The gathering table.** «Покликати друзів» on the start screen takes the name and the piece chosen there, asks for the length by
the same two buttons («Стіл для друзів. Яку гру відкриваємо?», «Грати з ботами» is the way back) and opens a window over the
board:

1. «Стіл для друзів», «Звичайна гра, 40 кіл» or «Швидка гра, 20 кіл»
2. the link with «Скопіювати» («Скопійовано»), on a phone «Надіслати» where the browser can share. Where nothing may be copied
   the link is selected: «Посилання виділено, скопіюйте його самі»
3. four seats: the piece, the name, «ви», «господар столу» or «за столом»; a free one says «вільно, сяде бот»; a lost one «не на
   зв’язку»
4. for the host **«Почати гру»**, always on, with «Вільні місця займуть боти» under it; for a guest «Чекаємо, поки {Name} почне»
5. «На головну»: the seat stays, the same link leads back to it

**A guest** who opens the link sees the same window with the name field, the pieces that are left and **«Сісти за стіл»**.

| State | What the guest sees |
| --- | --- |
| the name is taken | «За столом уже є {Name}. Візьміть інше ім’я.» |
| the piece was taken a moment ago | «Цю фішку щойно взяли», the next free one is chosen |
| four people sit already | «За столом уже четверо. Можна подивитися.» with «Дивитися» |
| the game has started | the game as a viewer |
| the request is on its way | the button says «Сідаємо…» and is disabled |
| the request failed | «Не вдалося сісти за стіл. Спробуйте ще раз.», the name and the piece stay |
| too many requests (429) | a plate «Забагато спроб поспіль. Спробуйте за хвилину.», the name and the piece the guest chose stay |

**In the game.** Colours belong to seats, so everybody sees the same red, blue, magenta and black. In the row of the one who must
decide and on the main button stands the time that is left, «Ходить Оля · 0:32»; the last 15 seconds are bold. Under the person's
own button the time has a line of its own where it does not fit beside the words; in a purchase, an auction and an offer it is on the
yellow button, in the gift, the sale, a drawn card and a window of the menu a line «Ваш хід · 0:32». A lost friend: «не
на зв’язку»; after a missed deadline «грає бот» and the toast «{Name}: далі грає бот, доки гравець не повернеться». Back: «{Name}
знову за столом».

- a friend's turn is shown at one pace, bots' turns at the speed each person has chosen for themselves
- if somebody acts while an older turn is still being shown, the older one is finished at once
- windows do not stop the others; an open window or the card of a place closes when the person must decide, except the one that asks. Opened in the own
  turn it stays
- the gift, the sale and a drawn card hold only this page: the room's time goes on. When it has ended they close, and the page shows
  what the room did
- with 15 seconds left whatever is still being shown is finished at once, and the live region says «Лишилося 15 секунд»
- a person a bot has played for sees «Поки вас не було, за вас грав бот.» with «Я тут» in place of the main button; opening the
  page again does the same by itself
- a bankrupt friend watches on; their button in the bots' turns is «Пропустити»
- «Зіграти ще раз» opens a new table of the same length; the others need its link
- «Чекати на мене» is off

## 19. Tour

After the gift window, if there is one, and the flight, once per browser, in a game with bots. The screen gets dark, one real
control stays lit, a card with an arrow stands beside it: «1 з 5», title, one or two lines, «Назад», «Далі», «Пропустити». Enter
and arrows walk, Esc leaves. The bots and the person's piece stand still meanwhile. With friends it does not start by itself.
Again: «Меню», «Як грати» («коротка екскурсія»). Pictures beside the mock-up's are in `screens/tour/`.

It starts at the person's own throw and is remembered when it begins, so neither a reload in the middle nor a second game
brings it back. With friends nobody waits for who is being shown around: it closes, like all that is only read, when the person
must decide and when a bot plays for them. A window that opens by itself takes its place; a purchase or an auction that was open
before is hidden under it and comes back.

| Step | Text |
| --- | --- |
| «Поле» | «Ходіть, купуйте місця, збирайте райони, а клік по будівлі покаже її картку.» On a phone «дотик до будівлі» |
| «Гравці» | «Тут видно, хто веде, скільки в кого грошей і місць.» |
| «Ближче й далі» | «Наближайте поле коліщатком миші або кнопками + і −.» On a phone the two-finger gesture over the board: «Розведіть два пальці, щоб наблизити поле, зведіть, щоб віддалити.» Without WebGL the step falls away |
| «Меню» (open) | «Тут місця, журнал і налаштування: швидкість ботів, гучність звуку.» |
| «Ваш хід» | «Кидайте кубики, і гра піде далі. Хай щастить!» The last step ends with the real throw |
| «Кубики», in place of «Ваш хід» while the bots play | «Коли настане ваш хід, кидайте кубики цією кнопкою. Поки ходять боти, вона пропускає їхні ходи.» with «Готово» |

Whenever the main button is anything else, or not there (a window asks, a floor can be built, the pound, a friend's turn, a
viewer, a lost connection), the last step falls away and the menu ends the tour with «Готово». The count says how many steps there
are now. On a phone the standings open for their step; where the card has no room beside an open list, the list stays closed and its
button is lit.

## 20. Sound

Made in code, no files. Two materials, wood that is knocked and a wooden bar that sings: dice, steps in the voice of each piece,
purchase, a whole district, coins in and out, the tow truck, a good and a bad card, a trade offered, agreed and
refused, own turn, windows, the win, applause, fireworks; and the city: birds by day, crickets in the evening, sea, train, plane,
rain, bell.

- it starts with the first press; the button beside the title turns it off, and «Ефекти» and «Місто» have their own volume;
  moving one of them to anything but zero turns the sound on again. A volume that is let go, and the sound turned on, let hear
  how loud it is
- the person's own events sound in full, the others' softer; at «Швидко» and «Миттєво» they thin out; the same sound does not pile up
- the nearer the camera, the louder the city. A hidden page is silent
