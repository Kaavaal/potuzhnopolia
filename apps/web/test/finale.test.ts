// What the result tells of a game: the book of its events, the facts and the line of a bot that has won.
import { BOARD, CARDS, type Card, evolve, type GameEvent, type GameState, type SeatId, standings } from '@game/rules';
import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/finale/facts.js';
import { winnersLine } from '../src/finale/line.js';
import { Store } from '../src/game/store.svelte.js';
import { money } from '../src/i18n/money.js';
import { uk } from '../src/i18n/uk.js';
import { book } from '../src/listen/book.js';
import { PIECE_TALK, TALK } from '../src/talk/talk.js';
import { game } from './helpers/game.js';
import { recording } from './helpers/room.js';

const EVENTS = recording.batches.flatMap(({ events }) => events);
const END = recording.end;
const ME = recording.yourSeat as SeatId;
const at = (version: number) => EVENTS.slice(0, version).reduce(evolve, recording.start);

describe('the book', () => {
  // A page that got a snapshot at each of the versions and heard the events after it, up to the next one.
  function kept(snapshots: [version: number, heard: number][]) {
    const store = new Store();
    const subscriber = book(store);
    for (const [version, heard] of snapshots) {
      const recent = EVENTS.slice(Math.max(0, version - 40), version);
      store.version = version;
      subscriber.snapshot?.(at(version), recent);
      let state = at(version);
      for (const event of EVENTS.slice(version, version + heard)) {
        const after = evolve(state, event);
        subscriber.hear(event, state, after);
        state = after;
      }
    }
    return store.book;
  }
  const ALL = EVENTS.length;

  it('has the whole game of a page that saw it from the start', () => {
    expect(kept([[0, ALL]])).toEqual(EVENTS);
  });
  it('is shut until the end', () => {
    expect(kept([[0, ALL - 1]])).toBeNull();
  });
  it('has the beginning that came with the first state', () => {
    expect(kept([[30, ALL - 30]])).toEqual(EVENTS);
  });
  it('is not kept by a page opened in the middle or after the end', () => {
    expect(kept([[41, ALL - 41]])).toBeNull();
    expect(kept([[ALL, 0]])).toBeNull();
  });
  it('lives through a state in the middle when its last events reach what is known, each event once', () => {
    expect(
      kept([
        [0, 100],
        [140, ALL - 140],
      ]),
    ).toEqual(EVENTS);
    expect(
      kept([
        [0, 100],
        [90, ALL - 90],
      ]),
    ).toEqual(EVENTS);
  });
  it('is lost for good with a part that was missed', () => {
    expect(
      kept([
        [0, 100],
        [141, 10],
        [151, ALL - 151],
      ]),
    ).toBeNull();
  });
});

