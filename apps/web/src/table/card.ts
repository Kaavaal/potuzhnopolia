// What a place card says (design-spec.md section 3), for reading and for buying. Every rent comes from the engine.
import { BOARD, type GameState, GROUPS, rentFor, type SeatId, type Space } from '@game/rules';

export interface Step {
  // The floors of a street, the number of places of the two other kinds.
  count: number;
  rent: number;
  // What is paid now.
  now: boolean;
}

export interface CardFacts {
  space: Space;
  // null for a space that cannot be owned.
  group: { id: string; key: string; size: number; spaces: number[] } | null;
  owner: SeatId | null;
  // How many places of the group the owner holds; for a buyer, with this one.
  held: number;
  // The rent now, or after the purchase; for a connection place what one point of the dice costs.
  rent: number;
  steps: Step[];
  // Who holds places of the group, in the order of the seats.
  holders: { seat: SeatId; count: number }[];
  free: number;
  cashLeft: number | null;
}

// `buyer` is the seat the card asks to buy, null when it is only read.
export function cardFacts(state: GameState, i: number, buyer: SeatId | null): CardFacts {
  const space = BOARD[i] as Space;
  const index = GROUPS.findIndex((group) => group.spaces.includes(i));
  const found = GROUPS[index];
  const group = found
    ? { id: found.id, key: index < 8 ? String(index) : found.id, size: found.spaces.length, spaces: found.spaces }
    : null;
  const deed = state.deeds[i];
  const owner = buyer ?? deed?.owner ?? null;
  // The board as it would be after the purchase.
  const after = buyer === null ? state : { ...state, deeds: { ...state.deeds, [i]: { owner: buyer, floors: 0 } } };
  const count = (seat: SeatId) => found?.spaces.filter((other) => after.deeds[other]?.owner === seat).length ?? 0;
  const held = owner === null ? 0 : count(owner);
  const rents = space.rent ?? [];
  const steps =
    space.type === 'street'
      ? rents.slice(1).map((rent, floor) => ({ count: floor + 1, rent, now: deed?.floors === floor + 1 }))
      : rents.map((rent, n) => ({ count: n + 1, rent, now: held === n + 1 }));
  return {
    space,
    group,
    owner,
    held,
    // One point of the dice: the engine multiplies by it for a connection place only.
    rent: owner === null ? (rents[0] ?? 0) : rentFor(after, i, 1),
    steps,
    holders: state.seats
      .map(({ id }) => ({ seat: id, count: found?.spaces.filter((o) => state.deeds[o]?.owner === id).length ?? 0 }))
      .filter((holder) => holder.count > 0),
    free: found?.spaces.filter((other) => !state.deeds[other]).length ?? 0,
    cashLeft: buyer === null ? null : (state.seats[buyer]?.cash ?? 0) - (space.price ?? 0),
  };
}
