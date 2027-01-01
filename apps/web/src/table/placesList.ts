// What the places window lists (design-spec.md section 3). Every rent comes from the engine.
import { BOARD, type GameState, GROUPS, rentFor, type SeatId, type Space } from '@game/rules';

// A number is the places of that seat.
export type PlacesFilter = 'all' | 'free' | SeatId;

export interface PlaceTile {
  space: number;
  owner: SeatId | null;
  floors: number;
  // The price while free, the rent paid now when owned.
  amount: number;
  // The rent is for every point of the dice.
  die: boolean;
}

export interface PlacesGroup {
  id: string;
  // What `data-group` takes.
  key: string;
  size: number;
  places: PlaceTile[];
  // Who holds every place of it.
  whole: SeatId | null;
  // How many of them the asked seat holds.
  held: number;
}

// This order fills whole rows both by six and by ten places.
const ORDER = [
  ...['food', 'beauty', 'daily', 'leisure', 'connection'],
  ...['transport', 'grocery', 'home', 'tech', 'banks'],
];
const SORTED = GROUPS.map((group, g) => ({ ...group, key: g < 8 ? String(g) : group.id })).sort(
  (a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id),
);

const passes = (state: GameState, space: number, filter: PlacesFilter) => {
  const owner = state.deeds[space]?.owner;
  return filter === 'all' || (filter === 'free' ? owner === undefined : owner === filter);
};

export const countPlaces = (state: GameState, filter: PlacesFilter) =>
  GROUPS.flatMap((group) => group.spaces).filter((space) => passes(state, space, filter)).length;

// `seat` is the one whose share of a group is counted. A group with nothing to show is left out.
export function placesGroups(state: GameState, filter: PlacesFilter, seat: SeatId | null): PlacesGroup[] {
  return SORTED.flatMap(({ id, key, spaces }) => {
    const places = spaces
      .filter((space) => passes(state, space, filter))
      .map((space): PlaceTile => {
        const { type, price } = BOARD[space] as Space;
        const deed = state.deeds[space];
        return {
          space,
          owner: deed?.owner ?? null,
          floors: deed?.floors ?? 0,
          // One point of the dice: the engine multiplies by it for a connection place only.
          amount: deed ? rentFor(state, space, 1) : (price as number),
          die: type === 'connection' && !!deed,
        };
      });
    if (places.length === 0) return [];
    const count = (owner: SeatId) => spaces.filter((space) => state.deeds[space]?.owner === owner).length;
    return {
      id,
      key,
      size: spaces.length,
      places,
      whole: state.seats.find((other) => count(other.id) === spaces.length)?.id ?? null,
      held: seat === null ? 0 : count(seat),
    };
  });
}
