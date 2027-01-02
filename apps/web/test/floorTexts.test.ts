// What the page says of a floor built or sold (design-spec.md sections 9 and 10). The district is the second one:
// Aroma Kava (6), the croissants (8), Puzata (9).
import { BOARD, evolve, type GameEvent, type GameState, type SeatId } from '@game/rules';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../src/game/playback.js';
import { Store } from '../src/game/store.svelte.js';
import type { Subscriber } from '../src/game/subscribers.js';
import { inFull, money } from '../src/i18n/money.js';
import { journal, journalLine } from '../src/listen/journal.js';
import { toasts } from '../src/listen/toasts.js';
import { district as state } from './helpers/district.js';
import { recording } from './helpers/room.js';

const ME = recording.yourSeat;
const BOT: SeatId = 3;
const COST = BOARD[6]?.floorCost as number;
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('the texts of a floor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function page(shown: GameState) {
    const store = new Store();
    store.receive({ type: 'snapshot', yourSeat: ME, host: ME, version: 0, state: shown, recent: [] });
    const pace = new Pace();
    return { store, toasts: toasts(store, pace), journal: journal(store, pace) };
  }

  async function play(subscriber: Subscriber, list: GameEvent[], from: GameState, seen = () => {}) {
    let shown = from;
    for (const event of list) {
      const after = evolve(shown, event);
      const busy = subscriber.hear(event, shown, after);
      seen();
      await vi.runAllTimersAsync();
      await busy;
      shown = after;
    }
    return shown;
  }

  const built = (seat: SeatId, space: number): GameEvent => ({ type: 'floorBuilt', seat, space, cost: COST });

  it('tell the floor and the new rent, of a bot with its name, the sums of the live region in full', async () => {
    const said: unknown[] = [];
    for (const [owner, floors] of [
      [ME, [0, 0, 0]],
      [BOT, [1, 1, 1]],
    ] as const) {
      const start = state([...floors], { owner });
      const { store, toasts } = page(start);
      await play(toasts, [built(owner, 6)], start, () => said.push(store.toast, plain(store.heard)));
    }
    const rent = (floor: number) => BOARD[6]?.rent?.[floor] as number;
    expect(said[0]).toMatchObject({ at: 'board' });
    expect(said[0]).not.toHaveProperty('note');
    expect(plain((said[0] as { title: string }).title)).toBe(
      plain(`Aroma Kava: 1 поверх, оренда тепер ${money(rent(1))}`),
    );
    expect(said[1]).toBe(plain(`Aroma Kava: 1 поверх, оренда тепер ${inFull(rent(1))}`));
    expect(said[2]).toMatchObject({ note: 'Калач', seat: BOT });
    expect(said[3]).toBe(plain(`Aroma Kava: 2 поверхи, оренда тепер ${inFull(rent(2))}. Калач`));
  });

  it('tell the screen reader how many places the bar has', async () => {
    const start = { ...state(), phase: 'roll' as const };
    const { store, toasts } = page(start);
    await play(toasts, [{ type: 'buildStarted', seat: ME }], start);
    expect(store.heard).toBe('Можна добудувати: 3 місця');
    expect(store.toast).toBeNull();
  });

  it('say once that the district is the person’s, when the last place is bought', async () => {
    const start = state();
    delete start.deeds[9];
    const { store, toasts } = page(start);
    const notes: (string | undefined)[] = [];
    await play(toasts, [{ type: 'deedBought', seat: ME, space: 9, price: 1_000_000 }], start, () =>
      notes.push(store.toast?.note),
    );
    expect(notes).toEqual(['Район «Кава і їжа» ваш! Оренда подвоюється, можна добудовувати.']);
  });

  it('give the journal a line for a floor built and sold, the same after a reload', () => {
    const line = (event: GameEvent) => plain(journalLine(event, state([1, 0, 0]), ME) ?? '');
    expect(line(built(ME, 6))).toBe(`Ви добудовуєте поверх за ${plain(inFull(COST))}: Aroma Kava`);
    expect(line({ type: 'floorSold', seat: BOT, space: 8, amount: COST / 2 })).toBe(
      `Калач продає банку поверх за ${plain(inFull(COST / 2))}: Львівські круасани`,
    );
  });

  it('give the recap one row a place, with the floors that stand there', async () => {
    const start = state([0, 0, 0], { owner: BOT });
    const { store, journal } = page(start);
    const list: GameEvent[] = [6, 8, 9, 6].map((space) => built(BOT, space));
    await play(journal, [...list, { type: 'turnStarted', seat: ME, round: 2 }], start);
    expect(store.recap?.map((row) => row.text)).toEqual([
      'Калач добудовує Aroma Kava: 2 поверхи',
      'Калач добудовує Львівські круасани: 1 поверх',
      'Калач добудовує Пузату Хату: 1 поверх',
    ]);
  });

  it('list in the window of a sale each floor, the highest first, before the places', async () => {
    const start = state([2, 2, 2], { cash: 0 });
    const { store, toasts } = page(start);
    const sold: GameEvent[] = [9, 8, 6, 9, 8, 6].map((space) => ({
      type: 'floorSold',
      seat: ME,
      space,
      amount: COST / 2,
    }));
    await play(
      toasts,
      [
        ...sold,
        { type: 'deedSold', seat: ME, space: 6, amount: 500_000 },
        { type: 'taxPaid', seat: ME, space: 38, amount: 1_000_000 },
        { type: 'turnStarted', seat: BOT, round: 1 },
      ],
      start,
    );
    expect(store.sale?.rows.map((row) => [row.space, row.floor])).toEqual([
      [9, 2],
      [8, 2],
      [6, 2],
      [9, 1],
      [8, 1],
      [6, 1],
      [6, undefined],
    ]);
  });
});
