// The texts for the person who sits in seat 2 of the recorded game, and what the two text subscribers write.
import { evolve, type GameEvent, type GameState, standings } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import type { Subscriber } from '../src/game/subscribers.js';
import { inFull, money } from '../src/i18n/money.js';
import { journal, journalLine } from '../src/listen/journal.js';
import { toastFor, toasts } from '../src/listen/toasts.js';
import { CARD_TEXT } from '../src/talk/places.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat;
const events = recording.batches.flatMap((batch) => batch.events);
const plain = (text: string) => text.replaceAll('\u00a0', ' ');
// A word that speaks to the person: «ви», «вам», «ваш…».
const toYou = (text: string) => text.split(/[^\p{L}]+/u).some((word) => /^(ви|вам|вас|ваш\p{L}*)$/iu.test(word));
// What the page says of its own: the words of a card are the card's and speak to whoever drew it.
const ownWords = (text: string) => Object.values(CARD_TEXT).reduce((rest, card) => rest.replace(card, ''), text);
const concernsMe = (event: GameEvent) =>
  ('seat' in event && event.seat === ME) ||
  ('to' in event && event.type === 'rentPaid' && event.to === ME) ||
  ('trade' in event && (event.trade.from === ME || event.trade.to === ME)) ||
  (event.type === 'gameFinished' && event.winner === ME);

// Seen in the auction window, not in the journal.
const BIDDING = ['auctionStarted', 'bidAsked', 'bidPlaced', 'bidPassed'];
// No line: the floors that follow it have theirs.
const LATER = ['buildStarted'];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function page(state: GameState = recording.start) {
  const store = new Store();
  store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state, recent: [] });
  const pace = new Pace();
  return { store, pace, toasts: toasts(store, pace), journal: journal(store) };
}

// Plays events into one subscriber as playback would, the clock run to the end of each.
async function play(subscriber: Subscriber, list: GameEvent[], from: GameState, seen: (event: GameEvent) => void) {
  let state = from;
  for (const event of list) {
    const after = evolve(state, event);
    const busy = subscriber.hear(event, state, after);
    await vi.runAllTimersAsync();
    await busy;
    seen(event);
    state = after;
  }
  return state;
}

// The news and the recap of them, as the page has them.
const both = ({ toasts, journal }: Pick<ReturnType<typeof page>, 'toasts' | 'journal'>): Subscriber => ({
  name: 'both',
  hear(event, shown, after) {
    const busy = toasts.hear(event, shown, after);
    journal.hear(event, shown, after);
    return busy;
  },
});

describe('texts for seat 2', () => {
  it('give every event of the game one line, «ви» only in the lines about the own seat', () => {
    let state = recording.start;
    for (const event of events) {
      state = evolve(state, event);
      const line = journalLine(event, state, ME);
      if (BIDDING.includes(event.type) || LATER.includes(event.type)) {
        expect(line).toBeNull();
        continue;
      }
      expect(line, event.type).toBeTruthy();
      expect([line, toYou(ownWords(line ?? ''))]).toEqual([line, concernsMe(event)]);
    }
  });

  it('write the sums of the journal in full', () => {
    const rent = events.find((event) => event.type === 'rentPaid');
    if (rent?.type !== 'rentPaid') throw new Error('no rent in the game');
    expect(journalLine(rent, recording.end, ME)).toContain(inFull(rent.amount));
  });

  it('speak in a toast to the person only about the person', () => {
    let state = recording.start;
    for (const event of events) {
      state = evolve(state, event);
      const said = toastFor(event, state, ME, money);
      if (said && !concernsMe(event))
        expect(toYou(ownWords(`${said.title} ${said.note ?? ''}`)), said.title).toBe(false);
    }
  });

  it('give the person the line of a fee, by turns, and the others the name of who pays', () => {
    const tax = { type: 'taxPaid', seat: ME, space: 38, amount: 1_000_000 } as const;
    const note = (seat: 0 | typeof ME, round: number) =>
      toastFor({ ...tax, seat }, { ...recording.start, round }, ME, money)?.note;
    expect([note(ME, 2), note(ME, 3), note(0, 2)]).toEqual([
      'Додаток для медитації. Спокій скасовано, списання ні.',
      'Курс іспанської. Вивчено одне слово: hola.',
      'Гречка',
    ]);
  });

  it('say the words of a card in the toast and in the journal', () => {
    const card = { type: 'cardDrawn', seat: 0, space: 2, card: 'cat-vase' } as const;
    const words = 'Кіт скинув вазу. Дивився вам просто в очі.';
    expect(toastFor(card, recording.start, ME, money)).toEqual({ title: words, note: 'Гречка' });
    expect(journalLine(card, recording.start, ME)).toBe(`Гречка тягне картку «${words}»`);
  });

  it('say «ви» in the rent of the person and name the owner who is paid', () => {
    const { start } = recording;
    const rent = { type: 'rentPaid', seat: ME, to: 1, space: 5, amount: 250_000 } as const;
    expect(plain(JSON.stringify(toastFor(rent, start, ME, money)))).toBe(
      '{"title":"Ви платите 250 тис ₴","note":"Оренда за Укрпошту, отримує Бублик","seat":1}',
    );
    const got = { ...rent, seat: 3, to: ME } as const;
    expect(plain(JSON.stringify(toastFor(got, start, ME, money)))).toBe(
      '{"title":"Калач платить 250 тис ₴","note":"Оренда за Укрпошту, отримуєте ви","seat":2}',
    );
  });
});

