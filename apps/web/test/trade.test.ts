// The trade windows without a browser: the answer before the offer is sent, when it is closed, and what the page lets
// through.
import { type GameState, type SeatId, type Trade, tradeAnswer } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/game/store.svelte.js';
import { money } from '../src/i18n/money.js';
import { closedBy, effectOf, emptyDeal, goodsOf, partnerFor, toggled, verdict, withCash } from '../src/table/trade.js';
import {
  ATB,
  BOT,
  COMFY,
  deal,
  FORA,
  FOXTROT,
  FRIEND,
  ME,
  plain,
  ROZETKA,
  SILPO,
  side,
  TECH,
  table,
} from './helpers/trades.js';

const said = (state: GameState, trade: Trade, away = false) => {
  const { say, more, help, send } = verdict(state, trade, money, away);
  return [say, more, help?.label ?? null, send].map((text) => text && plain(text));
};

describe('the answer before the offer is sent', () => {
  const rich = table(TECH, [20_000_000]);

  it('asks for a place while none is chosen', () => {
    const empty = emptyDeal(ME, BOT);
    expect(said(rich, empty)).toEqual([
      'Оберіть місце, яке хочете',
      'Відповідь побачите ще до пропозиції',
      null,
      'off',
    ]);
    expect(said(rich, withCash(rich, empty, 'give', 5))[0]).toBe('Додайте хоча б одне місце');
    expect(said(rich, withCash(rich, empty, 'give', 5)).slice(2)).toEqual([null, 'off']);
    expect(said(rich, emptyDeal(ME, 3))[0]).toBe('Оберіть місце, яке продасте');
    expect(said(table({}), empty)[0]).toBe('Міняти поки нічого');
  });

  it('says what is missing and adds it in one step', () => {
    const wish = deal(side(), side([ROZETKA]));
    expect(said(rich, wish)).toEqual([
      'Бублику замало, бракує 10,6 млн ₴',
      'Ви зберете «Техніка». У вас лишиться 9,4 млн ₴',
      'Додати 10,6 млн ₴',
      'anyway',
    ]);
    const next = verdict(rich, wish, money).help?.deal as Trade;
    expect(next.give.cash).toBe(10_600_000);
    expect(said(rich, next)).toEqual([
      'Бублик погодиться',
      'Ви зберете «Техніка». У вас лишиться 9,4 млн ₴',
      'Очистити',
      'yes',
    ]);
    expect(said(rich, deal(side([], 5_000_000), side([ROZETKA])))[2]).toBe('Додати 5,6 млн ₴');
    expect(said(rich, deal(side([], 12_000_000), side([ROZETKA]))).slice(0, 3)).toEqual([
      'Бублик погодиться, вистачить і 10,6 млн ₴',
      'Ви зберете «Техніка». У вас лишиться 8 млн ₴',
      'Дати лише 10,6 млн ₴',
    ]);
  });

  it('adds an own place when the cash is not enough, and never one that breaks what the deal is for', () => {
    const wish = deal(side(), side([ROZETKA]));
    // АТБ would be the last place of the bot's district, so it is worth much to it.
    const poor = table({ ...TECH, [ATB]: ME, [FORA]: BOT, [SILPO]: BOT }, [4_000_000]);
    const [say, more, label] = said(poor, wish);
    expect(say).toBe('Бублику замало, треба 10,6 млн ₴');
    expect(more).toBe('У вас 4 млн ₴. Додайте до грошей місце');
    expect(label).toBe('Додати АТБ і 3 млн ₴');
    const next = verdict(poor, wish, money).help?.deal as Trade;
    expect(tradeAnswer(poor, next)).toMatchObject({ accept: true, spare: 0 });

    const only = table(TECH, [1_000_000]);
    expect(said(only, wish).slice(1)).toEqual(['У вас 1 млн ₴, ваші місця цього не покриють', null, 'anyway']);
  });

  it.each([
    ['ПриватБанк', 34, ROZETKA, { ...TECH, 34: ME, 31: BOT, 32: BOT }, 3_000_000, '1,7 млн ₴'],
    ['Smartass', 37, 3, { 1: ME, 37: ME, 3: BOT, 39: BOT }, 500_000, '6,8 млн ₴'],
  ] as const)('adds %s alone, and only then offers to ask for cash', (name, own, wanted, owners, cash, extra) => {
    const state = table(owners, [cash]);
    const { help } = verdict(state, deal(side(), side([wanted])), money);
    expect(help).toEqual({ label: `Додати ${name}`, deal: deal(side([own]), side([wanted])) });
    expect(said(state, help?.deal as Trade).slice(2)).toEqual([`Попросити ${extra}`, 'yes']);
  });

  it('counts the cash that is given already when it adds a place', () => {
    const poor = table({ ...TECH, [ATB]: ME, [FORA]: BOT, [SILPO]: BOT }, [4_000_000]);
    const help = (given: number) => verdict(poor, deal(side([], given), side([ROZETKA])), money).help;
    expect(plain(help(1_000_000)?.label ?? '')).toBe('Додати АТБ і 2 млн ₴');
    expect(help(1_000_000)?.deal.give).toEqual(side([ATB], 3_000_000));
    expect(help(3_500_000)).toEqual({ label: 'Додати АТБ', deal: deal(side([ATB], 3_500_000), side([ROZETKA])) });
  });

  it.each([
    ['Дати ПриватБанк', { ...TECH, 34: ME, 31: BOT, 32: BOT }, 3_000_000, 5_000_000, side([34]), 1_700_000],
    [
      'Дати АТБ і 3 млн ₴',
      { ...TECH, [ATB]: ME, [FORA]: BOT, [SILPO]: BOT },
      4_000_000,
      1_000_000,
      side([ATB], 3_000_000),
      0,
    ],
  ] as const)(
    'says «%s» when the place comes instead of cash that is asked for',
    (label, owners, cash, asked, give, left) => {
      const help = verdict(table(owners, [cash]), deal(side(), side([ROZETKA], asked)), money).help;
      expect(plain(help?.label ?? '')).toBe(label);
      expect(help?.deal).toEqual(deal(give, side([ROZETKA], left)));
    },
  );

  it('asks for no more than the bot has to give', () => {
    const selling = table({ [FOXTROT]: BOT, [COMFY]: BOT, [ROZETKA]: ME }, [10_000_000, 30_000_000]);
    const greedy = deal(side([ROZETKA]), side([], 8_000_000));
    expect(said(selling, greedy)).toEqual([
      'Бублик дасть не більше ніж 5,8 млн ₴',
      'Бублик збере «Техніка». У вас буде 15,8 млн ₴',
      'Просити 5,8 млн ₴',
      'anyway',
    ]);
    expect(said(selling, deal(side([ROZETKA]), side())).slice(0, 3)).toEqual([
      'Бублик погодиться й доплатить до 5,8 млн ₴',
      'Бублик збере «Техніка». У вас лишиться 10 млн ₴',
      'Попросити 5,8 млн ₴',
    ]);
  });

  it('says that the person breaks a district of their own', () => {
    const whole = table({ [FOXTROT]: ME, [COMFY]: ME, [ROZETKA]: ME });
    expect(said(whole, deal(side([ROZETKA]), side()))[1]).toContain('Ви розіб’єте «Техніка»');
  });

  it('knows nothing of a friend, and waits for one who is away', () => {
    const theirs = table({ [FOXTROT]: ME, [COMFY]: ME, [ROZETKA]: FRIEND });
    const wish = deal(side([], 300_000), side([ROZETKA]), FRIEND);
    expect(said(theirs, wish)).toEqual([
      'Оля побачить пропозицію й відповість',
      'Ви зберете «Техніка». У вас лишиться 9,7 млн ₴',
      null,
      'yes',
    ]);
    expect(said(theirs, wish, true)).toEqual(['Гравця Оля немає за столом, обмін зачекає', '', null, 'off']);
  });
});

