import { startAuction } from './auction.js';
import { CARDS, SALARY } from './board.js';
import { type Run, seatOf } from './evolve.js';
import { pay } from './payment.js';
import { deedsOf, rentFor, spaceAt } from './queries.js';
import type { Card, CardId, SeatId } from './types.js';

// Forward to a space. A target that is not above the start of the move means Start was reached or passed.
export function advance(run: Run, seat: SeatId, to: number) {
  const from = seatOf(run.state, seat).position;
  run.emit({ type: 'moved', seat, from, to });
  if (to <= from) run.emit({ type: 'salaryPaid', seat, amount: SALARY });
}

// The effect of the space the seat has reached. `card` is what a card space deals.
export function land(run: Run, seat: SeatId, diceSum: number, card: CardId) {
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
  } else if (type === 'cashback' || type === 'notice') {
    draw(run, seat, diceSum, card);
  }
}

function draw(run: Run, seat: SeatId, diceSum: number, id: CardId) {
  const card = CARDS.find((one) => one.id === id) as Card;
  run.emit({ type: 'cardDrawn', seat, space: seatOf(run.state, seat).position, card: id });
  const payBank = (amount: number) =>
    pay(run, seat, amount, (paid) => ({ type: 'cardPaid', seat, card: id, amount: paid }), null);
  switch (card.effect) {
    case 'collect':
      run.emit({ type: 'cardCollected', seat, card: id, amount: card.amount });
      break;
    case 'pay':
      payBank(card.amount);
      break;
    case 'payPerFloor': {
      const floors = deedsOf(run.state, seat).reduce((sum, space) => sum + (run.state.deeds[space]?.floors ?? 0), 0);
      if (floors > 0) payBank(card.amount * floors);
      break;
    }
    case 'moveTo':
      advance(run, seat, card.space);
      // No card moves a piece to a card space, so there is never a second card.
      land(run, seat, diceSum, id);
      break;
    case 'jail':
      run.emit({ type: 'sentToJail', seat });
  }
}
