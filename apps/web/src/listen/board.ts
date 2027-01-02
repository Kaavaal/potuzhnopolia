// What both text subscribers read off the board.
import {
  BOARD,
  type GameState,
  GROUPS,
  type Group,
  type Seat,
  type SeatId,
  type Space,
  type Trade,
  type TradeSide,
} from '@game/rules';
import { wholeGroups } from '../game/deal.js';
import { who } from '../i18n/names.js';
import { list, uk } from '../i18n/uk.js';

const spaceAt = (i: number) => BOARD[i] as Space;

export const placeName = (i: number) => uk.spaces[spaceAt(i).id] as string;
export const placeAcc = (i: number) => uk.spaceAcc(spaceAt(i).id);
export const placeShort = (i: number) => uk.spaceShort(spaceAt(i).id);
export const placeId = (i: number) => spaceAt(i).id;

// Of a street.
export const districtName = (i: number) => uk.groups[(GROUPS[spaceAt(i).g as number] as Group).id] as string;

// A side of a deal in words, the places in the accusative: «Аврору, Фору і 600 тис ₴»; empty when nothing is given.
export const sideText = ({ deeds, cash }: TradeSide, sum: (amount: number) => string) =>
  list([...deeds.map(placeAcc), ...(cash ? [sum(cash)] : [])]);

// The groups a deal has made whole, a line for each side that has one: «Ви зібрали «Техніка». Потужно!».
export const collectedBy = ({ from, to, give, take }: Trade, after: GameState, yourSeat: SeatId | null): string[] =>
  (
    [
      [from, take],
      [to, give],
    ] as const
  ).flatMap(([seat, got]) => {
    const groups = wholeGroups(after, seat, got.deeds);
    if (groups.length === 0) return [];
    return uk.trade.collected(
      who(after.seats[seat] as Seat, yourSeat),
      list(groups.map(({ id }) => `«${uk.groups[id]}»`)),
    );
  });