describe('toasts', () => {
  it('shows one toast, says it in full, and waits for its reading', async () => {
    const { store, toasts } = page();
    const bought = { type: 'deedBought', seat: 0, space: 5, price: 2_000_000 } as const;
    const busy = toasts.hear(bought, recording.start, evolve(recording.start, bought));
    expect(store.toast).toEqual({ title: 'Гречка купує Укрпошту', note: `−${money(2_000_000)}`, at: 'board' });
    expect(store.heard).toBe(`Гречка купує Укрпошту. −${inFull(2_000_000)}`);
    const read = vi.fn();
    void Promise.resolve(busy).then(read);
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalled();
    expect(store.toast).toBeNull();
  });

  it('leaves no toast when the page waits for a person', async () => {
    const { store, toasts } = page();
    const { start } = recording;
    const fine: GameEvent = { type: 'finePaid', seat: ME, amount: 600_000 };
    void toasts.hear(fine, start, evolve(start, fine));
    expect(plain(store.toast?.title ?? '')).toBe('Ви сплачуєте штраф 600 тис ₴');
    await vi.runAllTimersAsync();
    expect(store.toast).toBeNull();
  });

  it.each<[string, GameEvent[]]>([
    [
      'a bid',
      [
        { type: 'purchaseDeclined', seat: ME, space: 5 },
        { type: 'auctionStarted', space: 5, in: [ME, 3, 0, 1] },
        { type: 'bidAsked', seat: ME },
      ],
    ],
    [
      'the roll of a friend',
      [
        { type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 },
        { type: 'turnStarted', seat: 1, round: 1 },
      ],
    ],
    [
      'a purchase of a friend',
      [
        { type: 'salaryPaid', seat: 1, amount: 2_000_000 },
        { type: 'purchaseOffered', seat: 1, space: 5, price: 2_000_000 },
      ],
    ],
  ])('leaves no toast when the page waits for %s', async (_what, list) => {
    const { store, toasts } = page();
    const { start } = recording;
    const seats = start.seats.map((seat) => (seat.id === 1 ? { ...seat, kind: 'human' as const, bot: null } : seat));
    await play(toasts, list, { ...start, seats }, () => {});
    expect(store.heard).not.toBe('');
    expect(store.toast).toBeNull();
  });

  it('keeps the sum over the dice while the piece walks', async () => {
    const { store, toasts } = page();
    const seen: (string | undefined)[] = [];
    await play(
      toasts,
      [
        { type: 'rolled', seat: ME, dice: [2, 3] },
        { type: 'moved', seat: ME, from: 0, to: 5 },
        { type: 'purchaseOffered', seat: ME, space: 5, price: 2_000_000 },
      ],
      recording.start,
      () => seen.push(store.toast?.title),
    );
    expect(seen).toEqual(['2 + 3 = 5', '2 + 3 = 5', undefined]);
  });

  it('says the sum when the dice lie, and not after a snapshot that came first', async () => {
    const { store, pace } = page();
    let lie = () => {};
    const subscriber = toasts(store, pace, () => new Promise<void>((resolve) => (lie = resolve)));
    const roll: GameEvent = { type: 'rolled', seat: ME, dice: [2, 3] };
    const hear = () => void subscriber.hear(roll, recording.start, evolve(recording.start, roll));
    hear();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.toast).toBeNull();
    lie();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.toast?.at).toBe('dice');
    hear();
    store.epoch++;
    lie();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.toast).toBeNull();
  });

  it('says the throw of the person with where it led, in one piece', async () => {
    const { store, toasts } = page();
    const said: string[] = [];
    const list: GameEvent[] = [
      { type: 'rolled', seat: ME, dice: [2, 3] },
      { type: 'moved', seat: ME, from: 0, to: 5 },
    ];
    await play(toasts, list, recording.start, () => said.push(store.heard));
    expect(said).toEqual(['', '2 + 3 = 5. Ви стаєте на Укрпошту']);
  });

  it('names the place an auction is opened for', () => {
    const { store, toasts } = page();
    const declined: GameEvent = { type: 'purchaseDeclined', seat: 1, space: 3 };
    void toasts.hear(declined, recording.start, evolve(recording.start, declined));
    expect(store.heard).toBe('Бублик не купує Аврору. Хто дасть більше?');
  });

  it('says of quick bots only what the person is a part of', () => {
    const { store, pace, toasts } = page();
    pace.choose(2, false);
    pace.botsTurn = true;
    const { start } = recording;
    const hear = (event: GameEvent) => {
      store.heard = '';
      void toasts.hear(event, start, evolve(start, event));
      return plain(store.heard);
    };
    expect(hear({ type: 'rolled', seat: 0, dice: [2, 3] })).toBe('');
    expect(hear({ type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 })).toBe('');
    expect(hear({ type: 'auctionWon', seat: 0, space: 3, amount: 400_000 })).toMatch(/^Гречка забирає Аврору/);
    expect(hear({ type: 'rentPaid', seat: 3, to: ME, space: 5, amount: 250_000 })).toMatch(/^Калач платить 250 000/);
  });

  it('tells how an auction opens and ends', () => {
    const { start } = recording;
    const said = (event: GameEvent, state = start) => plain(JSON.stringify(toastFor(event, state, ME, money)));
    const short = { ...start, seats: start.seats.map((seat) => ({ ...seat, cash: 500_000 })) };
    expect(said({ type: 'cannotAfford', seat: ME, space: 5, price: 2_000_000 }, short)).toContain(
      'Вам бракує 1,5 млн ₴ до ціни банку.',
    );
    expect(said({ type: 'purchaseDeclined', seat: 1, space: 5 })).toBe(
      '{"title":"Бублик не бере","note":"Хто дасть більше?"}',
    );
    expect(said({ type: 'auctionWon', seat: ME, space: 5, amount: 1_100_000 })).toBe(
      '{"title":"Укрпошта ваше за 1,1 млн ₴","seat":2}',
    );
    expect(said({ type: 'auctionWon', seat: 1, space: 3, amount: 400_000 })).toBe(
      '{"title":"Бублик забирає Аврору за 400 тис ₴","seat":1}',
    );
    expect(said({ type: 'auctionUnsold', space: 3 })).toBe(
      '{"title":"Ніхто не взяв","note":"Аврора лишається в банку"}',
    );
  });

  it('says when a district is whole', () => {
    const { store, toasts } = page();
    const bought = { type: 'deedBought', seat: ME, space: 3, price: 800_000 } as const;
    const state = evolve(recording.start, { type: 'deedBought', seat: ME, space: 1, price: 600_000 });
    void toasts.hear(bought, state, evolve(state, bought));
    expect(store.toast?.note).toBe('Район «Щодня» ваш! Оренда подвоюється, можна добудовувати.');
    // Of another seat the line is told, not given to the reader.
    const theirs = evolve(recording.start, { type: 'deedBought', seat: 0, space: 1, price: 600_000 });
    const second = { ...bought, seat: 0 } as const;
    expect(toastFor(second, evolve(theirs, second), ME, money)?.note).toBe(
      'Район «Щодня» зібрано, оренда подвоюється. Потужно!',
    );
  });

  it('gives the own card to its window, which says it, with no toast and no news', () => {
    const { store, pace, toasts } = page();
    // Also in a hurry: the window waits for the person whatever the pace is.
    pace.hurry();
    const card = { type: 'cardDrawn', seat: ME, space: 7, card: 'to-start' } as const;
    expect(toasts.hear(card, recording.start, evolve(recording.start, card))).toBeUndefined();
    expect([store.drawn, store.toast]).toEqual([{ card: 'to-start', space: 7 }, null]);
    expect(store.heard).toBe('');
    toasts.snapshot?.(recording.start, []);
    expect(store.drawn).toBeNull();

    const paid = { ...card, card: 'cat-vase' } as const;
    void toasts.hear(paid, recording.start, evolve(recording.start, paid));
    // Another player's card stays a toast.
    store.closeDrawn();
    pace.hurried = false;
    const other = { ...paid, seat: 0 } as const;
    void toasts.hear(other, recording.start, evolve(recording.start, other));
    expect([store.drawn, store.toast?.note]).toEqual([null, 'Гречка']);
  });

  it('says nothing in the play-out', () => {
    const { store, pace, toasts } = page();
    pace.hurry();
    const tax = { type: 'taxPaid', seat: 0, space: 4, amount: 1_500_000 } as const;
    void toasts.hear(tax, recording.start, evolve(recording.start, tax));
    expect([store.toast, store.heard]).toEqual([null, '']);
  });

  it('collects the forced sales of the person into the window of one payment', async () => {
    const { store, toasts } = page();
    const first = events.findIndex((event) => event.type === 'deedSold' && event.seat === ME);
    const before = events.slice(0, first).reduce(evolve, recording.start);
    const payment = events.slice(first).findIndex((event) => event.type === 'taxPaid' || event.type === 'rentPaid');
    const forced = events.slice(first, first + payment + 1);
    const after = await play(toasts, forced, before, () => {});
    // Only the next event tells that the payment was enough.
    expect(store.sale).toBeNull();
    await play(toasts, events.slice(first + payment + 1, first + payment + 2), after, () => {});
    const paid = forced.at(-1) as Extract<GameEvent, { type: 'rentPaid' | 'taxPaid' }>;
    expect(store.sale).toEqual({
      rows: forced
        .slice(0, -1)
        .map((event) => event.type === 'deedSold' && { space: event.space, amount: event.amount }),
      paid: paid.amount,
      missing: paid.amount - (before.seats[ME]?.cash ?? 0),
      left: after.seats[ME]?.cash,
      bankrupt: null,
    });
  });

  it('keeps the window for the bankruptcy of the person, with its round', async () => {
    const { store, toasts } = page();
    const windows: unknown[] = [];
    await play(
      toasts,
      [
        { type: 'turnStarted', seat: ME, round: 7 },
        { type: 'deedBought', seat: ME, space: 1, price: 600_000 },
        { type: 'deedSold', seat: ME, space: 1, amount: 300_000 },
        { type: 'rentPaid', seat: ME, to: 0, space: 39, amount: 100_000 },
        { type: 'wentBankrupt', seat: ME, creditor: 0, place: 4 },
      ],
      recording.start,
      () => windows.push(store.sale),
    );
    expect(windows.slice(0, -1)).toEqual([null, null, null, null]);
    expect(store.sale).toMatchObject({ rows: [{ space: 1, amount: 300_000 }], paid: 100_000, bankrupt: 7 });
  });

  it('counts a sold floor and a sold place into one window', async () => {
    const { store, toasts } = page();
    // States by hand: a place is sold from under its floor, which the engine never does.
    const state = (cash: number): GameState => ({
      ...recording.start,
      deeds: { 1: { owner: ME, floors: 1 } },
      seats: recording.start.seats.map((seat) => (seat.id === ME ? { ...seat, cash } : seat)),
    });
    void toasts.hear({ type: 'floorSold', seat: ME, space: 1, amount: 250_000 }, state(100_000), state(350_000));
    void toasts.hear({ type: 'deedSold', seat: ME, space: 1, amount: 300_000 }, state(350_000), state(650_000));
    void toasts.hear({ type: 'taxPaid', seat: ME, space: 4, amount: 600_000 }, state(650_000), state(50_000));
    void toasts.hear({ type: 'turnStarted', seat: 3, round: 1 }, state(50_000), state(50_000));
    expect(store.sale).toEqual({
      rows: [
        { space: 1, amount: 250_000, floor: 1 },
        { space: 1, amount: 300_000 },
      ],
      paid: 600_000,
      missing: 500_000,
      left: 50_000,
      bankrupt: null,
    });
  });

  it('does not carry a sale before a card to the next payment of another seat', async () => {
    const { store, toasts } = page();
    const titles: string[] = [];
    let state = recording.start;
    for (const event of [
      { type: 'deedSold', seat: 1, space: 1, amount: 300_000 },
      { type: 'cardPaid', seat: 1, card: 'cat-vase', amount: 600_000 },
      { type: 'taxPaid', seat: ME, space: 4, amount: 1_500_000 },
      { type: 'turnStarted', seat: 3, round: 1 },
    ] satisfies GameEvent[]) {
      const after = evolve(state, event);
      const busy = toasts.hear(event, state, after);
      if (store.toast) titles.push(plain(store.toast.title));
      await vi.runAllTimersAsync();
      await busy;
      state = after;
    }
    expect(titles).toEqual(['Бублик продає банку майно на 300 тис ₴', 'Комуналка: −1,5 млн ₴']);
    expect(store.sale).toBeNull();
  });

  it('tells of another seat’s sale before its payment, with no window', async () => {
    const { store, toasts } = page();
    const titles: string[] = [];
    const heard = vi.fn();
    const list: GameEvent[] = [
      { type: 'deedSold', seat: 1, space: 1, amount: 300_000 },
      { type: 'deedSold', seat: 1, space: 3, amount: 400_000 },
      { type: 'taxPaid', seat: 1, space: 4, amount: 700_000 },
    ];
    let state = recording.start;
    for (const event of list) {
      const busy = toasts.hear(event, state, evolve(state, event));
      if (store.toast) titles.push(plain(store.toast.title));
      void Promise.resolve(busy).then(heard);
      state = evolve(state, event);
    }
    await vi.advanceTimersByTimeAsync(1100);
    titles.push(plain(store.toast?.title ?? ''));
    await vi.runAllTimersAsync();
    expect(titles).toEqual(['Бублик продає банку майно на 700 тис ₴', 'Комуналка: −700 тис ₴']);
    expect(store.sale).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('tells a refused action of a conflict, and clears with a snapshot', async () => {
    const { store, toasts } = page();
    toasts.refused?.('invalid');
    expect(store.toast).toBeNull();
    toasts.refused?.('conflict');
    expect(store.toast?.title).toBe('Хід уже зроблено, можливо в іншій вкладці');
    await vi.runAllTimersAsync();
    expect(store.toast).toBeNull();
    toasts.refused?.('conflict');
    toasts.snapshot?.(recording.start, []);
    expect([store.toast, store.heard]).toEqual([null, '']);
  });
});

