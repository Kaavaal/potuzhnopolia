// What the auction window says (design-spec.md section 8). The sums and who is asked are the engine's.
import { type GameState, GROUPS, rentFor, type SeatId, type Space } from '@game/rules';
import type { Bids } from '../game/view.js';
import { bare, money } from '../i18n/money.js';
import { who } from '../i18n/names.js';
import { uk } from '../i18n/uk.js';

type Auction = NonNullable<GameState['auction']>;

// The seats in the order they are asked: the one in turn is the last.
export const biddingOrder = ({ seats, turn }: GameState) => [...seats.slice(turn + 1), ...seats.slice(0, turn + 1)];

// One state in words for each seat. `left`: the seconds a person has, when somebody else waits for them.
export function bidderState(
  shown: GameState,
  bids: Bids,
  seat: SeatId,
  yourSeat: SeatId | null,
  left = '',
  sum = bare,
): string {
  const { price, leader, seat: asked, in: still } = shown.auction as Auction;
  const last = bids[seat];
  if (shown.seats[seat]?.bankrupt) return uk.auction.bankrupt;
  if (!still.includes(seat)) return last === 'cash' ? uk.auction.short : uk.auction.passed;
  if (seat === leader) return uk.auction.hasBid(sum(price));
  if (seat === asked)
    return [seat === yourSeat ? uk.auction.yourMove : uk.auction.thinks, left].filter(Boolean).join(', ');
  return typeof last === 'number' ? uk.auction.hasBid(sum(last)) : uk.auction.waits;
}

// Why there is an auction: the seat in turn did not want the place, or has less than the bank asks.
export function opening(shown: GameState, { price = 0 }: Space, yourSeat: SeatId | null, sum = money): string {
  const seat = shown.seats[shown.turn] as GameState['seats'][number];
  const by = who(seat, yourSeat);
  const missing = price - seat.cash;
  if (missing > 0) return uk.toast.cannotAffordNote(by, sum(missing));
  return [uk.toast.declined(by), uk.toast.declinedNote(by)].join('. ');
}

// The rent of the place when its whole group is `seat`'s; for a connection place of one point of the dice.
export function rentOfWhole(shown: GameState, space: number, seat: SeatId): number {
  const group = GROUPS.find(({ spaces }) => spaces.includes(space))?.spaces ?? [];
  const deeds = Object.fromEntries(group.map((i) => [i, { owner: seat, floors: 0 }]));
  return rentFor({ ...shown, deeds }, space, 1);
}
