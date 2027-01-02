// What the auction window says and what its subscriber writes, for the person in seat 2 of the recorded game.
import { BOARD, evolve, type GameEvent, type GameState, type SeatId, type Space } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/game/store.svelte.js';
import type { Bids } from '../src/game/view.js';
import { auction } from '../src/listen/auction.js';
import { bidderState, biddingOrder, opening, rentOfWhole } from '../src/table/auction.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat;
const plain = (text: string) => text.replaceAll('\u00a0', ' ');
type Lot = NonNullable<GameState['auction']>;

function bidding(lot: Partial<Lot>, { turn = 1 as SeatId, cash = 15_000_000, mine = 15_000_000 } = {}): GameState {
  const seats = recording.start.seats.map((seat) => ({
    ...seat,
    cash: seat.id === turn ? cash : seat.id === ME ? mine : 15_000_000,
  }));
  const auction = { space: 5, price: 0, leader: null, seat: ME, in: [ME, 3, 0, 1] as SeatId[], ...lot };
  return { ...recording.start, turn, phase: 'auction', seats, auction };
}

describe('the four seats', () => {
  it('stand in the order they are asked, the one in turn last', () => {
    expect(biddingOrder(bidding({}, { turn: 1 })).map((seat) => seat.id)).toEqual([2, 3, 0, 1]);
    expect(biddingOrder(bidding({}, { turn: 3 })).map((seat) => seat.id)).toEqual([0, 1, 2, 3]);
  });

  it.each<[string, Partial<Lot>, Bids, SeatId, string]>([
    ['thinks', { seat: 3 }, {}, 3, 'думає'],
    ['is the person, who is asked', {}, {}, ME, 'ваша черга'],
    ['was not asked yet', {}, {}, 0, 'чекає'],
    ['holds the bid', { price: 1_200_000, leader: 3 }, {}, 3, 'ставка 1,2 млн'],
    // Until the next one is asked the seat that has just bid is still the asked one.
    ['has just bid', { price: 1_200_000, leader: 3, seat: 3 }, {}, 3, 'ставка 1,2 млн'],
    ['was outbid', { price: 1_200_000, leader: 3 }, { 0: 1_000_000, 3: 1_200_000 }, 0, 'ставка 1 млн'],
    ['is asked again', { price: 1_200_000, leader: 3, seat: 0 }, { 0: 1_000_000 }, 0, 'думає'],
    ['passed', { in: [ME] }, { 0: 'choice' }, 0, 'пас'],
    ['had not enough', { in: [ME] }, { 0: 'cash' }, 0, 'бракує грошей'],
    ['passed, and nobody knows why', { in: [ME] }, {}, 0, 'пас'],
  ])('say when a seat %s', (_what, lot, bids, seat, said) => {
    expect(plain(bidderState(bidding(lot), bids, seat, ME))).toBe(said);
  });

  it('say who is bankrupt, and how long a friend has', () => {
    const state = bidding({ seat: 3, in: [ME, 3] });
    const out = { ...state, seats: state.seats.map((seat) => ({ ...seat, bankrupt: seat.id === 0 })) };
    expect(bidderState(out, {}, 0, ME)).toBe('банкрут');
    expect(bidderState(out, {}, 3, ME, '0:14')).toBe('думає, 0:14');
  });
});

describe('the lines of the window', () => {
  const space = BOARD[5] as Space;

  it.each<[string, SeatId, number, string]>([
    ['the person declined', ME, 15_000_000, 'Ви відмовились. Тепер торгуються всі, ви теж.'],
    ['a bot declined', 1, 15_000_000, 'Бублик не бере. Хто дасть більше?'],
    ['the person is short', ME, 1_500_000, 'Вам бракує 500 тис ₴ до ціни банку. Може, вдасться дешевше.'],
    ['a bot is short', 1, 1_500_000, 'Бублик не має стільки грошей.'],
  ])('say that %s', (_why, turn, cash, said) => {
    expect(plain(opening(bidding({}, { turn, cash, mine: cash }), space, ME))).toBe(said);
  });

  it('take the rent of a whole group from the engine', () => {
    const state = bidding({});
    // A street, a transport place and a connection place.
    expect([39, 5, 12].map((i) => rentOfWhole(state, i, ME))).toEqual([
      2 * (BOARD[39]?.rent?.[0] ?? 0),
      BOARD[5]?.rent?.at(-1),
      BOARD[12]?.rent?.at(-1),
    ]);
  });
});