describe('a conflict while the missed batch is played', () => {
  const CONFLICT = 'Хід уже зроблено, можливо в іншій вкладці';
  const rolled: GameEvent = { type: 'rolled', seat: ME, dice: [2, 3] };
  const rent: GameEvent = { type: 'rentPaid', seat: ME, to: 1, space: 5, amount: 250_000 };
  const turn: GameEvent = { type: 'turnStarted', seat: 3, round: 1 };
  const salary: GameEvent = { type: 'salaryPaid', seat: 3, amount: 2_000_000 };

  function refusedAfterRoll() {
    const { start } = recording;
    const all = page();
    void all.toasts.hear(rolled, start, evolve(start, rolled));
    all.toasts.refused?.('conflict');
    const hear = (event: GameEvent) => void all.toasts.hear(event, start, evolve(start, event));
    return { ...all, hear };
  }

  it('is read for its whole time, whatever is played under it', async () => {
    const { store, hear } = refusedAfterRoll();
    await vi.advanceTimersByTimeAsync(250);
    hear(rent);
    expect([store.toast?.title, store.heard]).toEqual([CONFLICT, CONFLICT]);
    await vi.advanceTimersByTimeAsync(900);
    hear(turn);
    await vi.advanceTimersByTimeAsync(49);
    expect([store.toast?.title, store.heard]).toEqual([CONFLICT, CONFLICT]);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.toast).toBeNull();
    hear(salary);
    expect(plain(store.toast?.title ?? '')).toBe('Калач: зарплата +2 млн ₴');
  });

  it('gives way to a snapshot, and its time does not touch a later toast', async () => {
    const { store, toasts, hear } = refusedAfterRoll();
    await vi.advanceTimersByTimeAsync(1000);
    toasts.snapshot?.(recording.start, []);
    expect(store.toast).toBeNull();
    hear(rent);
    await vi.advanceTimersByTimeAsync(300);
    expect(plain(store.toast?.title ?? '')).toBe('Ви платите 250 тис ₴');
  });
});