describe('the deal', () => {
  it('takes cash one way only, within what the seat has', () => {
    const state = table(TECH, [1_250_000]);
    const gives = withCash(state, emptyDeal(ME, BOT, ROZETKA), 'give', 999);
    expect([gives.give.cash, gives.take.cash]).toEqual([1_200_000, 0]);
    const takes = withCash(state, gives, 'take', 3);
    expect([takes.give.cash, takes.take.cash]).toEqual([0, 300_000]);
    expect(withCash(state, takes, 'take', -1).take.cash).toBe(0);
    expect(toggled(toggled(gives, 'take', COMFY), 'take', ROZETKA).take.deeds).toEqual([COMFY]);
  });

  it('puts first what completes a district and last what has floors', () => {
    const state = table({ 1: BOT, 3: BOT, ...TECH, [FORA]: BOT });
    state.deeds[1] = { owner: BOT, floors: 1 };
    const goods = goodsOf(state, emptyDeal(ME, BOT), 'take');
    expect(goods.map(({ id }) => id)).toEqual(['tech', 'grocery', 'daily']);
    expect(goods[0]?.goods[0]).toMatchObject({ space: ROZETKA, completes: true, trades: true });
    expect(goods[2]?.goods.map(({ trades }) => trades)).toEqual([false, false]);
  });

  it('opens from the menu with who holds the missing place, else with who has most', () => {
    expect(partnerFor(table({ ...TECH, 1: 3, 6: 3, 11: 3 }), ME)).toBe(BOT);
    expect(partnerFor(table({ 1: BOT, 6: 3, 11: 3 }), ME)).toBe(3);
  });

  it('is closed with its reason', () => {
    const open = table(TECH);
    expect(closedBy(open, ME, false)).toBeNull();
    expect(closedBy(open, ME, true)).toBe('у свій хід, до кидка');
    expect(closedBy({ ...open, phase: 'buy' }, ME, false)).toBe('у свій хід, до кидка');
    expect(closedBy({ ...open, turn: BOT }, ME, false)).toBe('у свій хід, до кидка');
    const offered = open.seats.map((seat) => (seat.id === ME ? { ...seat, lastOffer: open.round } : seat));
    expect(closedBy({ ...open, seats: offered }, ME, false)).toBe('наступний у новому колі');
    expect(closedBy({ ...open, status: 'finished' }, ME, false)).toBe('гру завершено');
  });
});

