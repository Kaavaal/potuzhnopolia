// The person of the recorded game in the build phase with the whole second district, for the tests of building.
import type { GameState, SeatId } from '@game/rules';
import { recording } from './room.js';

// `floors` on the spaces 6, 8 and 9.
export function district(
  floors = [0, 0, 0],
  { cash = 10_000_000, owner = recording.yourSeat as SeatId } = {},
): GameState {
  const deeds = Object.fromEntries([6, 8, 9].map((space, i) => [space, { owner, floors: floors[i] as number }]));
  const seats = recording.start.seats.map((seat) => (seat.id === owner ? { ...seat, cash } : seat));
  return { ...recording.start, turn: owner, phase: 'build', deeds, seats };
}
