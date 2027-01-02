// Every state of the gathering table and of a game with friends (design-spec.md section 18) as the room could send it,
// with the longest names the protocol takes and the largest sums.
import type { GatheringSeat, ServerMessage, TableSeat } from '@game/protocol';
import type { GameEvent, GameState, SeatId } from '@game/rules';
import { MOCKUP } from '../test/fixtures/mockup.js';
import { recording } from '../test/helpers/room.js';

export const NAMES = ['W'.repeat(12), 'Щ'.repeat(12), '🍉'.repeat(12), 'Жовтокрилець'] as const;
const PIECES = ['varenyk', 'melon', 'mug', 'corn'] as const;

// `offline`: the seats whose page is closed.
export function gathering(yourSeat: SeatId | null, people: number, offline: number[] = []): ServerMessage {
  const seats = NAMES.map((name, seat): GatheringSeat | null =>
    seat < people ? { name, piece: PIECES[seat] as GatheringSeat['piece'], online: !offline.includes(seat) } : null,
  );
  return { type: 'gathering', yourSeat, host: 0, mode: 'short', seats };
}

export const TABLES: Record<string, ServerMessage> = {
  'host-alone': gathering(0, 1),
  'host-full': gathering(0, 4, [2]),
  guest: gathering(null, 2),
  seated: gathering(2, 3, [0]),
  full: gathering(null, 4),
};

// Seats 0 and 1 are people, the one of this browser is 0. Round 7 of the mock-up.
export function game(change: Partial<GameState> = {}, seat: Partial<GameState['seats'][number]> = {}): GameState {
  const seats = recording.start.seats.map((each, i) => ({
    ...each,
    kind: i < 2 ? ('human' as const) : ('bot' as const),
    bot: i < 2 ? null : ('steady' as const),
    name: NAMES[i] as string,
    piece: PIECES[i] as GatheringSeat['piece'],
    position: i === 0 ? 39 : (MOCKUP.seats[i]?.position ?? 0),
    cash: 112_340_000 - i * 1_110_000,
    ...(i === 0 && seat),
  }));
  const { 39: _, ...deeds } = MOCKUP.deeds;
  return { ...recording.start, mode: 'short', round: 7, turn: 0, phase: 'roll', deeds, seats, ...change };
}

export const snapshot = (state: GameState, yourSeat: SeatId | null = 0, version = 1): ServerMessage => ({
  type: 'snapshot',
  yourSeat,
  host: 0,
  version,
  state,
  recent: [],
});
export const events = (from: number, ...list: GameEvent[]): ServerMessage => ({
  type: 'events',
  from,
  version: from + list.length,
  events: list,
});
const HERE: TableSeat = { online: true, away: false };
export const AWAY: TableSeat = { online: true, away: true };
export const LOST: TableSeat = { online: false, away: false };
export const table = (
  deadline: [SeatId, number] | null,
  { 0: me = HERE, 1: friend = HERE }: { 0?: TableSeat; 1?: TableSeat } = {},
): ServerMessage => ({
  type: 'table',
  seats: [me, friend, HERE, HERE],
  deadline: deadline && { seat: deadline[0], leftMs: deadline[1] * 1000 },
});

export interface Moment {
  say: ServerMessage[];
  // What has to be on the screen.
  text: RegExp;
}
const friendsTurn = game({ turn: 1 });
const lot = { space: 39, price: 3_600_000, leader: 2 as const, seat: 0 as const, in: [0, 1, 2] as SeatId[] };

export const MOMENTS: Record<string, Moment> = {
  'friends-turn': { say: [snapshot(friendsTurn), table([1, 69])], text: /Ходить Щ+\s*· 1:09/ },
  'friend-lost': { say: [snapshot(friendsTurn), table([1, 32], { 1: LOST })], text: /0:32/ },
  'friend-offline': { say: [snapshot(game()), table(null, { 1: LOST })], text: /не на зв’язку/ },
  'friend-away': { say: [snapshot(game()), table(null, { 1: AWAY })], text: /грає бот/ },
  'friend-leaves': {
    say: [snapshot(game()), table([0, 45]), table([0, 44], { 1: AWAY })],
    text: /далі грає бот, доки гравець не повернеться/,
  },
  'own-turn': { say: [snapshot(game()), table([0, 45])], text: /Кинути кубики\s*0:45/ },
  'last-seconds': { say: [snapshot(game()), table([0, 9])], text: /Кинути кубики\s*0:09/ },
  pound: {
    say: [snapshot(game({}, { inJail: true, position: 10 })), table([0, 45])],
    text: /Сплатити.+і кинути\s*0:45/,
  },
  'pound-poor': {
    say: [snapshot(game({}, { inJail: true, position: 10, cash: 100_000 })), table([0, 45])],
    text: /Щоб кинути зараз.+0:45/s,
  },
  card: {
    say: [
      snapshot(game()),
      events(
        1,
        { type: 'cardDrawn', seat: 0, space: 7, card: 'to-post' },
        { type: 'moved', seat: 0, from: 7, to: 39 },
        { type: 'purchaseOffered', seat: 0, space: 39, price: 4_000_000 },
      ),
      table([0, 45]),
    ],
    text: /Ваш хід · 0:45/,
  },
  purchase: { say: [snapshot(game({ phase: 'buy' })), table([0, 45])], text: /Купити.+· 0:45/ },
  'auction-own': {
    say: [snapshot(game({ phase: 'auction', turn: 2, auction: lot })), table([0, 20])],
    text: /Підняти до.+0:20/,
  },
  'auction-friend': {
    say: [snapshot(game({ phase: 'auction', turn: 2, auction: { ...lot, seat: 1 } })), table([1, 14])],
    text: /думає, 0:14/,
  },
  away: { say: [snapshot(friendsTurn), table(null, { 0: AWAY })], text: /Поки вас не було, за вас грав бот\./ },
  'bankrupt-watches': {
    say: [snapshot(game({ turn: 1, deeds: {} }, { bankrupt: true, cash: 0 })), table(null)],
    text: /Ходить Щ+/,
  },
  viewer: { say: [snapshot(friendsTurn, null), table([1, 32])], text: /Ви тут глядач\./ },
};