describe('the facts', () => {
  const t = uk.result.facts;
  const titles = (list: { title: string }[]) => list.map(({ title }) => title);
  const sumsOf = (list: GameEvent[]) => list.map((event) => ('amount' in event ? event.amount : 0));
  const most = (list: GameEvent[]) => money(Math.max(...sumsOf(list)));

  it('agree with the events of a whole game', () => {
    const [richest, rent, worst, best] = factsOf(END, EVENTS, ME, ME);
    expect(titles([richest, rent, worst, best] as { title: string }[])).toEqual([t.richest, t.rent, t.worst, t.best]);
    const rents = EVENTS.filter(({ type }) => type === 'rentPaid');
    expect(rent?.value).toContain(most(rents));
    const paid = ['rentPaid', 'taxPaid', 'finePaid', 'cardPaid'];
    expect(worst?.value).toBe(`−${most(EVENTS.filter((e) => paid.includes(e.type) && 'seat' in e && e.seat === ME))}`);
    const got = EVENTS.filter(
      (e) => (e.type === 'rentPaid' && e.to === ME) || (e.type === 'cardCollected' && e.seat === ME),
    );
    expect(best?.value).toBe(`+${most(got)}`);
    const values = Object.entries(END.deeds).map(
      ([i, { floors }]) => (BOARD[Number(i)]?.price ?? 0) + floors * (BOARD[Number(i)]?.floorCost ?? 0),
    );
    expect(richest?.value).toContain(money(Math.max(...values)));
  });

  it('are only what the last state proves, when a part was missed', () => {
    expect(titles(factsOf(END, null, ME, ME))).toEqual([t.richest]);
    expect(factsOf({ ...END, deeds: {} }, null, ME, ME)).toEqual([]);
  });

  it('name everybody where there is no «ви»', () => {
    const events: GameEvent[] = [{ type: 'rentPaid', seat: ME, to: 0, space: 24, amount: 5_000_000 }];
    expect(factsOf(END, events, ME, ME)[1]?.note).toBe('платите ви');
    expect(factsOf(END, events, ME, null)[1]?.note).toContain(END.seats[ME]?.name);
  });

  it('say the pound when nothing was ever paid, and the way when there are fewer than four', () => {
    const events: GameEvent[] = [
      { type: 'moved', seat: ME, from: 38, to: 3 },
      { type: 'sentToJail', seat: ME },
      { type: 'moved', seat: 0, from: 0, to: 7 },
    ];
    const facts = factsOf({ ...END, deeds: {} }, events, ME, ME);
    expect(titles(facts)).toEqual([t.worst, t.yourWay]);
    expect(facts[0]?.value).toBe(t.towed);
    expect(facts[1]?.value).toBe(t.steps(5));
  });

  it('do not call a debt of a bankrupt that paid nothing the worst moment', () => {
    const events: GameEvent[] = [{ type: 'rentPaid', seat: ME, to: 0, space: 24, amount: 0 }];
    expect(titles(factsOf({ ...END, deeds: {} }, events, ME, ME))).not.toContain(t.worst);
  });

  it('name a card by its first sentence, in quotes and with no «ви» in it', () => {
    const noteOf = (card: Card['id']) =>
      factsOf(END, [{ type: 'cardPaid', seat: ME, card, amount: 1 }], ME, null).find(({ title }) => title === t.worst)
        ?.note;
    expect(noteOf('cat-vase')).toBe('«Кіт скинув вазу»');
    for (const { id } of CARDS) expect(noteOf(id)).not.toMatch(/(?<!\p{L})(ви|вам|вас|ваш\p{L}*)(?!\p{L})/iu);
  });

  it.each([3, 8, 12, 21])('are four different ones in a whole game, seed %s', (seed) => {
    const { events, state } = game(seed);
    for (const seat of [0, 1, 2, 3] as const) {
      const facts = factsOf(state, events, seat, 0);
      expect(facts).toHaveLength(4);
      expect(new Set(titles(facts)).size).toBe(4);
    }
  });
});

describe('the line of the winner', () => {
  const won = (winner: SeatId, cash = 1_230_000): GameState => ({
    ...END,
    seats: END.seats.map((seat) => ({ ...seat, cash })),
    result: { reason: 'round_limit', winner, standings: [] },
  });

  it('is one of the bot’s own or of its piece, the same each time', () => {
    for (const { id, bot, piece } of END.seats) {
      if (!bot) continue;
      const own = [...TALK[bot].win, ...(PIECE_TALK[piece].win ?? [])];
      const lines = Array.from({ length: 12 }, (_, k) => winnersLine(won(id, k * 10_000)));
      for (const line of lines) expect(own).toContain(line);
      expect(new Set(lines).size).toBeGreaterThan(1);
      expect(winnersLine(won(id))).toBe(winnersLine(won(id)));
    }
  });

  it('is not there for a person, nor before the end', () => {
    expect(winnersLine(won(ME))).toBeNull();
    expect(winnersLine(recording.start)).toBeNull();
  });

  it('is not there in a draw, though the rules name a bot', () => {
    const ended = (cash: number[]): GameState => {
      const state = { ...END, deeds: {}, seats: END.seats.map((seat, i) => ({ ...seat, cash: cash[i] ?? 0 })) };
      return { ...state, result: { reason: 'round_limit', winner: 0, standings: standings(state) } };
    };
    expect(winnersLine(ended([3_000_000, 3_000_000, 1_000_000, 2_000_000]))).toBeNull();
    expect(winnersLine(ended([3_000_000, 2_990_000, 1_000_000, 2_000_000]))).not.toBeNull();
  });
});
