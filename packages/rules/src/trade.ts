// Trade (rules.md section 14): whether a deal may be offered and what a bot says to it. Pure sums: nothing here
// changes a state, and whose turn it is to offer is for the caller to check.
import { BOT_RESERVE, ROUND_LIMIT, TRADE_CEILING, TRADE_MARGIN, TRADE_STEP } from './board.js';
import { seatOf } from './evolve.js';
import { deedsOf, groupOf, priceOf, spaceAt } from './queries.js';
import type { GameState, SeatId, Trade, TradeAnswer, TradeSide } from './types.js';

// A place in a position is worth its list price this many times, by how many places of its group are held.
const TRANSPORT_TIMES = [1, 1.3, 1.6, 2];
const CONNECTION_TIMES = [1, 1.3];

function timesOf(space: number, places: number[]) {
  const group = groupOf(space);
  const held = group.filter((i) => places.includes(i)).length;
  const { type } = spaceAt(space);
  if (type !== 'street') return (type === 'transport' ? TRANSPORT_TIMES : CONNECTION_TIMES)[held - 1] ?? 1;
  if (held === group.length) return 3;
  return held > 1 ? 1.25 : 1;
}

// What these places are worth to one seat. `fade` keeps that much of what a set adds to the list prices.
export const position = (places: number[], fade: number) =>
  places.reduce((sum, space) => sum + priceOf(space) * (1 + (timesOf(space, places) - 1) * fade), 0);

// 1 until the last quarter of the game, 0 in the last round.
const fadeOf = ({ mode, round }: GameState) =>
  Math.max(0, Math.min(1, (ROUND_LIMIT[mode] - round) / (ROUND_LIMIT[mode] / 4)));

// To whole steps of cash. The epsilon swallows the float error of a fade, `+ 0` turns -0 into 0.
const up = (sum: number) => Math.ceil(sum / TRADE_STEP - 1e-9) * TRADE_STEP + 0;
const down = (sum: number) => Math.floor(sum / TRADE_STEP + 1e-9) * TRADE_STEP + 0;

const listed = (places: number[]) => places.reduce((sum, space) => sum + priceOf(space), 0);

// The second limit of a bot: the most it adds in cash when it gives the places `out` and gets `got`.
const ceiling = (out: number[], got: number[], fade: number) =>
  down((1 + (TRADE_CEILING - 1) * fade) * listed(got) - listed(out));

// What the deal adds to the position of the seat that gives `out` and gets `got`.
function gain(state: GameState, seat: SeatId, out: number[], got: number[]) {
  const before = deedsOf(state, seat);
  const after = [...before.filter((space) => !out.includes(space)), ...got];
  return position(after, fadeOf(state)) - position(before, fadeOf(state));
}

// The net cash the answering seat must get; below zero: what it would pay.
function needOf(state: GameState, { from, to, give, take }: Trade) {
  const { cash, bot } = seatOf(state, to);
  const mine = gain(state, to, take.deeds, give.deeds);
  const theirs = gain(state, from, give.deeds, take.deeds);
  const fair = up(Math.max(TRADE_MARGIN - mine, (theirs - mine) / 2));
  // A person has no reserve.
  const most = Math.max(0, down(cash - (bot ? BOT_RESERVE[bot] : 0)));
  return Math.max(fair, -most, -ceiling(take.deeds, give.deeds, fadeOf(state))) + 0;
}

export function tradeAnswer(state: GameState, trade: Trade): TradeAnswer {
  const need = needOf(state, trade);
  const net = trade.give.cash - trade.take.cash;
  return { accept: net >= need, need, short: Math.max(0, need - net), spare: Math.max(0, net - need) };
}

// A property somebody holds; a street only while its whole district has no floor.
export function canTrade(state: GameState, space: number): boolean {
  if (!state.deeds[space]) return false;
  return spaceAt(space).type !== 'street' || groupOf(space).every((i) => !state.deeds[i]?.floors);
}

// Whether the deal itself passes section 14.
export function tradeAllowed(state: GameState, { from, to, give, take }: Trade): boolean {
  const deeds = [...give.deeds, ...take.deeds];
  const holds = (id: SeatId, { deeds, cash }: TradeSide) => {
    const seat = state.seats[id];
    return (
      seat?.bankrupt === false &&
      Number.isInteger(cash) &&
      cash >= 0 &&
      cash % TRADE_STEP === 0 &&
      cash <= seat.cash &&
      // A space sent as text would not count as named twice.
      deeds.every((space) => Number.isInteger(space) && state.deeds[space]?.owner === id && canTrade(state, space))
    );
  };
  return (
    from !== to && deeds.length > 0 && new Set(deeds).size === deeds.length && holds(from, give) && holds(to, take)
  );
}
