// Payment, liquidation, bankruptcy and the finish (rules.md section 6).
import { type Run, seatOf } from './evolve.js';
import { deedsOf, floorCostOf, floorsAt, priceOf, standings } from './queries.js';
import type { GameEvent, GameResult, SeatId, Standing } from './types.js';

export function pay(
  run: Run,
  seat: SeatId,
  amount: number,
  paidEvent: (paid: number) => GameEvent,
  creditor: SeatId | null,
) {
  while (seatOf(run.state, seat).cash < amount && sellOne(run, seat));
  const paid = Math.min(seatOf(run.state, seat).cash, amount);
  run.emit(paidEvent(paid));
  if (paid === amount) return;
  const place = run.state.seats.filter((other) => !other.bankrupt).length as Standing['place'];
  run.emit({ type: 'wentBankrupt', seat, creditor, place });
  if (place === 2) finish(run, 'last_standing');
}

// One step of a forced sale, at half the cost; false when nothing is left. Floors go first, from the most built street
// (tie: the higher index), so a district stays even; then deeds, the cheapest first (tie: the lower index).
function sellOne(run: Run, seat: SeatId) {
  const owned = deedsOf(run.state, seat);
  const floors = (space: number) => floorsAt(run.state, space);
  const [built] = owned.filter((space) => floors(space) > 0).sort((a, b) => floors(b) - floors(a) || b - a);
  if (built !== undefined) {
    run.emit({ type: 'floorSold', seat, space: built, amount: floorCostOf(built) / 2 });
    return true;
  }
  const [cheapest] = owned.sort((a, b) => priceOf(a) - priceOf(b) || a - b);
  if (cheapest === undefined) return false;
  run.emit({ type: 'deedSold', seat, space: cheapest, amount: priceOf(cheapest) / 2 });
  return true;
}

export function finish(run: Run, reason: GameResult['reason']) {
  const table = standings(run.state);
  const winner = (table[0] as Standing).seat;
  run.emit({ type: 'gameFinished', reason, winner, standings: table });
}