describe('the subscriber', () => {
  const events: GameEvent[] = [
    { type: 'auctionStarted', space: 5, in: [3, 0, 1, ME] },
    { type: 'bidAsked', seat: 3 },
    { type: 'bidPlaced', seat: 3, space: 5, amount: 1_000_000 },
    { type: 'bidPassed', seat: 0, space: 5, reason: 'cash' },
    { type: 'bidAsked', seat: 1 },
    { type: 'bidPassed', seat: 1, space: 5, reason: 'choice' },
    { type: 'bidAsked', seat: ME },
  ];

  function play(
    list: GameEvent[],
    { hurried = false, quick = false, mine = 15_000_000, ended = '', refusal = '' } = {},
  ) {
    const store = new Store();
    store.yourSeat = ME;
    const pace = { hurried, quick };
    const subscriber = auction(store, pace);
    const said: string[] = [];
    let state: GameState = { ...bidding({}, { turn: ME, cash: mine }), phase: 'buy', auction: null };
    for (const event of list) {
      const after = evolve(state, event);
      // What toasts.ts says before it.
      store.heard = event.type === 'auctionWon' ? refusal || ended : '';
      if (store.heard && !refusal) store.said.add(event);
      subscriber.hear(event, state, after);
      if (store.heard) said.push(plain(store.heard));
      state = after;
    }
    return { store, subscriber, state, said, pace };
  }

  it('says every bid and every pass in full sums, and the person’s turn with the bid before it', () => {
    expect(play(events).said).toEqual([
      'Калач ставить 1 000 000 гривень. Гречка пасує',
      'Бублик пасує. Ваша черга: підняти до 1 200 000 гривень або пас',
    ]);
  });

  it('says a bid and the turn of the person after it in one piece, each once', () => {
    const [start, , bid] = events as [GameEvent, GameEvent, GameEvent];
    expect(play([start, bid, { type: 'bidAsked', seat: ME }]).said).toEqual([
      'Калач ставить 1 000 000 гривень. Ваша черга: підняти до 1 200 000 гривень або пас',
    ]);
  });

  it('leaves the bids of quick bots to the turn of the person', () => {
    const { said } = play(events, { quick: true });
    expect(said).toEqual(['Калач ставить 1 000 000 гривень. Ваша черга: підняти до 1 200 000 гривень або пас']);
  });

  it('says how it went for the person and how it ended in one piece, when the bots are quick', () => {
    const [start, , bid] = events as [GameEvent, GameEvent, GameEvent];
    const list: GameEvent[] = [
      start,
      bid,
      { type: 'bidPassed', seat: ME, space: 5, reason: 'cash' },
      { type: 'bidAsked', seat: 1 },
      { type: 'auctionWon', seat: 3, space: 5, amount: 1_000_000 },
    ];
    expect(play(list, { quick: true, mine: 900_000, ended: 'Калач забирає Київстар' }).said).toEqual([
      'Калач ставить 1 000 000 гривень. На наступну ставку бракує 300 000 гривень. Калач забирає Київстар',
    ]);
  });

  describe('when the person was outbid by a quick bot', () => {
    const outbid: GameEvent[] = [
      { type: 'auctionStarted', space: 5, in: [ME, 3, 0, 1] },
      { type: 'bidAsked', seat: ME },
      { type: 'bidPlaced', seat: ME, space: 5, amount: 1_000_000 },
      { type: 'bidAsked', seat: 3 },
      { type: 'bidPlaced', seat: 3, space: 5, amount: 1_200_000 },
    ];
    const short: GameEvent = { type: 'bidPassed', seat: ME, space: 5, reason: 'cash' };

    it('says the bid that beat them and the lack of cash, not that they lead', () => {
      const won: GameEvent = { type: 'auctionWon', seat: 3, space: 5, amount: 1_200_000 };
      const { said } = play([...outbid, short, won], { quick: true, mine: 1_100_000, ended: 'Калач забирає Київстар' });
      expect(said.slice(1)).toEqual([
        'Калач ставить 1 200 000 гривень. На наступну ставку бракує 300 000 гривень. Калач забирає Київстар',
      ]);
    });

    it('still says that they had no cash after the bots have bid on', () => {
      const on: GameEvent[] = [
        { type: 'bidAsked', seat: 1 },
        { type: 'bidPlaced', seat: 1, space: 5, amount: 1_400_000 },
        { type: 'auctionWon', seat: 1, space: 5, amount: 1_400_000 },
      ];
      const { said } = play([...outbid, short, ...on], {
        quick: true,
        mine: 1_100_000,
        ended: 'Бублик забирає Київстар',
      });
      expect(said.slice(1)).toEqual([
        'Калач ставить 1 200 000 гривень. На наступну ставку бракує 300 000 гривень. Бублик забирає Київстар',
      ]);
    });

    it('does not say that they lead when a friend is asked next', () => {
      const { store, subscriber, state, pace } = play(outbid, { quick: true });
      pace.quick = false;
      subscriber.hear({ type: 'bidAsked', seat: 0 }, state, state);
      expect(store.heard).toBe('');
    });
  });

  it('does not join the end to a refusal that is being read', () => {
    const start = events[0] as GameEvent;
    const won: GameEvent = { type: 'auctionWon', seat: 3, space: 5, amount: 1_000_000 };
    const pass: GameEvent = { type: 'bidPassed', seat: 1, space: 5, reason: 'choice' };
    const refusal = 'Хід уже зроблено';
    expect(play([start, events[2] as GameEvent, events[6] as GameEvent, pass, won], { refusal }).said.at(-1)).toBe(
      'Бублик пасує',
    );
    expect(play([start, won], { refusal }).said).toEqual([refusal]);
  });

  it('says only the person’s turn when the bids are hurried', () => {
    const { said } = play(events, { hurried: true });
    expect(said).toEqual(['Калач ставить 1 000 000 гривень. Ваша черга: підняти до 1 200 000 гривень або пас']);
  });

  it('says the first bid, the person’s own bid, pass and lack of cash', () => {
    const [start, , bid] = events as [GameEvent, GameEvent, GameEvent];
    const asked: GameEvent = { type: 'bidAsked', seat: ME };
    const own = { type: 'bidPlaced', seat: ME, space: 5, amount: 1_000_000 } as const;
    const next: GameEvent = { type: 'bidAsked', seat: 3 };
    expect(play([start, asked, own, next]).said).toEqual([
      'Ваша черга: поставити 1 000 000 гривень або пас',
      'Ваша ставка найвища',
    ]);
    const pass = (reason: 'choice' | 'cash'): GameEvent => ({ type: 'bidPassed', seat: ME, space: 5, reason });
    expect(play([start, bid, asked, pass('choice'), next]).said.at(-1)).toBe('Ви спасували');
    expect(play([start, bid, pass('cash'), next], { mine: 900_000 }).said.at(-1)).toBe(
      'Калач ставить 1 000 000 гривень. На наступну ставку бракує 300 000 гривень',
    );
  });

  it('after a snapshot says the standing bid, and nothing of what the seats did before it', () => {
    const before: GameEvent[] = [
      events[0] as GameEvent,
      { type: 'bidAsked', seat: ME },
      { type: 'bidPlaced', seat: ME, space: 5, amount: 1_000_000 },
      { type: 'bidAsked', seat: 3 },
    ];
    // Another bid of the same price stands now.
    const state = bidding({ price: 1_000_000, leader: 3 });
    const heardAfter = (event: GameEvent) => {
      const { store, subscriber } = play(before, { quick: true });
      subscriber.snapshot?.(state, []);
      store.heard = 'Калач забирає Київстар';
      subscriber.hear(event, state, state);
      return plain(store.heard);
    };
    expect(heardAfter({ type: 'bidAsked', seat: ME })).toBe(
      'Калач ставить 1 000 000 гривень. Ваша черга: підняти до 1 200 000 гривень або пас',
    );
    expect(heardAfter({ type: 'auctionWon', seat: 3, space: 5, amount: 1_000_000 })).toBe('Калач забирає Київстар');
  });

  // AC-22 on the screen: the same states from the last events as from hearing them.
  it('knows after a reload what each seat did last, and forgets it with the next auction', () => {
    const { store, subscriber, state } = play(events);
    const { bids } = store;
    expect(bids).toEqual({ 0: 'cash', 1: 'choice', 3: 1_000_000 });
    store.bids = {};
    const before: GameEvent[] = [
      { type: 'auctionStarted', space: 3, in: [0, 1, ME, 3] },
      { type: 'bidPlaced', seat: ME, space: 3, amount: 400_000 },
    ];
    subscriber.snapshot?.(state, [...before, ...events]);
    expect(store.bids).toEqual(bids);
  });
});
