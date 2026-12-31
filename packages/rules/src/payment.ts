// Payment, liquidation, bankruptcy and the finish (rules.md section 6).
import { type Run, seatOf } from './evolve.js';
import { deedsOf, priceOf, standings } from './queries.js';
import type { GameEvent, GameResult, SeatId, Standing } from './types.js';

export function pay(
  run: Run,
  seat: SeatId,
  amount: number,
  paidEvent: (paid: number) => GameEvent,
  creditor: SeatId | null,
) {
  // The cheapest deed first, on a tie the lower index. Floors are sold before deeds from slice 3.
  while (seatOf(run.state, seat).cash < amount) {
    const [space] = deedsOf(run.state, seat).sort((a, b) => priceOf(a) - priceOf(b) || a - b);
    if (space === undefined) break;
    run.emit({ type: 'deedSold', seat, space, amount: priceOf(space) / 2 });
  }
  const paid = Math.min(seatOf(run.state, seat).cash, amount);
  run.emit(paidEvent(paid));
  if (paid === amount) return;
  const place = run.state.seats.filter((other) => !other.bankrupt).length as Standing['place'];
  run.emit({ type: 'wentBankrupt', seat, creditor, place });
  if (place === 2) finish(run, 'last_standing');
}

export function finish(run: Run, reason: GameResult['reason']) {
  const table = standings(run.state);
  const winner = (table[0] as Standing).seat;
  run.emit({ type: 'gameFinished', reason, winner, standings: table });
}
