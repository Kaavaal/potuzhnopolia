import { BOARD, GROUPS, JAIL_FINE } from './board.js';
import { seatOf } from './evolve.js';
import type { Action, GameState, SeatId, Space, Standing } from './types.js';

export const spaceAt = (i: number) => BOARD[i] as Space;

// The places of the group of a property: its district, the transport places or the connection places.
export const groupOf = (space: number) => GROUPS.find((group) => group.spaces.includes(space))?.spaces ?? [];

// The places a seat owns, ascending.
export const deedsOf = (state: GameState, seat: SeatId) =>
  Object.keys(state.deeds)
    .map(Number)
    .filter((space) => state.deeds[space]?.owner === seat)
    .sort((a, b) => a - b);

export const priceOf = (space: number) => spaceAt(space).price ?? 0;

export const actor = (state: GameState): SeatId => state.trade?.to ?? state.auction?.seat ?? state.turn;

export function legalActions(state: GameState, seat: SeatId): Action[] {
  if (state.status !== 'active' || seat !== actor(state)) return [];
  if (state.phase === 'roll') {
    const { inJail, cash } = seatOf(state, seat);
    if (!inJail) return [{ type: 'roll' }];
    return cash >= JAIL_FINE ? [{ type: 'payFine' }, { type: 'wait' }] : [{ type: 'wait' }];
  }
  if (state.phase === 'buy') return [{ type: 'buy' }, { type: 'decline' }];
  return [];
}

// Trade is slice 8: nobody may offer one yet.
export function canOffer(_state: GameState, _seat: SeatId): boolean {
  return false;
}

export function rentFor(state: GameState, space: number, diceSum: number): number {
  const owner = state.deeds[space]?.owner;
  if (owner === undefined) return 0;
  const { type, rent = [] } = spaceAt(space);
  const group = groupOf(space);
  const held = group.filter((i) => state.deeds[i]?.owner === owner).length;
  if (type === 'street') return (rent[0] ?? 0) * (held === group.length ? 2 : 1);
  const value = rent[held - 1] ?? 0;
  return type === 'connection' ? value * diceSum : value;
}

// Floors join the sum with slice 3, which is the first to build one.
export const netWorth = (state: GameState, seat: SeatId) =>
  deedsOf(state, seat).reduce((sum, space) => sum + priceOf(space), seatOf(state, seat).cash);

export function standings(state: GameState): Standing[] {
  const playing = state.seats
    .filter((seat) => !seat.bankrupt)
    .map((seat) => ({ seat: seat.id, netWorth: netWorth(state, seat.id), cash: seat.cash }))
    .sort((a, b) => b.netWorth - a.netWorth || b.cash - a.cash || a.seat - b.seat)
    .map(({ seat, netWorth }, i) => ({ seat, place: (i + 1) as Standing['place'], netWorth }));
  const out = state.seats
    .filter((seat) => seat.bankrupt)
    .map((seat) => ({ seat: seat.id, place: seat.place as Standing['place'], netWorth: netWorth(state, seat.id) }))
    .sort((a, b) => a.place - b.place);
  return [...playing, ...out];
}
