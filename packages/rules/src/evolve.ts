import { JAIL_SPACE } from './board.js';
import type { Auction, GameEvent, GameState, Seat, SeatId, Step } from './types.js';

export const seatOf = (state: GameState, id: SeatId) => state.seats[id] as Seat;
// Only while the phase is `auction`.
export const auctionOf = (state: GameState) => state.auction as Auction;

const withSeat = (state: GameState, id: SeatId, patch: Partial<Seat>): GameState => ({
  ...state,
  seats: state.seats.map((seat) => (seat.id === id ? { ...seat, ...patch } : seat)),
});
const addCash = (state: GameState, id: SeatId, amount: number) =>
  withSeat(state, id, { cash: seatOf(state, id).cash + amount });

// The only place that changes state (rules.md section 3). A slice adds the events it starts to emit.
export function evolve(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case 'rolled':
      return { ...state, dice: event.dice };
    case 'moved':
      return withSeat(state, event.seat, { position: event.to });
    case 'salaryPaid':
      return addCash(state, event.seat, event.amount);
    case 'purchaseOffered':
      return { ...state, phase: 'buy' };
    case 'cannotAfford':
    case 'purchaseDeclined':
    case 'cardDrawn':
      return state;
    case 'deedBought':
      return {
        ...addCash(state, event.seat, -event.price),
        deeds: { ...state.deeds, [event.space]: { owner: event.seat, floors: 0 } },
      };
    case 'auctionStarted': {
      const auction = { space: event.space, price: 0, leader: null, seat: event.in[0] as SeatId, in: event.in };
      return { ...state, phase: 'auction', auction };
    }
    case 'bidAsked':
      return { ...state, auction: { ...auctionOf(state), seat: event.seat } };
    case 'bidPlaced':
      return { ...state, auction: { ...auctionOf(state), price: event.amount, leader: event.seat } };
    case 'bidPassed': {
      const auction = auctionOf(state);
      return { ...state, auction: { ...auction, in: auction.in.filter((id) => id !== event.seat) } };
    }
    case 'auctionWon':
      return {
        ...addCash(state, event.seat, -event.amount),
        deeds: { ...state.deeds, [event.space]: { owner: event.seat, floors: 0 } },
        phase: 'roll',
        auction: null,
      };
    case 'auctionUnsold':
      return { ...state, phase: 'roll', auction: null };
    case 'rentPaid':
      return addCash(addCash(state, event.seat, -event.amount), event.to, event.amount);
    case 'taxPaid':
      return addCash(state, event.seat, -event.amount);
    case 'deedSold': {
      const { [event.space]: _, ...deeds } = state.deeds;
      return { ...addCash(state, event.seat, event.amount), deeds };
    }
    case 'cardCollected':
      return addCash(state, event.seat, event.amount);
    case 'cardPaid':
      return addCash(state, event.seat, -event.amount);
    case 'sentToJail':
      return withSeat(state, event.seat, { position: JAIL_SPACE, inJail: true });
    case 'finePaid':
      return withSeat(addCash(state, event.seat, -event.amount), event.seat, { inJail: false });
    case 'jailWaited':
      return withSeat(state, event.seat, { inJail: false });
    case 'wentBankrupt':
      return withSeat(state, event.seat, { bankrupt: true, place: event.place });
    case 'turnStarted':
      return { ...state, turn: event.seat, round: event.round, phase: 'roll' };
    case 'gameFinished': {
      const { reason, winner, standings } = event;
      return {
        ...state,
        status: 'finished',
        result: { reason, winner, standings },
        seats: state.seats.map((seat) => ({
          ...seat,
          place: standings.find((row) => row.seat === seat.id)?.place ?? seat.place,
        })),
      };
    }
    default:
      throw new Error(`not built yet: ${event.type}`);
  }
}

// The events of one action as they are decided: each is folded at once, so the next decision reads the new state.
export function startRun(state: GameState) {
  const run = {
    state,
    events: [] as GameEvent[],
    emit(event: GameEvent) {
      run.events.push(event);
      run.state = evolve(run.state, event);
    },
  };
  return run satisfies Step;
}
export type Run = ReturnType<typeof startRun>;
