// What both text subscribers read off the board.
import { BOARD, GROUPS, type Group, type Space } from '@game/rules';
import { uk } from '../i18n/uk.js';

const spaceAt = (i: number) => BOARD[i] as Space;

export const placeName = (i: number) => uk.spaces[spaceAt(i).id] as string;
export const placeAcc = (i: number) => uk.spaceAcc(spaceAt(i).id);
export const placeShort = (i: number) => uk.spaceShort(spaceAt(i).id);
export const placeId = (i: number) => spaceAt(i).id;

// Of a street.
export const districtName = (i: number) => uk.groups[(GROUPS[spaceAt(i).g as number] as Group).id] as string;
