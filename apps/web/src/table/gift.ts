// What the window of the gift tells (design-spec.md section 7). There is no event for it: it is read off the first
// state, before the person's first throw, and shown once in this browser.
import { type GameState, GROUPS, type SeatId } from '@game/rules';

export interface Gift {
  // By Group.id.
  district: string;
  places: number[];
  // The place of the district that stays with the bank.
  third: number;
  others: { seat: SeatId; places: number[] }[];
}

export function giftOf(state: GameState, yourSeat: SeatId | null): Gift | null {
  const me = yourSeat === null ? undefined : state.seats[yourSeat];
  if (!me || state.mode !== 'short' || state.status !== 'active' || state.round !== 1 || me.position !== 0) return null;
  const held = (seat: SeatId) =>
    Object.entries(state.deeds).flatMap(([space, deed]) => (deed.owner === seat ? [Number(space)] : []));
  const places = held(me.id);
  const district = GROUPS.find((group) => places.every((space) => group.spaces.includes(space)));
  // Without the gift nobody holds anything yet.
  const third = district?.spaces.find((space) => !places.includes(space));
  if (places.length !== 2 || !district || third === undefined) return null;
  const others = state.seats.filter((seat) => seat.id !== me.id).map(({ id }) => ({ seat: id, places: held(id) }));
  return { district: district.id, places, third, others };
}

// A browser that blocks storage is told again after a reload.
const key = (gameId: string) => `gift:${gameId}`;

export function giftTold(gameId: string): boolean {
  try {
    return localStorage.getItem(key(gameId)) !== null;
  } catch {
    return false;
  }
}

export function markGiftTold(gameId: string) {
  try {
    localStorage.setItem(key(gameId), '1');
  } catch {
    // Not remembered.
  }
}
