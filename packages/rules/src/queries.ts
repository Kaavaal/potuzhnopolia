import { BOARD, GROUPS, JAIL_FINE, MAX_FLOORS } from './board.js';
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
export const floorCostOf = (space: number) => spaceAt(space).floorCost ?? 0;
export const floorsAt = (state: GameState, space: number) => state.deeds[space]?.floors ?? 0;

// A street of a district the seat owns whole: what the doubled rent and the floors need.
export const holdsDistrict = (state: GameState, seat: SeatId, space: number): boolean =>
  spaceAt(space).type === 'street' && groupOf(space).every((other) => state.deeds[other]?.owner === seat);

// The streets where the build rule of rules.md section 5 holds, ascending.
export function buildable(state: GameState, seat: SeatId): number[] {
  const { cash } = seatOf(state, seat);
  return deedsOf(state, seat).filter((space) => {
    const floors = floorsAt(state, space);
    return (
      holdsDistrict(state, seat, space) &&
      floors < MAX_FLOORS &&
      cash >= floorCostOf(space) &&
      // evenly: no street of the district is behind this one
      groupOf(space).every((other) => floorsAt(state, other) >= floors)
    );
  });
}

export const actor = (state: GameState): SeatId => state.trade?.to ?? state.auction?.seat ?? state.turn;

export function legalActions(state: GameState, seat: SeatId): Action[] {
  if (state.status !== 'active' || seat !== actor(state)) return [];
  if (state.trade) return [{ type: 'acceptTrade' }, { type: 'declineTrade' }];
  if (state.phase === 'roll') {
    const { inJail, cash } = seatOf(state, seat);
    if (!inJail) return [{ type: 'roll' }];
    return cash >= JAIL_FINE ? [{ type: 'payFine' }, { type: 'wait' }] : [{ type: 'wait' }];
  }
  if (state.phase === 'buy') return [{ type: 'buy' }, { type: 'decline' }];
  if (state.phase === 'auction') {
    const bid: Action[] = seatOf(state, seat).cash >= nextBid(state) ? [{ type: 'bid' }] : [];
    return [...bid, { type: 'pass' }];
  }
  const builds = buildable(state, seat).map((space): Action => ({ type: 'build', space }));
  return [...builds, { type: 'endTurn' }];
}

// The only sum that can be bid now: half the list price first, then a step higher (rules.md section 7).
export function nextBid({ auction }: GameState): number {
  if (!auction) return 0;
  const price = priceOf(auction.space);
  return auction.price === 0 ? price / 2 : auction.price + Math.ceil(price / 1_000_000) * 100_000;
}

// The seat in turn, before the dice, once a round (rules.md section 5). The deal itself is checked apart.
export const canOffer = (state: GameState, seat: SeatId): boolean =>
  state.status === 'active' &&
  state.phase === 'roll' &&
  !state.trade &&
  seat === state.turn &&
  seatOf(state, seat).lastOffer !== state.round;

export function rentFor(state: GameState, space: number, diceSum: number): number {
  const owner = state.deeds[space]?.owner;
  if (owner === undefined) return 0;
  const { type, rent = [] } = spaceAt(space);
  const group = groupOf(space);
  const held = group.filter((i) => state.deeds[i]?.owner === owner).length;
  if (type === 'street') {
    const floors = floorsAt(state, space);
    // The doubled rent is for a street without floors only.
    return floors > 0 ? (rent[floors] ?? 0) : (rent[0] ?? 0) * (holdsDistrict(state, owner, space) ? 2 : 1);
  }
  const value = rent[held - 1] ?? 0;
  return type === 'connection' ? value * diceSum : value;
}

export const netWorth = (state: GameState, seat: SeatId) =>
  deedsOf(state, seat).reduce(
    (sum, space) => sum + priceOf(space) + floorsAt(state, space) * floorCostOf(space),
    seatOf(state, seat).cash,
  );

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