describe('journal', () => {
  it('keeps the newest line first, and fills from `recent` after a snapshot', async () => {
    const { store, journal } = page();
    const list = events.slice(0, 4);
    const state = await play(journal, list, recording.start, () => {});
    const lines = store.journal;
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(journalLine(list[3] as GameEvent, state, ME));
    store.journal = [];
    journal.snapshot?.(state, list);
    expect(store.journal).toEqual(lines);
  });

  it.each([
    ['a bot', 0, [3_000_000, 1_000_000, 3_000_000, 2_000_000], 'Гречка і Оля'],
    ['the person', 2, [1_000_000, 2_000_000, 3_000_000, 3_000_000], 'Оля і Калач'],
  ] as const)('tells a draw as a draw when the rules name %s, heard and after a snapshot', (_, winner, cash, names) => {
    const { end } = recording;
    const tied: GameState = {
      ...end,
      status: 'active',
      result: null,
      deeds: {},
      seats: end.seats.map((seat, i) => ({ ...seat, cash: cash[i] ?? 0 })),
    };
    const last: GameEvent = { type: 'gameFinished', reason: 'round_limit', winner, standings: standings(tied) };
    const after = evolve(tied, last);
    const { store, journal } = page(tied);
    journal.hear(last, tied, after);
    expect(store.journal).toEqual([`Нічия! Місто ділять ${names}`]);
    store.journal = [];
    journal.snapshot?.(after, [last]);
    expect(store.journal).toEqual([`Нічия! Місто ділять ${names}`]);
  });

  it('leaves out an event of `recent` that it does not know', () => {
    const { store, journal } = page();
    const unknown = { type: 'fromNewerRules', seat: 0 } as unknown as GameEvent;
    const turn: GameEvent = { type: 'turnStarted', seat: ME, round: 3 };
    journal.snapshot?.(recording.start, [unknown, turn]);
    expect(store.journal).toEqual(['Коло 3. Ваш хід']);
  });

  it('opens the recap when the turn comes back and closes it at the next roll', async () => {
    const { store, pace, journal } = page();
    // Nothing of it was heard when it happened.
    pace.hurry();
    const list: GameEvent[] = [
      { type: 'deedBought', seat: ME, space: 5, price: 2_000_000 },
      { type: 'rentPaid', seat: 3, to: ME, space: 5, amount: 250_000 },
      { type: 'deedBought', seat: 0, space: 6, price: 1_000_000 },
      { type: 'auctionStarted', space: 3, in: [0, 1, 2, 3] },
      { type: 'auctionWon', seat: 0, space: 3, amount: 400_000 },
      { type: 'deedSold', seat: 1, space: 1, amount: 300_000 },
      { type: 'deedSold', seat: 1, space: 3, amount: 400_000 },
      { type: 'rentPaid', seat: 3, to: 0, space: 6, amount: 60_000 },
      { type: 'wentBankrupt', seat: 1, creditor: 3, place: 4 },
      { type: 'turnStarted', seat: ME, round: 2 },
    ];
    const state = await play(journal, list, recording.start, () => {});
    expect(store.recap?.map(({ seat, text, sum }) => ({ seat, text: plain(text), sum }))).toEqual([
      { seat: 3, text: 'Калач платить вам за Укрпошту', sum: 250_000 },
      { seat: 0, text: 'Гречка купує Aroma Kava за 1 млн ₴', sum: 0 },
      { seat: 0, text: 'Гречка забирає Аврору за 400 тис ₴', sum: 0 },
      { seat: 1, text: 'Бублик продає банку майно на 700 тис ₴', sum: 0 },
      { seat: 1, text: 'Бублик вибуває з гри', sum: 0 },
    ]);
    expect(plain(store.heard)).toBe(
      [
        'Оля, ваш хід.',
        'Калач платить вам за Укрпошту 250 000 ₴.',
        'Гречка купує Aroma Kava за 1 000 000 ₴.',
        'Гречка забирає Аврору за 400 000 ₴.',
        'Бублик продає банку майно на 700 000 ₴.',
        'Бублик вибуває з гри.',
      ].join(' '),
    );
    await play(journal, [{ type: 'rolled', seat: ME, dice: [1, 2] }], state, () => {});
    expect(store.recap).toBeNull();
  });

  it('does not say again in the recap what was heard when it happened', async () => {
    const { store, pace, ...subscribers } = page();
    const aroma: GameEvent = { type: 'deedBought', seat: 0, space: 6, price: 1_000_000 };
    const state = await play(both(subscribers), [aroma], recording.start, () => {});
    // «Швидко»: what a bot buys is left to the recap, what it pays to the person is said at once.
    pace.choose(2, false);
    pace.botsTurn = true;
    const list: GameEvent[] = [
      { type: 'deedBought', seat: 1, space: 5, price: 2_000_000 },
      { type: 'rentPaid', seat: 3, to: ME, space: 8, amount: 250_000 },
      { type: 'turnStarted', seat: ME, round: 2 },
    ];
    await play(both(subscribers), list, state, () => {});
    expect(store.recap).toHaveLength(3);
    expect(plain(store.heard)).toBe('Оля, ваш хід. Бублик купує Укрпошту за 2 000 000 ₴.');
  });

  describe('when a bot sells to pay the person', () => {
    const { start } = recording;
    const sale: GameEvent = { type: 'deedSold', seat: 3, space: 1, amount: 300_000 };
    const rent: GameEvent = { type: 'rentPaid', seat: 3, to: ME, space: 5, amount: 250_000 };
    const turn: GameEvent = { type: 'turnStarted', seat: ME, round: 2 };
    const SALE = 'Калач продає банку майно на 300 000 ₴';
    const RENT = 'Калач платить вам за Укрпошту 250 000 ₴';

    it('says the rent in the recap when the person went on while the sale was read', async () => {
      const { store, pace, ...subscribers } = page();
      const all = both(subscribers);
      const sold = await play(all, [sale], start, () => {});
      const paid = evolve(sold, rent);
      const busy = all.hear(rent, sold, paid);
      expect(plain(store.heard)).toBe(SALE);
      pace.hurry();
      await busy;
      expect(plain(store.heard)).toBe(SALE);
      await play(all, [turn], paid, () => {});
      expect(plain(store.heard)).toBe(`Оля, ваш хід. ${RENT}.`);
    });

    it('says both in the recap when the person went on before the payment', async () => {
      const { store, pace, ...subscribers } = page();
      const all = both(subscribers);
      const sold = await play(all, [sale], start, () => {});
      pace.hurry();
      await play(all, [rent, turn], sold, () => {});
      expect(plain(store.heard)).toBe(`Оля, ваш хід. ${SALE}. ${RENT}.`);
    });

    it('says neither again when the quick bots were heard', async () => {
      const { store, pace, ...subscribers } = page();
      pace.choose(2, false);
      pace.botsTurn = true;
      await play(both(subscribers), [sale, rent, turn], start, () => {});
      expect(store.recap).toHaveLength(2);
      expect(plain(store.heard)).toBe('Оля, ваш хід.');
    });
  });

  it('says in the recap what came while a refusal was read', async () => {
    const { store, pace: _, ...subscribers } = page();
    subscribers.toasts.refused?.('conflict');
    const list: GameEvent[] = [
      { type: 'deedBought', seat: 0, space: 6, price: 1_000_000 },
      { type: 'deedBought', seat: 1, space: 5, price: 2_000_000 },
      { type: 'turnStarted', seat: ME, round: 2 },
    ];
    await play(both(subscribers), list, recording.start, () => {});
    expect(plain(store.heard)).toBe('Оля, ваш хід. Гречка купує Aroma Kava за 1 000 000 ₴.');
  });

  it('closes the recap at a turn waited in the pound, and collects the next one', async () => {
    const { store, journal } = page();
    const opened = await play(journal, [{ type: 'turnStarted', seat: ME, round: 2 }], recording.start, () => {});
    expect(store.recap).toEqual([]);
    const waited = await play(journal, [{ type: 'jailWaited', seat: ME }], opened, () => {});
    expect(store.recap).toBeNull();
    const list: GameEvent[] = [
      { type: 'deedBought', seat: 0, space: 6, price: 1_000_000 },
      { type: 'turnStarted', seat: ME, round: 3 },
    ];
    await play(journal, list, waited, () => {});
    expect(store.recap?.map((row) => plain(row.text))).toEqual(['Гречка купує Aroma Kava за 1 млн ₴']);
  });

  it('opens an empty recap when nothing concerned anybody', async () => {
    const { store, journal } = page();
    await play(journal, [{ type: 'turnStarted', seat: ME, round: 2 }], recording.start, () => {});
    expect(store.recap).toEqual([]);
  });
});
