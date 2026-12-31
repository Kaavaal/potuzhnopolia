// What the look's scene is told, made from the game's board and state. The look keeps its own words: they end here.
import type { GameState, Seat, Space, SpaceType } from '@game/rules';

export type Dice = NonNullable<GameState['dice']>;
export type BoardSpace = Pick<Space, 'i' | 'type' | 'g' | 'price'>;
export type SceneSeat = Pick<Seat, 'piece' | 'position' | 'bankrupt'>;

export interface SceneState extends Pick<GameState, 'deeds' | 'dice'> {
  /** By seat: the index is the seat id. */
  seats: readonly SceneSeat[];
}

export type LookType = Exclude<SpaceType, 'transport' | 'connection' | 'cashback' | 'notice'> | keyof typeof OLD;
// the old theme of a port: ferry, util, mail and bottle live only here and in the look's files
const OLD = { ferry: 'transport', util: 'connection', mail: 'cashback', bottle: 'notice' } as const;
const LOOK: Partial<Record<SpaceType, keyof typeof OLD>> = {
  transport: 'ferry',
  connection: 'util',
  cashback: 'mail',
  notice: 'bottle',
};

export const lookTiles = (board: readonly BoardSpace[]) =>
  board.map(({ i, type, g, price }) => ({ i, type: (LOOK[type] ?? type) as LookType, g, price }));

export function lookOwners({ deeds }: Pick<SceneState, 'deeds'>) {
  const owner: Record<number, number> = {};
  const houses: Record<number, number> = {};
  for (const [space, deed] of Object.entries(deeds)) {
    owner[Number(space)] = deed.owner;
    if (deed.floors) houses[Number(space)] = deed.floors;
  }
  return { owner, houses };
}
