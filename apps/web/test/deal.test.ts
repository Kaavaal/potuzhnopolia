// What is said of a deal, and at which pace it is played.
import { evolve, type GameEvent, type GameState, type SeatId, type Trade } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayback, Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import { inFull, money } from '../src/i18n/money.js';
import { journal, journalLine } from '../src/listen/journal.js';
import { toastFor, toasts } from '../src/listen/toasts.js';
import { ATB, BOT, deal, FOXTROT, FRIEND, ME, plain, ROZETKA, side, TECH, table } from './helpers/trades.js';

describe('what is said of a deal', () => {
  const state = table({ ...TECH, [ATB]: FRIEND });
  const sells = deal(side([], 9_700_000), side([ROZETKA]));
  const accepted = (trade: Trade): GameEvent => ({ type: 'tradeAccepted', trade });
  const toast = (event: GameEvent, me: SeatId | null) => {
    const one = toastFor(event, evolve({ ...state, trade: null }, event), me, money);
    return one && [one.title, one.note ?? ''].map(plain);
  };

  it('on a toast: to each of the two, to the others and to a viewer', () => {
    expect(toast(accepted(sells), ME)).toEqual(['Бублик: по руках!', 'Ви зібрали «Техніка». Потужно!']);
    expect(toast(accepted(sells), BOT)).toEqual(['Магнат: по руках!', 'Магнат збирає «Техніка»']);
    expect(toast(accepted(sells), null)).toEqual(['Магнат і Бублик помінялися', 'Магнат збирає «Техніка»']);
    const small = deal(side([FOXTROT]), side([], 600_000));
    expect(toast(accepted(small), ME)).toEqual(['Бублик: по руках!', 'Ви отримуєте 600 тис ₴']);
    expect(toast(accepted(deal(side([FOXTROT]), side())), ME)).toEqual(['Бублик: по руках!', 'Ви віддаєте Фокстрот']);
    expect(toast({ type: 'tradeDeclined', trade: sells }, ME)).toEqual([
      'Бублик відмовляється',
      'Нова пропозиція в наступному колі',
    ]);
    expect(toast({ type: 'tradeDeclined', trade: sells }, BOT)).toEqual(['Ви відмовляєтеся від обміну', '']);
    expect(toast({ type: 'tradeProposed', trade: sells }, BOT)).toBeNull();
    expect(toast({ type: 'tradeProposed', trade: sells }, FRIEND)).toEqual([
      'Магнат пропонує Бублику обмін',
      '9,7 млн ₴ за Rozetka',
    ]);
  });

  it('in the journal, with sums in full', () => {
    const line = (event: GameEvent, me: SeatId | null) => plain(journalLine(event, state, me) ?? '');
    expect(line({ type: 'tradeProposed', trade: sells }, ME)).toBe(
      'Ви пропонуєте Бублику обмін: 9 700 000 ₴ за Rozetka',
    );
    expect(line(accepted(sells), ME)).toBe('Обмін: ви отримуєте Rozetka, Бублик отримує 9 700 000 ₴');
    expect(line({ type: 'tradeDeclined', trade: sells }, null)).toBe('Бублик відмовляється від обміну');
  });
});

describe('a deal as it is played', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  async function played(
    from: SeatId,
    to: SeatId,
    speed: number,
    type: 'tradeAccepted' | 'tradeDeclined',
    wait = false,
  ) {
    const trade: Trade = { from, to, give: side([], 600_000), take: side([ROZETKA]) };
    const owned = table({ ...TECH, [ROZETKA]: to }, [], { turn: from });
    const state = {
      ...owned,
      seats: owned.seats.map((seat) =>
        seat.id === FRIEND ? { ...seat, kind: 'bot' as const, bot: 'bold' as const } : seat,
      ),
      trade,
    };
    const store = new Store();
    store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state, recent: [] });
    const pace = new Pace();
    const seen: string[] = [];
    const list = [toasts(store, pace), journal(store, pace)];
    const hear = {
      name: 'watch',
      hear: () => void seen.push(pace.hurried ? 'hurried' : plain(store.toast?.title ?? '')),
    };
    const playback = createPlayback(
      store,
      [...list, hear],
      pace,
      () => {},
      () => false,
    );
    playback.choose(speed, wait);
    const next: GameEvent[] = [{ type, trade }];
    store.receive({ type: 'events', from: 0, version: 1, events: next });
    playback.update();
    await vi.runAllTimersAsync();
    return { store, seen };
  }

  it.each([0, 1, 2, 3])('with the person in it, is seen at speed %i', async (speed) => {
    expect((await played(BOT, ME, speed, 'tradeAccepted')).seen).toEqual(['Бублик: по руках!']);
    expect((await played(ME, BOT, speed, 'tradeAccepted')).seen).toEqual(['Бублик: по руках!']);
    expect((await played(ME, BOT, speed, 'tradeDeclined')).seen).toEqual(['Бублик відмовляється']);
  });

  it('between bots keeps the pace of the bots: hurried past at «Миттєво»', async () => {
    expect((await played(BOT, 3, 1, 'tradeAccepted')).seen).toEqual(['Бублик і Калач помінялися']);
    expect((await played(BOT, 3, 3, 'tradeAccepted')).seen).toEqual(['hurried']);
  });

  it('with «Чекати на мене» stays on the screen until the person goes on', async () => {
    const { store } = await played(BOT, ME, 1, 'tradeAccepted', true);
    expect(plain(store.toast?.title ?? '')).toBe('Бублик: по руках!');
  });

  it('says the whole deal to a screen reader, and the recap tells of it', async () => {
    const { store } = await played(BOT, ME, 1, 'tradeAccepted');
    expect(plain(store.heard)).toBe('Бублик: по руках! Обмін: Бублик отримує Rozetka, ви отримуєте 600 000 ₴');
    const after = store.shown as GameState;
    // A deal that was hurried past is said in the recap.
    const hurried = new Pace();
    hurried.hurry();
    const lines = journal(store, hurried);
    lines.hear(
      { type: 'tradeAccepted', trade: { from: BOT, to: ME, give: side([], 600_000), take: side([ROZETKA]) } },
      after,
      after,
    );
    lines.hear({ type: 'turnStarted', seat: ME, round: 11 }, after, after);
    expect(store.recap?.map(({ text, sum }) => [text, sum])).toEqual([['Бублик і ви обмінялися', 600_000]]);
    expect(store.heard).toContain(inFull(600_000));
  });
});
