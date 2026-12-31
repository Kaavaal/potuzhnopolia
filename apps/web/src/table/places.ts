// The words of a space and of its group, by the number of the space.
import { BOARD, type Space } from '@game/rules';
import { uk } from '../i18n/uk.js';

export const spaceOf = (i: number) => BOARD[i] as Space;
export const placeName = (i: number) => uk.spaces[spaceOf(i).id] as string;