describe('an offer to the person', () => {
  it('has one line for each of the two', () => {
    const offer: Trade = { from: BOT, to: ME, give: side([ROZETKA], 200_000), take: side([ATB]) };
    const mine = table({ ...TECH, [ATB]: ME });
    expect(plain(effectOf(mine, offer, ME, ME, money))).toBe(
      'Ви зберете «Техніка», оренда там подвоїться. У вас буде 10,2 млн ₴',
    );
    expect(plain(effectOf(mine, offer, BOT, ME, money))).toBe('Бублик матиме 9,8 млн ₴');
  });
});

describe('what the page sends', () => {
  function page(state: GameState) {
    const store = new Store();
    const sent: unknown[] = [];
    store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 7, state, recent: [] });
    store.setConnection('live');
    store.send = (message) => {
      sent.push(message);
      return true;
    };
    return { store, sent };
  }
  const offer = (give = side([], 100_000), take = side([ROZETKA]), to: SeatId = BOT) =>
    ({ type: 'proposeTrade', to, give, take }) as const;

  it('is an offer the engine allows, and only then', () => {
    const { store, sent } = page(table(TECH));
    store.act(offer());
    expect(sent).toEqual([{ type: 'act', version: 7, action: offer() }]);
  });

  it.each([
    ['cash only', table(TECH), offer(side([], 100_000), side())],
    ['a place of somebody else', table(TECH), offer(side([ROZETKA]), side())],
    ['more than the cash', table(TECH), offer(side([], 99_000_000))],
    ['a broken step', table(TECH), offer(side([], 50_000))],
    ['to oneself', table(TECH), offer(side(), side([ROZETKA]), ME)],
    ['after the dice', table(TECH, [], { phase: 'build' }), offer()],
    ['in the turn of another', table(TECH, [], { turn: BOT }), offer()],
  ])('is not: %s', (_, state, action) => {
    const { store, sent } = page(state);
    store.act(action);
    expect(sent).toEqual([]);
  });

  it('still takes every other action only from the choices', () => {
    const { store, sent } = page(table(TECH));
    for (const type of ['buy', 'acceptTrade', 'declineTrade', 'bid', 'endTurn'] as const) store.act({ type });
    expect(sent).toEqual([]);
  });
});
