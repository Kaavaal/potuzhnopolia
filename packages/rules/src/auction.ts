// The auction (rules.md section 7): a chain of single decisions, without a clock.
import { auctionOf, type Run, seatOf } from './evolve.js';
import { nextBid } from './queries.js';
import type { SeatId } from './types.js';

// The seat after the one in turn is asked first, the one in turn last.
export function startAuction(run: Run, space: number) {
  const { turn, seats } = run.state;
  const order = [...seats.slice(turn + 1), ...seats.slice(0, turn + 1)];
  run.emit({ type: 'auctionStarted', space, in: order.filter((seat) => !seat.bankrupt).map((seat) => seat.id) });
  goOn(run, turn);
}

export function placeBid(run: Run, seat: SeatId) {
  run.emit({ type: 'bidPlaced', seat, space: auctionOf(run.state).space, amount: nextBid(run.state) });
  goOn(run, seat);
}

export function passBid(run: Run, seat: SeatId) {
  run.emit({ type: 'bidPassed', seat, space: auctionOf(run.state).space, reason: 'choice' });
  goOn(run, seat);
}

// Ends the auction or asks the next seat after `last`, passing those who cannot pay.
function goOn(run: Run, last: SeatId) {
  let previous = last;
  for (;;) {
    const { space, price, leader, in: left } = auctionOf(run.state);
    if (left.length === 0) {
      run.emit({ type: 'auctionUnsold', space });
      return;
    }
    if (left.length === 1 && leader !== null && left[0] === leader) {
      run.emit({ type: 'auctionWon', seat: leader, space, amount: price });
      return;
    }
    const seat = [1, 2, 3, 4].map((k) => ((previous + k) % 4) as SeatId).find((id) => left.includes(id)) as SeatId;
    if (seatOf(run.state, seat).cash >= nextBid(run.state)) {
      run.emit({ type: 'bidAsked', seat });
      return;
    }
    run.emit({ type: 'bidPassed', seat, space, reason: 'cash' });
    previous = seat;
  }
}
