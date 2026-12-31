// What both text subscribers read off the board.
import { BOARD, type GameState, GROUPS, type SeatId, type Space } from '@game/rules';
import { uk } from '../i18n/uk.js';

const spaceAt = (i: number) => BOARD[i] as Space;

export const placeName = (i: number) => uk.spaces[spaceAt(i).id] as string;
export const placeAcc = (i: number) => uk.spaceAcc(spaceAt(i).id);
export const placeShort = (i: number) => uk.spaceShort(spaceAt(i).id);
export const placeId = (i: number) => spaceAt(i).id;

// The name of the district of `space` when `seat` holds all of it, else nothing: only for what is said about it.
export function wholeDistrict(state: GameState, space: number, seat: SeatId): string | undefined {
  const { g } = spaceAt(space);
  const group = g === undefined ? undefined : GROUPS[g];
  return group?.spaces.every((i) => state.deeds[i]?.owner === seat) ? uk.groups[group.id] : undefined;
}
