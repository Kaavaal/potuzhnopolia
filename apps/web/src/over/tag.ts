// What a space says on the board (design-spec.md section 4): its name in one or two lines and the sum under it.
import { BOARD, type GameState, holdsDistrict, rentFor, SALARY, type SeatId, type Space } from '@game/rules';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';

export interface Tag {
  // «600 тис ₴», «−1,5 млн ₴», «+2 млн ₴», «40 тис ×»
  sum: string;
  owner?: SeatId;
  // The owner holds the whole district.
  whole?: boolean;
  // The rent is for every point of the dice.
  die?: boolean;
  // The salary of the start: it stays on a corner.
  pay?: boolean;
}

export function linesOf(space: number): string[] {
  const name = uk.spaceShort((BOARD[space] as Space).id);
  // On the sides of the table there is room for one line.
  return space % 10 && Math.floor(space / 10) % 2 ? [name] : name.split(' ');
}

export function tagOf(state: GameState, space: number): Tag | null {
  const { type, price, fee } = BOARD[space] as Space;
  if (type === 'start') return { sum: `+${money(SALARY)}`, pay: true };
  if (fee) return { sum: `−${money(fee)}` };
  if (!price) return null;
  const owner = state.deeds[space]?.owner;
  if (owner === undefined) return { sum: money(price) };
  // A connection place shows its rule: the rent of one point of the dice.
  const rent = money(rentFor(state, space, 1));
  if (type === 'connection') return { sum: rent.replace('₴', '×'), owner, die: true };
  return { sum: rent, owner, ...(holdsDistrict(state, owner, space) && { whole: true }) };
}
