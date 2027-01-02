# Glossary

One word per thing, the same in code, API, events and documents. The UI word is what the person reads.

| Term | Meaning | Not the same as | UI word (uk) |
| --- | --- | --- | --- |
| **Game** | One play-through at one table of 4 seats, from its start to a winner. | A room: the place a game lives in. | гра |
| **Mode** | The length of a game, chosen at the start: `long` (40 rounds) or `short` (20 rounds and a gift). | Bot speed. | звичайна гра, швидка гра |
| **Seat** | One of the 4 places at the table, numbered 0..3 in order of play. A seat is `human` or `bot`, any seat may be either. Everything a rule knows about a player hangs on the seat. | A user or an account: there are none. | гравець; the name of the seat, «ви» for the viewer's own |
| **Person** | A human being with a browser. A person holds at most one seat of a game. | A seat: three of them may be bots. | |
| **Own seat** | The seat this browser holds, in code `yourSeat`; `null` for a viewer. Nothing may assume that it is seat 0. | The seat in turn. | ви |
| **Viewer** | A browser that opened the link of a game and holds no seat in it. | A bankrupt person: they keep their seat and watch. | глядач |
| **Name** | What a seat is called: typed by a person, 1 to 12 characters, checked on the server; drawn from a list for a bot. | The working title. | ім’я |
| **Profile** | How a bot plays: `cautious`, `steady` or `bold`. The same three words in rules, talk and names. | The name of the bot. | |
| **Room** | The place on the server where one game lives: its state, its store, its sockets, its alarm. One room, one game, one link. | The game itself. | кімната |
| **Gathering** | The time before the start of a game with friends: people take seats, the host starts. No game state exists yet. | A phase of the game. | стіл для друзів |
| **Host** | The person who created the game. They alone can start it, nothing else. | | господар столу |
| **Present**, **away** | A person still in the game is present while their browser is connected and they answer in time; away after a missed deadline. | Bankrupt. | грає бот |
| **Stand-in** | The bot rule (`steady`) that decides for a person who is away. The seat stays `human`. | A bot: it holds its own seat. | бот грає за … |
| **Deadline** | The moment the room stops waiting for a person. It exists only while another person is present. | A rule of the game: the engine has no clock. | час на хід |
| **Actor** | The seat that must decide now. Usually the seat in turn; in an auction the seat that is asked; in a trade the seat that got the offer. | The seat in turn. | |
| **Piece** | The figure of a seat on the board: `varenyk`, `melon`, `mug`, `corn`. A person chooses, bots get what is left. | The player token. | фішка: вареник, кавун, кава, кукурудза |
| **Player token** | The secret a browser gets when it takes a seat. It proves the right to act for that seat. | The piece. | |
| **Space** | One of the 40 positions of the board, known by its index 0..39 and its `id`. | A property: 12 spaces cannot be owned. | клітинка |
| **Property** | A space that can be owned: 28 of them, type `street`, `transport` or `connection`. Each is a known Ukrainian business. | A deed. | місце. Never вулиця |
| **Deed** | The record that a seat owns a property, with the number of floors on it. No deed means the bank holds the property. | The property itself. | ваше місце, місце Бублика |
| **Group** | Properties that belong together: 8 districts, transport, connection. 10 in all. | | група |
| **District** | A group of 2 or 3 streets with one colour. Owning all of it doubles the rent of places without floors and allows floors. | Transport and connection: groups without floors. | район |
| **Transport**, **connection** | The 4 `transport` and the 2 `connection` properties: the group and the space type have the same name. | | Транспорт і доставка; Зв’язок і світло |
| **Card space** | A space of type `cashback` or `notice`. Both draw from the same 8 cards. | A property. | Кешбек, Сповіщення |
| **Floor** | One level built under a building, 0 to 5 on a street. It raises the rent. | A house: the word is not used anywhere. | поверх, поверхи. Never дім |
| **Turn** | One seat's go: from `turnStarted` for that seat to the next `turnStarted`. | A round. | хід |
| **Round** | One pass of the turn through all active seats. | A turn. | коло |
| **Phase** | What must be decided now: `roll`, `buy`, `auction` or `build`. An open trade is asked inside `roll`. | Game status (`active`, `finished`). | |
| **Auction** | The sale of a property that the seat in turn did not buy. Seats are asked one after another. | A purchase at the list price. | аукціон |
| **Bid** | The next allowed sum in an auction. A seat either takes it or passes for good. | A free sum: there is none. | ставка; пас |
| **Gift** | The two places of one district every seat gets at the start of a short game. In code: `Deal` ([rules.md](rules.md) section 8). | A card. A trade. | стартові місця |
| **Trade** | An offer of the seat in turn to one other seat, before the dice: places and cash of either side. | An auction, a purchase from the bank. | обмін |
| **Action** | A decision a seat sends to the engine: `roll`, `payFine`, `wait`, `buy`, `decline`, `bid`, `pass`, `build`, `endTurn`, `proposeTrade`, `acceptTrade`, `declineTrade`. | An event; a message. | |
| **Event** | One fact the engine produced, e.g. `rentPaid`. The state is the fold of all events of the game over its first state. | An action: one action yields one or many events. World events: decoration. | |
| **Batch** | The events of one accepted action together with the bot decisions after it. It is stored and sent as one piece. | A turn: a batch may hold several turns or a part of one. | |
| **Message** | One JSON object on the socket between a browser and a room ([protocol.md](protocol.md)). | An event: a message carries events. A toast. | |
| **Version** | The number of events of a game so far. A browser sends it with every action and names it when it comes back. | A release version. | |
| **Jail** | The space with index 10 and the state of a seat towed there: next turn it pays 600 000 ₴ and rolls, or waits one turn. The code word follows the scene's type id. | Just passing space 10. | штрафмайданчик; the way there is евакуатор |
| **Bankruptcy** | A seat that cannot pay even after **liquidation** (its floors, then its deeds, sold to the bank at half price) leaves the game. | Running low on cash. | банкрутство, банкрут |
| **Net worth** | Cash plus the list prices of the seat's deeds plus the cost of its floors. It orders the standings at any moment and decides the game at the round limit. | Cash. | статки |
| **Standings** | The seats in the order of net worth: the block on the game screen and the table at the end. | | гравці |
| **Bot speed** | How fast a browser plays the bots' decisions: 4 steps. The rules and the room do not know it. | Mode. | швидкість ботів: Спокійно, Звичайно, Швидко, Миттєво |
| **Wait for me** | The browser stops after each bot's turn until the person says go on. Only in a game with one person. | A pause of the game: the room is never ahead of a person's next decision. | Чекати на мене |
| **World** | The model of the country round the board and its light. Decoration. | The town in the middle of the board, also decoration. | Вся Україна |
| **World events** | Rare small scenes in the world (a train, balloons). | An event of the engine. | події світу |
| **Scene** | The 3D picture: board, buildings, pieces, town, world. It takes commands and knows no rule. | The page around it. | |
| **Subscriber** | A module of the web app that hears every event and does its own part: scene, toasts, journal, talk, sound, the book of the game. | | |
| **Toast** | The short text over the board that says what has just happened. | A message, a window. | |
| **Tour** | Five steps that show a new person the real controls. | The rules window. | Як грати |
| **Finale** | The party after the last event: podium, result window, the card to save. | The event `gameFinished`. | |

The bank is not a seat and has no balance: it is where money comes from and goes to.
