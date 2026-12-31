import { startAuction } from './auction.js';
import { type Run, seatOf } from './evolve.js';
import { pay } from './payment.js';
import { rentFor, spaceAt } from './queries.js';
import type { SeatId } from './types.js';

// The effect of the space the seat has reached. Card spaces act from slice 4.
export function land(run: Run, seat: SeatId, diceSum: number) {
  const space = seatOf(run.state, seat).position;
  const { type, price, fee } = spaceAt(space);
  if (price !== undefined) {
    const owner = run.state.deeds[space]?.owner;
    if (owner === undefined) {
      const offer = seatOf(run.state, seat).cash >= price ? 'purchaseOffered' : 'cannotAfford';
      run.emit({ type: offer, seat, space, price });
      if (offer === 'cannotAfford') startAuction(run, space);
    } else if (owner !== seat) {
      const rent = rentFor(run.state, space, diceSum);
      pay(run, seat, rent, (amount) => ({ type: 'rentPaid', seat, to: owner, space, amount }), owner);
    }
  } else if (type === 'tax' && fee) {
    pay(run, seat, fee, (amount) => ({ type: 'taxPaid', seat, space, amount }), null);
  } else if (type === 'gojail') {
    run.emit({ type: 'sentToJail', seat });
  }
}
