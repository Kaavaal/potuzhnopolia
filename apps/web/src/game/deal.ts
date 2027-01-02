// What a deal of a trade changes on the board, by the engine's own fold: for the trade windows and for what is said of it.
import { evolve, type GameState, GROUPS, type Group, holdsDistrict, type SeatId, type Trade } from '@game/rules';

// The state as it would be after the deal.
export const dealt = (state: GameState, trade: Trade): GameState => evolve(state, { type: 'tradeAccepted', trade });

// The groups of these places that the seat holds whole. Of the places it gets, in the state after the deal: what it
// collects; of the places it gives, in the state before: what it breaks.
export const wholeGroups = ({ deeds }: GameState, seat: SeatId, places: number[]): Group[] =>
  GROUPS.filter(
    ({ spaces }) =>
      spaces.some((space) => places.includes(space)) && spaces.every((space) => deeds[space]?.owner === seat),
  );

// Would this street make a district whole for the seat?
export const completes = (state: GameState, seat: SeatId, space: number): boolean =>
  holdsDistrict({ ...state, deeds: { ...state.deeds, [space]: { owner: seat, floors: 0 } } }, seat, space);
