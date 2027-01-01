// What the bar after a landing offers and what a card says of the floors (design-spec.md section 9). Whether a floor
// may be built is what `legalActions` says, and nothing else.
import { BOARD, type GameState, GROUPS, holdsDistrict, legalActions, MAX_FLOORS, type SeatId } from '@game/rules';

export interface Offer {
  space: number;
  // The floor that would be built.
  floor: number;
  cost: number;
}

export type FloorCard =
  // The places of the district the person does not hold.
  | { kind: 'missing'; places: number[] }
  // Not the person's build phase.
  | { kind: 'later' }
  | { kind: 'full' }
  | { kind: 'build'; offer: Offer }
  // `place` of the district has fewer floors.
  | { kind: 'uneven'; offer: Offer; place: number }
  | { kind: 'cash'; offer: Offer; missing: number };

const floorsAt = (state: GameState, space: number) => state.deeds[space]?.floors ?? 0;

const offer = (state: GameState, space: number): Offer => ({
  space,
  floor: floorsAt(state, space) + 1,
  cost: BOARD[space]?.floorCost ?? 0,
});

const builds = (state: GameState, seat: SeatId) =>
  legalActions(state, seat).flatMap((action) => (action.type === 'build' ? [action.space] : []));

export const offers = (state: GameState, seat: SeatId | null): Offer[] =>
  seat === null ? [] : builds(state, seat).map((space) => offer(state, space));

// null: the card says nothing of building.
export function floorCard(state: GameState, space: number, seat: SeatId | null): FloorCard | null {
  const district = GROUPS.find((group) => group.spaces.includes(space))?.spaces ?? [];
  if (state.status !== 'active' || seat === null || BOARD[space]?.type !== 'street') return null;
  const missing = district.filter((other) => state.deeds[other]?.owner !== seat);
  if (missing.length === district.length) return null;
  if (!holdsDistrict(state, seat, space)) return { kind: 'missing', places: missing };
  const floors = floorsAt(state, space);
  if (floors >= MAX_FLOORS) return { kind: 'full' };
  if (!legalActions(state, seat).some((action) => action.type === 'endTurn')) return { kind: 'later' };
  const wanted = offer(state, space);
  if (builds(state, seat).includes(space)) return { kind: 'build', offer: wanted };
  // With all the money in the world the rules allow it: then only the cash is short.
  const rich = {
    ...state,
    seats: state.seats.map((one) => (one.id === seat ? { ...one, cash: Number.MAX_SAFE_INTEGER } : one)),
  };
  if (builds(rich, seat).includes(space)) {
    return { kind: 'cash', offer: wanted, missing: wanted.cost - (state.seats[seat]?.cash ?? 0) };
  }
  const place = district.find((other) => floorsAt(state, other) < floors) as number;
  return { kind: 'uneven', offer: wanted, place };
}
